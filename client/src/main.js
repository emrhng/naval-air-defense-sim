import './styles.css';
import { createWsClient } from './wsClient.js';
import { createMockFeed } from './mockFeed.js';
import { createScene3D } from './scene3d/index.js';
import { createRadarHud } from './radar/index.js';

const sceneRoot = document.getElementById('scene-root');
const radarRoot = document.getElementById('radar-root');
const connDot = document.getElementById('conn-dot');
const feedBadge = document.getElementById('feed-badge');
const camButtons = Array.from(document.querySelectorAll('.camera-bar button'));

let serverConnected = false;

const scene3d = createScene3D(sceneRoot);

const mockFeed = createMockFeed({
  onState(state) {
    if (!serverConnected) {
      scene3d.update(state);
      radarHud.update(state);
    }
  },
  onSerial(entry) {
    if (!serverConnected) {
      radarHud.pushSerialLog(entry);
    }
  },
});

let wsClient = null;
function sendCommand(cmd) {
  if (serverConnected && wsClient) {
    wsClient.send(cmd);
  } else {
    mockFeed.handleCommand(cmd);
  }
}

const radarHud = createRadarHud(radarRoot, sendCommand);

const wsHost = window.location.hostname || 'localhost';
wsClient = createWsClient(`ws://${wsHost}:3001`, {
  onOpen() {
    serverConnected = true;
    mockFeed.stop();
    connDot.classList.add('live');
    feedBadge.textContent = 'LIVE SERVER';
    wsClient.send({ type: 'listPorts' });
  },
  onClose() {
    serverConnected = false;
    connDot.classList.remove('live');
    feedBadge.textContent = 'MOCK FEED';
    mockFeed.start();
  },
  onMessage(msg) {
    if (msg.type === 'state') {
      scene3d.update(msg);
      radarHud.update(msg);
      if (msg.arduino?.mode) {
        feedBadge.textContent = `LIVE · ${String(msg.arduino.mode).toUpperCase()}`;
      }
    } else if (msg.type === 'serial') {
      radarHud.pushSerialLog(msg);
    } else if (msg.type === 'ports') {
      radarHud.setPorts?.(msg.ports || []);
    }
  },
});

mockFeed.start();

camButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    camButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    scene3d.setCamera?.(btn.dataset.cam);
  });
});

window.addEventListener('resize', () => scene3d.resize?.());
