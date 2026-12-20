import assert from 'node:assert/strict';
import {
  FRIENDLY_SAMPLE_CODES,
  IFF_STATUS,
  anglesToDir,
  classifyIff,
  dirToAngles,
  encodeEnvLine,
  encodeQueryLine,
  encodeTargetLine,
  isFriendlyIff,
  packFlags,
  parseArduinoResponse,
  shipLocalToWorld,
  unpackFlags,
  worldToShipLocal,
} from './protocol.mjs';

for (const code of FRIENDLY_SAMPLE_CODES) {
  assert.equal(isFriendlyIff(code), true, `Expected ${code} to be friendly`);
  assert.equal(classifyIff(code), IFF_STATUS.FRIEND);
}
for (const bad of [0, -1, 999, 1234, 4242, 9999]) {
  assert.equal(isFriendlyIff(bad), false, `Expected ${bad} to be hostile`);
  assert.equal(classifyIff(bad), IFF_STATUS.HOSTILE);
}

const d = anglesToDir(35, 22);
const back = dirToAngles(d.x, d.y, d.z);
assert.ok(Math.abs(back.yawDeg - 35) < 1e-6);
assert.ok(Math.abs(back.pitchDeg - 22) < 1e-6);

const v = { x: 0.4, y: 0.7, z: -0.59 };
const w = shipLocalToWorld(v, 12.5, -7.3);
const l = worldToShipLocal(w, 12.5, -7.3);
assert.ok(Math.abs(l.x - v.x) < 1e-6);
assert.ok(Math.abs(l.y - v.y) < 1e-6);
assert.ok(Math.abs(l.z - v.z) < 1e-6);

const mask = packFlags({ autoFire: true, windComp: false, shipStab: true, leadComp: true });
assert.deepEqual(unpackFlags(mask), {
  autoFire: true,
  windComp: false,
  shipStab: true,
  leadComp: true,
});

const envLine = encodeEnvLine({ rollDeg: 4.2, pitchDeg: -1.8, windX: 12.5, windZ: -4.0, flagsMask: 15 });
const tgtLine = encodeTargetLine({ id: 3, x: 240.5, y: 145.0, z: -480.2, vx: -35.0, vy: -2.0, vz: 42.5, iffCode: 0 });
const qLine = encodeQueryLine(1042);
assert.ok(envLine.length <= 58, `Env line too long for Uno RX buffer: ${envLine.length}`);
assert.ok(tgtLine.length <= 58, `Target line too long for Uno RX buffer: ${tgtLine.length}`);
assert.ok(qLine.length <= 58);

const parsed = parseArduinoResponse('R,1042,3,2,24.85,18.40,26.12,16.95,1,1640,78.4');
assert.equal(parsed.seq, 1042);
assert.equal(parsed.targetId, 3);
assert.equal(parsed.fire, true);
assert.equal(parsed.etaMs, 1640);

console.log('shared/protocol.test.mjs PASS');
