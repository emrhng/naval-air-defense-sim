// Naval Air Defense Simulation Server (Başlangıç İskeleti)
// Sorumlu: Emirhan (docs/roles/emirhan.md)

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { PHYSICS, unpackFlags } from '../../shared/protocol.mjs';

const PORT = Number(process.env.PORT || 3001);

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'naval-ads-server', port: PORT }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server });

let simTime = 0;
const flags = unpackFlags(15);

function buildSkeletonState() {
  return {
    type: 'state',
    simTime: Number(simTime.toFixed(2)),
    arduino: {
      mode: 'virtual',
      connected: true,
      port: null,
      latencyMs: 0.5,
      lastSeq: Math.floor(simTime * 20),
      flags,
    },
    environment: { windX: 8, windZ: -3, seaState: 0.4, paused: false },
    ship: {
      rollDeg: Number((Math.sin(simTime * 1.1) * 4.5).toFixed(2)),
      pitchDeg: Number((Math.cos(simTime * 0.8) * 2.1).toFixed(2)),
      turretOffset: PHYSICS.TURRET_OFFSET,
      turret: {
        worldYawDeg: Number(((simTime * 25) % 360 - 180).toFixed(2)),
        worldPitchDeg: 22,
        localYawDeg: Number(((simTime * 25) % 360 - 180).toFixed(2)),
        localPitchDeg: 22,
        firing: false,
        lockedTargetId: -1,
        etaMs: 0,
        leadDist: 0,
      },
    },
    targets: [],
    projectiles: [],
    events: [],
    stats: { shotsFired: 0, hits: 0, kills: 0, friendlyFire: 0, hostilesEscaped: 0 },
  };
}

setInterval(() => {
  simTime += 0.05;
  const payload = JSON.stringify(buildSkeletonState());
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(payload);
  }
}, 50);

server.listen(PORT, () => {
  console.log(`[server] Naval ADS Server dinliyor: ws://localhost:${PORT} (iskelet mod)`);
});
