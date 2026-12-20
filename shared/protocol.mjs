// Ortak sabitler ve protokol fonksiyonları (Server, Client ve Testler tarafından paylaşılır)
// BU DOSYAYI YALNIZ ENTEGRASYON LİDERİ (EMİRHAN) DEĞİŞTİREBİLİR.

export const PHYSICS = Object.freeze({
  GRAVITY: 9.81,
  MUZZLE_SPEED: 450.0,
  WIND_ACCEL_K: 0.95,
  RADAR_RANGE: 900.0,
  ENGAGE_RANGE: 750.0,
  HIT_RADIUS: 14.0,
  MAX_YAW_DEG: 135.0,
  MIN_PITCH_DEG: 2.0,
  MAX_PITCH_DEG: 85.0,
  MAX_TARGETS: 6,
  TURRET_OFFSET: Object.freeze({ x: 0, y: 6.0, z: -4.0 }),
});

export const FLAG_BITS = Object.freeze({
  AUTO_FIRE: 1,
  WIND_COMP: 2,
  SHIP_STAB: 4,
  LEAD_COMP: 8,
  ALL: 15,
});

export const IFF_STATUS = Object.freeze({
  NONE: 0,
  FRIEND: 1,
  HOSTILE: 2,
});

export const IFF_LABEL = Object.freeze({
  0: 'NONE',
  1: 'FRIEND',
  2: 'HOSTILE',
});

export const FRIENDLY_SAMPLE_CODES = Object.freeze([1012, 1109, 1206, 1303, 1400, 1497]);

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function isFriendlyIff(code) {
  const n = Math.trunc(Number(code) || 0);
  return n >= 1000 && n <= 9999 && n % 97 === 42;
}

export function classifyIff(code) {
  return isFriendlyIff(code) ? IFF_STATUS.FRIEND : IFF_STATUS.HOSTILE;
}

export function packFlags(flags = {}) {
  let mask = 0;
  if (flags.autoFire !== false) mask |= FLAG_BITS.AUTO_FIRE;
  if (flags.windComp !== false) mask |= FLAG_BITS.WIND_COMP;
  if (flags.shipStab !== false) mask |= FLAG_BITS.SHIP_STAB;
  if (flags.leadComp !== false) mask |= FLAG_BITS.LEAD_COMP;
  return mask;
}

export function unpackFlags(mask) {
  const m = Number(mask) | 0;
  return {
    autoFire: Boolean(m & FLAG_BITS.AUTO_FIRE),
    windComp: Boolean(m & FLAG_BITS.WIND_COMP),
    shipStab: Boolean(m & FLAG_BITS.SHIP_STAB),
    leadComp: Boolean(m & FLAG_BITS.LEAD_COMP),
  };
}

export function anglesToDir(yawDeg, pitchDeg) {
  const yaw = yawDeg * DEG2RAD;
  const pitch = pitchDeg * DEG2RAD;
  const cp = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

export function dirToAngles(dx, dy, dz) {
  const horiz = Math.hypot(dx, dz);
  return {
    yawDeg: Math.atan2(dx, -dz) * RAD2DEG,
    pitchDeg: Math.atan2(dy, horiz) * RAD2DEG,
  };
}

// Gemi -> Dünya dönüşümü: R_x(+pitch) * R_z(-roll)
export function shipLocalToWorld(v, rollDeg, pitchDeg) {
  const r = -rollDeg * DEG2RAD;
  const p = pitchDeg * DEG2RAD;
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const x1 = v.x * cr - v.y * sr;
  const y1 = v.x * sr + v.y * cr;
  const z1 = v.z;

  const cp = Math.cos(p);
  const sp = Math.sin(p);
  return {
    x: x1,
    y: y1 * cp - z1 * sp,
    z: y1 * sp + z1 * cp,
  };
}

// Dünya -> Gemi Lokal dönüşümü (tersi): R_z(+roll) * R_x(-pitch)
export function worldToShipLocal(v, rollDeg, pitchDeg) {
  const p = -pitchDeg * DEG2RAD;
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const x1 = v.x;
  const y1 = v.y * cp - v.z * sp;
  const z1 = v.y * sp + v.z * cp;

  const r = rollDeg * DEG2RAD;
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  return {
    x: x1 * cr - y1 * sr,
    y: x1 * sr + y1 * cr,
    z: z1,
  };
}

const f1 = (n) => Number(n || 0).toFixed(1);

export function encodeEnvLine({ rollDeg, pitchDeg, windX, windZ, flagsMask }) {
  return `E,${f1(rollDeg)},${f1(pitchDeg)},${f1(windX)},${f1(windZ)},${flagsMask | 0}`;
}

export function encodeTargetLine(t) {
  return `T,${t.id | 0},${f1(t.x)},${f1(t.y)},${f1(t.z)},${f1(t.vx)},${f1(t.vy)},${f1(t.vz)},${t.iffCode | 0}`;
}

export function encodeQueryLine(seq) {
  return `Q,${seq | 0}`;
}

export function parseArduinoResponse(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed.startsWith('R,')) return null;
  const parts = trimmed.split(',');
  if (parts.length < 11) return null;
  const nums = parts.slice(1).map(Number);
  if (nums.some((n) => Number.isNaN(n))) return null;
  return {
    seq: nums[0],
    targetId: nums[1],
    iffStatus: nums[2],
    worldYawDeg: nums[3],
    worldPitchDeg: nums[4],
    localYawDeg: nums[5],
    localPitchDeg: nums[6],
    fire: nums[7] === 1,
    etaMs: nums[8],
    leadDist: nums[9],
  };
}
