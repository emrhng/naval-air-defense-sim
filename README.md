# Naval Air Defense Sim — Arduino Uno Hava Savunma Simülasyonu

Deniz üstündeki dalgalarla sallanan bir gemideki **uçaksavar (CIWS)** sisteminin, **gerçek Arduino Uno** (veya kartsız Sanal Arduino modu) üzerinden **IFF (Dost/Düşman tespiti), rüzgar düzeltmesi, yerçekimi ve gemi yatış stabilizasyonu** hesaplayarak yaklaşan düşman uçaklarını vurduğu 3D + Radar simülasyonu.

---

## Ekip İçin 3 Adımda Başlangıç

### 1. Repoyu İndir (Terminal / PowerShell)
```bash
git clone https://github.com/emrhng/naval-air-defense-sim.git
cd naval-air-defense-sim
```

### 2. AI Agent'ını Bu Klasörde Aç (`agy` veya `codex`)
Klasör içindeyken kendi adını yaz:
- **Emirhan:** `başlat - emirhan`
- **Uğur:** `başlat - uğur`
- **Yusuf Kaan:** `başlat - yusuf kaan`
- **Yusuf Eren:** `başlat - yusuf eren`

Agent otomatik olarak ortamını kontrol eder, eksik paketleri kurar, kendi branch'ine geçer, kendi parçasını geliştirir ve test eder.

### 3. Canlı Çalıştır
- **Sadece arayüzü (Mock veriyle, sunucusuz) görmek için:**
  ```bash
  npm run dev:client
  ```
  Tarayıcıda aç: `http://localhost:5173`
- **Tüm sistemi (Sunucu + Arduino Uno + 3D + Radar) birlikte çalıştırmak için:**
  ```bash
  npm run dev
  ```

---

## Mimari Özeti
- **`arduino/` (Uğur):** Gerçek Arduino Uno `.ino` firmware + ortak C++ balistik/IFF/stabilizasyon çekirdeği.
- **`server/` (Emirhan):** Fizik motoru (dalga, rüzgar, uçak dalgaları, mermi isabeti) + USB Serial / Sanal Arduino köprüsü + WebSocket.
- **`client/src/scene3d/` (Yusuf Kaan):** Three.js 3D deniz, sallanan gemi, gyro-stabilize uçaksavar, uçaklar, izli mermiler, patlamalar.
- **`client/src/radar/` (Yusuf Eren):** Dönen PPI radar ekranı, rüzgar/dalga/saldırı kontrolleri, canlı Arduino TX/RX seri paket monitörü.
- **`docs/PROTOCOL.md`:** Herkesin uyduğu ortak teknik sözleşme.
