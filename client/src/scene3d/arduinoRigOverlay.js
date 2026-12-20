// FIFA gamepad overlay mantığında canlı Arduino Uno + Çift SG90 Servo Devre Göstergesi
// 3D sahnenin sol alt köşesinde gerçek zamanlı D9 (Yaw), D10 (Pitch), D11 (Fire), D12 (Lock), D13 (HB) gösterir.

const STYLE_ID = 'ads-arduino-rig-style';

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .ads-rig {
      position: absolute;
      left: 12px;
      bottom: 12px;
      z-index: 12;
      width: 356px;
      background: rgba(6, 15, 24, 0.86);
      border: 1px solid rgba(34, 211, 238, 0.34);
      border-radius: 10px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      backdrop-filter: blur(8px);
      color: #d7eef8;
      font-family: 'Segoe UI', system-ui, sans-serif;
      user-select: none;
      overflow: hidden;
    }
    .ads-rig-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      background: rgba(11, 26, 40, 0.9);
      border-bottom: 1px solid rgba(34, 211, 238, 0.2);
      font-size: 11px;
      letter-spacing: 0.06em;
    }
    .ads-rig-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 700;
      color: #bae6fd;
    }
    .ads-rig-pill {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid #1d4e66;
      background: rgba(34, 211, 238, 0.12);
      color: #38bdf8;
    }
    .ads-rig-pill.serial {
      border-color: #16a34a;
      background: rgba(34, 197, 94, 0.16);
      color: #4ade80;
    }
    .ads-rig-toggle {
      background: transparent;
      border: 1px solid #1f445c;
      color: #93c5fd;
      border-radius: 4px;
      padding: 1px 7px;
      font-size: 11px;
      cursor: pointer;
    }
    .ads-rig-toggle:hover {
      border-color: #22d3ee;
      color: #fff;
    }
    .ads-rig-body {
      padding: 6px 8px 8px;
    }
    .ads-rig.collapsed .ads-rig-body {
      display: none;
    }
    .ads-rig-svg {
      display: block;
      width: 100%;
      height: auto;
    }
    .ads-rig-foot {
      display: flex;
      justify-content: space-between;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 10.5px;
      color: #8cc2d8;
    }
    @media (max-width: 640px) {
      .ads-rig { width: 280px; left: 8px; bottom: 8px; }
    }
  `;
  document.head.appendChild(style);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function createArduinoRigOverlay(containerElement) {
  if (typeof document === 'undefined' || !containerElement) {
    return { update() {}, dispose() {} };
  }
  injectStyles();

  const wrap = document.createElement('div');
  wrap.className = 'ads-rig';
  wrap.innerHTML = `
    <div class="ads-rig-head">
      <div class="ads-rig-title">
        <span>ARDUINO UNO R3 · CANLI DEVRE</span>
        <span class="ads-rig-pill" data-el="pill">SANAL</span>
      </div>
      <button class="ads-rig-toggle" type="button" data-el="toggle">Gizle</button>
    </div>
    <div class="ads-rig-body">
      <svg class="ads-rig-svg" viewBox="0 0 360 198" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="ads-glow-red" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3.2" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="ads-glow-amber" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.8" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        <!-- JUMPER KABLOLAR (Uno -> Servolar & LEDler) -->
        <!-- D9 -> Yaw Servo (Turuncu) -->
        <path d="M 103 26 C 145 4, 185 8, 224 44" fill="none" stroke="#fb923c" stroke-width="2.1" stroke-linecap="round" opacity="0.9"/>
        <!-- D10 -> Pitch Servo (Sarı) -->
        <path d="M 115 26 C 168 18, 175 112, 224 134" fill="none" stroke="#facc15" stroke-width="2.1" stroke-linecap="round" opacity="0.9"/>
        <!-- D11 -> Fire LED (Kırmızı) -->
        <path d="M 127 26 C 164 46, 178 158, 168 172" fill="none" stroke="#f87171" stroke-width="1.8" stroke-linecap="round" opacity="0.85"/>
        <!-- D12 -> Lock LED (Camgöbeği) -->
        <path d="M 139 26 C 176 58, 134 156, 114 172" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" opacity="0.85"/>
        <!-- 5V / GND Ortak Hat -->
        <path d="M 92 142 C 138 156, 198 154, 224 146" fill="none" stroke="#ef4444" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.55"/>
        <path d="M 104 142 C 144 162, 198 160, 224 152" fill="none" stroke="#64748b" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.65"/>

        <!-- ARDUINO UNO R3 KARTI -->
        <g transform="translate(12, 18)">
          <!-- Mavi PCB -->
          <rect x="8" y="6" width="142" height="118" rx="6" fill="#0b698b" stroke="#22b8cf" stroke-width="1.2"/>
          <!-- USB-B Portu -->
          <rect x="0" y="18" width="22" height="26" rx="2" fill="#94a3b8" stroke="#cbd5e1" stroke-width="1"/>
          <rect x="3" y="23" width="12" height="16" rx="1" fill="#475569"/>
          <!-- DC Güç Jakı -->
          <rect x="0" y="88" width="20" height="22" rx="2" fill="#1e293b" stroke="#475569" stroke-width="1"/>
          <!-- Dijital Pin Header (D13..D9) -->
          <rect x="66" y="8" width="76" height="12" rx="2" fill="#0f172a"/>
          <g font-family="monospace" font-size="6.8" fill="#cbd5e1" text-anchor="middle">
            <text x="131" y="27">13</text>
            <text x="119" y="27">12</text>
            <text x="107" y="27">11</text>
            <text x="95" y="27">10</text>
            <text x="83" y="27">9</text>
          </g>
          <g fill="#fbbf24">
            <rect x="129" y="11" width="4" height="6" rx="0.5"/>
            <rect x="117" y="11" width="4" height="6" rx="0.5"/>
            <rect x="105" y="11" width="4" height="6" rx="0.5"/>
            <rect x="93" y="11" width="4" height="6" rx="0.5"/>
            <rect x="81" y="11" width="4" height="6" rx="0.5"/>
          </g>
          <!-- Güç Pinleri (5V / GND) -->
          <rect x="68" y="110" width="44" height="11" rx="2" fill="#0f172a"/>
          <text x="80" y="107" font-family="monospace" font-size="6.5" fill="#fca5a5" text-anchor="middle">5V</text>
          <text x="94" y="107" font-family="monospace" font-size="6.5" fill="#94a3b8" text-anchor="middle">GND</text>
          <!-- ATmega328P DIP Çipi -->
          <rect x="52" y="64" width="84" height="26" rx="2" fill="#111827" stroke="#334155" stroke-width="1"/>
          <text x="94" y="80" font-family="monospace" font-size="7.2" fill="#94a3b8" text-anchor="middle">ATmega328P</text>
          <!-- UNO Etiketi -->
          <text x="34" y="54" font-family="sans-serif" font-weight="800" font-size="11" fill="#e0f2fe">UNO</text>
          <text x="34" y="63" font-family="monospace" font-size="6.2" fill="#bae6fd">R3 · 115200</text>
          <!-- SMD LED'ler (ON, L/D13, TX, RX) -->
          <g font-family="monospace" font-size="6.2" fill="#e2e8f0">
            <circle cx="136" cy="40" r="2.6" fill="#22c55e" filter="url(#ads-glow-amber)"/>
            <text x="122" y="42">ON</text>
            <circle data-el="led-hb" cx="62" cy="40" r="2.6" fill="#475569"/>
            <text x="53" y="42">L</text>
            <circle data-el="led-tx" cx="62" cy="50" r="2.4" fill="#475569"/>
            <text x="48" y="52">TX</text>
            <circle data-el="led-rx" cx="62" cy="59" r="2.4" fill="#475569"/>
            <text x="48" y="61">RX</text>
          </g>
        </g>

        <!-- HARİCİ LED MODÜLÜ (D12 KİLİT + D11 ATEŞ) -->
        <g transform="translate(18, 152)">
          <rect x="0" y="2" width="164" height="36" rx="6" fill="#0c1b29" stroke="#1e3a52" stroke-width="1"/>
          <!-- D12 LOCK LED -->
          <circle data-el="led-lock-halo" cx="30" cy="20" r="10" fill="#f59e0b" opacity="0"/>
          <circle data-el="led-lock" cx="30" cy="20" r="5.5" fill="#334155" stroke="#64748b" stroke-width="1"/>
          <text x="43" y="18" font-family="monospace" font-size="8" font-weight="700" fill="#bae6fd">D12 KİLİT</text>
          <text data-el="txt-lock" x="43" y="29" font-family="monospace" font-size="7.2" fill="#64748b">BEKLEME</text>
          <!-- D11 FIRE LED -->
          <circle data-el="led-fire-halo" cx="104" cy="20" r="10" fill="#ef4444" opacity="0"/>
          <circle data-el="led-fire" cx="104" cy="20" r="5.5" fill="#334155" stroke="#64748b" stroke-width="1"/>
          <text x="117" y="18" font-family="monospace" font-size="8" font-weight="700" fill="#fecaca">D11 ATEŞ</text>
          <text data-el="txt-fire" x="117" y="29" font-family="monospace" font-size="7.2" fill="#64748b">KAPALI</text>
        </g>

        <!-- SERVO #1: YAW (D9 — SAĞA / SOLA 270° DÖNÜŞ, ARKA 90° KÖR BÖLGE) -->
        <g transform="translate(214, 10)">
          <rect x="0" y="0" width="136" height="84" rx="7" fill="#0b1a28" stroke="#1f445c" stroke-width="1"/>
          <text x="8" y="13" font-family="monospace" font-size="8.2" font-weight="700" fill="#fdba74">D9 · YAW 270°</text>
          <text data-el="txt-yaw" x="128" y="13" font-family="monospace" font-size="8.2" fill="#e2e8f0" text-anchor="end">0°</text>
          <!-- 270° aktif yay (-135° .. +135°, merkez 68,52 r=28) -->
          <path d="M 48.2 71.8 A 28 28 0 1 1 87.8 71.8" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="3 2" opacity="0.6"/>
          <!-- Arka 90° köprüüstü ölü bölge yayı (kırmızı) -->
          <path d="M 87.8 71.8 A 28 28 0 0 1 48.2 71.8" fill="none" stroke="#ef4444" stroke-width="2.6" opacity="0.75"/>
          <text x="34" y="77" font-family="monospace" font-size="6.6" fill="#94a3b8">-135°</text>
          <text x="68" y="21" font-family="monospace" font-size="6.8" fill="#94a3b8" text-anchor="middle">0°</text>
          <text x="103" y="77" font-family="monospace" font-size="6.6" fill="#94a3b8" text-anchor="middle">+135°</text>
          <!-- Mavi SG90 Gövde -->
          <rect x="50" y="45" width="36" height="15" rx="3" fill="#1d4ed8" stroke="#60a5fa" stroke-width="1"/>
          <!-- Dönen Beyaz Servo Kolu (pivot: 68, 52) -->
          <g data-el="arm-yaw" transform="translate(68, 52) rotate(0)">
            <rect x="-3" y="-25" width="6" height="27" rx="3" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.9"/>
            <line x1="0" y1="-25" x2="0" y2="-30" stroke="#fb923c" stroke-width="2" stroke-linecap="round"/>
            <circle cx="0" cy="-18" r="1.2" fill="#64748b"/>
            <circle cx="0" cy="-11" r="1.2" fill="#64748b"/>
            <circle cx="0" cy="0" r="5" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
            <circle cx="0" cy="0" r="2" fill="#475569"/>
          </g>
        </g>

        <!-- SERVO #2: PITCH (D10 — AŞAĞI / YUKARI EĞİM, YANDAN GÖRÜNÜM) -->
        <g transform="translate(214, 102)">
          <rect x="0" y="0" width="136" height="86" rx="7" fill="#0b1a28" stroke="#1f445c" stroke-width="1"/>
          <text x="8" y="13" font-family="monospace" font-size="8.2" font-weight="700" fill="#fde047">D10 · PITCH SERVO</text>
          <text data-el="txt-pitch" x="128" y="13" font-family="monospace" font-size="8.2" fill="#e2e8f0" text-anchor="end">16°</text>
          <!-- Açı yayı (0° .. 90°) -->
          <path d="M 96 68 A 42 42 0 0 0 54 26" fill="none" stroke="#1e3a52" stroke-width="2" stroke-dasharray="3 2"/>
          <text x="108" y="71" font-family="monospace" font-size="7" fill="#64748b">0°</text>
          <text x="54" y="23" font-family="monospace" font-size="7" fill="#64748b" text-anchor="middle">90°</text>
          <!-- Mavi SG90 Gövde -->
          <rect x="22" y="54" width="38" height="24" rx="3" fill="#1d4ed8" stroke="#60a5fa" stroke-width="1"/>
          <rect x="16" y="61" width="6" height="10" rx="1" fill="#1e40af"/>
          <!-- Yukarı/Aşağı Kalkan Beyaz Servo Kolu + Mini Namlu (pivot: 54, 68) -->
          <g data-el="arm-pitch" transform="translate(54, 68) rotate(-16)">
            <rect x="-4" y="-3.5" width="44" height="7" rx="3.5" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.9"/>
            <line x1="38" y1="0" x2="54" y2="0" stroke="#facc15" stroke-width="2.4" stroke-linecap="round"/>
            <circle data-el="mini-flash" cx="56" cy="0" r="4" fill="#fb923c" opacity="0"/>
            <circle cx="0" cy="0" r="6" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
            <circle cx="0" cy="0" r="2.2" fill="#475569"/>
          </g>
        </g>
      </svg>
      <div class="ads-rig-foot">
        <span data-el="pwm-yaw">D9 PWM: 1500 µs</span>
        <span data-el="pwm-pitch">D10 PWM: 1090 µs</span>
      </div>
    </div>
  `;

  containerElement.appendChild(wrap);

  const q = (name) => wrap.querySelector(`[data-el="${name}"]`);
  const pill = q('pill');
  const toggleBtn = q('toggle');
  const armYaw = q('arm-yaw');
  const armPitch = q('arm-pitch');
  const txtYaw = q('txt-yaw');
  const txtPitch = q('txt-pitch');
  const pwmYaw = q('pwm-yaw');
  const pwmPitch = q('pwm-pitch');
  const ledHb = q('led-hb');
  const ledTx = q('led-tx');
  const ledRx = q('led-rx');
  const ledLock = q('led-lock');
  const ledLockHalo = q('led-lock-halo');
  const txtLock = q('txt-lock');
  const ledFire = q('led-fire');
  const ledFireHalo = q('led-fire-halo');
  const txtFire = q('txt-fire');
  const miniFlash = q('mini-flash');

  toggleBtn.addEventListener('click', () => {
    const collapsed = wrap.classList.toggle('collapsed');
    toggleBtn.textContent = collapsed ? 'Göster' : 'Gizle';
  });

  let smoothYaw = 0;
  let smoothPitch = 16;
  let lastSeq = -1;
  let commPulse = 0;

  return {
    update(state, time = 0, alpha = 1) {
      if (!state?.ship?.turret) return;
      const { turret } = state.ship;
      const ard = state.arduino || {};

      // 270° mekanik sektör: localYawDeg [-135..+135] -> fiziksel SG90 [0..180]
      // localPitchDeg [0..85] -> Servo [0..90]
      const targetYawDeg = clamp(turret.localYawDeg, -135, 135);
      const targetServoPitch = clamp(turret.localPitchDeg * (90 / 85), 0, 90);

      if (alpha >= 1) {
        smoothYaw = targetYawDeg;
        smoothPitch = targetServoPitch;
      } else {
        smoothYaw += (targetYawDeg - smoothYaw) * alpha;
        smoothPitch += (targetServoPitch - smoothPitch) * alpha;
      }

      // Yaw kolu: -135° .. 0° (pruva yukarı) .. +135°
      armYaw.setAttribute('transform', `translate(68, 52) rotate(${smoothYaw.toFixed(1)})`);
      // Pitch kolu: 0° = yatay (0°), 90° = dik yukarı (-90°)
      armPitch.setAttribute('transform', `translate(54, 68) rotate(${(-smoothPitch).toFixed(1)})`);

      const yawServo180 = ((smoothYaw + 135) / 270) * 180;
      const yawRounded = Math.round(smoothYaw);
      const pitchRounded = Math.round(smoothPitch);
      txtYaw.textContent = `${yawRounded > 0 ? '+' : ''}${yawRounded}°`;
      txtPitch.textContent = `${pitchRounded}°`;
      pwmYaw.textContent = `D9 PWM: ${Math.round(544 + (yawServo180 / 180) * 1856)} µs`;
      pwmPitch.textContent = `D10 PWM: ${Math.round(544 + (smoothPitch / 180) * 1856)} µs`;

      // Bağlantı rozeti
      const isSerial = ard.mode === 'serial' && ard.connected;
      pill.classList.toggle('serial', isSerial);
      pill.textContent = isSerial ? `GERÇEK UNO (${ard.port || 'USB'})` : ard.mode === 'mock' ? 'MOCK' : 'SANAL UNO';

      // Seri haberleşme TX/RX & D13 kalp atışı LED'leri
      if (ard.lastSeq !== undefined && ard.lastSeq !== lastSeq) {
        lastSeq = ard.lastSeq;
        commPulse = 1;
      } else {
        commPulse = Math.max(0, commPulse - 0.12);
      }
      const hbOn = (lastSeq & 1) === 1;
      ledHb.setAttribute('fill', hbOn ? '#facc15' : '#475569');
      ledTx.setAttribute('fill', commPulse > 0.35 ? '#fb923c' : '#475569');
      ledRx.setAttribute('fill', commPulse > 0.15 ? '#4ade80' : '#475569');

      // D12 Kilit LED
      const locked = turret.lockedTargetId >= 0;
      ledLock.setAttribute('fill', locked ? '#f59e0b' : '#334155');
      ledLockHalo.setAttribute('opacity', locked ? '0.55' : '0');
      txtLock.textContent = locked ? `HEDEF #${turret.lockedTargetId}` : 'BEKLEME';
      txtLock.setAttribute('fill', locked ? '#fde68a' : '#64748b');

      // D11 Ateş LED + mini namlu parlaması
      const firing = Boolean(turret.firing && !state.environment?.paused);
      const blink = firing && ((time * 18) % 1) < 0.65;
      ledFire.setAttribute('fill', blink ? '#ef4444' : firing ? '#991b1b' : '#334155');
      ledFireHalo.setAttribute('opacity', blink ? '0.7' : '0');
      miniFlash.setAttribute('opacity', blink ? '0.95' : '0');
      txtFire.textContent = firing ? 'ATEŞLENİYOR' : 'KAPALI';
      txtFire.setAttribute('fill', firing ? '#fca5a5' : '#64748b');
    },
    dispose() {
      wrap.remove();
    },
  };
}
