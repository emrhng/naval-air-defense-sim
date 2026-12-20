// Simülasyon Motoru — Gemi Hareketi, Uçak Dalgaları, Mermi Fiziği ve Çarpışma Tespiti
// docs/PROTOCOL.md ile %100 uyumludur (Y-yukarı, metre, m/s, derece).

import {
  FRIENDLY_SAMPLE_CODES,
  PHYSICS,
  anglesToDir,
  dirToAngles,
  isFriendlyIff,
  packFlags,
  shipLocalToWorld,
  unpackFlags,
} from '../../shared/protocol.mjs';

const FIRE_RATE_HZ = 20.0; // saniyede 20 çift salvo = 40 mermi/saniye (sol + sağ namlu)
const FIRE_INTERVAL_S = 1.0 / FIRE_RATE_HZ;
const DAMAGE_PER_HIT = 25; // 4 gerçek gövde/kanat isabetiyle imha
const ESCAPE_RADIUS_M = 35.0;
const PROJECTILE_MAX_AGE_S = 3.2;
const EVENT_TTL_S = 1.5;
const MAX_EVENTS = 32;
const AUTO_WAVE_DELAY_S = 1.4;
const MIN_HOSTILE_ALT_M = 25.0;
const BARREL_HALF_SEP_M = 0.51; // ship.js çift namlu aralığıyla birebir
const BARREL_TIP_LEN_M = 4.85; // ship.js namlu ucu mesafesiyle birebir
const CIWS_SPREAD_DEG = 0.20; // gerçekçi sıkı CIWS dağılımı

// Gerçek 3D jet geometrisine (aircraft.js) birebir oturan 2 parçalı yönelimli hitbox (OBB):
// Gövde (burundan kuyruğa) + Delta Kanat (sol-sağ kanat açıklığı). Küre değil, gerçek uçak şekli!
const FUSELAGE_BOX = Object.freeze({
  minX: -1.8, maxX: 1.8,
  minY: -1.5, maxY: 2.1, // dikey kuyruk dahil
  minZ: -6.5, maxZ: 8.2, // egzozdan buruna
});
const WING_BOX = Object.freeze({
  minX: -6.8, maxX: 6.8, // 13.6 m kanat açıklığı
  minY: -1.1, maxY: 1.1, // ince kanat profili (üstten/alttan geçen ıskalar!)
  minZ: -4.4, maxZ: 2.6,
});
const BROADPHASE_RADIUS_M = 11.0;

function segmentIntersectsAabb(p0, p1, box) {
  let tMin = 0;
  let tMax = 1;
  const axes = [
    ['x', 'minX', 'maxX'],
    ['y', 'minY', 'maxY'],
    ['z', 'minZ', 'maxZ'],
  ];
  for (const [k, lo, hi] of axes) {
    const d = p1[k] - p0[k];
    if (Math.abs(d) < 1e-9) {
      if (p0[k] < box[lo] || p0[k] > box[hi]) return null;
    } else {
      let t1 = (box[lo] - p0[k]) / d;
      let t2 = (box[hi] - p0[k]) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  return tMin;
}

/**
 * Mermi segmentini (p0 -> p1) hareketli uçağın (t0 -> t1) kendi lokal gövde/kanat eksenine çevirip
 * gerçek 3D Gövde + Kanat OBB çarpışmasını test eder.
 */
function checkAircraftHitbox(p0, p1, t0, t1, target) {
  // 1) Hızlı broadphase elemesi (mermi uçağa 11 m'den fazla uzaksa direkt atla)
  const broad = segmentClosestApproach(p0, p1, t0, t1);
  if (broad.dist > BROADPHASE_RADIUS_M) return null;

  // 2) Uçağın yönelim tabanı (aircraft.js lookAt ile birebir: +Z = ileri, +X = sağ, +Y = yukarı)
  const speed = Math.hypot(target.vx, target.vy, target.vz);
  let fx = 0, fy = 0, fz = 1;
  if (speed > 1e-4) {
    fx = target.vx / speed;
    fy = target.vy / speed;
    fz = target.vz / speed;
  }
  // right = normalize(worldUp × forward)  [Three.js lookAt +Z kuralı]
  let rx = fz;
  let ry = 0;
  let rz = -fx;
  const rLen = Math.hypot(rx, rz);
  if (rLen > 1e-5) {
    rx /= rLen;
    rz /= rLen;
  } else {
    rx = 1;
    rz = 0;
  }
  // up = forward × right
  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;

  // Göreli mermi uç noktaları (uçağın hareketini çıkarıp lokal eksene izdüşür)
  const rel0 = { x: p0.x - t0.x, y: p0.y - t0.y, z: p0.z - t0.z };
  const rel1 = { x: p1.x - t1.x, y: p1.y - t1.y, z: p1.z - t1.z };

  const local0 = {
    x: rel0.x * rx + rel0.y * ry + rel0.z * rz,
    y: rel0.x * ux + rel0.y * uy + rel0.z * uz,
    z: rel0.x * fx + rel0.y * fy + rel0.z * fz,
  };
  const local1 = {
    x: rel1.x * rx + rel1.y * ry + rel1.z * rz,
    y: rel1.x * ux + rel1.y * uy + rel1.z * uz,
    z: rel1.x * fx + rel1.y * fy + rel1.z * fz,
  };

  const sBody = segmentIntersectsAabb(local0, local1, FUSELAGE_BOX);
  const sWing = segmentIntersectsAabb(local0, local1, WING_BOX);
  let sHit = null;
  if (sBody !== null && sWing !== null) sHit = Math.min(sBody, sWing);
  else if (sBody !== null) sHit = sBody;
  else if (sWing !== null) sHit = sWing;

  if (sHit === null) return null;

  return {
    s: sHit,
    part: sBody !== null && (sWing === null || sBody <= sWing) ? 'FUSELAGE' : 'WING',
    hitPos: {
      x: p0.x + (p1.x - p0.x) * sHit,
      y: p0.y + (p1.y - p0.y) * sHit,
      z: p0.z + (p1.z - p0.z) * sHit,
    },
  };
}

// İki bağımsız servo motor dinamiği (Yaw: sağa/sola, Pitch: aşağı/yukarı — ağır namlu hissi)
const YAW_SERVO_MAX_SPEED = 140.0; // °/s
const YAW_SERVO_ACCEL = 380.0; // °/s²
const PITCH_SERVO_MAX_SPEED = 68.0; // °/s (dikey elevasyon oturaklı ama dalgaya yetişir)
const PITCH_SERVO_ACCEL = 195.0; // °/s²
const FIRE_ALIGN_YAW_TOL_DEG = 1.6;
const FIRE_ALIGN_PITCH_TOL_DEG = 1.5;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function wrapDeg180(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

function shortestAngleDiffDeg(fromDeg, toDeg) {
  return wrapDeg180(toDeg - fromDeg);
}

/**
 * Tek eksenli servo motor adımı: hızlanma/yavaşlama rampalı, maksimum hız sınırlı.
 * Hedefe yaklaştıkça overshoot yapmadan frenler.
 */
function stepServoAxis(currentDeg, targetDeg, velocityDegS, maxSpeed, maxAccel, dt, isCircular) {
  const err = isCircular ? shortestAngleDiffDeg(currentDeg, targetDeg) : targetDeg - currentDeg;
  const dist = Math.abs(err);
  if (dist < 0.02 && Math.abs(velocityDegS) < 0.5) {
    return { pos: isCircular ? wrapDeg180(targetDeg) : targetDeg, vel: 0 };
  }

  // Fren mesafesine göre ideal hedef hız: v = sqrt(2 * a * d)
  const brakeSpeed = Math.sqrt(2 * maxAccel * dist);
  const desiredVel = Math.sign(err) * Math.min(maxSpeed, brakeSpeed);
  const maxDv = maxAccel * dt;
  const nextVel = velocityDegS + clamp(desiredVel - velocityDegS, -maxDv, maxDv);
  let delta = nextVel * dt;
  if (Math.abs(delta) > dist && Math.sign(delta) === Math.sign(err)) {
    delta = err;
  }

  const nextPos = isCircular ? wrapDeg180(currentDeg + delta) : currentDeg + delta;
  return { pos: nextPos, vel: nextVel };
}

function round1(v) {
  return Number(Number(v || 0).toFixed(1));
}

function round2(v) {
  return Number(Number(v || 0).toFixed(2));
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * İki hareketli noktanın [0, 1] adım aralığındaki en kısa mesafesini (ve s oranını) hesaplar.
 * Merminin yüksek hızda (300 m/s) iki kare arasından hedefi atlamasını (tunneling) önler.
 */
function segmentClosestApproach(p0, p1, t0, t1) {
  const rx = p0.x - t0.x;
  const ry = p0.y - t0.y;
  const rz = p0.z - t0.z;

  const drx = p1.x - t1.x - rx;
  const dry = p1.y - t1.y - ry;
  const drz = p1.z - t1.z - rz;

  const lenSq = drx * drx + dry * dry + drz * drz;
  let s = 0;
  if (lenSq > 1e-9) {
    s = clamp(-(rx * drx + ry * dry + rz * drz) / lenSq, 0, 1);
  }

  const cx = rx + s * drx;
  const cy = ry + s * dry;
  const cz = rz + s * drz;
  return {
    dist: Math.hypot(cx, cy, cz),
    s,
    hitPos: {
      x: p0.x + (p1.x - p0.x) * s,
      y: p0.y + (p1.y - p0.y) * s,
      z: p0.z + (p1.z - p0.z) * s,
    },
  };
}

export class Simulation {
  constructor({ autoWave = true, spawnInitial = true } = {}) {
    this.autoWave = autoWave;
    this.spawnInitial = spawnInitial;
    this.reset();
  }

  reset() {
    this.simTime = 0;
    this._nextTargetId = 1;
    this._nextProjectileId = 1;
    this._nextEventId = 1;
    this._hostileCounter = 0;
    this._friendlyCounter = 0;
    this._fireCooldown = 0;
    this._emptyHostileTimer = 0;
    this._autoWaveIndex = 0;
    this._lockedAttitude = null;

    this.environment = {
      windX: 12.0,
      windZ: -5.0,
      seaState: 0.55,
      paused: false,
    };

    this.flags = unpackFlags(15);

    this.ship = {
      rollDeg: 0,
      pitchDeg: 0,
      turretOffset: PHYSICS.TURRET_OFFSET,
      turret: {
        worldYawDeg: 0,
        worldPitchDeg: 15,
        localYawDeg: 0,
        localPitchDeg: 15,
        firing: false,
        lockedTargetId: -1,
        etaMs: 0,
        leadDist: 0,
      },
    };

    // İki ayrı servo motorun hedef komutları ve anlık açısal hızları
    this._turretCmd = {
      localYawDeg: 0,
      localPitchDeg: 15,
      fire: false,
      lockedTargetId: -1,
      etaMs: 0,
      leadDist: 0,
    };
    this._servoVel = { yaw: 0, pitch: 0 };

    this.targets = [];
    this.projectiles = [];
    this.events = [];
    this.stats = {
      shotsFired: 0,
      hits: 0,
      kills: 0,
      friendlyFire: 0,
      hostilesEscaped: 0,
    };

    this._updateShipAttitude();

    if (this.spawnInitial) {
      this.spawnWave('mixed');
    }
  }

  setEnvironment({ windX, windZ, seaState } = {}) {
    if (typeof windX === 'number' && !Number.isNaN(windX)) {
      this.environment.windX = clamp(windX, -40, 40);
    }
    if (typeof windZ === 'number' && !Number.isNaN(windZ)) {
      this.environment.windZ = clamp(windZ, -40, 40);
    }
    if (typeof seaState === 'number' && !Number.isNaN(seaState)) {
      this.environment.seaState = clamp(seaState, 0, 1);
      this._lockedAttitude = null;
      this._updateShipAttitude();
    }
  }

  /**
   * Deterministik testler için geminin roll/pitch açısını sabitler (null verilirse dalga moduna döner).
   */
  setFixedShipAttitude(rollDeg, pitchDeg) {
    if (rollDeg === null || pitchDeg === null) {
      this._lockedAttitude = null;
      return;
    }
    this._lockedAttitude = {
      rollDeg: clamp(Number(rollDeg) || 0, -15, 15),
      pitchDeg: clamp(Number(pitchDeg) || 0, -7, 7),
    };
    this.ship.rollDeg = this._lockedAttitude.rollDeg;
    this.ship.pitchDeg = this._lockedAttitude.pitchDeg;
  }

  setFlags(partial = {}) {
    if (typeof partial.autoFire === 'boolean') this.flags.autoFire = partial.autoFire;
    if (typeof partial.windComp === 'boolean') this.flags.windComp = partial.windComp;
    if (typeof partial.shipStab === 'boolean') this.flags.shipStab = partial.shipStab;
    if (typeof partial.leadComp === 'boolean') this.flags.leadComp = partial.leadComp;
  }

  togglePause() {
    this.environment.paused = !this.environment.paused;
    return this.environment.paused;
  }

  addTarget(spec) {
    const id = spec.id ?? this._nextTargetId++;
    if (id >= this._nextTargetId) this._nextTargetId = id + 1;
    const iffCode = Number(spec.iffCode ?? 0) | 0;
    const friendly = isFriendlyIff(iffCode);
    const callsign =
      spec.callsign ||
      (friendly
        ? `ALLY-${String(++this._friendlyCounter).padStart(2, '0')}`
        : `BOGEY-${String(++this._hostileCounter).padStart(2, '0')}`);

    const target = {
      id,
      callsign,
      x: Number(spec.x) || 0,
      y: Number(spec.y) || 120,
      z: Number(spec.z) || -500,
      vx: Number(spec.vx) || 0,
      vy: Number(spec.vy) || 0,
      vz: Number(spec.vz) || 0,
      iffCode,
      iffStatus: friendly ? 'FRIEND' : 'HOSTILE',
      hp: Number(spec.hp ?? 100),
      distance: 0,
      _ai: spec._ai || null,
    };
    target.distance = Math.hypot(target.x, target.y, target.z);
    this.targets.push(target);
    return target;
  }

  _spawnHostile(sectorAzimuthRad = null) {
    const az =
      sectorAzimuthRad !== null
        ? sectorAzimuthRad
        : randRange(-125 * (Math.PI / 180), 125 * (Math.PI / 180));
    const startRange = randRange(700, 860);
    const profiles = ['weave', 'orbit_dive', 'jink', 'pop_up'];
    const profile = profiles[this._hostileCounter % profiles.length];
    const startAlt = profile === 'pop_up' ? randRange(45, 75) : randRange(90, 235);
    const speed = randRange(78, 118);
    const turnDir = Math.random() < 0.5 ? 1 : -1;

    const x = Math.sin(az) * startRange;
    const z = -Math.cos(az) * startRange;
    const y = startAlt;

    // İlk hız vektörü: doğrudan dimdik değil, profiline göre çapraz/kavisli giriş
    const toShipX = -x;
    const toShipZ = -z;
    const hLen = Math.hypot(toShipX, toShipZ) || 1;
    const radX = toShipX / hLen;
    const radZ = toShipZ / hLen;
    const tanX = -radZ * turnDir;
    const tanZ = radX * turnDir;

    const crossWeight = profile === 'orbit_dive' ? 0.72 : 0.42;
    const dirX = radX + tanX * crossWeight;
    const dirZ = radZ + tanZ * crossWeight;
    const dirY = -0.05;
    const dLen = Math.hypot(dirX, dirY, dirZ) || 1;

    return this.addTarget({
      x,
      y,
      z,
      vx: (dirX / dLen) * speed,
      vy: (dirY / dLen) * speed,
      vz: (dirZ / dLen) * speed,
      iffCode: Math.random() < 0.35 ? Math.floor(randRange(1000, 9999)) : 0, // Sahte veya kapalı transponder
      hp: 100,
      _ai: {
        profile,
        speed,
        turnDir,
        phase: randRange(0, Math.PI * 2),
        age: 0,
        baseAlt: startAlt,
        jinkTimer: randRange(0.5, 1.1),
        jinkSide: turnDir,
        jinkAltOffset: 0,
        lastHp: 100,
      },
    });
  }

  _updateTargetManeuver(t, dt) {
    const ai = t._ai;
    if (!ai || t.iffStatus !== 'HOSTILE') return;

    ai.age += dt;
    const horizDist = Math.hypot(t.x, t.z) || 1;
    // Gemiye doğru birim yatay vektör ve ona dik teğet vektör
    const radX = -t.x / horizDist;
    const radZ = -t.z / horizDist;
    const tanX = -radZ;
    const tanZ = radX;

    // Yakın mermi veya kilit altında tehlike algısı
    const isLocked = this.ship.turret.lockedTargetId === t.id;
    const tookHit = t.hp < ai.lastHp;
    ai.lastHp = t.hp;
    let nearbyThreat = false;
    for (const p of this.projectiles) {
      const dx = p.x - t.x;
      const dy = p.y - t.y;
      const dz = p.z - t.z;
      if (dx * dx + dy * dy + dz * dz < 110 * 110) {
        nearbyThreat = true;
        break;
      }
    }

    let lateralBias = 0; // teğet bileşeni (-1.0 .. +1.0)
    let targetAlt = ai.baseAlt;
    let turnRateRadS = 0.52; // gerçekçi 3-4G jet dönüş hızı (~30-40 °/s)

    if (ai.profile === 'weave') {
      // S-manevrası: geniş, akıcı sağa-sola kıvrılma + dalgalı irtifa
      const wave = Math.sin(ai.age * 0.65 + ai.phase);
      lateralBias = wave * (isLocked ? 0.78 : 0.60);
      targetAlt = clamp(ai.baseAlt + Math.cos(ai.age * 0.55 + ai.phase) * 32, 48, 250);
      turnRateRadS = 0.58;
    } else if (ai.profile === 'orbit_dive') {
      // Geniş spiral kavis: yüksek çapraz hızla dönüp yaklaşınca dalışa geçer
      const swirl = horizDist > 260 ? 0.92 : 0.35;
      lateralBias = ai.turnDir * (swirl + 0.18 * Math.sin(ai.age * 0.55 + ai.phase));
      targetAlt = horizDist > 340 ? clamp(ai.baseAlt, 110, 250) : clamp(45 + horizDist * 0.28, 45, 180);
      turnRateRadS = 0.50;
    } else if (ai.profile === 'pop_up') {
      // Alçak süzülme + 360 m civarında ani zıplama (pop-up attack)
      lateralBias = Math.sin(ai.age * 0.6 + ai.phase) * 0.48 + ai.turnDir * 0.25;
      if (horizDist > 420) {
        targetAlt = 50;
      } else if (horizDist > 230) {
        targetAlt = 165;
      } else {
        targetAlt = 44;
      }
      turnRateRadS = 0.62;
    } else {
      // 'jink': ateş/kilit altında yön ve irtifa kırışı
      ai.jinkTimer -= dt;
      if (tookHit || (ai.jinkTimer <= 0 && (isLocked || nearbyThreat || horizDist < 620))) {
        ai.jinkSide = -ai.jinkSide;
        ai.jinkAltOffset = randRange(-45, 55);
        ai.jinkTimer = isLocked || nearbyThreat ? randRange(2.1, 3.2) : randRange(2.6, 3.8);
      }
      lateralBias = ai.jinkSide * (isLocked || nearbyThreat ? 0.82 : 0.55);
      targetAlt = clamp(ai.baseAlt + ai.jinkAltOffset, 45, 255);
      turnRateRadS = isLocked || nearbyThreat ? 0.68 : 0.52;
    }

    // Gemiye çok yaklaşınca (< 120 m) son taarruz hattına kır
    if (horizDist < 120) {
      lateralBias *= horizDist / 120;
    }

    const desiredX = radX + tanX * lateralBias;
    const desiredZ = radZ + tanZ * lateralBias;
    const altErr = targetAlt - t.y;
    const desiredY = clamp(altErr * 0.012, -0.42, 0.42);
    const desLen = Math.hypot(desiredX, desiredY, desiredZ) || 1;
    const dx = desiredX / desLen;
    const dy = desiredY / desLen;
    const dz = desiredZ / desLen;

    // Mevcut yönü hedef yöne sınırlı dönüş hızıyla (turnRateRadS) yumuşakça çevir
    const curSpeed = Math.hypot(t.vx, t.vy, t.vz) || ai.speed;
    const cx = t.vx / curSpeed;
    const cy = t.vy / curSpeed;
    const cz = t.vz / curSpeed;
    const blend = clamp(turnRateRadS * dt, 0, 1);

    let nx = cx + (dx - cx) * blend;
    let ny = cy + (dy - cy) * blend;
    let nz = cz + (dz - cz) * blend;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    t.vx = nx * ai.speed;
    t.vy = ny * ai.speed;
    t.vz = nz * ai.speed;
  }

  _spawnFriendly(sectorAzimuthRad = null) {
    const az =
      sectorAzimuthRad !== null ? sectorAzimuthRad : randRange(-Math.PI, Math.PI);
    const startRange = randRange(600, 780);
    const alt = randRange(130, 240);
    const speed = randRange(85, 125);

    const x = Math.sin(az) * startRange;
    const z = -Math.cos(az) * startRange;

    // Gemiden 240..420 m açıktan geçen güvenli teğetsel devriye rotası
    const side = Math.random() < 0.5 ? 1 : -1;
    const offsetDist = randRange(240, 420);
    const perpX = Math.cos(az) * side * offsetDist;
    const perpZ = Math.sin(az) * side * offsetDist;

    // Karşı tarafa doğru vektör
    const endX = -x + perpX;
    const endZ = -z + perpZ;
    const dx = endX - x;
    const dz = endZ - z;
    const len = Math.hypot(dx, dz) || 1;

    const code =
      FRIENDLY_SAMPLE_CODES[this._friendlyCounter % FRIENDLY_SAMPLE_CODES.length];

    return this.addTarget({
      x,
      y: alt,
      z,
      vx: (dx / len) * speed,
      vy: randRange(-1.5, 1.5),
      vz: (dz / len) * speed,
      iffCode: code,
      hp: 100,
    });
  }

  spawnWave(kind = 'mixed') {
    const spawned = [];
    const frontSector = (frac) => (-122 + frac * 244) * (Math.PI / 180) + randRange(-0.18, 0.18);
    if (kind === 'hostile') {
      for (let i = 0; i < 3; i += 1) {
        spawned.push(this._spawnHostile(frontSector(i / 2)));
      }
    } else if (kind === 'friendly') {
      const base = randRange(-Math.PI, Math.PI);
      for (let i = 0; i < 2; i += 1) {
        spawned.push(this._spawnFriendly(base + i * Math.PI + randRange(-0.3, 0.3)));
      }
    } else if (kind === 'swarm') {
      for (let i = 0; i < 5; i += 1) {
        // 4'ü ön 270° sektörde, 1'i arka/yan taraftan sızma
        const az = i < 4 ? frontSector(i / 3) : Math.PI + randRange(-0.5, 0.5);
        spawned.push(this._spawnHostile(az));
      }
    } else {
      // 'mixed': 2 düşman (ön 270° sektörde) + 2 dost
      spawned.push(this._spawnHostile(frontSector(0.2)));
      spawned.push(this._spawnHostile(frontSector(0.8)));
      const base = randRange(-Math.PI, Math.PI);
      spawned.push(this._spawnFriendly(base + Math.PI * 0.42));
      spawned.push(this._spawnFriendly(base - Math.PI * 0.55));
    }
    this._emptyHostileTimer = 0;
    return spawned;
  }

  getArduinoEnvInput() {
    return {
      rollDeg: this.ship.rollDeg,
      pitchDeg: this.ship.pitchDeg,
      windX: this.environment.windX,
      windZ: this.environment.windZ,
      flagsMask: packFlags(this.flags),
      flags: { ...this.flags },
    };
  }

  applyArduinoSolution(sol, { instant = false } = {}) {
    if (!sol) return;
    const cmdYaw = clamp(wrapDeg180(Number(sol.localYawDeg) || 0), -PHYSICS.MAX_YAW_DEG, PHYSICS.MAX_YAW_DEG);
    const cmdPitch = clamp(Number(sol.localPitchDeg) || 15, PHYSICS.MIN_PITCH_DEG, PHYSICS.MAX_PITCH_DEG);
    const lockedId = Number.isFinite(sol.targetId) ? sol.targetId : -1;
    const cmdFire = Boolean(sol.fire);
    const etaMs = Math.max(0, Math.round(Number(sol.etaMs) || 0));
    const leadDist = Number(sol.leadDist) || 0;

    this._turretCmd = {
      localYawDeg: cmdYaw,
      localPitchDeg: cmdPitch,
      fire: cmdFire,
      lockedTargetId: lockedId,
      etaMs,
      leadDist,
    };

    this.ship.turret.lockedTargetId = lockedId;
    this.ship.turret.etaMs = etaMs;
    this.ship.turret.leadDist = leadDist;

    if (instant) {
      this.ship.turret.localYawDeg = cmdYaw;
      this.ship.turret.localPitchDeg = cmdPitch;
      this.ship.turret.worldYawDeg = Number(sol.worldYawDeg) || 0;
      this.ship.turret.worldPitchDeg = Number(sol.worldPitchDeg) || 15;
      this.ship.turret.firing = cmdFire;
      this._servoVel = { yaw: 0, pitch: 0 };
    }
  }

  _stepTurretServos(dt) {
    // Motor 1: Yatay (Yaw) servo motoru — 270° mekanik stoperli (-135°..+135°), köprüüstünden geçmez!
    const yawStep = stepServoAxis(
      this.ship.turret.localYawDeg,
      this._turretCmd.localYawDeg,
      this._servoVel.yaw,
      YAW_SERVO_MAX_SPEED,
      YAW_SERVO_ACCEL,
      dt,
      false
    );
    this.ship.turret.localYawDeg = clamp(yawStep.pos, -PHYSICS.MAX_YAW_DEG, PHYSICS.MAX_YAW_DEG);
    this._servoVel.yaw = yawStep.vel;

    // Motor 2: Dikey (Pitch) servo motoru
    const pitchStep = stepServoAxis(
      this.ship.turret.localPitchDeg,
      this._turretCmd.localPitchDeg,
      this._servoVel.pitch,
      PITCH_SERVO_MAX_SPEED,
      PITCH_SERVO_ACCEL,
      dt,
      false
    );
    this.ship.turret.localPitchDeg = clamp(
      pitchStep.pos,
      PHYSICS.MIN_PITCH_DEG,
      PHYSICS.MAX_PITCH_DEG
    );
    this._servoVel.pitch = pitchStep.vel;

    // Gerçek namlu açısının dünya eksenindeki karşılığı
    const localDir = anglesToDir(this.ship.turret.localYawDeg, this.ship.turret.localPitchDeg);
    const worldDir = shipLocalToWorld(localDir, this.ship.rollDeg, this.ship.pitchDeg);
    const worldAng = dirToAngles(worldDir.x, worldDir.y, worldDir.z);
    this.ship.turret.worldYawDeg = worldAng.yawDeg;
    this.ship.turret.worldPitchDeg = worldAng.pitchDeg;

    // Namlu ancak iki servo motor da hedef açının üstüne oturduğunda ateşler
    const yawErr = Math.abs(this._turretCmd.localYawDeg - this.ship.turret.localYawDeg);
    const pitchErr = Math.abs(this._turretCmd.localPitchDeg - this.ship.turret.localPitchDeg);
    const onTarget = yawErr <= FIRE_ALIGN_YAW_TOL_DEG && pitchErr <= FIRE_ALIGN_PITCH_TOL_DEG;
    this.ship.turret.firing = Boolean(this._turretCmd.fire && onTarget);
  }

  _updateShipAttitude() {
    if (this._lockedAttitude) {
      this.ship.rollDeg = this._lockedAttitude.rollDeg;
      this.ship.pitchDeg = this._lockedAttitude.pitchDeg;
      return;
    }
    const t = this.simTime;
    const s = this.environment.seaState;
    // Çoklu sinüs dalgası: seaState=1.0 iken roll <= ±15°, pitch <= ±7°
    const roll =
      s * (9.5 * Math.sin(t * 0.95) + 3.8 * Math.sin(t * 1.73 + 0.7) + 1.7 * Math.cos(t * 0.41));
    const pitch =
      s * (4.4 * Math.cos(t * 0.72 + 0.3) + 1.8 * Math.sin(t * 1.41) + 0.8 * Math.sin(t * 0.33));

    this.ship.rollDeg = clamp(roll, -15, 15);
    this.ship.pitchDeg = clamp(pitch, -7, 7);
  }

  _pushEvent(kind, pos, targetId) {
    this.events.push({
      id: this._nextEventId++,
      kind,
      x: round1(pos.x),
      y: round1(pos.y),
      z: round1(pos.z),
      targetId,
      simTime: round2(this.simTime),
    });
    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS);
    }
  }

  fireSingleProjectile({ barrelSide = 0, spreadDeg = 0 } = {}) {
    const roll = this.ship.rollDeg;
    const pitch = this.ship.pitchDeg;

    const jitterYaw = spreadDeg > 0 ? randRange(-spreadDeg, spreadDeg) : 0;
    const jitterPitch = spreadDeg > 0 ? randRange(-spreadDeg, spreadDeg) : 0;
    const yawDeg = this.ship.turret.localYawDeg + jitterYaw;
    const pitchDeg = this.ship.turret.localPitchDeg + jitterPitch;

    // İki namlunun gerçek sol (-1) / sağ (+1) uç pozisyonu (gemi lokal ekseninde)
    const forwardLocal = anglesToDir(this.ship.turret.localYawDeg, this.ship.turret.localPitchDeg);
    const yawRad = (this.ship.turret.localYawDeg * Math.PI) / 180;
    const rightLocal = { x: Math.cos(yawRad), y: 0, z: Math.sin(yawRad) };
    const muzzleLocal = {
      x:
        PHYSICS.TURRET_OFFSET.x +
        (barrelSide !== 0 ? forwardLocal.x * BARREL_TIP_LEN_M + rightLocal.x * (barrelSide * BARREL_HALF_SEP_M) : 0),
      y:
        PHYSICS.TURRET_OFFSET.y +
        (barrelSide !== 0 ? forwardLocal.y * BARREL_TIP_LEN_M : 0),
      z:
        PHYSICS.TURRET_OFFSET.z +
        (barrelSide !== 0 ? forwardLocal.z * BARREL_TIP_LEN_M + rightLocal.z * (barrelSide * BARREL_HALF_SEP_M) : 0),
    };

    const origin = shipLocalToWorld(muzzleLocal, roll, pitch);
    const localDir = anglesToDir(yawDeg, pitchDeg);
    const worldDir = shipLocalToWorld(localDir, roll, pitch);

    const proj = {
      id: this._nextProjectileId++,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: worldDir.x * PHYSICS.MUZZLE_SPEED,
      vy: worldDir.y * PHYSICS.MUZZLE_SPEED,
      vz: worldDir.z * PHYSICS.MUZZLE_SPEED,
      age: 0,
    };

    this.projectiles.push(proj);
    this.stats.shotsFired += 1;
    return proj;
  }

  fireTwinSalvo() {
    return [
      this.fireSingleProjectile({ barrelSide: -1, spreadDeg: CIWS_SPREAD_DEG }),
      this.fireSingleProjectile({ barrelSide: 1, spreadDeg: CIWS_SPREAD_DEG }),
    ];
  }

  step(dt = 1 / 30) {
    if (this.environment.paused) return;

    this.simTime += dt;
    this._updateShipAttitude();
    this._stepTurretServos(dt);

    // 1) Eski olayları temizle
    const cutoff = this.simTime - EVENT_TTL_S;
    while (this.events.length > 0 && this.events[0].simTime < cutoff) {
      this.events.shift();
    }

    // 2) Hedefleri hareket ettir (çarpışma için eski konumları sakla)
    const prevTargetPos = new Map();
    const survivors = [];

    for (const t of this.targets) {
      prevTargetPos.set(t.id, { x: t.x, y: t.y, z: t.z });
      this._updateTargetManeuver(t, dt);

      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.z += t.vz * dt;

      // Düşmanların suya çakılmasını engelle (gemiye yaklaşırken minimum irtifa)
      if (t.iffStatus === 'HOSTILE' && t.y < MIN_HOSTILE_ALT_M) {
        t.y = MIN_HOSTILE_ALT_M;
        if (t.vy < 0) t.vy = 0;
      }

      t.distance = Math.hypot(t.x, t.y, t.z);

      // Düşman gemiye 35 m'den fazla yaklaştıysa -> ESCAPE
      if (t.iffStatus === 'HOSTILE' && t.distance <= ESCAPE_RADIUS_M) {
        this.stats.hostilesEscaped += 1;
        this._pushEvent('ESCAPE', t, t.id);
        continue;
      }

      // Radar dışına uzaklaşan dost/düşman izlerini temizle
      const radialVel = (t.x * t.vx + t.y * t.vy + t.z * t.vz) / (t.distance || 1);
      if (t.distance > PHYSICS.RADAR_RANGE + 180 && radialVel > 0) {
        continue;
      }

      survivors.push(t);
    }
    this.targets = survivors;

    // 3) Otomatik ateş (çift namlulu yüksek tempolu CIWS — sol + sağ namlu birlikte!)
    this._fireCooldown = Math.max(0, this._fireCooldown - dt);
    if (this.ship.turret.firing && this._fireCooldown <= 0) {
      this.fireTwinSalvo();
      this._fireCooldown = FIRE_INTERVAL_S;
    }

    // 4) Mermileri kapalı-form sabit ivme adımıyla ilerlet + yakınlık tapalı çarpışma
    const ax = this.environment.windX * PHYSICS.WIND_ACCEL_K;
    const ay = -PHYSICS.GRAVITY;
    const az = this.environment.windZ * PHYSICS.WIND_ACCEL_K;
    const halfDt2 = 0.5 * dt * dt;

    const activeProjectiles = [];

    for (const p of this.projectiles) {
      const prevP = { x: p.x, y: p.y, z: p.z };

      p.x += p.vx * dt + ax * halfDt2;
      p.y += p.vy * dt + ay * halfDt2;
      p.z += p.vz * dt + az * halfDt2;
      p.vx += ax * dt;
      p.vy += ay * dt;
      p.vz += az * dt;
      p.age += dt;

      // Gerçek 3D Gövde + Kanat OBB çarpışma kontrolü (küre değil!)
      let hitTarget = null;
      let hitInfo = null;
      let bestS = Infinity;

      for (const t of this.targets) {
        if (t.hp <= 0) continue;
        const prevT = prevTargetPos.get(t.id) || t;
        const hit = checkAircraftHitbox(prevP, p, prevT, t, t);
        if (hit && hit.s < bestS) {
          bestS = hit.s;
          hitTarget = t;
          hitInfo = hit;
        }
      }

      if (hitTarget) {
        this.stats.hits += 1;
        if (hitTarget.iffStatus === 'FRIEND') {
          this.stats.friendlyFire += 1;
        }
        hitTarget.hp = Math.max(0, hitTarget.hp - DAMAGE_PER_HIT);
        if (hitTarget.hp <= 0) {
          if (hitTarget.iffStatus === 'HOSTILE') {
            this.stats.kills += 1;
          }
          this._pushEvent('KILL', hitInfo.hitPos, hitTarget.id);
        } else {
          this._pushEvent('HIT', hitInfo.hitPos, hitTarget.id);
        }
        continue; // Mermi infilak etti
      }

      // Deniz yüzeyine çarpma veya menzil/süre aşımı
      const pDist = Math.hypot(p.x, p.y, p.z);
      if (p.y <= 0 || p.age > PROJECTILE_MAX_AGE_S || pDist > PHYSICS.RADAR_RANGE + 300) {
        continue;
      }

      activeProjectiles.push(p);
    }

    this.projectiles = activeProjectiles;
    this.targets = this.targets.filter((t) => t.hp > 0);

    // 5) Otomatik senaryo akışı: düşman kalmadıysa kısa beklemeden sonra yeni dalga
    if (this.autoWave) {
      const hostileCount = this.targets.filter((t) => t.iffStatus === 'HOSTILE').length;
      if (hostileCount === 0) {
        this._emptyHostileTimer += dt;
        if (this._emptyHostileTimer >= AUTO_WAVE_DELAY_S) {
          const pattern = ['mixed', 'hostile', 'mixed', 'swarm'];
          const nextKind = pattern[this._autoWaveIndex % pattern.length];
          this._autoWaveIndex += 1;
          this.spawnWave(nextKind);
        }
      } else {
        this._emptyHostileTimer = 0;
      }
    }
  }

  getState(arduinoStatus = null) {
    const ard = arduinoStatus || {
      mode: 'virtual',
      connected: true,
      port: null,
      latencyMs: 0.4,
      lastSeq: 0,
    };

    return {
      type: 'state',
      simTime: round2(this.simTime),
      arduino: {
        mode: ard.mode,
        connected: Boolean(ard.connected),
        port: ard.port ?? null,
        latencyMs: round2(ard.latencyMs),
        lastSeq: ard.lastSeq | 0,
        flags: { ...this.flags },
      },
      environment: {
        windX: round1(this.environment.windX),
        windZ: round1(this.environment.windZ),
        seaState: round2(this.environment.seaState),
        paused: Boolean(this.environment.paused),
      },
      ship: {
        rollDeg: round2(this.ship.rollDeg),
        pitchDeg: round2(this.ship.pitchDeg),
        turretOffset: PHYSICS.TURRET_OFFSET,
        turret: {
          worldYawDeg: round2(this.ship.turret.worldYawDeg),
          worldPitchDeg: round2(this.ship.turret.worldPitchDeg),
          localYawDeg: round2(this.ship.turret.localYawDeg),
          localPitchDeg: round2(this.ship.turret.localPitchDeg),
          firing: Boolean(this.ship.turret.firing),
          lockedTargetId: this.ship.turret.lockedTargetId,
          etaMs: this.ship.turret.etaMs,
          leadDist: round1(this.ship.turret.leadDist),
        },
      },
      targets: this.targets.map((t) => ({
        id: t.id,
        callsign: t.callsign,
        x: round1(t.x),
        y: round1(t.y),
        z: round1(t.z),
        vx: round1(t.vx),
        vy: round1(t.vy),
        vz: round1(t.vz),
        iffCode: t.iffCode,
        iffStatus: t.iffStatus,
        distance: round1(t.distance),
        hp: t.hp,
      })),
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        x: round1(p.x),
        y: round1(p.y),
        z: round1(p.z),
        vx: round1(p.vx),
        vy: round1(p.vy),
        vz: round1(p.vz),
      })),
      events: this.events.slice(),
      stats: { ...this.stats },
    };
  }
}
