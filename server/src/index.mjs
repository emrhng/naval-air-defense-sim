// Naval Air Defense Simulation Server (HTTP + WebSocket + Hibrit Arduino Köprüsü)
// Sorumlu: Emirhan (docs/roles/emirhan.md)

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { SerialBridge } from './serialBridge.mjs';
import { Simulation } from './simulation.mjs';
import { VirtualArduino } from './virtualArduino.mjs';

const DEFAULT_PORT = Number(process.env.PORT || 3001);
const PHYSICS_HZ = 30;
const ARDUINO_HZ = 15;

export function createAdsServer({
  port = DEFAULT_PORT,
  autoConnectArduino = true,
  autoWave = true,
  spawnInitial = true,
  silent = false,
} = {}) {
  const virtualArduino = new VirtualArduino();
  const sim = new Simulation({ autoWave, spawnInitial });

  let wss = null;
  let seq = 1;
  let physicsTimer = null;
  let arduinoTimer = null;
  let arduinoInFlight = false;

  function broadcast(obj) {
    if (!wss) return;
    const payload = JSON.stringify(obj);
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  function sendJson(ws, obj) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(obj));
    }
  }

  const bridge = new SerialBridge({
    virtualArduino,
    onSerialLog(entry) {
      broadcast(entry);
    },
  });

  const server = http.createServer(async (req, res) => {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json; charset=utf-8',
    };

    if (req.url === '/health') {
      const ard = bridge.getStatus();
      res.writeHead(200, corsHeaders);
      res.end(
        JSON.stringify({
          ok: true,
          service: 'naval-ads-server',
          port: server.address()?.port ?? port,
          mode: ard.mode,
          connected: ard.connected,
          serialPort: ard.port,
          simTime: Number(sim.simTime.toFixed(2)),
          clients: wss ? wss.clients.size : 0,
        })
      );
      return;
    }

    if (req.url === '/ports') {
      const ports = await bridge.listPorts();
      res.writeHead(200, corsHeaders);
      res.end(JSON.stringify({ ok: true, ports }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  wss = new WebSocketServer({ server });

  async function handleCommand(ws, cmd) {
    if (!cmd || typeof cmd !== 'object') return;

    switch (cmd.type) {
      case 'setEnv':
        sim.setEnvironment(cmd);
        break;
      case 'setFlags':
        sim.setFlags(cmd);
        break;
      case 'spawnWave':
        sim.spawnWave(cmd.kind || 'mixed');
        break;
      case 'setArduinoMode': {
        await bridge.setMode(cmd.mode || 'auto', cmd.port || null);
        const ports = await bridge.listPorts();
        sendJson(ws, { type: 'ports', ports });
        break;
      }
      case 'listPorts': {
        const ports = await bridge.listPorts();
        sendJson(ws, { type: 'ports', ports });
        return;
      }
      case 'togglePause':
        sim.togglePause();
        break;
      case 'reset':
        sim.reset();
        virtualArduino.reset();
        seq = 1;
        break;
      default:
        return;
    }

    broadcast(sim.getState(bridge.getStatus()));
  }

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      try {
        const cmd = JSON.parse(String(raw));
        handleCommand(ws, cmd).catch((err) => {
          if (!silent) console.error('[server] Komut hatası:', err?.message || err);
        });
      } catch {
        // Geçersiz JSON yok sayılır
      }
    });

    sendJson(ws, sim.getState(bridge.getStatus()));
    bridge
      .listPorts()
      .then((ports) => sendJson(ws, { type: 'ports', ports }))
      .catch(() => {});
  });

  async function runArduinoTick() {
    if (arduinoInFlight) return;
    arduinoInFlight = true;
    try {
      const envInput = sim.getArduinoEnvInput();
      const res = await bridge.queryFrame(envInput, sim.targets, seq++);
      if (res && res.response) {
        sim.applyArduinoSolution(res.response);
      }
    } catch (err) {
      if (!silent) console.error('[server] Arduino sorgu hatası:', err?.message || err);
    } finally {
      arduinoInFlight = false;
    }
  }

  function startLoops() {
    const dt = 1 / PHYSICS_HZ;
    physicsTimer = setInterval(() => {
      sim.step(dt);
      broadcast(sim.getState(bridge.getStatus()));
    }, Math.round(1000 / PHYSICS_HZ));

    arduinoTimer = setInterval(() => {
      runArduinoTick();
    }, Math.round(1000 / ARDUINO_HZ));
  }

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, () => {
        server.off('error', reject);
        resolve();
      });
    });

    if (autoConnectArduino) {
      const res = await bridge.autoConnect();
      if (!silent) {
        if (res.ok) {
          console.log(`[server] Fiziksel Arduino Uno bağlandı: ${res.port} (${res.firmware})`);
        } else {
          console.log(`[server] Sanal Arduino Uno modu aktif (${res.reason})`);
        }
      }
    }

    // İlk kareyi hemen hesapla
    await runArduinoTick();
    startLoops();

    const actualPort = server.address()?.port ?? port;
    if (!silent) {
      console.log(`[server] Naval ADS Server dinliyor: http://localhost:${actualPort} (WS)`);
    }
    return actualPort;
  }

  async function stop() {
    if (physicsTimer) {
      clearInterval(physicsTimer);
      physicsTimer = null;
    }
    if (arduinoTimer) {
      clearInterval(arduinoTimer);
      arduinoTimer = null;
    }
    await bridge.close();
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    await new Promise((resolve) => wss.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, wss, sim, bridge, virtualArduino, start, stop };
}

// Doğrudan çalıştırıldığında sunucuyu başlat
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const instance = createAdsServer({ port: DEFAULT_PORT });
  instance.start().catch((err) => {
    console.error('[server] Başlatma hatası:', err);
    process.exit(1);
  });

  const shutdown = async () => {
    await instance.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
