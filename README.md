# Naval Air Defense Sim — Arduino Uno Hava Savunma Simülasyonu

Deniz üstündeki dalgalarla sallanan bir gemideki **uçaksavar (CIWS)** sisteminin, **gerçek Arduino Uno** (veya kartsız Sanal Arduino modu) üzerinden **IFF (Dost/Düşman tespiti), rüzgar düzeltmesi, yerçekimi ve gemi yatış stabilizasyonu** hesaplayarak yaklaşan düşman uçaklarını vurduğu 3D + Radar simülasyonu.

---

## Ekip İçin 2 Adımda Başlangıç (Windows — Git/Node Kurulu Olmasa Bile!)

### 1. PowerShell Aç ve Tek Satırı Yapıştır
```powershell
irm https://raw.githubusercontent.com/emrhng/naval-air-defense-sim/main/setup.ps1 | iex
```
*(Bu komut Git, GitHub CLI ve Node.js yoksa otomatik kurar, tarayıcıdan GitHub hesabına giriş yaptırır, Git kimliğini ayarlar, repoyu `git clone` ile indirir ve paketleri yükler.)*

### 2. Aynı Klasörde Agent'ı (`agy` veya `codex`) Aç ve İsmini Yaz
- **Emirhan:** `başlat - emirhan`
- **Uğur:** `başlat - uğur`
- **Yusuf Kaan:** `başlat - yusuf kaan`
- **Yusuf Eren:** `başlat - yusuf eren`

Agent otomatik olarak ortamını kontrol eder, kendi parçasını geliştirir, test eder ve teslim paketini (`git push` veya `handoff/<isim>.bundle/.zip`) hazırlar.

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
- **FreeCAD prototipiyle birlikte (Linux, repoya erişim gerekir):**
  ```bash
  git submodule update --init
  ./prototype/start_all.sh
  ```

---

## Mimari Özeti
- **`arduino/` (Uğur):** Gerçek Arduino Uno `.ino` firmware + ortak C++ balistik/IFF/stabilizasyon çekirdeği.
- **`server/` (Emirhan):** Fizik motoru (dalga, rüzgar, uçak dalgaları, mermi isabeti) + USB Serial / Sanal Arduino köprüsü + WebSocket.
- **`client/src/scene3d/` (Yusuf Kaan):** Three.js 3D deniz, sallanan gemi, gyro-stabilize uçaksavar, uçaklar, izli mermiler, patlamalar.
- **`client/src/radar/` (Yusuf Eren):** Dönen PPI radar ekranı, rüzgar/dalga/saldırı kontrolleri, canlı Arduino TX/RX seri paket monitörü.
- **`prototype/`:** Masaüstü fiziksel CIWS prototipinin FreeCAD modeli ([naval-ads-prototype-cad](https://github.com/emrhng/naval-ads-prototype-cad), git submodule). Simülasyonu canlı izler.
- **`docs/PROTOCOL.md`:** Herkesin uyduğu ortak teknik sözleşme.

---

## Ekip
| Kişi | Sorumluluk | GitHub |
|---|---|---|
| Emirhan | Sunucu, fizik motoru, Arduino köprüsü ve entegrasyon (`server/`) | [@emrhng](https://github.com/emrhng) |
| Uğur | Arduino Uno ateş kontrol, IFF ve balistik (`arduino/`) | |
| Yusuf Kaan | 3D deniz, gemi ve uçaksavar sahnesi (`client/src/scene3d/`) | [@yka1907](https://github.com/yka1907) |
| Yusuf Eren | Radar ekranı, kontrol paneli ve seri monitör (`client/src/radar/`) | |
