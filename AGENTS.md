# Naval Air Defense Sim — 4-Agent Paralel Geliştirme Protokolü

Bu repo, 4 kişilik ekip (**Emirhan, Uğur, Yusuf Kaan, Yusuf Eren**) tarafından 4 ayrı AI agent (`agy` ve `Codex CLI`) ile **aynı anda, sıfır çakışmayla** geliştirilmek üzere tasarlanmıştır.

---

## 1. Tetikleyici Komut: `başlat - <isim>`

Kullanıcı şu kalıplardan birini yazdığında (büyük/küçük harf, boşluk, Türkçe karakter fark etmeksizin: `başlat - uğur`, `baslat ugur`, `başlat - yusuf kaan`, `başlat - yusuf eren`, `başlat - emirhan` vb.) **hiç soru sormadan** aşağıdaki 6 adımlı protokolü baştan sona uygula:

| İsim (varyasyonlar) | Rol Slug | Git Branch | Sadece Yazabileceği Klasör | Rol Dosyası |
| :--- | :--- | :--- | :--- | :--- |
| **Emirhan / Emir** | `emirhan` | `feat/emirhan` | `server/` (+ entegrasyon) | `docs/roles/emirhan.md` |
| **Uğur / Ugur** | `ugur` | `feat/ugur` | `arduino/` | `docs/roles/ugur.md` |
| **Yusuf Kaan / Kaan** | `yusuf-kaan` | `feat/yusuf-kaan` | `client/src/scene3d/` | `docs/roles/yusuf-kaan.md` |
| **Yusuf Eren / Eren** | `yusuf-eren` | `feat/yusuf-eren` | `client/src/radar/` | `docs/roles/yusuf-eren.md` |

> Kullanıcı sadece `başlat` yazıp isim vermezse tek satırda hangi ekip üyesi olduğunu sor (Emirhan / Uğur / Yusuf Kaan / Yusuf Eren).

---

## 2. Zorunlu 6 Adımlı Çalışma Akışı

### Adım 1 — Rol ve Sözleşmeyi Oku
1. `docs/PROTOCOL.md` dosyasını baştan sona oku (koordinat sistemi, birimler, Arduino seri protokolü, WebSocket şeması).
2. `shared/protocol.mjs` dosyasını oku.
3. Kendi rol dosyanı oku (`docs/roles/<slug>.md`).

### Adım 2 — Git Branch ve Ortamı Hazırla (Tam Otomatik)
1. Önce güncel `main`'i çek (internet/remote varsa): `git fetch origin` (hata verirse devam et).
2. Kendi branch'ine geç: `git checkout -B feat/<slug>`.
3. `git config user.name` veya `user.email` boşsa yerel repo için otomatik doldur (ör. `git config user.name "Ugur"`, `git config user.email "ugur@naval-ads.local"`).
4. Ortam kontrol ve otomatik kurulum komutunu çalıştır:
   ```bash
   node scripts/doctor.mjs --role=<slug> --fix
   ```
5. `doctor` eksik bir sistem aracı bildirirse (ör. Windows'ta `arduino-cli` veya `g++`):
   - Kendi rolün için gerekliyse komutu çalıştırıp kurmayı dene (`winget` / `arduino-cli core install arduino:avr`).
   - GitHub girişi (`gh auth`) yoksa **geliştirmeyi durdurma** — önce işini tamamla, push adımında çözeceğiz.

### Adım 3 — Sıkı Klasör İzolasyonu (KRİTİK)
- **YALNIZCA kendi klasöründeki dosyaları oluştur/düzenle.**
- **ASLA değiştirme:** `docs/PROTOCOL.md`, `shared/protocol.mjs`, `client/src/main.js`, `client/index.html`, `package.json`, `AGENTS.md` ve **diğer 3 arkadaşın klasörleri**.
- Eğer başka bir yerde hata/eksik görürsen değiştirme, son raporda "Emirhan'a not" olarak belirt.
- *(İstisna: `emirhan` rolü entegrasyon lideridir; birleştirme aşamasında gerektiğinde ortak dosyaları güncelleyebilir.)*

### Adım 4 — Modülü Eksiksiz Geliştir
- Rol dosyasındaki (`docs/roles/<slug>.md`) tüm gereksinimleri ve kabul kriterlerini yüksek mühendislik kalitesiyle uygula.
- Kullanıcıya gereksiz onay soruları sorma; doğrudan kodla, test et, hataları kendin düzelt.
- Türkçe arayüz metinleri ve temiz, okunabilir kod yaz.

### Adım 5 — Doğrulama ve Test (Zorunlu)
İşi bitirmeden önce rolüne göre tüm testleri çalıştırıp **PASS** al:
- **Herkes:** `npm run test:shared`
- **Emirhan (`server/`):** `npm run test:server` + sunucuyu kısa başlatıp `/health` ve WebSocket state yayınının çalıştığını doğrula.
- **Uğur (`arduino/`):** `npm run test:arduino` (C++ birim testleri + `arduino-cli` ile `arduino:avr:uno` gerçek Uno derlemesi — RAM < %75, Flash < %85 olmalı). Fiziksel Uno takılıysa opsiyonel upload komutunu raporla.
- **Yusuf Kaan (`client/src/scene3d/`):** `npm run build` (0 hata) + `client/src/scene3d/index.js` export sözleşmesi kontrolü.
- **Yusuf Eren (`client/src/radar/`):** `npm run build` (0 hata) + `client/src/radar/index.js` export sözleşmesi kontrolü.

### Adım 6 — Commit, Push veya Handoff
1. `git status` ile **sadece kendi klasöründe** değişiklik olduğunu doğrula.
2. Commit at:
   ```bash
   git add <kendi-klasorun>
   git commit -m "feat(<slug>): <kısa özet>"
   ```
3. Uzak repoya push dene:
   ```bash
   git push -u origin feat/<slug>
   ```
4. **Push yetki/hesap hatası verirse (arkadaşın GitHub hesabı veya collaborator yetkisi yoksa):**
   - Hemen otomatik handoff paketi üret:
     ```bash
     npm run handoff -- <slug>
     ```
   - Kullanıcıya sade Türkçe ile iki seçenek sun:
     1. **GitHub ile gönder:** GitHub hesabına gir (`gh auth login`), kullanıcı adını Emirhan'a söyle collaborator eklesin, sonra `git push -u origin feat/<slug>` çalıştır.
     2. **Anında teslim (hesapsız):** Oluşan `handoff/<slug>.bundle` dosyasını Emirhan'a gönder.

---

## 3. Entegrasyon Komutu (Sadece Emirhan)
Emirhan `"birleştir"` veya `"entegrasyon"` dediğinde:
1. `npm run merge-team` ile tüm `origin/feat/*` branch'lerini ve/veya `handoff/*.bundle` dosyalarını `main`'e birleştir.
2. `npm run test:shared`, `npm run test:server`, `npm run test:arduino`, `npm run build` çalıştırıp tam sistemi doğrula.
3. `npm run dev` ile canlı 3D + Radar + (varsa) gerçek Arduino Uno bağlantısını test et.
