// Sanal Arduino Uno — Balistik & IFF Atış Kontrol İşlemcisi
// docs/PROTOCOL.md Bölüm 2 ve 3 ile birebir aynı satır protokolünü uygular.

import {
  FLAG_BITS,
  IFF_STATUS,
  PHYSICS,
  dirToAngles,
  isFriendlyIff,
  shipLocalToWorld,
  unpackFlags,
  worldToShipLocal,
} from '../../shared/protocol.mjs';

const SOLVER_ITERATIONS = 6;
const NEUTRAL_PITCH_DEG = 15.0;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function wrapYawDeg(deg) {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

/**
 * Tek bir düşman hedefi için iteratif balistik çözüm (6 iterasyon).
 * Kapalı-form mermi hareketiyle birebir eşleşir:
 *   x(t) = x0 + vx0*t + 0.5*(windX*WIND_ACCEL_K)*t^2
 *   y(t) = y0 + vy0*t - 0.5*GRAVITY*t^2
 *   z(t) = z0 + vz0*t + 0.5*(windZ*WIND_ACCEL_K)*t^2
 */
export function solveBallistics(target, env) {
  const flags = unpackFlags(env.flagsMask);
  const rollDeg = Number(env.rollDeg) || 0;
  const pitchDeg = Number(env.pitchDeg) || 0;
  const windX = Number(env.windX) || 0;
  const windZ = Number(env.windZ) || 0;

  // Taretin dünya koordinatlarındaki başlangıç noktası
  const turretPos = flags.shipStab
    ? shipLocalToWorld(PHYSICS.TURRET_OFFSET, rollDeg, pitchDeg)
    : PHYSICS.TURRET_OFFSET;

  const rx = target.x - turretPos.x;
  const ry = target.y - turretPos.y;
  const rz = target.z - turretPos.z;
  const rawDist = Math.hypot(rx, ry, rz);

  // Çevresel ivmeler (bayraklara göre)
  const axWind = flags.windComp ? windX * PHYSICS.WIND_ACCEL_K : 0;
  const azWind = flags.windComp ? windZ * PHYSICS.WIND_ACCEL_K : 0;
  const gravComp = flags.leadComp ? PHYSICS.GRAVITY : 0;
  const leadScale = flags.leadComp ? 1 : 0;

  // İteratif uçuş süresi (t) ve önleme noktası hesabı
  let t = rawDist / PHYSICS.MUZZLE_SPEED;
  let aimDx = rx;
  let aimDy = ry;
  let aimDz = rz;

  for (let i = 0; i < SOLVER_ITERATIONS; i += 1) {
    const t2Half = 0.5 * t * t;
    aimDx = rx + target.vx * t * leadScale - axWind * t2Half;
    aimDy = ry + target.vy * t * leadScale + gravComp * t2Half;
    aimDz = rz + target.vz * t * leadScale - azWind * t2Half;

    const aimDist = Math.hypot(aimDx, aimDy, aimDz);
    if (aimDist > 1e-3) {
      t = aimDist / PHYSICS.MUZZLE_SPEED;
    }
  }

  const aimDist = Math.hypot(aimDx, aimDy, aimDz) || 1;
  const worldAngles = dirToAngles(aimDx, aimDy, aimDz);
  const worldYawDeg = wrapYawDeg(worldAngles.yawDeg);
  const worldPitchDeg = worldAngles.pitchDeg;

  // Dünya birim nişan vektörünü gemi lokal eksenine çevir (stabilizasyon açıksa)
  let rawLocalYawDeg = worldYawDeg;
  let rawLocalPitchDeg = worldPitchDeg;

  if (flags.shipStab) {
    const uWorld = { x: aimDx / aimDist, y: aimDy / aimDist, z: aimDz / aimDist };
    const uLocal = worldToShipLocal(uWorld, rollDeg, pitchDeg);
    const localAngles = dirToAngles(uLocal.x, uLocal.y, uLocal.z);
    rawLocalYawDeg = wrapYawDeg(localAngles.yawDeg);
    rawLocalPitchDeg = localAngles.pitchDeg;
  }

  const inYawLimits =
    rawLocalYawDeg >= -PHYSICS.MAX_YAW_DEG && rawLocalYawDeg <= PHYSICS.MAX_YAW_DEG;
  const inPitchLimits =
    rawLocalPitchDeg >= PHYSICS.MIN_PITCH_DEG && rawLocalPitchDeg <= PHYSICS.MAX_PITCH_DEG;
  const localYawDeg = clamp(rawLocalYawDeg, -PHYSICS.MAX_YAW_DEG, PHYSICS.MAX_YAW_DEG);
  const localPitchDeg = clamp(rawLocalPitchDeg, PHYSICS.MIN_PITCH_DEG, PHYSICS.MAX_PITCH_DEG);

  // Önleme mesafesi: nişan noktası ile hedefin şimdiki konumu arası fark
  const leadDist = Math.hypot(aimDx - rx, aimDy - ry, aimDz - rz);
  const etaMs = Math.max(0, Math.round(t * 1000));
  const fire = Boolean(
    flags.autoFire && rawDist <= PHYSICS.ENGAGE_RANGE && inYawLimits && inPitchLimits
  );

  return {
    distance: rawDist,
    worldYawDeg,
    worldPitchDeg,
    localYawDeg,
    localPitchDeg,
    fire,
    etaMs,
    leadDist,
  };
}

/**
 * Düşman hedefler arasından en acil tehdidi seçer.
 * - Dost (IFF geçerli) hedefler KESİNLİKLE elenir.
 * - RADAR_RANGE dışındaki hedefler elenir.
 * - ENGAGE_RANGE içindekiler dışındakilere göre önceliklidir.
 * - En düşük varış süresi (TTI = dist / yaklaşmaHızı) en yüksek tehdittir.
 */
export function selectPriorityTarget(targets, env) {
  const flags = unpackFlags(env.flagsMask);
  const turretPos = flags.shipStab
    ? shipLocalToWorld(PHYSICS.TURRET_OFFSET, env.rollDeg, env.pitchDeg)
    : PHYSICS.TURRET_OFFSET;

  let best = null;
  let bestScore = Infinity;

  for (const target of targets) {
    if (isFriendlyIff(target.iffCode)) continue;

    const dx = target.x - turretPos.x;
    const dy = target.y - turretPos.y;
    const dz = target.z - turretPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > PHYSICS.RADAR_RANGE) continue;

    // Gemiye doğru radyal yaklaşma hızı (+ ise yaklaşıyor)
    const shipDist = Math.hypot(target.x, target.y, target.z) || 1;
    const closingSpeed = -(
      target.x * target.vx +
      target.y * target.vy +
      target.z * target.vz
    ) / shipDist;

    // Yaklaşan hedefler için TTI (saniye); uzaklaşan/teğet geçenlere ceza puanı
    let threatScore;
    if (closingSpeed > 1.0) {
      threatScore = dist / closingSpeed;
    } else {
      threatScore = 40.0 + dist / 15.0;
    }

    // Ateş menzili içindeki hedefler daima radar-dışı-ateş hedeflerinin önünde
    if (dist > PHYSICS.ENGAGE_RANGE) {
      threatScore += 1000.0;
    }

    // Arka 90° köprüüstü ölü bölgesindeki (|yaw| > 135°) hedeflere öncelik cezası
    const roughYaw = (Math.atan2(dx, -dz) * 180) / Math.PI;
    if (Math.abs(roughYaw) > PHYSICS.MAX_YAW_DEG) {
      threatScore += 500.0;
    }

    if (threatScore < bestScore) {
      bestScore = threatScore;
      best = target;
    }
  }

  return best;
}

export class VirtualArduino {
  constructor() {
    this.env = {
      rollDeg: 0,
      pitchDeg: 0,
      windX: 0,
      windZ: 0,
      flagsMask: FLAG_BITS.ALL,
    };
    this.targets = [];
    this.lastWorldYawDeg = 0;
    this.lastWorldPitchDeg = NEUTRAL_PITCH_DEG;
  }

  reset() {
    this.env = {
      rollDeg: 0,
      pitchDeg: 0,
      windX: 0,
      windZ: 0,
      flagsMask: FLAG_BITS.ALL,
    };
    this.targets = [];
    this.lastWorldYawDeg = 0;
    this.lastWorldPitchDeg = NEUTRAL_PITCH_DEG;
  }

  /**
   * Tek bir seri protokol satırını işler.
   * Cevap üreten komutlar ('P', 'Q,...') için cevap satırını (string), diğerleri için null döndürür.
   */
  handleLine(rawLine) {
    const line = String(rawLine || '').trim();
    if (!line) return null;

    if (line === 'P') {
      return 'PONG,NAVAL_ADS_UNO,1.0';
    }

    const parts = line.split(',');
    const cmd = parts[0];

    if (cmd === 'E' && parts.length >= 6) {
      const rollDeg = Number(parts[1]);
      const pitchDeg = Number(parts[2]);
      const windX = Number(parts[3]);
      const windZ = Number(parts[4]);
      const flagsMask = Number(parts[5]) | 0;
      if (![rollDeg, pitchDeg, windX, windZ].some(Number.isNaN)) {
        this.env = { rollDeg, pitchDeg, windX, windZ, flagsMask };
        // Yeni frame başladı: önceki frame izlerini temizle
        this.targets = [];
      }
      return null;
    }

    if (cmd === 'T' && parts.length >= 9) {
      if (this.targets.length >= PHYSICS.MAX_TARGETS) return null;
      const id = Number(parts[1]) | 0;
      const x = Number(parts[2]);
      const y = Number(parts[3]);
      const z = Number(parts[4]);
      const vx = Number(parts[5]);
      const vy = Number(parts[6]);
      const vz = Number(parts[7]);
      const iffCode = Number(parts[8]) | 0;
      if (![x, y, z, vx, vy, vz].some(Number.isNaN)) {
        this.targets.push({ id, x, y, z, vx, vy, vz, iffCode });
      }
      return null;
    }

    if (cmd === 'Q' && parts.length >= 2) {
      const seq = Number(parts[1]) | 0;
      const response = this._solveAndFormat(seq);
      // Bir sonraki sorgu için tamponu temizle
      this.targets = [];
      return response;
    }

    return null;
  }

  _solveAndFormat(seq) {
    const chosen = selectPriorityTarget(this.targets, this.env);

    if (!chosen) {
      const flags = unpackFlags(this.env.flagsMask);
      const wy = this.lastWorldYawDeg;
      const wp = NEUTRAL_PITCH_DEG;
      let ly = wy;
      let lp = wp;
      if (flags.shipStab) {
        const wyRad = (wy * Math.PI) / 180;
        const wpRad = (wp * Math.PI) / 180;
        const uWorld = {
          x: Math.sin(wyRad) * Math.cos(wpRad),
          y: Math.sin(wpRad),
          z: -Math.cos(wyRad) * Math.cos(wpRad),
        };
        const uLocal = worldToShipLocal(uWorld, this.env.rollDeg, this.env.pitchDeg);
        const ang = dirToAngles(uLocal.x, uLocal.y, uLocal.z);
        ly = clamp(wrapYawDeg(ang.yawDeg), -PHYSICS.MAX_YAW_DEG, PHYSICS.MAX_YAW_DEG);
        lp = clamp(ang.pitchDeg, PHYSICS.MIN_PITCH_DEG, PHYSICS.MAX_PITCH_DEG);
      }
      return [
        'R',
        seq,
        -1,
        IFF_STATUS.NONE,
        wy.toFixed(2),
        wp.toFixed(2),
        ly.toFixed(2),
        lp.toFixed(2),
        0,
        0,
        '0.0',
      ].join(',');
    }

    const sol = solveBallistics(chosen, this.env);
    this.lastWorldYawDeg = sol.worldYawDeg;
    this.lastWorldPitchDeg = sol.worldPitchDeg;

    return [
      'R',
      seq,
      chosen.id,
      IFF_STATUS.HOSTILE,
      sol.worldYawDeg.toFixed(2),
      sol.worldPitchDeg.toFixed(2),
      sol.localYawDeg.toFixed(2),
      sol.localPitchDeg.toFixed(2),
      sol.fire ? 1 : 0,
      sol.etaMs,
      sol.leadDist.toFixed(1),
    ].join(',');
  }
}
