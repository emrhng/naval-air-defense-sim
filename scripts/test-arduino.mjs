#!/usr/bin/env node
// Arduino birim testini (g++/clang++) ve arduino-cli Uno derlemesini çalıştırır.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testCpp = path.join(ROOT, 'arduino', 'tests', 'test_fire_control.cpp');
const binDir = path.join(ROOT, 'arduino', 'tests', 'bin');
const outBin = path.join(binDir, process.platform === 'win32' ? 'test_fire_control.exe' : 'test_fire_control');
const sketchDir = path.join(ROOT, 'arduino', 'naval_air_defense');

let ranSomething = false;

for (const compiler of ['g++', 'clang++']) {
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.status === 0) {
    fs.mkdirSync(binDir, { recursive: true });
    console.log(`[arduino-test] ${compiler} ile birim testi derleniyor...`);
    const comp = spawnSync(compiler, ['-std=c++17', '-O2', '-Wall', '-Wextra', testCpp, '-o', outBin], {
      stdio: 'inherit',
    });
    if (comp.status !== 0) process.exit(comp.status || 1);
    const exec = spawnSync(outBin, [], { stdio: 'inherit' });
    if (exec.status !== 0) process.exit(exec.status || 1);
    ranSomething = true;
    break;
  }
}

const acli = spawnSync('arduino-cli', ['version'], { encoding: 'utf8' });
if (acli.status === 0) {
  console.log('[arduino-test] arduino-cli ile Arduino Uno (arduino:avr:uno) derlemesi yapılıyor...');
  const buildDir = path.join(ROOT, 'arduino', 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  const comp = spawnSync(
    'arduino-cli',
    ['compile', '--fqbn', 'arduino:avr:uno', '--output-dir', buildDir, sketchDir],
    { stdio: 'inherit' }
  );
  if (comp.status !== 0) process.exit(comp.status || 1);
  ranSomething = true;
}

if (!ranSomething) {
  console.error('[arduino-test] Ne g++/clang++ ne de arduino-cli bulundu. Önce: node scripts/doctor.mjs --role=ugur');
  process.exit(1);
}

console.log('[arduino-test] Tüm Arduino kontrolleri PASS!');
