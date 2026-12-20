#!/usr/bin/env node
// Hem server hem client geliştirme sunucularını tek komutla başlatır (Windows + Linux)

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const procs = [
  spawn(npmCmd, ['run', 'dev', '--prefix', 'server'], { cwd: ROOT, stdio: 'inherit', shell: isWin }),
  spawn(npmCmd, ['run', 'dev', '--prefix', 'client'], { cwd: ROOT, stdio: 'inherit', shell: isWin }),
];

function shutdown() {
  for (const p of procs) {
    try {
      p.kill('SIGINT');
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
procs.forEach((p) =>
  p.on('exit', (code) => {
    if (code && code !== 0) console.error(`Alt süreç çıkış kodu: ${code}`);
  })
);
