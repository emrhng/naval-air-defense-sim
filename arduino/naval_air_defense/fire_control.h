#ifndef FIRE_CONTROL_H
#define FIRE_CONTROL_H

#include <math.h>
#include <stdint.h>

// UĞUR'UN MODÜLÜ: Ortak C++ Ateş Kontrol, IFF ve Balistik Çekirdeği
// Hem Arduino Uno (.ino) hem PC birim testleri tarafından include edilir.
// docs/PROTOCOL.md sözleşmesine %100 uymalıdır.

namespace ads {

static const float GRAVITY = 9.81f;
static const float MUZZLE_SPEED = 300.0f;
static const float WIND_ACCEL_K = 0.50f;
static const float RADAR_RANGE = 900.0f;
static const float ENGAGE_RANGE = 750.0f;
static const float MIN_PITCH_DEG = 2.0f;
static const float MAX_PITCH_DEG = 85.0f;
static const float TURRET_X = 0.0f;
static const float TURRET_Y = 6.0f;
static const float TURRET_Z = -4.0f;
static const int MAX_TARGETS = 6;

static const uint8_t FLAG_AUTO_FIRE = 1;
static const uint8_t FLAG_WIND_COMP = 2;
static const uint8_t FLAG_SHIP_STAB = 4;
static const uint8_t FLAG_LEAD_COMP = 8;

static const int IFF_NONE = 0;
static const int IFF_FRIEND = 1;
static const int IFF_HOSTILE = 2;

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

inline bool isFriendlyIff(int code) {
  return (code >= 1000 && code <= 9999 && (code % 97 == 42));
}

// BAŞLANGIÇ İSKELETİ: Uğur burayı iteratif balistik, rüzgar, yerçekimi,
// gemi roll/pitch stabilizasyonu ve tehdit önceliklendirmesiyle dolduracak.
inline FireSolution solveFireControl(const EnvState& env, const TargetTrack* targets, int count) {
  FireSolution sol = {-1, IFF_NONE, 0.0f, 15.0f, 0.0f, 15.0f, false, 0, 0.0f};
  (void)env;
  if (count <= 0 || targets == nullptr) return sol;

  for (int i = 0; i < count; ++i) {
    if (!isFriendlyIff(targets[i].iffCode)) {
      sol.targetId = targets[i].id;
      sol.iffStatus = IFF_HOSTILE;
      break;
    }
  }
  return sol;
}

}  // namespace ads

#endif  // FIRE_CONTROL_H
