import './radar.css';
import { createScope } from './ppiCanvas.js';
import { createControls } from './controls.js';
import { createMonitor } from './serialMonitor.js';

const stats = {
  shotsFired: 'Atış', hits: 'İsabet', kills: 'İmha',
  friendlyFire: 'Dost ateşi', hostilesEscaped: 'Kaçan',
};
const metrics = {
  rollDeg: 'Gemi yatış', pitchDeg: 'Gemi eğim',
  worldYawDeg: 'Dünya yön', worldPitchDeg: 'Dünya yükseliş',
  localYawDeg: 'Servo yön', localPitchDeg: 'Servo yükseliş',
  etaMs: 'Uçuş süresi', leadDist: 'Önleme',
};
const fields = labels => Object.entries(labels).map(([key, label]) =>
  `<div><dt>${label}</dt><dd data-field="${key}">—</dd></div>`).join('');

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function updateTracks(body, targets, lock) {
  while (body.rows.length > targets.length) body.deleteRow(-1);
  targets.forEach((t, i) => {
    const row = body.rows[i] || body.insertRow();
    const friend = t.iffStatus === 'FRIEND';
    const locked = t.id === lock;
    row.className = friend ? 'radar-friend' : 'radar-hostile';
    row.title = t.callsign;
    const values = [t.id, friend ? 'DOST' : 'DÜŞMAN', Math.round(t.distance),
      Math.hypot(t.vx, t.vy, t.vz).toFixed(1), Math.round(t.y),
      locked ? 'KİLİTLİ' : friend ? 'GÜVENLİ' : 'TAKİP'];
    values.forEach((value, j) => setText(row.cells[j] || row.insertCell(), String(value)));
  });
}

export function createRadarHud(containerElement, sendCommand) {
  const root = document.createElement('div');
  root.className = 'radar-hud';
  root.innerHTML = `
    <header><h2>Hava radarı</h2><span class="radar-mode">Bekleniyor</span><span class="radar-delay"></span></header>
    <div class="radar-screen">
      <canvas aria-label="Kuzey yukarı, 900 metre menzilli radar"></canvas>
      <div class="radar-clock"></div><div class="radar-fire"></div>
    </div>
    <dl class="radar-stats">${fields(stats)}</dl>
    <nav aria-label="Radar panelleri">
      <button>Telemetri</button><button>Kontroller</button><button>Seri monitör</button>
    </nav>
    <section>
      <h3>Aktif hedefler <span class="radar-count"></span></h3>
      <table aria-label="Aktif hedefler">
        <thead><tr><th>ID</th><th>IFF</th><th>Mesafe<br>m</th><th>Hız<br>m/s</th><th>İrtifa<br>m</th><th>Durum</th></tr></thead>
        <tbody></tbody>
      </table>
      <p class="radar-empty">Hedef yok</p>
      <h3>Gemi ve taret <span class="radar-horizon"></span></h3>
      <dl class="radar-metrics">${fields(metrics)}</dl>
    </section>
    <section hidden></section>
    <section hidden></section>`;
  containerElement.replaceChildren(root);
  const find = selector => root.querySelector(selector);
  const panels = root.querySelectorAll('section');
  const scope = createScope(find('canvas'));
  const controls = createControls(panels[1], sendCommand);
  const monitor = createMonitor(panels[2]);
  const buttons = root.querySelectorAll('nav button');
  function select(index) {
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === index));
      panels[i].hidden = i !== index;
    });
    if (index === 2) monitor.scroll();
  }
  buttons.forEach((button, i) => button.onclick = () => select(i));
  select(0);

  const values = Object.fromEntries([...root.querySelectorAll('dd')].map(el => [el.dataset.field, el]));
  const badge = find('.radar-mode');
  const fire = find('.radar-fire');
  const horizon = find('.radar-horizon');
  return {
    update(state) {
      if (!state) return;
      const { arduino, ship, environment, targets } = state;
      const turret = ship.turret;
      scope.update(state);
      controls.update(arduino, environment);
      const offline = !arduino.connected && arduino.mode !== 'mock';
      badge.dataset.mode = offline ? 'offline' : arduino.mode;
      setText(badge, offline ? 'BAĞLANTI YOK' : arduino.mode === 'serial'
        ? `GERÇEK UNO (${arduino.port})` : arduino.mode === 'virtual' ? 'SANAL UNO' : 'MOCK');
      setText(find('.radar-delay'), offline ? '—' : `${arduino.latencyMs.toFixed(1)} ms`);
      setText(find('.radar-clock'), 'T+ ' + state.simTime.toFixed(1) + ' s');
      fire.dataset.active = String(turret.firing && !environment.paused);
      setText(fire, environment.paused ? 'DURAKLATILDI' : turret.firing ? 'ATEŞ' : 'BEKLEME');
      setText(find('.radar-count'), String(targets.length));
      find('.radar-empty').hidden = targets.length > 0;
      updateTracks(find('tbody'), targets, turret.lockedTargetId);
      for (const key of Object.keys(stats)) setText(values[key], String(state.stats[key]));
      values.friendlyFire.className = state.stats.friendlyFire ? 'radar-alert' : 'radar-safe';
      for (const key of Object.keys(metrics)) {
        const n = ship[key] ?? turret[key];
        setText(values[key], key === 'etaMs' ? n + ' ms' : n.toFixed(1) + (key === 'leadDist' ? ' m' : '°'));
      }
      horizon.style.setProperty('--tilt', `translateY(${ship.pitchDeg}px) rotate(${-ship.rollDeg}deg)`);
    },
    setPorts: controls.setPorts,
    pushSerialLog: monitor.push,
    dispose() {
      scope.dispose();
      monitor.dispose();
      root.remove();
    },
  };
}
