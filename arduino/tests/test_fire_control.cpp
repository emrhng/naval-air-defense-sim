// Naval Air Defense — C++ Ateş Kontrol, IFF ve Balistik Birim Testleri
// Sorumlu: Uğur (docs/roles/ugur.md)

#include <cassert>
#include <cmath>
#include <cstdio>
#include "../naval_air_defense/fire_control.h"

namespace {

// Verilen FireSolution'ın localYaw/localPitch açılarını geminin gerçek yatışıyla
// dünyaya çevirip kapalı-form mermi hareketiyle hedefe en kısa yaklaşma mesafesini (m) ölçer.
float simulateProjectileMissMeters(const ads::EnvState& env,
                                   const ads::TargetTrack& target,
                                   const ads::FireSolution& sol) {
  // Mermi her zaman gemi güvertesindeki gerçek taret konumundan ve
  // gemi yatışıyla dönen gerçek namlu yönünden çıkar.
  ads::Vec3 turretOffset = {ads::TURRET_X, ads::TURRET_Y, ads::TURRET_Z};
  ads::Vec3 origin = ads::shipLocalToWorld(turretOffset, env.rollDeg, env.pitchDeg);
  ads::Vec3 localDir = ads::anglesToDir(sol.localYawDeg, sol.localPitchDeg);
  ads::Vec3 worldDir = ads::shipLocalToWorld(localDir, env.rollDeg, env.pitchDeg);

  float vx0 = worldDir.x * ads::MUZZLE_SPEED;
  float vy0 = worldDir.y * ads::MUZZLE_SPEED;
  float vz0 = worldDir.z * ads::MUZZLE_SPEED;

  float ax = env.windX * ads::WIND_ACCEL_K;
  float ay = -ads::GRAVITY;
  float az = env.windZ * ads::WIND_ACCEL_K;

  float minDist = 1e9f;
  const float dt = 0.002f;
  for (int step = 0; step <= 2500; ++step) {
    float t = step * dt;
    float halfT2 = 0.5f * t * t;

    float px = origin.x + vx0 * t + ax * halfT2;
    float py = origin.y + vy0 * t + ay * halfT2;
    float pz = origin.z + vz0 * t + az * halfT2;

    float tx = target.x + target.vx * t;
    float ty = target.y + target.vy * t;
    float tz = target.z + target.vz * t;

    float dx = px - tx;
    float dy = py - ty;
    float dz = pz - tz;
    float d = std::sqrt(dx * dx + dy * dy + dz * dz);
    if (d < minDist) minDist = d;
    if (py < 0.0f && step > 10) break;
  }
  return minDist;
}

float angleDiffDeg(float a, float b) {
  float d = std::fmod(a - b + 540.0f, 360.0f) - 180.0f;
  return std::fabs(d);
}

void test1_IffVerification() {
  const int friendlyCodes[] = {1012, 1109, 1206, 1303, 1400, 1497};
  const int hostileCodes[] = {0, -1, 42, 999, 1000, 1234, 4242, 9999};

  for (int code : friendlyCodes) {
    assert(ads::isFriendlyIff(code) == true);
    assert(ads::classifyIff(code) == ads::IFF_FRIEND);
  }
  for (int code : hostileCodes) {
    assert(ads::isFriendlyIff(code) == false);
    assert(ads::classifyIff(code) == ads::IFF_HOSTILE);
  }

  // Sadece dost uçaklar varken kilitlenme ve ateş ASLA olmamalı
  ads::EnvState env = {5.0f, -2.0f, 10.0f, -5.0f, 15};
  ads::TargetTrack friendlies[3] = {
      {1, 100.0f, 120.0f, -300.0f, -20.0f, 0.0f, 30.0f, 1012},
      {2, -150.0f, 150.0f, -250.0f, 15.0f, 0.0f, 25.0f, 1109},
      {3, 50.0f, 180.0f, -400.0f, 0.0f, -2.0f, 40.0f, 1400},
  };
  ads::FireSolution sol = ads::solveFireControl(env, friendlies, 3);
  assert(sol.targetId == -1);
  assert(sol.iffStatus == ads::IFF_NONE);
  assert(sol.fire == false);
  std::printf("[PASS] Test 1: IFF dogrulama (dostlara kilitlenme/ates yok)\n");
}

void test2_StationaryTargetGravity() {
  ads::EnvState env = {0.0f, 0.0f, 0.0f, 0.0f, 15};
  ads::TargetTrack target = {10, 120.0f, 140.0f, -520.0f, 0.0f, 0.0f, 0.0f, 0};

  ads::FireSolution sol = ads::solveFireControl(env, &target, 1);
  assert(sol.targetId == 10);
  assert(sol.iffStatus == ads::IFF_HOSTILE);
  assert(sol.fire == true);

  float miss = simulateProjectileMissMeters(env, target, sol);
  assert(miss < 2.0f);
  std::printf("[PASS] Test 2: Durgun hedef + yercekimi isabeti (hata = %.3f m < 2.0 m)\n", miss);
}

void test3_MovingTargetHeavyWind() {
  ads::EnvState env = {0.0f, 0.0f, 25.0f, -18.0f, 15};
  ads::TargetTrack target = {11, 90.0f, 165.0f, -610.0f, -62.0f, -5.0f, 44.0f, 0};

  ads::FireSolution sol = ads::solveFireControl(env, &target, 1);
  assert(sol.targetId == 11);
  assert(sol.fire == true);
  assert(sol.etaMs > 1000);
  assert(sol.leadDist > 50.0f);

  float miss = simulateProjectileMissMeters(env, target, sol);
  assert(miss < 3.0f);
  std::printf("[PASS] Test 3: Hizli capraz hedef + siddetli ruzgar (hata = %.3f m < 3.0 m)\n", miss);
}

void test4_HeavyShipRollPitchStabilization() {
  ads::EnvState env = {14.0f, -6.0f, 18.0f, -12.0f, 15};
  ads::TargetTrack target = {12, -180.0f, 190.0f, -520.0f, 42.0f, -3.0f, 38.0f, 4242};

  ads::FireSolution sol = ads::solveFireControl(env, &target, 1);
  assert(sol.targetId == 12);
  assert(sol.fire == true);

  // localYaw/localPitch gemi yatisiyla dunya eksenine geri cevrildiginde worldYaw/worldPitch ile < 0.1 deg eslesmeli
  ads::Vec3 localDir = ads::anglesToDir(sol.localYawDeg, sol.localPitchDeg);
  ads::Vec3 worldBack = ads::shipLocalToWorld(localDir, env.rollDeg, env.pitchDeg);
  float backYaw = 0.0f;
  float backPitch = 0.0f;
  ads::dirToAngles(worldBack, backYaw, backPitch);

  float yawErr = angleDiffDeg(backYaw, sol.worldYawDeg);
  float pitchErr = std::fabs(backPitch - sol.worldPitchDeg);
  assert(yawErr < 0.1f);
  assert(pitchErr < 0.1f);

  float miss = simulateProjectileMissMeters(env, target, sol);
  assert(miss < 2.0f);
  std::printf(
      "[PASS] Test 4: Agir gemi yatisi (roll=14, pitch=-6) stabilizasyonu (aci hatasi=%.4f/%.4f deg, mermi hatasi=%.3f m)\n",
      yawErr, pitchErr, miss);
}

void test5_DisableFlagsEffect() {
  ads::TargetTrack target = {13, 60.0f, 175.0f, -640.0f, -45.0f, -4.0f, 35.0f, 0};

  ads::EnvState envFull = {14.0f, -6.0f, 25.0f, -18.0f, 15};
  ads::EnvState envNoWind = {14.0f, -6.0f, 25.0f, -18.0f, (uint8_t)(15 & ~ads::FLAG_WIND_COMP)};
  ads::EnvState envNoStab = {14.0f, -6.0f, 25.0f, -18.0f, (uint8_t)(15 & ~ads::FLAG_SHIP_STAB)};

  ads::FireSolution solFull = ads::solveFireControl(envFull, &target, 1);
  ads::FireSolution solNoWind = ads::solveFireControl(envNoWind, &target, 1);
  ads::FireSolution solNoStab = ads::solveFireControl(envNoStab, &target, 1);

  float missFull = simulateProjectileMissMeters(envFull, target, solFull);
  float missNoWind = simulateProjectileMissMeters(envNoWind, target, solNoWind);
  float missNoStab = simulateProjectileMissMeters(envNoStab, target, solNoStab);

  // shipStab=0 iken local acilar world acilarla ayni olmali (stabilizasyon kapali)
  assert(angleDiffDeg(solNoStab.localYawDeg, solNoStab.worldYawDeg) < 0.05f);
  assert(std::fabs(solNoStab.localPitchDeg - solNoStab.worldPitchDeg) < 0.05f);

  assert(missFull < 2.0f);
  assert(missNoWind > 15.0f);
  assert(missNoStab > 40.0f);

  std::printf(
      "[PASS] Test 5: Bayrak kapatma etkisi (Full=%.2f m | NoWind=%.1f m | NoStab=%.1f m)\n",
      missFull, missNoWind, missNoStab);
}

void test6_MultiTargetThreatPriority() {
  ads::EnvState env = {3.0f, -1.0f, 8.0f, -4.0f, 15};
  ads::TargetTrack tracks[3] = {
      // Cok yakin ama DOST -> yok sayilmali
      {1, 0.0f, 100.0f, -160.0f, 0.0f, 0.0f, 60.0f, 1206},
      // Uzak ve yavas yaklasan dusman (TTI = 620 / 35 = 17.7 s)
      {2, 80.0f, 130.0f, -615.0f, -4.0f, 0.0f, 35.0f, 0},
      // Daha yakin ve hizli yaklasan dusman (TTI = 440 / 80 = 5.5 s) -> SECILMELI
      {3, -90.0f, 115.0f, -430.0f, 16.0f, -2.0f, 78.0f, 9999},
  };

  ads::FireSolution sol = ads::solveFireControl(env, tracks, 3);
  assert(sol.targetId == 3);
  assert(sol.iffStatus == ads::IFF_HOSTILE);
  assert(sol.fire == true);
  std::printf("[PASS] Test 6: Coklu hedef tehdit onceligi (dost atlandi, en acil dusman id=3 secildi)\n");
}

void test7_PitchLimitsAndRangeGuards() {
  // 7a: Namlu alt limiti (localPitch < 2 deg) -> fire == false
  {
    ads::EnvState env = {0.0f, 0.0f, 0.0f, 0.0f, 15};
    // Taret y=6 m'de, hedef y=2 m'de cok yakinda -> asagi nisangah (< 2 deg)
    ads::TargetTrack lowTarget = {20, 0.0f, 2.0f, -120.0f, 0.0f, 0.0f, 0.0f, 0};
    ads::FireSolution sol = ads::solveFireControl(env, &lowTarget, 1);
    assert(sol.targetId == 20);
    assert(sol.fire == false);
    assert(sol.localPitchDeg >= ads::MIN_PITCH_DEG);
  }

  // 7b: Ates menzili disi (> 750 m ama <= 900 m radar icinde) -> kilitlenir ama fire == false
  {
    ads::EnvState env = {0.0f, 0.0f, 0.0f, 0.0f, 15};
    ads::TargetTrack farTarget = {21, 0.0f, 150.0f, -820.0f, 0.0f, 0.0f, 40.0f, 0};
    ads::FireSolution sol = ads::solveFireControl(env, &farTarget, 1);
    assert(sol.targetId == 21);
    assert(sol.iffStatus == ads::IFF_HOSTILE);
    assert(sol.fire == false);
  }

  // 7c: Radar menzili disi (> 900 m) -> targetId == -1, fire == false
  {
    ads::EnvState env = {0.0f, 0.0f, 0.0f, 0.0f, 15};
    ads::TargetTrack beyondRadar = {22, 0.0f, 150.0f, -950.0f, 0.0f, 0.0f, 50.0f, 0};
    ads::FireSolution sol = ads::solveFireControl(env, &beyondRadar, 1);
    assert(sol.targetId == -1);
    assert(sol.iffStatus == ads::IFF_NONE);
    assert(sol.fire == false);
  }

  // 7d: autoFire bayragi kapali -> kilitlenir ama fire == false
  {
    ads::EnvState env = {0.0f, 0.0f, 0.0f, 0.0f, (uint8_t)(15 & ~ads::FLAG_AUTO_FIRE)};
    ads::TargetTrack target = {23, 0.0f, 140.0f, -400.0f, 0.0f, 0.0f, 40.0f, 0};
    ads::FireSolution sol = ads::solveFireControl(env, &target, 1);
    assert(sol.targetId == 23);
    assert(sol.fire == false);
  }

  std::printf("[PASS] Test 7: Namlu alt limit (<2 deg), menzil disi (>750m/>900m) ve autoFire=0 engelleri\n");
}

}  // namespace

int main() {
  test1_IffVerification();
  test2_StationaryTargetGravity();
  test3_MovingTargetHeavyWind();
  test4_HeavyShipRollPitchStabilization();
  test5_DisableFlagsEffect();
  test6_MultiTargetThreatPriority();
  test7_PitchLimitsAndRangeGuards();

  std::printf("\narduino/tests/test_fire_control.cpp — TUM TESTLER PASS!\n");
  return 0;
}
