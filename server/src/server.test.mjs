// Naval Air Defense Server — Kapsamlı Fizik, Balistik, IFF, Seri Köprü ve WS Testleri
// Sorumlu: Emirhan (docs/roles/emirhan.md)

import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import {
  FRIENDLY_SAMPLE_CODES,
  IFF_STATUS,
  PHYSICS,
  encodeEnvLine,
  encodeQueryLine,
  encodeTargetLine,
  packFlags,
  parseArduinoResponse,
} from '../../shared/protocol.mjs';
import { createAdsServer } from './index.mjs';
import { SerialBridge } from './serialBridge.mjs';
import { Simulation } from './simulation.mjs';
import { VirtualArduino } from './virtualArduino.mjs';

/**
 * Tek mermiyi Virtual Arduino'nun döndürdüğü localYaw/localPitch ile ateşleyip
 * hedefin ve merminin tam yörüngesi boyunca minimum yaklaşma mesafesini (missDist) ölçer.
 */
function measureSingleShotMiss({ rollDeg, pitchDeg, windX, windZ, flags, targetSpec }) {
  const va = new VirtualArduino();
  const sim = new Simulation({ autoWave: false, spawnInitial: false });

  sim.setEnvironment({ windX, windZ, seaState: 0 });
  sim.setFixedShipAttitude(rollDeg, pitchDeg);
  sim.setFlags(flags);

  const target = sim.addTarget(targetSpec);
  const envInput = sim.getArduinoEnvInput();

  va.handleLine(encodeEnvLine(envInput));
  va.handleLine(encodeTargetLine(target));
  const rawRx = va.handleLine(encodeQueryLine(1));
  const sol = parseArduinoResponse(rawRx);
  assert.ok(sol, 'Arduino R,... cevabı parse edilebilmeli');
  assert.equal(sol.targetId, target.id, 'Düşman hedefe kilitlenmeli');

  sim.applyArduinoSolution(sol, { instant: true });
  const proj = sim.fireSingleProjectile();

  // Mermiyi dt = 1/60 s adımlarla hedefle beraber uçur; hem segment bazlı gerçek
  // en yakın yaklaşma mesafesini hem de yakınlık tapalı çarpışmayı (hitDetected) ölç.
  let minDist = Infinity;
  let hitDetected = false;
  const dt = 1 / 60;

  // Gerçek balistik sapmayı (yakınlık tapası patlatmadan) ayrı izlemek için gölge konumlar
  let gx = proj.x;
  let gy = proj.y;
  let gz = proj.z;
  let gvx = proj.vx;
  let gvy = proj.vy;
  let gvz = proj.vz;
  let tx = target.x;
  let ty = target.y;
  let tz = target.z;
  const ax = windX * PHYSICS.WIND_ACCEL_K;
  const ay = -PHYSICS.GRAVITY;
  const az = windZ * PHYSICS.WIND_ACCEL_K;

  for (let i = 0; i < 240; i += 1) {
    const prevHits = sim.stats.hits;

    // Gölge mermi + hedef arası anlık mesafe (tam yörünge sapması)
    const dNow = Math.hypot(gx - tx, gy - ty, gz - tz);
    if (dNow < minDist) minDist = dNow;

    const p0x = gx;
    const p0y = gy;
    const p0z = gz;
    const t0x = tx;
    const t0y = ty;
    const t0z = tz;

    gx += gvx * dt + 0.5 * ax * dt * dt;
    gy += gvy * dt + 0.5 * ay * dt * dt;
    gz += gvz * dt + 0.5 * az * dt * dt;
    gvx += ax * dt;
    gvy += ay * dt;
    gvz += az * dt;

    tx += target.vx * dt;
    ty += target.vy * dt;
    tz += target.vz * dt;

    // Adım içindeki sürekli en kısa mesafe (segmentClosestApproach)
    const rx = p0x - t0x;
    const ry = p0y - t0y;
    const rz = p0z - t0z;
    const drx = gx - tx - rx;
    const dry = gy - ty - ry;
    const drz = gz - tz - rz;
    const lenSq = drx * drx + dry * dry + drz * drz;
    const s = lenSq > 1e-9 ? Math.max(0, Math.min(1, -(rx * drx + ry * dry + rz * drz) / lenSq)) : 0;
    const dSeg = Math.hypot(rx + s * drx, ry + s * dry, rz + s * drz);
    if (dSeg < minDist) minDist = dSeg;

    // Mermi ateşleme tekrarını engellemek için firing=false
    sim.ship.turret.firing = false;
    sim.step(dt);

    if (sim.stats.hits > prevHits) {
      hitDetected = true;
    }
    if (gy <= 0) break;
  }

  return { sol, minDist, hitDetected, hits: sim.stats.hits };
}

async function runTests() {
  // =========================================================================
  // TEST 1: Protokol El Sıkışma (P -> PONG) ve Satır Uzunluğu (<= 58 byte)
  // =========================================================================
  {
    const va = new VirtualArduino();
    assert.equal(va.handleLine('P'), 'PONG,NAVAL_ADS_UNO,1.0');
    const envLine = encodeEnvLine({
      rollDeg: 10.0,
      pitchDeg: -5.0,
      windX: 25.0,
      windZ: -15.0,
      flagsMask: 15,
    });
    const tgtLine = encodeTargetLine({
      id: 7,
      x: 320.5,
      y: 160.2,
      z: -480.8,
      vx: -42.5,
      vy: -3.2,
      vz: 48.1,
      iffCode: 0,
    });
    assert.ok(envLine.length <= 58, `Env satırı <= 58 byte olmalı: ${envLine.length}`);
    assert.ok(tgtLine.length <= 58, `Target satırı <= 58 byte olmalı: ${tgtLine.length}`);
    console.log('[PASS] Test 1: El sıkışma (P/PONG) ve Arduino Uno 58-byte satır sınırı');
  }

  // =========================================================================
  // TEST 2: Dost Ateşi Engeli (IFF)
  // =========================================================================
  {
    const va = new VirtualArduino();
    const envLine = encodeEnvLine({
      rollDeg: 4.0,
      pitchDeg: -2.0,
      windX: 10.0,
      windZ: -5.0,
      flagsMask: packFlags({ autoFire: true, windComp: true, shipStab: true, leadComp: true }),
    });
    va.handleLine(envLine);

    FRIENDLY_SAMPLE_CODES.slice(0, 4).forEach((code, idx) => {
      va.handleLine(
        encodeTargetLine({
          id: idx + 1,
          x: 150 + idx * 40,
          y: 130,
          z: -300,
          vx: -25,
          vy: 0,
          vz: 30,
          iffCode: code,
        })
      );
    });

    const resp = parseArduinoResponse(va.handleLine(encodeQueryLine(42)));
    assert.ok(resp, 'Dost senaryosunda geçerli R satırı dönmeli');
    assert.equal(resp.seq, 42);
    assert.equal(resp.targetId, -1, 'Sadece dost uçaklar varken targetId === -1 olmalı');
    assert.equal(resp.iffStatus, IFF_STATUS.NONE);
    assert.equal(resp.fire, false, 'Sadece dost uçaklar varken fire === false olmalı');
    console.log('[PASS] Test 2: Dost ateşi engeli (IFF) — dostlara kilitlenme/ateş yok');
  }

  // =========================================================================
  // TEST 3: Rüzgar + Hareketli Hedef + Gemi Yatışı Balistik İsabet Testi
  //   roll=10°, pitch=-5°, windX=25 m/s, windZ=-15 m/s
  // =========================================================================
  const ballisticScenario = {
    rollDeg: 10.0,
    pitchDeg: -5.0,
    windX: 25.0,
    windZ: -15.0,
    targetSpec: {
      id: 10,
      x: 80,
      y: 180,
      z: -660,
      vx: -48,
      vy: -4,
      vz: 36,
      iffCode: 0,
      hp: 100,
    },
  };

  const fullComp = measureSingleShotMiss({
    ...ballisticScenario,
    flags: { autoFire: true, windComp: true, shipStab: true, leadComp: true },
  });

  assert.equal(fullComp.sol.fire, true, 'Tam telafi aktifken düşmana ateş izni verilmeli');
  assert.equal(
    fullComp.hitDetected,
    true,
    `Tam telafi aktifken mermi HIT_RADIUS (${PHYSICS.HIT_RADIUS} m) içine girmeliydi (minDist=${fullComp.minDist.toFixed(2)} m)`
  );
  assert.ok(
    fullComp.minDist <= PHYSICS.HIT_RADIUS,
    `İsabet mesafesi ${PHYSICS.HIT_RADIUS} m altında olmalı: ${fullComp.minDist.toFixed(2)} m`
  );
  console.log(
    `[PASS] Test 3: Rüzgar + hareketli hedef + yatış (roll=10°, pitch=-5°) balistik isabet (minDist=${fullComp.minDist.toFixed(2)} m)`
  );

  // =========================================================================
  // TEST 4: Rüzgar / Stabilizasyon / Önleme Kapatma Karşılaştırması
  // =========================================================================
  {
    const noWind = measureSingleShotMiss({
      ...ballisticScenario,
      flags: { autoFire: true, windComp: false, shipStab: true, leadComp: true },
    });
    const noStab = measureSingleShotMiss({
      ...ballisticScenario,
      flags: { autoFire: true, windComp: true, shipStab: false, leadComp: true },
    });
    const noLead = measureSingleShotMiss({
      ...ballisticScenario,
      flags: { autoFire: true, windComp: true, shipStab: true, leadComp: false },
    });

    assert.ok(
      noWind.minDist > PHYSICS.HIT_RADIUS && noWind.minDist > fullComp.minDist + 10,
      `windComp=false iken sapma bariz artmalı (full=${fullComp.minDist.toFixed(2)} m, noWind=${noWind.minDist.toFixed(2)} m)`
    );
    assert.ok(
      noStab.minDist > PHYSICS.HIT_RADIUS && noStab.minDist > fullComp.minDist + 20,
      `shipStab=false iken sapma bariz artmalı (full=${fullComp.minDist.toFixed(2)} m, noStab=${noStab.minDist.toFixed(2)} m)`
    );
    assert.ok(
      noLead.minDist > PHYSICS.HIT_RADIUS && noLead.minDist > fullComp.minDist + 30,
      `leadComp=false iken sapma bariz artmalı (full=${fullComp.minDist.toFixed(2)} m, noLead=${noLead.minDist.toFixed(2)} m)`
    );

    console.log(
      `[PASS] Test 4: Telafi karşılaştırması — Full=${fullComp.minDist.toFixed(1)}m | NoWind=${noWind.minDist.toFixed(1)}m | NoStab=${noStab.minDist.toFixed(1)}m | NoLead=${noLead.minDist.toFixed(1)}m`
    );
  }

  // =========================================================================
  // TEST 5: Tehdit Önceliği (Daha yakın / hızlı yaklaşan düşman seçilmeli)
  // =========================================================================
  {
    const va = new VirtualArduino();
    va.handleLine(
      encodeEnvLine({ rollDeg: 0, pitchDeg: 0, windX: 0, windZ: 0, flagsMask: 15 })
    );
    // Dost uçak (çok yakın olsa bile seçilmemeli!)
    va.handleLine(
      encodeTargetLine({
        id: 1,
        x: 0,
        y: 100,
        z: -180,
        vx: 0,
        vy: 0,
        vz: 70,
        iffCode: FRIENDLY_SAMPLE_CODES[0],
      })
    );
    // Yavaş ve uzak düşman (TTI = 600 / 35 ≈ 17.1 s)
    va.handleLine(
      encodeTargetLine({
        id: 2,
        x: 0,
        y: 120,
        z: -600,
        vx: 0,
        vy: 0,
        vz: 35,
        iffCode: 0,
      })
    );
    // Hızlı yaklaşan düşman (TTI = 480 / 80 = 6.0 s) -> SEÇİLMELİ
    va.handleLine(
      encodeTargetLine({
        id: 3,
        x: 100,
        y: 110,
        z: -470,
        vx: -16,
        vy: 0,
        vz: 78,
        iffCode: 9999, // sahte kod -> HOSTILE
      })
    );
    // Uzaklaşan düşman (yakın ama tehdit değil)
    va.handleLine(
      encodeTargetLine({
        id: 4,
        x: -200,
        y: 140,
        z: -250,
        vx: -40,
        vy: 0,
        vz: -40,
        iffCode: 0,
      })
    );

    const resp = parseArduinoResponse(va.handleLine(encodeQueryLine(77)));
    assert.equal(resp.targetId, 3, 'En hızlı yaklaşan düşman (id=3) seçilmeli');
    assert.equal(resp.iffStatus, IFF_STATUS.HOSTILE);
    assert.equal(resp.fire, true);
    console.log('[PASS] Test 5: Tehdit önceliği — en acil yaklaşan düşman (id=3) seçildi');
  }

  // =========================================================================
  // TEST 6: SerialBridge Sanal Mod, TX/RX Logları ve MAX_TARGETS (6) Sınırı
  // =========================================================================
  {
    const logs = [];
    const bridge = new SerialBridge({
      onSerialLog: (entry) => logs.push(entry),
    });

    // 4 dost + 4 düşman = 8 hedef; en fazla 6 T satırı gönderilmeli ve 4 düşmanın tamamı dahil olmalı
    const targets = [];
    for (let i = 0; i < 4; i += 1) {
      targets.push({
        id: 10 + i,
        x: 100 + i * 20,
        y: 150,
        z: -200,
        vx: 10,
        vy: 0,
        vz: 10,
        iffCode: FRIENDLY_SAMPLE_CODES[i],
      });
    }
    for (let i = 0; i < 4; i += 1) {
      targets.push({
        id: 20 + i,
        x: 0,
        y: 120,
        z: -(450 + i * 40),
        vx: 0,
        vy: 0,
        vz: 60,
        iffCode: 0,
      });
    }

    const res = await bridge.queryFrame(
      { rollDeg: 2, pitchDeg: -1, windX: 5, windZ: -2, flagsMask: 15 },
      targets,
      9
    );

    assert.ok(res && res.response, 'SerialBridge queryFrame geçerli cevap dönmeli');
    assert.equal(res.mode, 'virtual');
    assert.equal(res.response.targetId, 20, 'En yakın düşman (id=20) seçilmeli');

    const txTargets = logs.filter((l) => l.dir === 'TX' && l.line.startsWith('T,'));
    const rxLines = logs.filter((l) => l.dir === 'RX' && l.line.startsWith('R,'));
    assert.equal(txTargets.length, PHYSICS.MAX_TARGETS, 'Maksimum 6 T satırı gönderilmeli');
    assert.equal(rxLines.length, 1, 'Tek R cevap satırı loglanmalı');
    assert.ok(
      logs.every((l) => l.type === 'serial' && (l.dir === 'TX' || l.dir === 'RX') && l.mode === 'virtual'),
      'Tüm seri log kayıtları PROTOCOL.md şemasına uymalı'
    );
    await bridge.close();
    console.log('[PASS] Test 6: SerialBridge TX/RX loglama ve MAX_TARGETS=6 öncelikli kırpma');
  }

  // =========================================================================
  // TEST 7: HTTP /health + WebSocket Canlı State/Serial/Komut Entegrasyon Testi
  // =========================================================================
  {
    const srv = createAdsServer({
      port: 0,
      autoConnectArduino: false,
      autoWave: false,
      spawnInitial: true,
      silent: true,
    });
    const actualPort = await srv.start();

    try {
      // /health kontrolü
      const health = await new Promise((resolve, reject) => {
        http
          .get(`http://127.0.0.1:${actualPort}/health`, (res) => {
            let body = '';
            res.on('data', (chunk) => (body += chunk));
            res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(body) }));
          })
          .on('error', reject);
      });
      assert.equal(health.status, 200);
      assert.equal(health.json.ok, true);
      assert.equal(health.json.mode, 'virtual');

      // WebSocket bağlantısı ve komut testi
      const ws = new WebSocket(`ws://127.0.0.1:${actualPort}`);
      const received = { states: [], serials: [], ports: [] };

      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('WS test zaman aşımı')), 3000);
        ws.on('open', () => {
          ws.send(JSON.stringify({ type: 'setEnv', windX: 22, windZ: -11, seaState: 0.8 }));
          ws.send(JSON.stringify({ type: 'setFlags', windComp: false }));
          ws.send(JSON.stringify({ type: 'spawnWave', kind: 'swarm' }));
          ws.send(JSON.stringify({ type: 'listPorts' }));
        });
        ws.on('message', (raw) => {
          const msg = JSON.parse(String(raw));
          if (msg.type === 'state') received.states.push(msg);
          if (msg.type === 'serial') received.serials.push(msg);
          if (msg.type === 'ports') received.ports.push(msg);

          const latest = received.states[received.states.length - 1];
          if (
            latest &&
            latest.environment.windX === 22 &&
            latest.arduino.flags.windComp === false &&
            latest.targets.length >= 5 &&
            received.serials.length > 0 &&
            received.ports.length > 0
          ) {
            clearTimeout(timeout);
            resolve();
          }
        });
        ws.on('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });

      const lastState = received.states[received.states.length - 1];
      assert.equal(lastState.environment.windX, 22);
      assert.equal(lastState.environment.windZ, -11);
      assert.equal(lastState.environment.seaState, 0.8);
      assert.equal(lastState.arduino.flags.windComp, false);
      assert.ok(lastState.targets.length >= 5, 'Swarm dalgası hedefleri eklenmiş olmalı');
      ws.close();
      console.log('[PASS] Test 7: HTTP /health + WebSocket state, serial ve komut entegrasyonu');
    } finally {
      await srv.stop();
    }
  }

  // =========================================================================
  // TEST 8: Çift Servo Motor Dinamiği (Yaw + Pitch yumuşak dönüş & hizalama ateş izni)
  // =========================================================================
  {
    const sim = new Simulation({ autoWave: false, spawnInitial: false });
    sim.setEnvironment({ windX: 0, windZ: 0, seaState: 0 });
    sim.setFixedShipAttitude(0, 0);

    sim.applyArduinoSolution({
      targetId: 99,
      worldYawDeg: 120,
      worldPitchDeg: 55,
      localYawDeg: 120,
      localPitchDeg: 55,
      fire: true,
      etaMs: 1200,
      leadDist: 40,
    });

    // İlk adımda ışınlanmamalı (aimbot snap yok) ve hedefe oturmadan ateş etmemeli
    sim.step(1 / 30);
    assert.ok(
      sim.ship.turret.localYawDeg > 0 && sim.ship.turret.localYawDeg < 20,
      `Yaw servo kademeli dönmeliydi, alınan: ${sim.ship.turret.localYawDeg}`
    );
    assert.ok(
      sim.ship.turret.localPitchDeg > 15 && sim.ship.turret.localPitchDeg < 25,
      `Pitch servo kademeli kalkmalıydı, alınan: ${sim.ship.turret.localPitchDeg}`
    );
    assert.equal(sim.ship.turret.firing, false, 'Servolar hedefe oturmadan ateş açılmamalı');

    // ~2 saniye içinde iki bağımsız servo da hedefe oturup ateşe geçmeli
    for (let i = 0; i < 65; i += 1) sim.step(1 / 30);
    assert.ok(Math.abs(sim.ship.turret.localYawDeg - 120) < 2.0, 'Yaw servo hedefe oturmalı');
    assert.ok(Math.abs(sim.ship.turret.localPitchDeg - 55) < 2.0, 'Pitch servo hedefe oturmalı');
    assert.equal(sim.ship.turret.firing, true, 'Servolar hedefe oturduğunda ateş izni açılmalı');
    console.log('[PASS] Test 8: Çift servo motor (Yaw + Pitch) kademeli dönüş ve hizalamalı ateş izni');
  }

  // =========================================================================
  // TEST 9: Düşman Taktik Manevraları (dümdüz uçmama + yön/irtifa değişimi)
  // =========================================================================
  {
    const sim = new Simulation({ autoWave: false, spawnInitial: false });
    const spawned = sim.spawnWave('swarm');
    assert.equal(spawned.length, 5);
    const initialDirs = spawned.map((t) => {
      const len = Math.hypot(t.vx, t.vy, t.vz) || 1;
      return { id: t.id, x: t.vx / len, y: t.vy / len, z: t.vz / len };
    });

    const maxTurnById = new Map(initialDirs.map((d) => [d.id, 0]));
    for (let i = 0; i < 150; i += 1) {
      sim.step(1 / 30); // 5 saniye uçuş
      for (const init of initialDirs) {
        const now = sim.targets.find((t) => t.id === init.id);
        if (!now) continue;
        const len = Math.hypot(now.vx, now.vy, now.vz) || 1;
        const dot = (now.vx / len) * init.x + (now.vy / len) * init.y + (now.vz / len) * init.z;
        const deg = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
        if (deg > maxTurnById.get(init.id)) maxTurnById.set(init.id, deg);
      }
    }

    let maneuveredCount = 0;
    for (const deg of maxTurnById.values()) {
      if (deg > 10) maneuveredCount += 1;
    }
    assert.ok(maneuveredCount >= 4, `Düşman uçaklar kaçış/kavis manevrası yapmalıydı (manevra yapan: ${maneuveredCount}/5)`);
    console.log(`[PASS] Test 9: Düşman taktik uçuş profilleri (weave/orbit_dive/jink/pop_up) — ${maneuveredCount}/5 uçak aktif manevra yaptı`);
  }

  // =========================================================================
  // TEST 10: Çift Namlu (Sol + Sağ) Ayrı Çıkış ve Yüksek Ateş Temposu
  // =========================================================================
  {
    const sim = new Simulation({ autoWave: false, spawnInitial: false });
    sim.setEnvironment({ windX: 0, windZ: 0, seaState: 0 });
    sim.setFixedShipAttitude(0, 0);
    const [leftP, rightP] = sim.fireTwinSalvo();
    const sep = Math.hypot(rightP.x - leftP.x, rightP.y - leftP.y, rightP.z - leftP.z);
    assert.ok(Math.abs(sep - 1.02) < 0.05, `Sol ve sağ namlu ~1.02 m aralıklı olmalıydı, alınan: ${sep}`);
    console.log(`[PASS] Test 10: Çift namlu çıkışı (sol/sağ mesafe=${sep.toFixed(2)} m, hız=${PHYSICS.MUZZLE_SPEED} m/s)`);
  }

  // =========================================================================
  // TEST 11: Gerçek 3D Gövde + Kanat OBB Hitbox (küre değil!)
  // =========================================================================
  {
    const sim = new Simulation({ autoWave: false, spawnInitial: false });
    sim.setEnvironment({ windX: 0, windZ: 0, seaState: 0 });
    sim.setFixedShipAttitude(0, 0);
    // +Z yönüne uçan durgun/yavaş uçak (kanat X: ±6.8 m, yükseklik Y: ±1.1..2.1 m)
    sim.addTarget({ id: 50, x: 0, y: 120, z: -200, vx: 0, vy: 0, vz: 1, iffCode: 0, hp: 100 });

    // 1) Uçağın 4 m üstünden geçen mermi (eski 14 m kürede vururdu!) -> ARTIK ISKALAMALI
    sim.projectiles.push({ id: 1, x: -20, y: 124.5, z: -200, vx: 400, vy: 0, vz: 0, age: 0 });
    sim.step(0.1);
    assert.equal(sim.stats.hits, 0, 'Uçağın 4.5 m üstünden geçen mermi ıskalamalıydı');

    // 2) Sol kanat ucuna (x=-5.2 m, y=120 m, z=-201 m) giren mermi -> VURMALI
    sim.projectiles = [{ id: 2, x: -5.2, y: 120, z: -215, vx: 0, vy: 0, vz: 300, age: 0 }];
    sim.step(0.1);
    assert.equal(sim.stats.hits, 1, 'Kanat kutusuna giren mermi isabet etmeliydi');
    console.log('[PASS] Test 11: Gerçek 3D Gövde+Kanat OBB hitbox (üstten 4.5 m geçen ıskaladı, kanada giren vurdu)');
  }

  // =========================================================================
  // TEST 12: 270° Yatay Dönüş Limiti (-135°..+135°) & Arka 90° Köprüüstü Koruması
  // =========================================================================
  {
    const va = new VirtualArduino();
    va.handleLine(encodeEnvLine({ rollDeg: 0, pitchDeg: 0, windX: 0, windZ: 0, flagsMask: 15 }));
    // Tam arkada (+Z yönü = 180° -> köprüüstü ölü bölgesi!) düşman
    va.handleLine(encodeTargetLine({ id: 77, x: 0, y: 120, z: 380, vx: 0, vy: 0, vz: -40, iffCode: 0 }));
    const rearSol = parseArduinoResponse(va.handleLine(encodeQueryLine(77)));
    assert.equal(rearSol.fire, false, 'Arka 90° köprüüstü ölü bölgesine ateş açılmamalı');
    assert.ok(Math.abs(rearSol.localYawDeg) <= 135.01, `Yaw ±135° sınırında kalmalı, alınan: ${rearSol.localYawDeg}`);

    // +130°'den -130°'ye geçerken köprüüstünden (±180°) değil ön pruvadan (0° üzerinden) dönmeli!
    const sim = new Simulation({ autoWave: false, spawnInitial: false });
    sim.setEnvironment({ windX: 0, windZ: 0, seaState: 0 });
    sim.setFixedShipAttitude(0, 0);
    sim.applyArduinoSolution({ targetId: 1, worldYawDeg: 130, worldPitchDeg: 25, localYawDeg: 130, localPitchDeg: 25, fire: false, etaMs: 500, leadDist: 0 }, { instant: true });
    sim.applyArduinoSolution({ targetId: 2, worldYawDeg: -130, worldPitchDeg: 25, localYawDeg: -130, localPitchDeg: 25, fire: false, etaMs: 500, leadDist: 0 });
    let crossedFront = false;
    for (let i = 0; i < 90; i += 1) {
      sim.step(1 / 30);
      assert.ok(Math.abs(sim.ship.turret.localYawDeg) <= 135.01, 'Yaw asla ±135° dışına çıkmamalı');
      if (Math.abs(sim.ship.turret.localYawDeg) < 15) crossedFront = true;
    }
    assert.equal(crossedFront, true, '+130° -> -130° geçişinde pruva (0°) üzerinden dolaşmalıydı');
    console.log('[PASS] Test 12: 270° mekanik dönüş (-135°..+135°), arka 90° köprüüstü ateş engeli ve pruvadan dönüş');
  }

  console.log('\nserver/src/server.test.mjs — TÜM TESTLER PASS!');
}

runTests().catch((err) => {
  console.error('TEST HATASI:', err);
  process.exit(1);
});
