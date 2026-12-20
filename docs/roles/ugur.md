# Rol Dosyası: Uğur — Arduino Uno Ateş Kontrol, IFF & Balistik Beyni (`arduino/`)

**Branch:** `feat/ugur`
**İzinli Klasör:** `arduino/`
**Sözleşme:** `docs/PROTOCOL.md` Bölüm 1, 2 ve 3

---

## Görevin
Projenin gerçek **Arduino Uno (ATmega328P — 32 KB Flash, 2 KB SRAM)** ateş kontrol yazılımını ve C++ balistik/IFF çekirdeğini eksiksiz geliştir.
Bu kod hem sınavda gerçek Arduino Uno'ya yüklenecek hem de PC'de C++ birim testleriyle doğrulanacak.

---

## Kurulacak / Tamamlanacak Dosyalar (`arduino/`)

### 1. `arduino/naval_air_defense/fire_control.h` (Saf C++, Arduino + PC Ortak)
`docs/PROTOCOL.md` kurallarına **birebir** uyarak aşağıdakileri uygula:
- **IFF Doğrulama (`isFriendlyIff(int code)`):**
  - `code >= 1000 && code <= 9999 && (code % 97 == 42)` → `IFF_FRIEND (1)`, aksi halde `IFF_HOSTILE (2)`.
  - Dost uçaklara **ASLA** kilitlenme ve ateş etme!
- **Tehdit Önceliklendirme (`selectPriorityTarget`):**
  - Tüm `targets[0..count-1]` içinden yalnızca `HOSTILE` ve `RADAR_RANGE (900 m)` içindekileri değerlendir.
  - En tehlikeli hedefi seç: gemiye doğru yaklaşma hızı (`closingSpeed`) + mesafe bazlı **en düşük tahmini varış süresi (ETA)** veya en kısa mesafe (öncelik `ENGAGE_RANGE = 750 m` içindeki hedeflerde).
- **3D Koordinat & Gemi Yatış Dönüşümü:**
  - Taretin dünya pozisyonunu geminin `rollDeg` ve `pitchDeg` açılarıyla hesapla: `shipLocalToWorld({TURRET_X, TURRET_Y, TURRET_Z}, roll, pitch)` (`shipStab` kapalıysa `0, 0`).
  - İteratif balistik çözücü (6 iterasyon):
    - `dx = tx - mx`, `dy = ty - my`, `dz = tz - mz`
    - Başlangıç `t = dist / MUZZLE_SPEED`
    - Her iterasyonda:
      - `leadComp` açıksa: `px = tx + vx * t`, `py = ty + vy * t`, `pz = tz + vz * t` (kapalıysa hedef anlık konumu)
      - `windComp` açıksa: rüzgar ivmesini telafi et -> `px -= 0.5f * (windX * WIND_ACCEL_K) * t * t`, `pz -= 0.5f * (windZ * WIND_ACCEL_K) * t * t`
      - `leadComp` açıksa: yerçekimi düşüşünü telafi et -> `py += 0.5f * GRAVITY * t * t`
      - Yeni mesafe `aimDist = sqrt((px-mx)^2 + (py-my)^2 + (pz-mz)^2)` ve `t = aimDist / MUZZLE_SPEED` (clamped `0.05f .. 6.0f`).
    - Dünya birim nişan vektörü `u_world = (px-mx, py-my, pz-mz) / aimDist` -> `worldYawDeg`, `worldPitchDeg`.
  - **Gemi Stabilizasyonu (`worldToShipLocal`):**
    - `shipStab` açıksa `u_local = worldToShipLocal(u_world, env.rollDeg, env.pitchDeg)` (önce `R_x(-pitch)`, sonra `R_z(+roll)`).
    - `shipStab` kapalıysa `u_local = u_world`.
    - `localYawDeg = atan2(lx, -lz) * RAD2DEG`, `localPitchDeg = atan2(ly, hypot(lx, lz)) * RAD2DEG`.
- **Ateş Kararı (`fire`):**
  - `autoFire` açık, geçerli düşman kilitli, mesafe `<= ENGAGE_RANGE (750 m)`, `localPitchDeg >= MIN_PITCH_DEG (2°)` ve `localPitchDeg <= MAX_PITCH_DEG (85°)` ise `fire = true`, aksi halde `false`.
  - `etaMs = (int)(t * 1000.0f + 0.5f)`, `leadDist` = önleme noktası ile hedefin anlık konumu arası mesafe (metre).

### 2. `arduino/naval_air_defense/naval_air_defense.ino` (Arduino Uno Firmware)
- **ASLA `String` sınıfı kullanma** (2 KB SRAM'de heap parçalanması yaratır). Sabit `char rxBuf[64]` + `strtok`/`atof`/`atoi` kullan.
- **115200 baud** seri protokol:
  - `P` → `PONG,NAVAL_ADS_UNO,1.0`
  - `E,<roll>,<pitch>,<windX>,<windZ>,<flags>` → `currentEnv` güncelle ve `trackCount = 0` sıfırla.
  - `T,<id>,<x>,<y>,<z>,<vx>,<vy>,<vz>,<iff>` → `trackCount < MAX_TARGETS` ise `tracks[trackCount++]` ekle.
  - `Q,<seq>` → `solveFireControl(...)` çalıştır ve `R,<seq>,<targetId>,<iffStatus>,<worldYaw>,<worldPitch>,<localYaw>,<localPitch>,<fire>,<etaMs>,<leadDist>` yazdır.
- **Opsiyonel Fiziksel Donanım Çıkışları:**
  - `D11` (`PIN_LED_FIRE`): `sol.fire ? HIGH : LOW`
  - `D12` (`PIN_LED_LOCK`): `sol.targetId >= 0 ? HIGH : LOW`
  - `D13` (`PIN_LED_HB`): Her `Q` paketinde toggle (canlı çalışma göstergesi)
  - Opsiyonel `Servo.h` ile `D9` (Yaw `0..180°` mapped from `-180..+180`) ve `D10` (Pitch `0..90°` mapped from `0..85°`) — `#if __has_include(<Servo.h>)` ile koşullu dahil et (ve `arduino-cli lib install Servo` kuruluysa aktif olsun) ki kütüphane olmasa bile `.ino` her ortamda 0 hatayla derlensin!

### 3. `arduino/tests/test_fire_control.cpp` (Kapsamlı Doğrulama)
En az şu 6 senaryoyu gerçek mermi uçuş simülasyonuyla doğrula:
1. IFF testi: Geçerli dost kodları (`1012, 1109, 1400`) asla kilitlenmez; `0` ve sahte kodlar düşman sayılır.
2. Durgun hedef + yerçekimi: Hesaplanan açıyla fırlatılan mermi hedefi `< 2 m` hata ile vurur.
3. Hızlı çapraz uçan düşman + şiddetli rüzgar (`windX=25, windZ=-18`): Hesaplanan açıyla fırlatılan mermi hedefi `< 3 m` hata ile vurur!
4. Gemi ağır yatış (`roll=14°, pitch=-6°`): `localYaw`/`localPitch` dünya eksenine geri çevrildiğinde `worldYaw`/`worldPitch` ile `< 0.1°` hata verir ve hedefi vurur.
5. `shipStab=0` ve `windComp=0` bayrakları kapatıldığında düzeltmenin gerçekten devre dışı kaldığını doğrula.
6. Çoklu hedef (1 dost + 2 düşman): Dostu yok sayar, daha tehlikeli (daha yakın/hızlı yaklaşan) düşmana kilitlenir.
7. Namlu alt limit (`localPitch < 2°`) veya menzil dışı (`> 750 m`) iken `fire == false`.

---

## Bitiş Kriteri
- `npm run test:shared` PASS
- `npm run test:arduino` PASS (hem C++ birim testi hem `arduino-cli compile --fqbn arduino:avr:uno` 0 hata ile derlenir; Uno Flash < %85, SRAM < %75)
- Opsiyonel olarak fiziksel Arduino Uno takılıysa `arduino/README-UPLOAD.md` içine 2 satırlık `arduino-cli upload` komutu ekle.
