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
1. Klasörde `.git` varsa ve `git` kuruluysa:
   - `git fetch origin` (hata verirse devam et), sonra kendi branch'ine geç: `git checkout -B feat/<slug>`.
   - `git config user.name` veya `user.email` boşsa yerel repo için otomatik doldur (ör. `git config user.name "Ugur"`, `git config user.email "ugur@naval-ads.local"`).
2. Eğer `git` kurulu değilse veya proje ZIP'ten indirilmişse **hiç takılma, doğrudan devam et** (teslim adımında `npm run handoff -- <slug>` otomatik `.zip` paketi üretecektir).
3. Ortam kontrol ve otomatik kurulum komutunu çalıştır:
   ```bash
   node scripts/doctor.mjs --role=<slug> --fix
   ```
4. `doctor` eksik bir sistem aracı bildirirse (ör. Windows'ta `arduino-cli` veya `g++`):
   - Kendi rolün için gerekliyse komutu çalıştırıp kurmayı dene (`winget` / `arduino-cli core install arduino:avr`).
   - GitHub girişi (`gh auth`) veya `git` yoksa **geliştirmeyi durdurma** — önce işini tamamla, teslim adımında çözeceğiz.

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
1. Klasörde `.git` yoksa (ZIP'ten indirilmişse) doğrudan teslim paketini üret:
   ```bash
   npm run handoff -- <slug>
   ```
   Oluşan `handoff/<slug>.zip` dosyasını Emirhan'a göndermesini söyle ve bitir.
2. Klasörde `.git` varsa:
   - `git status` ile **sadece kendi klasöründe** değişiklik olduğunu doğrula.
   - Commit at:
     ```bash
     git add <kendi-klasorun>
     git commit -m "feat(<slug>): <kısa özet>"
     ```
   - Uzak repoya push dene: `git push -u origin feat/<slug>`.
   - **Push yetki/hesap hatası verirse:** Hemen `npm run handoff -- <slug>` çalıştır ve kullanıcıya oluşan `handoff/<slug>.bundle` dosyasını Emirhan'a göndermesini (veya isterse GitHub hesabı açıp Emirhan'a kullanıcı adını verip tekrar pushlamasını) söyle.

---

## 3. Entegrasyon Komutu (Sadece Emirhan)
Emirhan `"birleştir"` veya `"entegrasyon"` dediğinde:
1. `npm run merge-team` ile tüm `origin/feat/*` branch'lerini ve/veya `handoff/*.bundle` dosyalarını `main`'e birleştir.
2. `npm run test:shared`, `npm run test:server`, `npm run test:arduino`, `npm run build` çalıştırıp tam sistemi doğrula.
3. `npm run dev` ile canlı 3D + Radar + (varsa) gerçek Arduino Uno bağlantısını test et.
