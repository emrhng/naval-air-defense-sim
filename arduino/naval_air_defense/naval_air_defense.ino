// Naval Air Defense System - Arduino Uno Firmware (İskelet)
// Sorumlu: Uğur (docs/roles/ugur.md)
// Protokol: docs/PROTOCOL.md (115200 baud, ASCII satır tabanlı)

#include "fire_control.h"

static const int PIN_LED_FIRE = 11;
static const int PIN_LED_LOCK = 12;
static const int PIN_LED_HB = 13;

static char rxBuf[64];
static uint8_t rxLen = 0;

static ads::EnvState currentEnv = {0.0f, 0.0f, 0.0f, 0.0f, 15};
static ads::TargetTrack tracks[ads::MAX_TARGETS];
static int trackCount = 0;

void handleLine(char* line) {
  if (line[0] == 'P' && (line[1] == '\0' || line[1] == '\r')) {
    Serial.println(F("PONG,NAVAL_ADS_UNO,1.0"));
    return;
  }
  if (line[0] == 'Q' && line[1] == ',') {
    long seq = atol(line + 2);
    ads::FireSolution sol = ads::solveFireControl(currentEnv, tracks, trackCount);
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
  Serial.println(F("PONG,NAVAL_ADS_UNO,1.0"));
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      rxBuf[rxLen] = '\0';
      if (rxLen > 0) handleLine(rxBuf);
      rxLen = 0;
    } else if (c != '\r' && rxLen < sizeof(rxBuf) - 1) {
      rxBuf[rxLen++] = c;
    }
  }
}
