# Rol Dosyası: Emirhan — Simülasyon Motoru, Fizik & Arduino Köprüsü (`server/`)

**Branch:** `feat/emirhan`
**İzinli Klasör:** `server/` *(entegrasyon lideri olarak yalnızca birleştirme aşamasında diğer yerlere dokunur)*
**Sözleşme:** `docs/PROTOCOL.md` + `shared/protocol.mjs`

---

## Görevin
Simülasyonun kalbini (`server/src/`) sıfırdan eksiksiz geliştir. İki kritik sorumluluğun var:
1. **Gerçekçi Fizik & Senaryo Motoru** (dalgalı gemi yatışı, rüzgar, dost/düşman uçak dalgaları, kapalı-form mermi uçuşu & yakınlık tapalı çarpışma tespiti).
2. **Hibrit Arduino Uno Köprüsü** (USB'den gerçek Arduino Uno takılıysa `115200` baud gerçek seri porttan konuş; takılı değilse veya kullanıcı seçerse birebir aynı protokolle **Sanal Arduino** çalıştır; her TX/RX satırını WebSocket üzerinden client'taki Seri Monitöre yayınla).

---

## Kurulacak Modüller (`server/src/`)

1. **`virtualArduino.mjs` (Sanal Arduino Uno):**
   - `docs/PROTOCOL.md` Bölüm 2 ve 3'teki **birebir aynı** satır protokolünü (`P`, `E,...`, `T,...`, `Q,...` -> `R,...`) işler.
   - İçinde tam balistik çözücü bulunur:
     - IFF doğrulama (`isFriendlyIff` — dost uçaklara ASLA kilitlenmez ve ateş etmez!).
     - Tehdit önceliklendirme: `ENGAGE_RANGE` (750 m) içinde veya `RADAR_RANGE` (900 m) içinde yaklaşan düşmanlardan en düşük ETA / en yakın olana kilitlenir.
     - İteratif balistik önleme (6 iterasyon): `t = dist / MUZZLE_SPEED`, `P_aim = P_target + V_target * t * leadFlag - 0.5 * a_env * t^2` (rüzgar `windComp` bayrağına, yerçekimi ve önleme `leadComp` bayrağına bağlı).
     - Dünya açısı (`worldYawDeg`, `worldPitchDeg`) + `shipStab` açıksa `worldToShipLocal` ile geminin `rollDeg`/`pitchDeg` yatışına göre ters stabilize edilmiş `localYawDeg`, `localPitchDeg`.
     - `fire = autoFire && locked && dist <= ENGAGE_RANGE && localPitchDeg >= MIN_PITCH_DEG && localPitchDeg <= MAX_PITCH_DEG`.
2. **`serialBridge.mjs` (Gerçek Arduino Uno + Oto-Algılama):**
   - `serialport` ve `@serialport/parser-readline` paketlerini dinamik `import()` ile yükler (Windows'ta kurulamamış olsa bile sunucu çökmez, otomatik `virtual` moda geçer).
   - `listPorts()`: Mevcut COM / `/dev/ttyACM*` / `/dev/ttyUSB*` portlarını döndürür.
   - `autoConnect()`: Portları dener, `115200` baud açar, Uno reset'i için ~1800 ms bekler, `P\n` yollar, `PONG,NAVAL_ADS_UNO` cevabını alınca `mode: 'serial'` olarak kilitler.
   - `queryFrame(env, targets, seq)`:
     - `E,...`, her hedef için `T,...` (en fazla `MAX_TARGETS = 6`), sonra `Q,<seq>` gönderir.
     - Her gönderilen (`TX`) ve alınan (`RX`) satırı `onSerialLog({ type: 'serial', dir, line, ts, mode })` callback'ine basar.
     - Serial timeout (ör. 180 ms) veya bağlantı koparsa güvenli şekilde `virtual` moda düşer, simülasyon asla donmaz.
     - Gerçek gidiş-dönüş süresini (`latencyMs`) ölçer.
3. **`simulation.mjs` (Dünya, Gemi, Uçaklar, Mermiler):**
   - 30 Hz fizik döngüsü (`dt = 1/30`), 15 Hz Arduino sorgu döngüsü.
   - **Gemi yatışı:** Çoklu sinüs dalgası + `seaState` (0..1) ile gerçekçi `rollDeg` (en fazla ±15°) ve `pitchDeg` (en fazla ±7°).
   - **Uçak spawner & yapay zeka:**
     - Başlangıçta otomatik karışık (dost + düşman) senaryo akışı.
     - `spawnWave` komutlarını destekler: `hostile` (2–3 düşman), `friendly` (2 dost), `mixed` (2 düşman + 2 dost), `swarm` (5 düşman birden — tehdit öncelik testi!).
     - Düşmanlar gemiye doğru farklı irtifa (60–240 m) ve hızlarda (35–85 m/s) yaklaşır; dostlar geçerli `FRIENDLY_SAMPLE_CODES` ile güvenli rotadan uçar.
     - Gemiye 35 m'den fazla yaklaşan düşman `hostilesEscaped` sayacını artırır ve `ESCAPE` olayı üretir.
   - **Mermi fiziği:**
     - Arduino'dan `fire === true` geldiğinde taretin gerçek dünya pozisyonundan (`shipLocalToWorld(TURRET_OFFSET, roll, pitch)`) ve taretin gerçek dünya yönünden (`shipLocalToWorld(anglesToDir(localYaw, localPitch), roll, pitch)`) mermi ateşler (saniyede ~7 mermi, gerçek CIWS temposu).
     - *(Önemli! Mermi yönü Arduino'nun döndürdüğü `localYaw`/`localPitch` açılarının geminin o anki yatışıyla dünyaya geri çevrilmesiyle hesaplanır — böylece `shipStab` kapatıldığında gemi sallandıkça mermilerin gerçekten sapıp ıskaladığı canlı görülür!)*
     - Her adımda `vx += windX * WIND_ACCEL_K * dt`, `vy -= GRAVITY * dt`, `vz += windZ * WIND_ACCEL_K * dt`.
     - Mermi hedefe `HIT_RADIUS` (14 m) yaklaşırsa hasar verir, `HIT` / `KILL` olayı üretir, `stats` günceller.
4. **`index.mjs` (HTTP + WebSocket Sunucusu):**
   - Port `3001` (`process.env.PORT || 3001`), `/health` JSON endpoint'i.
   - Tüm istemci komutlarını işler: `setEnv`, `setFlags`, `spawnWave`, `setArduinoMode`, `listPorts`, `togglePause`, `reset`.
   - 20–30 Hz `state` yayını ve anlık `serial` log yayını.

---

## Zorunlu Testler (`server/src/server.test.mjs`)
1. **Dost Ateşi Engeli:** Sadece dost uçaklar varken `fire` daima `false`, `targetId === -1`.
2. **Rüzgar + Hareketli Hedef + Gemi Yatışı Balistik İsabet Testi:** `roll=10°`, `pitch=-5°`, `windX=25 m/s`, `windZ=-15 m/s` altında hareketli düşman uçağına Virtual Arduino'nun verdiği `localYaw`/`localPitch` açısıyla ateşlenen mermi gerçekten `HIT_RADIUS` içine girip hedefi vurmalı!
3. **Rüzgar/Stabilizasyon Kapatma Karşılaştırması:** Aynı senaryoda `windComp=false` veya `shipStab=false` yapıldığında ıskalama mesafesinin bariz şekilde arttığını kanıtla.
4. **Tehdit Önceliği:** İki düşmandan daha yakın/hızlı yaklaşan seçilmeli.

## Bitiş Kriteri
- `npm run test:shared` PASS
- `npm run test:server` PASS
- Sunucu `node server/src/index.mjs` ile hatasız başlar, `/health` 200 döner.
