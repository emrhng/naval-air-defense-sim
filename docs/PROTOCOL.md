# Ortak Teknik Sözleşme (`PROTOCOL.md`)

> **KURAL:** Bu dosya projenin değiştirilemez anayasasıdır. 4 ekip üyesi (Emirhan, Uğur, Yusuf Kaan, Yusuf Eren) bu sözleşmeye birebir uyar. Sözleşmeyi yalnız Entegrasyon Lideri (Emirhan) güncelleyebilir.

---

## 1. Koordinat Sistemi ve Birimler

Sağ-el, **Y-yukarı** sistemi (Three.js ile birebir uyumlu, tüm uzunluklar **metre**, hızlar **m/s**, açılar **derece**):

- **Orijin `(0, 0, 0)`:** Deniz yüzeyinde geminin merkezi.
- **`+X`:** Doğu (geminin sancak / sağ tarafı).
- **`+Y`:** Yukarı (irtifa).
- **`-Z`:** Kuzey (geminin pruvası / ön yönü), **`+Z`:** Güney (kıç tarafı).
- **Taret konumu (gemi lokal ekseni):** `(0, 6.0, -4.0)` m.

### Açılar (Derece)
- **`yawDeg` (Yatay / Azimuth):** `0°` = Kuzey (`-Z`), `+90°` = Doğu (`+X`), `±180°` = Güney (`+Z`), `-90°` = Batı (`-X`).
  - Yön vektöründen açıya: `yawDeg = atan2(dx, -dz) * 180 / PI`
  - Açıdan birim yön vektörüne:
    - `ux = sin(yaw) * cos(pitch)`
    - `uy = sin(pitch)`
    - `uz = -cos(yaw) * cos(pitch)`
- **`pitchDeg` (Dikey / Elevation):** `0°` = Ufuk, `+90°` = Tam dik yukarı (`+Y`).
  - `pitchDeg = atan2(dy, sqrt(dx*dx + dz*dz)) * 180 / PI`
- **Gemi Yatışı (`ship.rollDeg`, `ship.pitchDeg`):**
  - `+rollDeg`: Sancağa (sağa, `+X` aşağı) yatma.
  - `+pitchDeg`: Pruvanın (önün, `-Z`) yukarı kalkması.
- **Taret Lokal Açı Limitleri:**
  - `localYawDeg ∈ [-135, +135]` (270° ön/yan sektör; arka 90° köprüüstü ölü bölgesi)
  - `localPitchDeg ∈ [2, 85]` (güverteye/suya ateş engeli)

---

## 2. Fizik ve IFF Sabitleri (`shared/protocol.mjs`)

| Sabit | Değer | Açıklama |
| :--- | :--- | :--- |
| `GRAVITY` | `9.81` m/s² | Yerçekimi (`-Y`) |
| `MUZZLE_SPEED` | `450.0` m/s | Mermi çıkış hızı |
| `WIND_ACCEL_K` | `0.95` 1/s | Rüzgar ivme katsayısı: `a_wind = (windX * 0.95, 0, windZ * 0.95)` |
| `RADAR_RANGE` | `900.0` m | Radar tespit menzili |
| `ENGAGE_RANGE` | `750.0` m | Ateş açma menzili |
| `HIT_RADIUS` | `14.0` m | Yakınlık tapalı (proximity fuse) isabet yarıçapı |
| `TURRET_OFFSET` | `{ x: 0, y: 6.0, z: -4.0 }` | Gemide taret konumu |
| `MAX_TARGETS` | `6` | Aynı anda Arduino'ya gönderilen maksimum iz |

### Kapalı-Form Mermi Hareketi (Arduino + Simülasyon %100 Eşit)
Mermi taret namlusundan `V0 = MUZZLE_SPEED * u` hızıyla çıkar. `t` saniye sonraki konumu:
```text
x(t) = x0 + vx0 * t + 0.5 * (windX * WIND_ACCEL_K) * t^2
y(t) = y0 + vy0 * t - 0.5 * GRAVITY * t^2
z(t) = z0 + vz0 * t + 0.5 * (windZ * WIND_ACCEL_K) * t^2
```
Arduino balistik çözücüsü 4–6 iterasyonla `t` uçuş süresini bularak `P_aim = P_target + V_target * t - 0.5 * a_env * t^2` noktasına nişan alır.

### IFF (Dost / Düşman) Doğrulama Kuralı
- `iffCode` pozitif tam sayıdır (`0` = transponder kapalı).
- **DOST (`1`):** `iffCode >= 1000 && iffCode <= 9999 && (iffCode % 97 === 42)`
  - Geçerli dost örnekleri: `1012, 1109, 1206, 1303, 1400, 1497`
- **DÜŞMAN (`2`):** Diğer tüm kodlar (`0` veya geçersiz/sahte kodlar).

### Gemi Stabilizasyonu (Dünya → Gemi Lokal Dönüşümü)
Dünya birim nişan vektörü `u_world = (ux, uy, uz)` geminin `rollDeg` (Z ekseni etrafında `-roll` dönüşü: sağa yatış `+rollDeg` ise local `+X` aşağı iner) ve `pitchDeg` (`+X` ekseni etrafında `+pitchDeg`: pruva `-Z` yukarı kalkar) açılarının **tersi** ile döndürülerek `u_local` elde edilir:
1. Gemi → Dünya dönüşümü: önce `R_z(-roll)`, sonra `R_x(+pitch)` (Three.js Euler `'XYZ'` sırası: `rotation.x = +pitchRad`, `rotation.z = -rollRad`).
2. Dünya → Gemi Lokal (tersi): önce `R_x(-pitch)`, sonra `R_z(+roll)`.
3. `localYawDeg = atan2(lx, -lz) * 180 / PI`, `localPitchDeg = atan2(ly, sqrt(lx*lx + lz*lz)) * 180 / PI`.

---

## 3. Arduino Uno Serial Protokolü

- **Baud rate:** `115200` (8N1, `\n` satır sonu).
- **Tampon kuralı:** Arduino Uno'nun RX tamponu **64 byte** olduğu için her satır **<= 58 byte** tutulur.

### Kimlik Doğrulama
- PC → Arduino: `P\n`
- Arduino → PC: `PONG,NAVAL_ADS_UNO,1.0\n`

### Her Tick'te PC → Arduino (10–20 Hz)
1. Ortam & Gemi:
   ```text
   E,<rollDeg>,<pitchDeg>,<windX>,<windZ>,<flags>\n
   ```
   - `flags` bitmask:
     - `bit 0 (1)`: `autoFire` (1 = otomatik ateş aktif)
     - `bit 1 (2)`: `windComp` (1 = rüzgar düzeltmesi aktif)
     - `bit 2 (4)`: `shipStab` (1 = gemi yatış stabilizasyonu aktif)
     - `bit 3 (8)`: `leadComp` (1 = hedef hız önlemesi + yerçekimi aktif)
     - Varsayılan hepsi açık = `15`.
2. Her hedef için (0..6 satır):
   ```text
   T,<id>,<x>,<y>,<z>,<vx>,<vy>,<vz>,<iffCode>\n
   ```
   *(Sayılar 1 ondalık basamakla gönderilir: ör. `T,3,240.5,145.0,-480.2,-35.0,-2.0,42.5,0`)*
3. Çözüm İsteği:
   ```text
   Q,<seq>\n
   ```

### Arduino → PC Cevap (`Q` alınınca hemen)
```text
R,<seq>,<targetId>,<iffStatus>,<worldYaw>,<worldPitch>,<localYaw>,<localPitch>,<fire>,<etaMs>,<leadDist>\n
```
- `targetId`: Kilitlenen düşman ID'si, yoksa `-1`.
- `iffStatus`: `0=NONE, 1=FRIEND, 2=HOSTILE`.
- `fire`: `1` ateş, `0` bekle.
- `etaMs`: Tahmini mermi uçuş süresi (ms, tam sayı).
- `leadDist`: Hedef önleme mesafesi (m, 1 ondalık).

### Opsiyonel Fiziksel Uno Pinleri (Bağlı olmasa da kod güvenli çalışır)
- `D9`: Yaw Servo (0–180°, `localYaw` map)
- `D10`: Pitch Servo (0–90°, `localPitch` map)
- `D11`: Ateş LED / Buzzer (`fire == 1` iken HIGH)
- `D12`: Düşman Kilit LED (`targetId != -1` iken HIGH)
- `D13`: Dahili LED (heartbeat / seri veri alımı)

---

## 4. WebSocket Protokolü (`ws://localhost:3001`)

### Sunucu → İstemci (`type: "state"`, 20–30 Hz)
```json
{
  "type": "state",
  "simTime": 12.45,
  "arduino": {
    "mode": "virtual",
    "connected": true,
    "port": null,
    "latencyMs": 1.2,
    "lastSeq": 248,
    "flags": { "autoFire": true, "windComp": true, "shipStab": true, "leadComp": true }
  },
  "environment": {
    "windX": 14.0,
    "windZ": -6.0,
    "seaState": 0.6,
    "paused": false
  },
  "ship": {
    "rollDeg": 4.2,
    "pitchDeg": -1.8,
    "turretOffset": { "x": 0, "y": 6, "z": -4 },
    "turret": {
      "worldYawDeg": 24.5,
      "worldPitchDeg": 18.2,
      "localYawDeg": 26.1,
      "localPitchDeg": 16.9,
      "firing": true,
      "lockedTargetId": 3,
      "etaMs": 1620,
      "leadDist": 76.5
    }
  },
  "targets": [
    {
      "id": 3,
      "callsign": "BOGEY-03",
      "x": 240.5, "y": 145.0, "z": -480.2,
      "vx": -35.0, "vy": -2.0, "vz": 42.5,
      "iffCode": 0,
      "iffStatus": "HOSTILE",
      "distance": 556.0,
      "hp": 100
    }
  ],
  "projectiles": [
    { "id": 91, "x": 45.2, "y": 22.1, "z": -110.4, "vx": 120.0, "vy": 88.0, "vz": -250.0 }
  ],
  "events": [
    { "id": 12, "kind": "HIT", "x": 210.0, "y": 140.0, "z": -420.0, "targetId": 3, "simTime": 12.4 }
  ],
  "stats": {
    "shotsFired": 42,
    "hits": 9,
    "kills": 3,
    "friendlyFire": 0,
    "hostilesEscaped": 0
  }
}
```

### Sunucu → İstemci (`type: "serial"`, her Arduino paketinde)
```json
{
  "type": "serial",
  "dir": "TX",
  "line": "E,4.2,-1.8,14.0,-6.0,15",
  "ts": 1734672000123,
  "mode": "virtual"
}
```

### İstemci → Sunucu Komutları (`sendCommand(cmd)`)
- `{ "type": "setEnv", "windX": 20, "windZ": -10, "seaState": 0.8 }`
- `{ "type": "setFlags", "autoFire": true, "windComp": true, "shipStab": true, "leadComp": true }`
- `{ "type": "spawnWave", "kind": "hostile" | "friendly" | "mixed" | "swarm" }`
- `{ "type": "setArduinoMode", "mode": "auto" | "serial" | "virtual", "port": "COM3" }`
- `{ "type": "listPorts" }` (sunucu `{ "type": "ports", "ports": [...] }` döner)
- `{ "type": "togglePause" }` / `{ "type": "reset" }`

---

## 5. İstemci Modül Arayüzleri (Sıfır Çakışma Sınırı)

- **Yusuf Kaan (`client/src/scene3d/index.js`):**
  ```js
  export function createScene3D(containerElement) {
    return {
      update(state) {},     // her state frame'inde çağrılır
      setCamera(mode) {},   // 'orbit' | 'deck' | 'turret' | 'chase'
      resize() {},
      dispose() {}
    };
  }
  ```
- **Yusuf Eren (`client/src/radar/index.js`):**
  ```js
  export function createRadarHud(containerElement, sendCommand) {
    return {
      update(state) {},          // her state frame'inde çağrılır
      pushSerialLog(entry) {},   // { dir: 'TX'|'RX', line, ts, mode }
      setPorts(ports) {},        // kullanılabilir seri port listesi
      dispose() {}
    };
  }
  ```
