// Sunucu kapalıyken bile scene3d ve radar modüllerinin bağımsız geliştirilebilmesi
// için gerçekçi mock veri akışı üretir.

import {
  FRIENDLY_SAMPLE_CODES,
  PHYSICS,
  dirToAngles,
  encodeEnvLine,
  encodeQueryLine,
  encodeTargetLine,
  packFlags,
  worldToShipLocal,
} from '../../shared/protocol.mjs';

export function createMockFeed({ onState, onSerial }) {
  let simTime = 0;
  let seq = 1;
  let timer = null;
  let env = { windX: 14, windZ: -5, seaState: 0.55, paused: false };
  let flags = { autoFire: true, windComp: true, shipStab: true, leadComp: true };

  function step() {
    if (!env.paused) simTime += 0.05;
    const rollDeg = Math.sin(simTime * 1.15) * (6.5 * env.seaState + 1.5);
    const pitchDeg = Math.cos(simTime * 0.85) * (3.2 * env.seaState + 0.8);

    const a1 = simTime * 0.16;
    const hostile = {
      id: 1,
      callsign: 'BOGEY-01',
      x: Math.sin(a1) * 420,
      y: 135 + Math.sin(simTime * 0.6) * 20,
      z: -Math.cos(a1) * 420,
      vx: Math.cos(a1) * 420 * 0.16,
      vy: Math.cos(simTime * 0.6) * 12,
      vz: Math.sin(a1) * 420 * 0.16,
      iffCode: 0,
      iffStatus: 'HOSTILE',
      hp: 100,
    };
    hostile.distance = Math.hypot(hostile.x, hostile.y, hostile.z);

    const a2 = -simTime * 0.12 + 1.9;
    const friendly = {
      id: 2,
      callsign: 'ALLY-02',
      x: Math.sin(a2) * 520,
      y: 180,
      z: -Math.cos(a2) * 520,
      vx: -Math.cos(a2) * 520 * 0.12,
      vy: 0,
      vz: -Math.sin(a2) * 520 * 0.12,
      iffCode: FRIENDLY_SAMPLE_CODES[0],
      iffStatus: 'FRIEND',
      hp: 100,
    };
    friendly.distance = Math.hypot(friendly.x, friendly.y, friendly.z);

    const dx = hostile.x - PHYSICS.TURRET_OFFSET.x;
    const dy = hostile.y - PHYSICS.TURRET_OFFSET.y;
    const dz = hostile.z - PHYSICS.TURRET_OFFSET.z;
    const worldAng = dirToAngles(dx, dy, dz);
    const len = Math.hypot(dx, dy, dz) || 1;
    const localVec = worldToShipLocal(
      { x: dx / len, y: dy / len, z: dz / len },
      flags.shipStab ? rollDeg : 0,
      flags.shipStab ? pitchDeg : 0
    );
    const localAng = dirToAngles(localVec.x, localVec.y, localVec.z);

    const projectiles = flags.autoFire
      ? [0.2, 0.55, 0.9].map((frac, idx) => ({
          id: idx + 1,
          x: PHYSICS.TURRET_OFFSET.x + dx * ((simTime * 0.9 + frac) % 1),
          y: PHYSICS.TURRET_OFFSET.y + dy * ((simTime * 0.9 + frac) % 1),
          z: PHYSICS.TURRET_OFFSET.z + dz * ((simTime * 0.9 + frac) % 1),
          vx: (dx / len) * PHYSICS.MUZZLE_SPEED,
          vy: (dy / len) * PHYSICS.MUZZLE_SPEED,
          vz: (dz / len) * PHYSICS.MUZZLE_SPEED,
        }))
      : [];

    const state = {
      type: 'state',
      simTime: Number(simTime.toFixed(2)),
      arduino: {
        mode: 'mock',
        connected: false,
        port: null,
        latencyMs: 0.8,
        lastSeq: seq,
        flags: { ...flags },
      },
      environment: { ...env },
      ship: {
        rollDeg: Number(rollDeg.toFixed(2)),
        pitchDeg: Number(pitchDeg.toFixed(2)),
        turretOffset: PHYSICS.TURRET_OFFSET,
        turret: {
          worldYawDeg: Number(worldAng.yawDeg.toFixed(2)),
          worldPitchDeg: Number(worldAng.pitchDeg.toFixed(2)),
          localYawDeg: Number(localAng.yawDeg.toFixed(2)),
          localPitchDeg: Number(localAng.pitchDeg.toFixed(2)),
          firing: flags.autoFire,
          lockedTargetId: hostile.id,
          etaMs: Math.round((len / PHYSICS.MUZZLE_SPEED) * 1000),
          leadDist: Number((Math.hypot(hostile.vx, hostile.vy, hostile.vz) * (len / PHYSICS.MUZZLE_SPEED)).toFixed(1)),
        },
      },
      targets: [hostile, friendly],
      projectiles,
      events: [],
      stats: { shotsFired: Math.floor(simTime * 6), hits: Math.floor(simTime * 1.2), kills: Math.floor(simTime / 8), friendlyFire: 0, hostilesEscaped: 0 },
    };

    onState(state);

    if (seq % 4 === 0 && onSerial) {
      const ts = Date.now();
      onSerial({ dir: 'TX', line: encodeEnvLine({ rollDeg, pitchDeg, windX: env.windX, windZ: env.windZ, flagsMask: packFlags(flags) }), ts, mode: 'mock' });
      onSerial({ dir: 'TX', line: encodeTargetLine(hostile), ts, mode: 'mock' });
      onSerial({ dir: 'TX', line: encodeQueryLine(seq), ts, mode: 'mock' });
      onSerial({
        dir: 'RX',
        line: `R,${seq},${hostile.id},2,${state.ship.turret.worldYawDeg},${state.ship.turret.worldPitchDeg},${state.ship.turret.localYawDeg},${state.ship.turret.localPitchDeg},${flags.autoFire ? 1 : 0},${state.ship.turret.etaMs},${state.ship.turret.leadDist}`,
        ts,
        mode: 'mock',
      });
    }
    seq += 1;
  }

  return {
    start() {
      if (!timer) timer = setInterval(step, 50);
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    handleCommand(cmd) {
      if (!cmd || typeof cmd !== 'object') return;
      if (cmd.type === 'setEnv') {
        if (typeof cmd.windX === 'number') env.windX = cmd.windX;
        if (typeof cmd.windZ === 'number') env.windZ = cmd.windZ;
        if (typeof cmd.seaState === 'number') env.seaState = cmd.seaState;
      } else if (cmd.type === 'setFlags') {
        flags = { ...flags, ...cmd };
        delete flags.type;
      } else if (cmd.type === 'togglePause') {
        env.paused = !env.paused;
      } else if (cmd.type === 'reset') {
        simTime = 0;
      }
    },
  };
}
