export function createMonitor(panel) {
  panel.innerHTML = `
    <h3>Arduino Uno · 115200 baud</h3>
    <p><span class="radar-tx">TX · PC → Uno</span>　<span class="radar-rx">RX · Uno → PC</span></p>
    <div class="radar-log" tabindex="0" aria-label="Son 60 paket"></div>
    <div class="radar-actions"><button>Akışı duraklat</button><button>Temizle</button></div>`;
  const log = panel.querySelector('.radar-log');
  const [pause, clear] = panel.querySelectorAll('button');
  let frozen = false;
  let frame;
  function scroll() {
    log.scrollTop = log.scrollHeight;
  }
  pause.onclick = () => {
    frozen = !frozen;
    pause.textContent = frozen ? 'Akışı sürdür' : 'Akışı duraklat';
    cancelAnimationFrame(frame);
  };
  clear.onclick = () => log.replaceChildren();
  return {
    scroll,
    push({ dir, line, ts, mode }) {
      if (frozen) return;
      const row = document.createElement('div');
      row.className = dir === 'TX' ? 'radar-tx' : 'radar-rx';
      row.title = new Date(ts).toLocaleTimeString('tr-TR') + ' · ' + mode;
      row.textContent = dir + '  ' + line;
      if (log.childElementCount >= 60) log.firstChild.remove();
      log.append(row);
      if (!panel.hidden) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(scroll);
      }
    },
    dispose() { cancelAnimationFrame(frame); },
  };
}
