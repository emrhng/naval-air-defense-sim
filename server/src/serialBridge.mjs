// Hibrit Arduino Uno Seri Köprüsü
// Gerçek Arduino Uno USB üzerinden bağlıysa 115200 baud gerçek seri porttan haberleşir;
// bağlı değilse, timeout olursa veya kullanıcı seçerse aynı protokolle VirtualArduino kullanır.

import { performance } from 'node:perf_hooks';
import {
  PHYSICS,
  encodeEnvLine,
  encodeQueryLine,
  encodeTargetLine,
  isFriendlyIff,
  packFlags,
  parseArduinoResponse,
} from '../../shared/protocol.mjs';
import { VirtualArduino } from './virtualArduino.mjs';

const BAUD_RATE = 115200;
const UNO_RESET_WAIT_MS = 1800;
const PING_TIMEOUT_MS = 700;
const QUERY_TIMEOUT_MS = 180;
const MAX_CONSECUTIVE_TIMEOUTS = 3;

const ARDUINO_VENDORS = new Set(['2341', '2a03', '1a86', '10c4', '0403']);

let serialDepsCache = null;

async function loadSerialDeps() {
  if (serialDepsCache !== null) return serialDepsCache;
  try {
    const [{ SerialPort }, { ReadlineParser }] = await Promise.all([
      import('serialport'),
      import('@serialport/parser-readline'),
    ]);
    serialDepsCache = { SerialPort, ReadlineParser, available: true };
  } catch {
    serialDepsCache = { SerialPort: null, ReadlineParser: null, available: false };
  }
  return serialDepsCache;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isLikelyArduinoPort(portInfo) {
  const pathStr = String(portInfo?.path || '');
  const vendor = String(portInfo?.vendorId || '').toLowerCase();
  const manuf = String(portInfo?.manufacturer || '').toLowerCase();
  if (ARDUINO_VENDORS.has(vendor)) return true;
  if (manuf.includes('arduino') || manuf.includes('ch340') || manuf.includes('wch')) return true;
  if (/ttyACM|ttyUSB|usbmodem|usbserial/i.test(pathStr)) return true;
  return false;
}

/**
 * Arduino'ya gönderilecek en kritik MAX_TARGETS (6) izi seçer.
 * Düşmanlar (radar menzili içinde yakına göre sıralı) önce, ardından dostlar.
 */
function selectTargetsForWire(targets) {
  if (!Array.isArray(targets) || targets.length === 0) return [];
  const scored = targets.map((t) => {
    const dist = Math.hypot(t.x, t.y, t.z);
    const friendly = isFriendlyIff(t.iffCode);
    const inRadar = dist <= PHYSICS.RADAR_RANGE;
    // Düşman + radar içinde -> öncelik 0; dost + radar içinde -> öncelik 1; diğerleri -> 2
    const bucket = inRadar ? (friendly ? 1 : 0) : 2;
    return { t, bucket, dist };
  });
  scored.sort((a, b) => a.bucket - b.bucket || a.dist - b.dist);
  return scored.slice(0, PHYSICS.MAX_TARGETS).map((s) => s.t);
}

export class SerialBridge {
  constructor({ onSerialLog = null, virtualArduino = null } = {}) {
    this.onSerialLog = typeof onSerialLog === 'function' ? onSerialLog : () => {};
    this.virtualArduino = virtualArduino || new VirtualArduino();

    this.mode = 'virtual'; // 'serial' | 'virtual'
    this.connected = true;
    this.portPath = null;
    this.latencyMs = 0.4;
    this.lastSeq = 0;

    this._port = null;
    this._parser = null;
    this._pendingResolve = null;
    this._pendingPredicate = null;
    this._pendingTimer = null;
    this._consecutiveTimeouts = 0;
    this._busy = false;
  }

  getStatus() {
    return {
      mode: this.mode,
      connected: this.connected,
      port: this.portPath,
      latencyMs: Number(this.latencyMs.toFixed(2)),
      lastSeq: this.lastSeq,
    };
  }

  _emitLog(dir, line, mode = this.mode) {
    this.onSerialLog({
      type: 'serial',
      dir,
      line,
      ts: Date.now(),
      mode,
    });
  }

  async listPorts() {
    const deps = await loadSerialDeps();
    if (!deps.available) return [];
    try {
      const raw = await deps.SerialPort.list();
      const ports = raw.map((p) => ({
        path: p.path,
        manufacturer: p.manufacturer || '',
        vendorId: p.vendorId || '',
        productId: p.productId || '',
        friendlyName: p.friendlyName || p.pnpId || p.path,
        isArduinoLikely: isLikelyArduinoPort(p),
      }));
      ports.sort((a, b) => Number(b.isArduinoLikely) - Number(a.isArduinoLikely));
      return ports;
    } catch {
      return [];
    }
  }

  async disconnectSerial() {
    this._clearPending(null);
    const port = this._port;
    this._port = null;
    this._parser = null;
    this.portPath = null;
    this._consecutiveTimeouts = 0;

    if (port) {
      await new Promise((resolve) => {
        try {
          if (port.isOpen) {
            port.close(() => resolve());
          } else {
            resolve();
          }
        } catch {
          resolve();
        }
      });
    }

    this.mode = 'virtual';
    this.connected = true;
  }

  async connectSerial(portPath) {
    if (!portPath) return { ok: false, reason: 'Port yolu belirtilmedi' };
    const deps = await loadSerialDeps();
    if (!deps.available) {
      await this.disconnectSerial();
      return { ok: false, reason: 'serialport paketi bu ortamda kullanılamıyor' };
    }

    await this.disconnectSerial();

    let port = null;
    try {
      port = new deps.SerialPort({ path: portPath, baudRate: BAUD_RATE, autoOpen: false });
      await new Promise((resolve, reject) => {
        port.open((err) => (err ? reject(err) : resolve()));
      });

      const parser = port.pipe(new deps.ReadlineParser({ delimiter: '\n' }));
      this._port = port;
      this._parser = parser;

      parser.on('data', (raw) => this._handleIncomingLine(String(raw || '').trim()));
      port.on('error', () => {
        if (this._port === port) {
          this.disconnectSerial();
        }
      });
      port.on('close', () => {
        if (this._port === port) {
          this._port = null;
          this._parser = null;
          this.portPath = null;
          this.mode = 'virtual';
          this.connected = true;
        }
      });

      // Arduino Uno DTR reset bekleme süresi
      await delay(UNO_RESET_WAIT_MS);

      // 2 kez P -> PONG,NAVAL_ADS_UNO el sıkışması dene
      let pongLine = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        this._emitLog('TX', 'P', 'serial');
        pongLine = await this._sendAndWait('P', (line) => line.startsWith('PONG,NAVAL_ADS_UNO'), PING_TIMEOUT_MS);
        if (pongLine) break;
        await delay(200);
      }

      if (!pongLine) {
        await this.disconnectSerial();
        return { ok: false, reason: `${portPath} üzerinde PONG,NAVAL_ADS_UNO cevabı alınamadı` };
      }

      this._emitLog('RX', pongLine, 'serial');
      this.mode = 'serial';
      this.connected = true;
      this.portPath = portPath;
      this._consecutiveTimeouts = 0;
      return { ok: true, port: portPath, firmware: pongLine };
    } catch (err) {
      if (port && port.isOpen) {
        try {
          port.close();
        } catch {
          // ignore
        }
      }
      await this.disconnectSerial();
      return { ok: false, reason: err?.message || 'Seri port açılamadı' };
    }
  }

  async autoConnect() {
    const ports = await this.listPorts();
    const candidates = ports.filter((p) => p.isArduinoLikely);
    for (const p of candidates) {
      const res = await this.connectSerial(p.path);
      if (res.ok) return res;
    }
    await this.disconnectSerial();
    return { ok: false, reason: 'Fiziksel Arduino Uno bulunamadı; Sanal Uno aktif' };
  }

  async setMode(mode, portPath = null) {
    if (mode === 'virtual') {
      await this.disconnectSerial();
      return { ok: true, mode: 'virtual', port: null };
    }
    if (mode === 'serial') {
      if (portPath) {
        const res = await this.connectSerial(portPath);
        return { ...res, mode: this.mode, port: this.portPath };
      }
      const res = await this.autoConnect();
      return { ...res, mode: this.mode, port: this.portPath };
    }
    if (mode === 'auto') {
      const res = await this.autoConnect();
      return { ...res, mode: this.mode, port: this.portPath };
    }
    return { ok: false, reason: `Geçersiz mod: ${mode}`, mode: this.mode, port: this.portPath };
  }

  _handleIncomingLine(line) {
    if (!line) return;
    if (this._pendingResolve && this._pendingPredicate && this._pendingPredicate(line)) {
      const resolve = this._pendingResolve;
      this._clearPending(null);
      resolve(line);
    }
  }

  _clearPending(fallbackValue) {
    if (this._pendingTimer) {
      clearTimeout(this._pendingTimer);
      this._pendingTimer = null;
    }
    const resolve = this._pendingResolve;
    this._pendingResolve = null;
    this._pendingPredicate = null;
    if (resolve && fallbackValue !== undefined && fallbackValue !== null) {
      resolve(fallbackValue);
    }
  }

  _writeLine(line) {
    return new Promise((resolve, reject) => {
      if (!this._port || !this._port.isOpen) {
        reject(new Error('Seri port açık değil'));
        return;
      }
      this._port.write(`${line}\n`, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  async _sendAndWait(line, predicate, timeoutMs) {
    if (!this._port || !this._port.isOpen) return null;
    return new Promise((resolve) => {
      this._pendingPredicate = predicate;
      this._pendingResolve = resolve;
      this._pendingTimer = setTimeout(() => {
        this._pendingResolve = null;
        this._pendingPredicate = null;
        this._pendingTimer = null;
        resolve(null);
      }, timeoutMs);

      this._writeLine(line).catch(() => {
        if (this._pendingTimer) clearTimeout(this._pendingTimer);
        this._pendingResolve = null;
        this._pendingPredicate = null;
        this._pendingTimer = null;
        resolve(null);
      });
    });
  }

  /**
   * Bir simülasyon adımını Arduino'ya (gerçek veya sanal) sorar.
   * E,... -> T,... (<=6) -> Q,<seq> gönderir, R,<seq>,... cevabını parse eder.
   */
  async queryFrame(env, targets, seq) {
    if (this._busy) {
      return null;
    }
    this._busy = true;
    try {
      const flagsMask =
        typeof env.flagsMask === 'number' ? env.flagsMask : packFlags(env.flags || {});
      const envLine = encodeEnvLine({
        rollDeg: env.rollDeg,
        pitchDeg: env.pitchDeg,
        windX: env.windX,
        windZ: env.windZ,
        flagsMask,
      });
      const wireTargets = selectTargetsForWire(targets);
      const targetLines = wireTargets.map((t) => encodeTargetLine(t));
      const queryLine = encodeQueryLine(seq);
      const txLines = [envLine, ...targetLines, queryLine];

      const t0 = performance.now();

      if (this.mode === 'serial' && this._port && this._port.isOpen) {
        try {
          for (const line of [envLine, ...targetLines]) {
            this._emitLog('TX', line, 'serial');
            await this._writeLine(line);
          }
          this._emitLog('TX', queryLine, 'serial');
          const expectedPrefix = `R,${seq | 0},`;
          const rawRx = await this._sendAndWait(
            queryLine,
            (l) => l.startsWith(expectedPrefix) || l.startsWith('R,'),
            QUERY_TIMEOUT_MS
          );

          if (rawRx) {
            const parsed = parseArduinoResponse(rawRx);
            if (parsed) {
              this._consecutiveTimeouts = 0;
              this.latencyMs = Math.max(0.1, performance.now() - t0);
              this.lastSeq = parsed.seq;
              this._emitLog('RX', rawRx, 'serial');
              return { response: parsed, rawLine: rawRx, latencyMs: this.latencyMs, mode: 'serial' };
            }
          }

          // Timeout veya bozuk paket -> simülasyonu dondurmadan Sanal Uno fallback
          this._consecutiveTimeouts += 1;
          if (this._consecutiveTimeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
            await this.disconnectSerial();
          }
        } catch {
          await this.disconnectSerial();
        }
      }

      // Sanal Arduino Uno yolu
      let rawRx = null;
      for (const line of txLines) {
        this._emitLog('TX', line, 'virtual');
        const out = this.virtualArduino.handleLine(line);
        if (out) rawRx = out;
      }

      const latencyMs = Math.max(0.1, performance.now() - t0);
      this.latencyMs = latencyMs;
      this.lastSeq = seq | 0;

      if (rawRx) {
        this._emitLog('RX', rawRx, 'virtual');
      }
      const parsed = parseArduinoResponse(rawRx);
      return { response: parsed, rawLine: rawRx, latencyMs, mode: 'virtual' };
    } finally {
      this._busy = false;
    }
  }

  async close() {
    await this.disconnectSerial();
  }
}
