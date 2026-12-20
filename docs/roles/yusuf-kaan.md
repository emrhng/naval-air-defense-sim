# Rol Dosyası: Yusuf Kaan — 3D Deniz, Gemi & Uçaksavar Sahnesi (`client/src/scene3d/`)

**Branch:** `feat/yusuf-kaan`
**İzinli Klasör:** `client/src/scene3d/`
**Sözleşme:** `docs/PROTOCOL.md` Bölüm 1, 4 ve 5

---

## Görevin
Three.js kullanarak projenin görsel şovunu — **dalgalı denizde sallanan bir savaş gemisi, üstünde gyro-stabilize dönen uçaksavar tareti, yaklaşan dost/düşman uçaklar, izli mermiler ve patlamalar** — oluştur.
Sunucu kapalıyken bile `npm run dev:client` açtığında otomatik `mockFeed` çalışır; yani kimseyi beklemeden tarayıcıda canlı görerek geliştirebilirsin!

---

## Korunması Gereken Giriş Noktası (`client/src/scene3d/index.js`)
`client/src/main.js` senin modülünü şu arayüzle çağırır — bu imzayı bozma:
```js
export function createScene3D(containerElement) {
  return {
    update(state) {},     // her state paketinde (20-30 Hz) çağrılır
    setCamera(mode) {},   // 'orbit' | 'deck' | 'turret' | 'chase'
    resize() {},
    dispose() {},
  };
}
```
İstediğin kadar yardımcı dosya oluşturabilirsin (`client/src/scene3d/ship.js`, `ocean.js`, `aircraft.js`, `effects.js` vb.).

---

## Görsel ve Teknik Gereksinimler

1. **Atmosfer & Dalgalı Deniz (`ocean.js`):**
   - Koyu lacivert gece/alacakaranlık deniz atmosferi (`FogExp2`, gökyüzü/ufuk ışığı, ay/güneş yönlü ışığı + ortam ışığı).
   - `state.environment.seaState` ve `state.simTime` ile canlı dalgalanan 3D deniz yüzeyi (vertex animasyonlu `PlaneGeometry` — köpük/parlama hissi).
   - **Rüzgar göstergesi:** 3D sahnede rüzgar yönünü ve şiddetini hissettiren hafif rüzgar parçacıkları veya gemi direğinde rüzgar yönüne göre dönen küçük bayrak/rüzgar tulumu.

2. **Savaş Gemisi & Gyro-Stabilize Uçaksavar Tareti (`ship.js`):**
   - Detaylı, şık prosedürel modern firkateyn/korvet gövdesi: sivri pruva (`-Z`), köprüüstü, dönen küçük radar kubbesi/anteni, helikopter pisti çizgileri, navigasyon ışıkları (sancak yeşil `+X`, iskele kırmızı `-X`).
   - Gemi yatışı (`docs/PROTOCOL.md` ile birebir):
     ```js
     shipGroup.rotation.order = 'XYZ';
     shipGroup.rotation.x = state.ship.pitchDeg * Math.PI / 180;
     shipGroup.rotation.z = -state.ship.rollDeg * Math.PI / 180;
     ```
   - **Taret (`turretOffset = (0, 6.0, -4.0)` gemi lokal koordinatında, `shipGroup`'un çocuğu!):**
     - `yawBase` grubu `rotation.y = -localYawDeg * Math.PI / 180` (çünkü `0° = -Z`, `+90° = +X` sağa dönüş Three.js'te `-Y` rotasyonudur! Mutlaka doğrula!).
     - `pitchBarrel` grubu `yawBase`'in çocuğu, `rotation.x = +localPitchDeg * Math.PI / 180` (çünkü `-Z`'den `+Y` yukarı kalkmak `+X` rotasyonudur! Mutlaka doğrula!).
     - Çift namlulu veya Gatling CIWS görünümü, ateş ederken (`state.ship.turret.firing`) **namlu ağzı alevi (muzzle flash)** + hafif geri tepme + ince hedefleme lazer/iz çizgisi.

3. **Dost ve Düşman Uçaklar (`aircraft.js`):**
   - Her `state.targets` öğesi için id'ye göre 3D jet/İHA modeli (gövde, delta kanat, kuyruk, motor egzoz parlaması).
   - Uçak burnu hız vektörü `(vx, vy, vz)` yönüne baksın (`lookAt`).
   - **Renk & IFF ayrımı:**
     - `HOSTILE`: Kırmızı vurgu + üstünde/yanında küçük parlak halka; kilitli hedef (`t.id === state.ship.turret.lockedTargetId`) ise dönen kırmızı/turuncu **kilit çerçevesi (lock-on reticle)**!
     - `FRIEND`: Mavi/camgöbeği vurgu + yeşil dost navigasyon ışığı.
   - Yumuşak interpolasyon (frame arası titreme olmasın).

4. **İzli Mermiler (Tracers) ve Patlama Efektleri (`effects.js`):**
   - `state.projectiles` öğelerini parlak sarı-turuncu izli mermi çizgileri (tracer streaks) olarak çiz (hız vektörüne paralel uzamış ince silindir/çizgi).
   - `state.events` içinde yeni `HIT` veya `KILL` olayı gelince o `(x, y, z)` noktasında genişleyen ateş topu + parçacık patlaması + kısa ışık parlaması oluştur (her event `id` yalnız 1 kez tetiklenir).

5. **4 Kamera Modu + Fare Kontrolü (`setCamera(mode)`):**
   - `orbit` (varsayılan): Three.js `OrbitControls` (`import { OrbitControls } from 'three/addons/controls/OrbitControls.js';`) ile fareyle serbest döndürme/yakınlaştırma (gemi merkezli).
   - `deck`: Gemi güvertesinden tarete ve gökyüzüne bakan dramatik açı (gemiyle hafif sallanır).
   - `turret`: Taretin hemen arkasından nişangah bakışı (kilitli hedefi ve mermileri takip etmek süper görünür).
   - `chase`: Kilitli düşman uçağa doğru dinamik bakış açısı (kilit yoksa orbit'e döner).

6. **Küçük Sahne İçi 3D Overlay (Opsiyonel):**
   - Sağ/sol köşede kamera açısı ve FPS göstergesi gibi küçük bir etiket olabilir ama ana kontrol panelini Yusuf Eren yapıyor, sahneyi kalabalık etme.

---

## Bitiş Kriteri
- `npm run test:shared` PASS
- `npm run build` (`client` Vite production build) **0 hata** ile tamamlanır.
- `client/src/scene3d/index.js` dışarıya `createScene3D` export eder ve `update`, `setCamera`, `resize`, `dispose` metotlarını sağlar.
- Tüm yön/açı doğrulaması: `yaw=0°` kuzeye (`-Z`), `yaw=+90°` doğuya (`+X`), `pitch=+45°` yukarı (`+Y`) bakmalı.
