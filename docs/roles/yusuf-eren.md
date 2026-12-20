# Rol Dosyası: Yusuf Eren — Radar Ekranı, Kontrol Paneli & Arduino Seri Monitörü (`client/src/radar/`)

**Branch:** `feat/yusuf-eren`
**İzinli Klasör:** `client/src/radar/`
**Sözleşme:** `docs/PROTOCOL.md` Bölüm 3, 4 ve 5

---

## Görevin
Sistemin komuta-kontrol merkezini (`client/src/radar/`) geliştir:
1. Askeri gemi görünümünde **dönen PPI Radar Ekranı** (Canvas 2D),
2. **Canlı Arduino Uno TX/RX Seri Paket Monitörü** (hocaya verilerin gerçekten Arduino'ya gidip hesaplanıp döndüğünü gösteren en güçlü kanıt!),
3. **Ortam, Balistik Bayrak ve Saldırı Dalgası Kontrolleri** (rüzgar, deniz dalgası, rüzgar/gemi stabilizasyonu aç-kapa, dost/düşman dalgası gönderme, Gerçek Uno / Sanal Uno port seçimi),
4. **Telemetri & İsabet İstatistik Kartları**.

Sunucu kapalıyken bile `npm run dev:client` açtığında otomatik `mockFeed` çalışır; yani kimseyi beklemeden tarayıcıda canlı görerek geliştirebilirsin!

---

## Korunması Gereken Giriş Noktası (`client/src/radar/index.js`)
`client/src/main.js` senin modülünü şu arayüzle çağırır — bu imzayı bozma:
```js
export function createRadarHud(containerElement, sendCommand) {
  return {
    update(state) {},          // her state paketinde (20-30 Hz) çağrılır
    pushSerialLog(entry) {},   // { dir: 'TX'|'RX', line, ts, mode }
    setPorts(ports) {},        // [{ path, manufacturer }]
    dispose() {},
  };
}
```
İstediğin kadar yardımcı dosya oluşturabilirsin (`client/src/radar/ppiCanvas.js`, `controls.js`, `serialMonitor.js`, `radar.css` vb.).

---

## Özellik Gereksinimleri

### 1. Askeri PPI Radar Ekranı (`ppiCanvas.js` — Canvas 2D)
- **Dönen yeşil tarama çizgisi (sweep)** + arkasında solan fosfor konisi (afterglow).
- **Menzil halkaları:** 300 m, 600 m, 750 m (kesikli turuncu — ateş/angajman sınırı), 900 m (dış radar sınırı) + pusula işaretleri (`N 0°`, `E 90°`, `S 180°`, `W 270°`).
- **Taret bakış ışını:** `state.ship.turret.worldYawDeg` yönünde ince parlak çizgi (ateş ediyorken sarı/kırmızı).
- **Rüzgar vektör oku:** Radar köşesinde rüzgarın yönü ve şiddetini (`m/s`) gösteren küçük ok.
- **Hedef işaretleri (blips):**
  - Koordinat eşlemesi: `px = cx + (t.x / 900) * R`, `py = cy + (t.z / 900) * R` (`-Z` kuzey yani radarın üstü!).
  - **Düşman (`HOSTILE`):** Kırmızı üçgen/elmas + hız vektör çizgisi + `callsign`, irtifa (`Y m`) ve mesafe etiketi.
  - **Dost (`FRIEND`):** Camgöbeği/yeşil kare veya daire + `IFF OK` etiketi.
  - **Kilitli hedef (`t.id === state.ship.turret.lockedTargetId`):** Dönen/yanıp sönen kırmızı hedef kilidi çerçevesi + `LOCKED` etiketi.
- **Mermi noktaları:** Aktif mermiler küçük parlak sarı noktalar halinde radarda da aksın.

### 2. Arduino Uno Bağlantı & Balistik Kontrol Paneli (`controls.js`)
- **Arduino Mod Seçici:**
  - Mevcut durumu rozet olarak göster: `GERÇEK UNO (COM3)` (yeşil), `SANAL UNO` (mavi) veya `MOCK` (sarı), yanında canlı gecikme (`latencyMs ms`).
  - Port yenileme butonu (`sendCommand({ type: 'listPorts' })`), port dropdown'u ve mod butonları (`Oto`, `Gerçek Serial`, `Sanal Uno`) -> `sendCommand({ type: 'setArduinoMode', mode, port })`.
- **Balistik Modül Anahtarları (Hocaya kıyaslamalı demo için!):**
  - 4 adet toggle switch (`sendCommand({ type: 'setFlags', ... })`):
    - **Otomatik Ateş (`autoFire`)**
    - **Rüzgar Düzeltmesi (`windComp`)**
    - **Gemi Stabilizasyonu (`shipStab`)**
    - **Hedef Önleme + Yerçekimi (`leadComp`)**
- **Ortam Kaydırıcıları (`sendCommand({ type: 'setEnv', ... })`):**
  - Rüzgar X (`-35 .. +35 m/s`)
  - Rüzgar Z (`-35 .. +35 m/s`)
  - Deniz Dalgası / Sea State (`0.0 .. 1.0`)
- **Senaryo / Dalga Butonları:**
  - `Düşman Yolla` (`spawnWave: 'hostile'`)
  - `Dost Yolla` (`spawnWave: 'friendly'`)
  - `Karışık Dalga` (`spawnWave: 'mixed'`)
  - `Sürü Saldırısı` (`spawnWave: 'swarm'`)
  - `Duraklat / Devam` (`togglePause`) ve `Sıfırla` (`reset`)

### 3. Canlı Telemetri & Hedef Tablosu
- **Gemi & Taret Kartı:** Gemi Roll / Pitch açıları (küçük yapay ufuk çubuğu çok şık olur!), Dünya Yaw/Pitch vs. Stabilize Lokal Servo Yaw/Pitch farkı, ETA (ms), Önleme Mesafesi (`leadDist m`).
- **İsabet İstatistikleri:** Atış, İsabet, İmha, **Dost Ateşi (0 olmalı — yeşil/kırmızı uyarı)**, Kaçan Düşman.
- **Aktif Hedef Listesi:** Tablo halinde ID, IFF (`DOST` / `DÜŞMAN`), Mesafe, Hız, İrtifa, Durum (`KİLİTLİ` / `TAKİP` / `GÜVENLİ`).

### 4. Canlı Arduino TX/RX Seri Monitörü (`serialMonitor.js`)
- Terminal görünümünde canlı akan paket logu (`TX` camgöbeği = PC -> Arduino, `RX` parlak yeşil = Arduino -> PC).
- Duraklat / Temizle butonları (sunumda hocaya bir `TX` + `RX` satırını dondurup açıklamak için çok faydalı!).
- Performans için en fazla son 60 satırı DOM'da tut.

---

## Bitiş Kriteri
- `npm run test:shared` PASS
- `npm run build` (`client` Vite production build) **0 hata** ile tamamlanır.
- `client/src/radar/index.js` dışarıya `createRadarHud` export eder; tüm kontroller `sendCommand` ile `docs/PROTOCOL.md` formatında komut gönderir.
- Responsive ve taşmayan koyu askeri HUD tasarımı (tüm CSS sınıfları `.radar-` ön ekiyle çakışmasız olsun).
