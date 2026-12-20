# Arduino Uno Yükleme Kılavuzu (`arduino-cli`)

## 1. Bağlı Kartı ve Portu Gör
```bash
arduino-cli board list
```

## 2. Derle ve Yükle
Linux (`/dev/ttyACM0` veya `/dev/ttyUSB0`):
```bash
arduino-cli compile --fqbn arduino:avr:uno arduino/naval_air_defense
arduino-cli upload -p /dev/ttyACM0 --fqbn arduino:avr:uno arduino/naval_air_defense
```

Windows (`COM3` yerine kendi portunu yaz):
```powershell
arduino-cli compile --fqbn arduino:avr:uno arduino/naval_air_defense
arduino-cli upload -p COM3 --fqbn arduino:avr:uno arduino/naval_air_defense
```

## 3. Pin Bağlantıları (Opsiyonel)
- `D9`: Yaw Servo (0–180°)
- `D10`: Pitch Servo (0–90°)
- `D11`: Ateş LED / Buzzer (`fire == 1`)
- `D12`: Düşman Kilit LED (`targetId != -1`)
- `D13`: Dahili Heartbeat LED (her `Q` paketinde yanıp söner)
