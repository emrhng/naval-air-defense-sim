const flags = {
  autoFire: 'Otomatik ateş',
  windComp: 'Rüzgâr düzeltmesi',
  shipStab: 'Gemi stabilizasyonu',
  leadComp: 'Hedef önleme + yerçekimi',
};
const sliders = { windX: 'Rüzgâr X', windZ: 'Rüzgâr Z', seaState: 'Deniz dalgası' };

export function createControls(panel, send) {
  panel.innerHTML = `
    <h3>Senaryo</h3>
    <div class="radar-actions">
      <button data-wave="hostile">Düşman yolla</button>
      <button data-wave="friendly">Dost yolla</button>
      <button data-wave="mixed">Karışık dalga</button>
      <button data-wave="swarm">Sürü saldırısı</button>
      <button data-command="togglePause">Duraklat</button>
      <button data-command="reset">Sıfırla</button>
    </div>
    <p>Mock veride dalga ve bağlantı komutları için sunucu gerekir.</p>
    <h3>Balistik</h3>
    ${Object.entries(flags).map(([key, label]) => `
      <label>${label}<input type="checkbox" role="switch" name="${key}"></label>`).join('')}
    <h3>Ortam</h3>
    ${Object.entries(sliders).map(([key, label]) => `
      <label>${label}<input type="range" name="${key}" ${key === 'seaState'
        ? 'min="0" max="1" step="0.01"' : 'min="-35" max="35" step="0.1"'}><output></output></label>`).join('')}
    <h3>Arduino Uno</h3>
    <div class="radar-actions">
      <select aria-label="Seri port"></select><button data-command="listPorts">Portları yenile</button>
    </div>
    <div class="radar-actions">
      <button data-mode="auto">Oto</button>
      <button data-mode="serial">Gerçek Serial</button>
      <button data-mode="virtual">Sanal Uno</button>
    </div>`;
  const port = panel.querySelector('select');
  const pause = panel.querySelector('[data-command="togglePause"]');
  const hint = panel.querySelector('p');
  function setPorts(ports) {
    const selected = port.value;
    port.replaceChildren(new Option('Otomatik port', ''));
    for (const { path, manufacturer } of ports) {
      port.add(new Option(manufacturer ? path + ' · ' + manufacturer : path, path));
      if (selected === path) port.value = path;
    }
  }
  setPorts([]);
  panel.onclick = event => {
    const { wave, command, mode } = event.target.dataset;
    if (wave) send({ type: 'spawnWave', kind: wave });
    if (command) send({ type: command });
    if (mode) send({ type: 'setArduinoMode', mode, port: port.value || undefined });
  };

  const inputs = [...panel.querySelectorAll('input')];
  function showValue(input) {
    const text = input.name === 'seaState' ? input.valueAsNumber.toFixed(2)
      : input.valueAsNumber.toFixed(1) + ' m/s';
    if (input.nextElementSibling.value !== text) input.nextElementSibling.value = text;
  }
  // Sürükleme sırasında gecikmeli sunucu paketleri sürgüyü geri çekmesin.
  for (const input of inputs) {
    if (input.type === 'checkbox') {
      input.onchange = () => send({ type: 'setFlags', [input.name]: input.checked });
    } else {
      input.oninput = () => {
        showValue(input);
        send({ type: 'setEnv', [input.name]: input.valueAsNumber });
      };
    }
  }
  return {
    setPorts,
    update(arduino, env) {
      hint.hidden = arduino.mode !== 'mock';
      const label = env.paused ? 'Devam' : 'Duraklat';
      if (pause.textContent !== label) pause.textContent = label;
      for (const input of inputs) {
        if (input.type === 'checkbox') input.checked = arduino.flags[input.name];
        else if (!input.matches(':active')) {
          input.value = env[input.name];
          showValue(input);
        }
      }
    },
  };
}
