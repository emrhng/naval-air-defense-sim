// Radar Ekranı, Kontrol Paneli ve Canlı Arduino Seri Monitörü (Başlangıç İskeleti)
// Sorumlu: Yusuf Eren (docs/roles/yusuf-eren.md)
// Sözleşme: docs/PROTOCOL.md Bölüm 5

export function createRadarHud(containerElement, sendCommand) {
  containerElement.innerHTML = `
    <div style="padding:14px;display:flex;flex-direction:column;gap:12px;font-size:13px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>RADAR HUD (İskelet)</strong>
        <button id="radar-skel-pause" style="padding:4px 10px;cursor:pointer;">Duraklat</button>
      </div>
      <canvas id="radar-skel-canvas" width="320" height="320" style="width:100%;max-width:320px;align-self:center;background:#04110b;border:1px solid #164e35;border-radius:50%;"></canvas>
      <pre id="radar-skel-info" style="background:#061018;padding:8px;border:1px solid #17344a;border-radius:6px;font-size:11px;overflow:auto;"></pre>
      <pre id="radar-skel-serial" style="background:#040a10;padding:8px;border:1px solid #17344a;border-radius:6px;height:120px;font-size:11px;overflow:auto;color:#6ee7b7;"></pre>
    </div>
  `;

  const canvas = containerElement.querySelector('#radar-skel-canvas');
  const ctx = canvas.getContext('2d');
  const infoEl = containerElement.querySelector('#radar-skel-info');
  const serialEl = containerElement.querySelector('#radar-skel-serial');
  const pauseBtn = containerElement.querySelector('#radar-skel-pause');
  pauseBtn.addEventListener('click', () => sendCommand({ type: 'togglePause' }));

  const logs = [];

  return {
    update(state) {
      if (!state) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      ctx.strokeStyle = '#14532d';
      [50, 100, 150].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      });
      for (const t of state.targets || []) {
        const px = cx + (t.x / 900) * 150;
        const py = cy + (t.z / 900) * 150;
        ctx.fillStyle = t.iffStatus === 'FRIEND' ? '#38bdf8' : '#ef4444';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      infoEl.textContent = JSON.stringify(
        {
          mode: state.arduino?.mode,
          roll: state.ship?.rollDeg,
          pitch: state.ship?.pitchDeg,
          turret: state.ship?.turret,
          targets: state.targets?.length || 0,
        },
        null,
        2
      );
    },
    pushSerialLog(entry) {
      logs.push(`[${entry.dir}] ${entry.line}`);
      if (logs.length > 25) logs.shift();
      serialEl.textContent = logs.join('\n');
      serialEl.scrollTop = serialEl.scrollHeight;
    },
    setPorts() {},
    dispose() {},
  };
}
