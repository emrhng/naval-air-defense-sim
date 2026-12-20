// Naval Air Defense System - Arduino Uno Firmware (ATmega328P)
// Sorumlu: Uğur (docs/roles/ugur.md)
// Protokol: docs/PROTOCOL.md (115200 baud, ASCII satır tabanlı, <= 58 byte)
// SRAM Güvenliği: String sınıfı KULLANILMAZ, yalnızca sabit char rxBuf[64] kullanılır.

#include <stdlib.h>
#include <string.h>
#include "fire_control.h"

#if defined(__has_include)
#if __has_include(<Servo.h>)
#include <Servo.h>
#define ADS_USE_SERVO 1
#endif
#endif

// Opsiyonel fiziksel donanım pinleri (bağlı olmasa da güvenli çalışır)
static const uint8_t PIN_SERVO_YAW = 9;
static const uint8_t PIN_SERVO_PITCH = 10;
static const uint8_t PIN_LED_FIRE = 11;
static const uint8_t PIN_LED_LOCK = 12;
static const uint8_t PIN_LED_HB = 13;

static char rxBuf[64];
static uint8_t rxLen = 0;

static ads::EnvState currentEnv = {0.0f, 0.0f, 0.0f, 0.0f, 15};
static ads::TargetTrack tracks[ads::MAX_TARGETS];
static uint8_t trackCount = 0;
static bool hbState = false;

#ifdef ADS_USE_SERVO
static Servo yawServo;
static Servo pitchServo;
static float curServoYaw = 90.0f;
static float curServoPitch = 16.0f;
static float targetServoYaw = 90.0f;
static float targetServoPitch = 16.0f;
static unsigned long lastServoStepMs = 0;
static const unsigned long SERVO_STEP_INTERVAL_MS = 15;
static const float SERVO_MAX_STEP_DEG = 2.0f;

static void stepPhysicalServos() {
  unsigned long now = millis();
  if (now - lastServoStepMs < SERVO_STEP_INTERVAL_MS) return;
  lastServoStepMs = now;

  float dy = targetServoYaw - curServoYaw;
  if (dy > SERVO_MAX_STEP_DEG) dy = SERVO_MAX_STEP_DEG;
  else if (dy < -SERVO_MAX_STEP_DEG) dy = -SERVO_MAX_STEP_DEG;
  curServoYaw += dy;

  float dp = targetServoPitch - curServoPitch;
  if (dp > SERVO_MAX_STEP_DEG) dp = SERVO_MAX_STEP_DEG;
  else if (dp < -SERVO_MAX_STEP_DEG) dp = -SERVO_MAX_STEP_DEG;
  curServoPitch += dp;

  yawServo.write((int)(curServoYaw + 0.5f));
  pitchServo.write((int)(curServoPitch + 0.5f));
}
#endif

static void applyHardwareOutputs(const ads::FireSolution& sol) {
  digitalWrite(PIN_LED_FIRE, sol.fire ? HIGH : LOW);
  digitalWrite(PIN_LED_LOCK, sol.targetId >= 0 ? HIGH : LOW);
  hbState = !hbState;
  digitalWrite(PIN_LED_HB, hbState ? HIGH : LOW);

#ifdef ADS_USE_SERVO
  // localYawDeg [-180..+180] -> Servo [0..180] (hedef açı güncellenir, loop'ta yumuşak sürülür)
  float yawAngle = (sol.localYawDeg + 180.0f) * 0.5f;
  if (yawAngle < 0.0f) yawAngle = 0.0f;
  if (yawAngle > 180.0f) yawAngle = 180.0f;
  targetServoYaw = yawAngle;

  // localPitchDeg [0..85] -> Servo [0..90]
  float pitchAngle = sol.localPitchDeg * (90.0f / 85.0f);
  if (pitchAngle < 0.0f) pitchAngle = 0.0f;
  if (pitchAngle > 90.0f) pitchAngle = 90.0f;
  targetServoPitch = pitchAngle;
#endif
}

static bool parseEnvLine(char* body) {
  char* tokRoll = strtok(body, ",");
  char* tokPitch = strtok(NULL, ",");
  char* tokWindX = strtok(NULL, ",");
  char* tokWindZ = strtok(NULL, ",");
  char* tokFlags = strtok(NULL, ",");
  if (!tokRoll || !tokPitch || !tokWindX || !tokWindZ || !tokFlags) return false;

  currentEnv.rollDeg = (float)atof(tokRoll);
  currentEnv.pitchDeg = (float)atof(tokPitch);
  currentEnv.windX = (float)atof(tokWindX);
  currentEnv.windZ = (float)atof(tokWindZ);
  currentEnv.flags = (uint8_t)atoi(tokFlags);
  trackCount = 0;
  return true;
}

static bool parseTargetLine(char* body) {
  if (trackCount >= ads::MAX_TARGETS) return false;

  char* tokId = strtok(body, ",");
  char* tokX = strtok(NULL, ",");
  char* tokY = strtok(NULL, ",");
  char* tokZ = strtok(NULL, ",");
  char* tokVx = strtok(NULL, ",");
  char* tokVy = strtok(NULL, ",");
  char* tokVz = strtok(NULL, ",");
  char* tokIff = strtok(NULL, ",");
  if (!tokId || !tokX || !tokY || !tokZ || !tokVx || !tokVy || !tokVz || !tokIff) {
    return false;
  }

  ads::TargetTrack& t = tracks[trackCount++];
  t.id = atoi(tokId);
  t.x = (float)atof(tokX);
  t.y = (float)atof(tokY);
  t.z = (float)atof(tokZ);
  t.vx = (float)atof(tokVx);
  t.vy = (float)atof(tokVy);
  t.vz = (float)atof(tokVz);
  t.iffCode = atoi(tokIff);
  return true;
}

static void handleLine(char* line) {
  if (line[0] == 'P' && (line[1] == '\0' || line[1] == '\r')) {
    Serial.println(F("PONG,NAVAL_ADS_UNO,1.0"));
    return;
  }

  if (line[0] == 'E' && line[1] == ',') {
    parseEnvLine(line + 2);
    return;
  }

  if (line[0] == 'T' && line[1] == ',') {
    parseTargetLine(line + 2);
    return;
  }

  if (line[0] == 'Q' && line[1] == ',') {
    long seq = atol(line + 2);
    ads::FireSolution sol = ads::solveFireControl(currentEnv, tracks, trackCount);
    applyHardwareOutputs(sol);

    Serial.print(F("R,"));
    Serial.print(seq);
    Serial.print(',');
    Serial.print(sol.targetId);
    Serial.print(',');
    Serial.print(sol.iffStatus);
    Serial.print(',');
    Serial.print(sol.worldYawDeg, 2);
    Serial.print(',');
    Serial.print(sol.worldPitchDeg, 2);
    Serial.print(',');
    Serial.print(sol.localYawDeg, 2);
    Serial.print(',');
    Serial.print(sol.localPitchDeg, 2);
    Serial.print(',');
    Serial.print(sol.fire ? 1 : 0);
    Serial.print(',');
    Serial.print(sol.etaMs);
    Serial.print(',');
    Serial.println(sol.leadDist, 1);

    trackCount = 0;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED_FIRE, OUTPUT);
  pinMode(PIN_LED_LOCK, OUTPUT);
  pinMode(PIN_LED_HB, OUTPUT);
  digitalWrite(PIN_LED_FIRE, LOW);
  digitalWrite(PIN_LED_LOCK, LOW);
  digitalWrite(PIN_LED_HB, LOW);

#ifdef ADS_USE_SERVO
  yawServo.attach(PIN_SERVO_YAW);
  pitchServo.attach(PIN_SERVO_PITCH);
  yawServo.write(90);
  pitchServo.write(16);
#endif

  Serial.println(F("PONG,NAVAL_ADS_UNO,1.0"));
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      rxBuf[rxLen] = '\0';
      if (rxLen > 0) {
        handleLine(rxBuf);
      }
      rxLen = 0;
    } else if (c != '\r') {
      if (rxLen < sizeof(rxBuf) - 1) {
        rxBuf[rxLen++] = c;
      } else {
        // Tampon taşmasına karşı satırı güvenli sıfırla
        rxLen = 0;
      }
    }
  }
#ifdef ADS_USE_SERVO
  stepPhysicalServos();
#endif
}
