#!/usr/bin/env node
// GitHub push yetkisi/hesabı olmayan arkadaşlar için tek komutla branch handoff paketi üretir.
// Kullanım: npm run handoff -- ugur

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawName = (process.argv[2] || '').toLowerCase().trim();
const safeName = rawName.replace(/[^a-z0-9_-]/g, '-');

if (!safeName) {
  console.error('Kullanım: npm run handoff -- <emirhan|ugur|yusuf-kaan|yusuf-eren>');
  process.exit(1);
}

const outDir = path.join(ROOT, 'handoff');
fs.mkdirSync(outDir, { recursive: true });

const branch = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
const bundlePath = path.join(outDir, `${safeName}.bundle`);

const res = spawnSync('git', ['bundle', 'create', bundlePath, 'HEAD'], { cwd: ROOT, stdio: 'inherit' });
if (res.status !== 0) {
  console.error('Bundle oluşturulamadı. Önce değişikliklerini commit ettiğinden emin ol.');
  process.exit(res.status || 1);
}

console.log(`\n[OK] Handoff paketi hazır: ${bundlePath}`);
console.log(`Branch: ${branch}`);
console.log('Bu dosyayı Emirhan\'a (WhatsApp / Discord / USB) gönder; Emirhan "npm run merge-team" ile tek tıkla birleştirir.');
