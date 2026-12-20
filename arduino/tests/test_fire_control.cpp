#include <cassert>
#include <cstdio>
#include "../naval_air_defense/fire_control.h"

int main() {
  assert(ads::isFriendlyIff(1012) == true);
  assert(ads::isFriendlyIff(0) == false);
  assert(ads::isFriendlyIff(1234) == false);

  ads::EnvState env = {0.0f, 0.0f, 0.0f, 0.0f, 15};
  ads::TargetTrack t = {1, 0.0f, 120.0f, -400.0f, 0.0f, 0.0f, 30.0f, 0};
  ads::FireSolution sol = ads::solveFireControl(env, &t, 1);
  assert(sol.targetId == 1);
  assert(sol.iffStatus == ads::IFF_HOSTILE);

  std::printf("arduino smoke test PASS (Uğur buraya kapsamlı balistik testleri ekleyecek)\n");
  return 0;
}
