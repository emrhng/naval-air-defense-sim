#ifndef FIRE_CONTROL_H
#define FIRE_CONTROL_H

#include <math.h>
#include <stdint.h>

// UĞUR'UN MODÜLÜ: Ortak C++ Ateş Kontrol, IFF ve Balistik Çekirdeği
// Hem Arduino Uno (.ino / ATmega328P) hem PC birim testleri tarafından include edilir.
// docs/PROTOCOL.md Bölüm 1, 2 ve 3 sözleşmesine %100 uyumludur.

namespace ads {

static const float GRAVITY = 9.81f;
static const float MUZZLE_SPEED = 450.0f;
static const float WIND_ACCEL_K = 0.95f;
static const float RADAR_RANGE = 900.0f;
static const float ENGAGE_RANGE = 750.0f;
static const float HIT_RADIUS = 14.0f;
static const float MAX_YAW_DEG = 135.0f;
static const float MIN_PITCH_DEG = 2.0f;
static const float MAX_PITCH_DEG = 85.0f;
static const float TURRET_X = 0.0f;
static const float TURRET_Y = 6.0f;
static const float TURRET_Z = -4.0f;
static const int MAX_TARGETS = 6;
static const int SOLVER_ITERATIONS = 6;

static const float DEG2RAD = 0.017453292519943295f;
static const float RAD2DEG = 57.29577951308232f;
static const float NEUTRAL_PITCH_DEG = 15.0f;

static const uint8_t FLAG_AUTO_FIRE = 1;
static const uint8_t FLAG_WIND_COMP = 2;
static const uint8_t FLAG_SHIP_STAB = 4;
static const uint8_t FLAG_LEAD_COMP = 8;

static const int IFF_NONE = 0;
static const int IFF_FRIEND = 1;
static const int IFF_HOSTILE = 2;

struct Vec3 {
  float x;
  float y;
  float z;
};

struct EnvState {
  float rollDeg;
  float pitchDeg;
  float windX;
  float windZ;
  uint8_t flags;
};

struct TargetTrack {
  int id;
  float x, y, z;
  float vx, vy, vz;
  int iffCode;
};

struct FireSolution {
  int targetId;
  int iffStatus;
  float worldYawDeg;
  float worldPitchDeg;
  float localYawDeg;
  float localPitchDeg;
  bool fire;
  int etaMs;
  float leadDist;
};

inline float clampf(float v, float lo, float hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

inline float wrapYawDeg(float deg) {
  while (deg > 180.0f) deg -= 360.0f;
  while (deg < -180.0f) deg += 360.0f;
  return deg;
}

// IFF doğrulama: 1000..9999 aralığında (code % 97 == 42) ise DOST
inline bool isFriendlyIff(int code) {
  return (code >= 1000 && code <= 9999 && (code % 97 == 42));
}

inline int classifyIff(int code) {
  return isFriendlyIff(code) ? IFF_FRIEND : IFF_HOSTILE;
}

// Yaw/Pitch (derece) -> birim yön vektörü (Y-yukarı, -Z kuzey, +X doğu)
inline Vec3 anglesToDir(float yawDeg, float pitchDeg) {
  float yaw = yawDeg * DEG2RAD;
  float pitch = pitchDeg * DEG2RAD;
  float cp = cosf(pitch);
  Vec3 u;
  u.x = sinf(yaw) * cp;
  u.y = sinf(pitch);
  u.z = -cosf(yaw) * cp;
  return u;
}

// Yön vektörü -> Yaw/Pitch (derece)
inline void dirToAngles(const Vec3& v, float& yawDeg, float& pitchDeg) {
  float horiz = sqrtf(v.x * v.x + v.z * v.z);
  yawDeg = wrapYawDeg(atan2f(v.x, -v.z) * RAD2DEG);
  pitchDeg = atan2f(v.y, horiz) * RAD2DEG;
}

// Gemi Lokal -> Dünya dönüşümü: önce R_z(-roll), sonra R_x(+pitch)
inline Vec3 shipLocalToWorld(const Vec3& v, float rollDeg, float pitchDeg) {
  float r = -rollDeg * DEG2RAD;
  float cr = cosf(r);
  float sr = sinf(r);
  float x1 = v.x * cr - v.y * sr;
  float y1 = v.x * sr + v.y * cr;
  float z1 = v.z;

  float p = pitchDeg * DEG2RAD;
  float cp = cosf(p);
  float sp = sinf(p);
  Vec3 w;
  w.x = x1;
  w.y = y1 * cp - z1 * sp;
  w.z = y1 * sp + z1 * cp;
  return w;
}

// Dünya -> Gemi Lokal dönüşümü (tersi): önce R_x(-pitch), sonra R_z(+roll)
inline Vec3 worldToShipLocal(const Vec3& v, float rollDeg, float pitchDeg) {
  float p = -pitchDeg * DEG2RAD;
  float cp = cosf(p);
  float sp = sinf(p);
  float x1 = v.x;
  float y1 = v.y * cp - v.z * sp;
  float z1 = v.y * sp + v.z * cp;

  float r = rollDeg * DEG2RAD;
  float cr = cosf(r);
  float sr = sinf(r);
  Vec3 l;
  l.x = x1 * cr - y1 * sr;
  l.y = x1 * sr + y1 * cr;
  l.z = z1;
  return l;
}

// Tehdit önceliklendirme:
// - Yalnızca HOSTILE ve RADAR_RANGE (900 m) içindeki hedefler değerlendirilir.
// - ENGAGE_RANGE (750 m) içindekiler daima önceliklidir.
// - Yaklaşma hızı + mesafe bazlı en düşük varış süresi (TTI) en tehlikeli hedeftir.
inline int selectPriorityTarget(const EnvState& env, const TargetTrack* targets, int count) {
  if (count <= 0 || targets == nullptr) return -1;

  const bool shipStab = (env.flags & FLAG_SHIP_STAB) != 0;
  Vec3 turretOffset = {TURRET_X, TURRET_Y, TURRET_Z};
  Vec3 turretPos = shipStab
                       ? shipLocalToWorld(turretOffset, env.rollDeg, env.pitchDeg)
                       : turretOffset;

  int bestIdx = -1;
  float bestScore = 1e30f;

  for (int i = 0; i < count; ++i) {
    const TargetTrack& t = targets[i];
    if (isFriendlyIff(t.iffCode)) continue;

    float dx = t.x - turretPos.x;
    float dy = t.y - turretPos.y;
    float dz = t.z - turretPos.z;
    float dist = sqrtf(dx * dx + dy * dy + dz * dz);
    if (dist > RADAR_RANGE) continue;

    // Gemi merkezine doğru radyal yaklaşma hızı (+ ise gemiye yaklaşıyor)
    float shipDist = sqrtf(t.x * t.x + t.y * t.y + t.z * t.z);
    if (shipDist < 1.0f) shipDist = 1.0f;
    float closingSpeed = -(t.x * t.vx + t.y * t.vy + t.z * t.vz) / shipDist;

    float score;
    if (closingSpeed > 1.0f) {
      score = dist / closingSpeed;
    } else {
      score = 40.0f + dist / 15.0f;
    }

    // Ateş menzili içindeki hedefler radar-dışı-ateş hedeflerinden önce gelir
    if (dist > ENGAGE_RANGE) {
      score += 1000.0f;
    }

    // Arka 90° köprüüstü ölü bölgesindeki (|yaw| > 135°) hedeflere öncelik cezası
    float roughYaw = atan2f(dx, -dz) * RAD2DEG;
    if (fabsf(roughYaw) > MAX_YAW_DEG) {
      score += 500.0f;
    }

    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

// Tam iteratif 3D balistik + IFF + gemi stabilizasyon ateş kontrol çözücüsü
inline FireSolution solveFireControl(const EnvState& env, const TargetTrack* targets, int count) {
  FireSolution sol = {-1, IFF_NONE, 0.0f, NEUTRAL_PITCH_DEG, 0.0f, NEUTRAL_PITCH_DEG, false, 0, 0.0f};

  const bool autoFire = (env.flags & FLAG_AUTO_FIRE) != 0;
  const bool windComp = (env.flags & FLAG_WIND_COMP) != 0;
  const bool shipStab = (env.flags & FLAG_SHIP_STAB) != 0;
  const bool leadComp = (env.flags & FLAG_LEAD_COMP) != 0;

  int bestIdx = selectPriorityTarget(env, targets, count);
  if (bestIdx < 0) {
    if (shipStab) {
      Vec3 neutralWorld = anglesToDir(0.0f, NEUTRAL_PITCH_DEG);
      Vec3 neutralLocal = worldToShipLocal(neutralWorld, env.rollDeg, env.pitchDeg);
      float ly = 0.0f;
      float lp = NEUTRAL_PITCH_DEG;
      dirToAngles(neutralLocal, ly, lp);
      sol.localYawDeg = clampf(ly, -MAX_YAW_DEG, MAX_YAW_DEG);
      sol.localPitchDeg = clampf(lp, MIN_PITCH_DEG, MAX_PITCH_DEG);
    }
    return sol;
  }

  const TargetTrack& target = targets[bestIdx];

  // Taretin dünya koordinatlarındaki başlangıç noktası
  Vec3 turretOffset = {TURRET_X, TURRET_Y, TURRET_Z};
  Vec3 turretPos = shipStab
                       ? shipLocalToWorld(turretOffset, env.rollDeg, env.pitchDeg)
                       : turretOffset;

  float rx = target.x - turretPos.x;
  float ry = target.y - turretPos.y;
  float rz = target.z - turretPos.z;
  float rawDist = sqrtf(rx * rx + ry * ry + rz * rz);

  // Çevresel ivmeler
  float axWind = windComp ? (env.windX * WIND_ACCEL_K) : 0.0f;
  float azWind = windComp ? (env.windZ * WIND_ACCEL_K) : 0.0f;
  float gravComp = leadComp ? GRAVITY : 0.0f;
  float leadScale = leadComp ? 1.0f : 0.0f;

  // 6 iterasyonlu uçuş süresi (t) ve önleme noktası hesabı
  float t = clampf(rawDist / MUZZLE_SPEED, 0.05f, 6.0f);
  float px = target.x;
  float py = target.y;
  float pz = target.z;
  float aimDx = rx;
  float aimDy = ry;
  float aimDz = rz;
  float aimDist = rawDist;

  for (int iter = 0; iter < SOLVER_ITERATIONS; ++iter) {
    float halfT2 = 0.5f * t * t;
    px = target.x + target.vx * t * leadScale - axWind * halfT2;
    py = target.y + target.vy * t * leadScale + gravComp * halfT2;
    pz = target.z + target.vz * t * leadScale - azWind * halfT2;

    aimDx = px - turretPos.x;
    aimDy = py - turretPos.y;
    aimDz = pz - turretPos.z;
    aimDist = sqrtf(aimDx * aimDx + aimDy * aimDy + aimDz * aimDz);
    if (aimDist > 1e-3f) {
      t = clampf(aimDist / MUZZLE_SPEED, 0.05f, 6.0f);
    }
  }

  if (aimDist < 1e-3f) aimDist = 1.0f;
  Vec3 uWorld = {aimDx / aimDist, aimDy / aimDist, aimDz / aimDist};

  float worldYawDeg = 0.0f;
  float worldPitchDeg = 0.0f;
  dirToAngles(uWorld, worldYawDeg, worldPitchDeg);

  // Gemi stabilizasyonu (Dünya -> Gemi Lokal)
  Vec3 uLocal = shipStab
                    ? worldToShipLocal(uWorld, env.rollDeg, env.pitchDeg)
                    : uWorld;

  float rawLocalYawDeg = 0.0f;
  float rawLocalPitchDeg = 0.0f;
  dirToAngles(uLocal, rawLocalYawDeg, rawLocalPitchDeg);

  bool inYawLimits = (rawLocalYawDeg >= -MAX_YAW_DEG) && (rawLocalYawDeg <= MAX_YAW_DEG);
  bool inPitchLimits =
      (rawLocalPitchDeg >= MIN_PITCH_DEG) && (rawLocalPitchDeg <= MAX_PITCH_DEG);

  float leadDx = px - target.x;
  float leadDy = py - target.y;
  float leadDz = pz - target.z;
  float leadDist = sqrtf(leadDx * leadDx + leadDy * leadDy + leadDz * leadDz);

  sol.targetId = target.id;
  sol.iffStatus = IFF_HOSTILE;
  sol.worldYawDeg = worldYawDeg;
  sol.worldPitchDeg = worldPitchDeg;
  sol.localYawDeg = clampf(rawLocalYawDeg, -MAX_YAW_DEG, MAX_YAW_DEG);
  sol.localPitchDeg = clampf(rawLocalPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
  sol.fire = autoFire && (rawDist <= ENGAGE_RANGE) && inYawLimits && inPitchLimits;
  sol.etaMs = (int)(t * 1000.0f + 0.5f);
  sol.leadDist = leadDist;

  return sol;
}

}  // namespace ads

#endif  // FIRE_CONTROL_H
