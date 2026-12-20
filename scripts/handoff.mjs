#!/usr/bin/env node
// GitHub push yetkisi/hesabı veya Git'i olmayan arkadaşlar için tek komutla teslim paketi üretir.
// Kullanım: npm run handoff -- <emirhan|ugur|yusuf-kaan|yusuf-eren>

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawName = (process.argv[2] || '').toLowerCase().trim();
const safeName = rawName.replace(/[^a-z0-9_-]/g, '-');

const ROLE_DIRS = {
  emirhan: 'server',
  ugur: 'arduino',
  'yusuf-kaan': path.join('client', 'src', 'scene3d'),
  'yusuf-eren': path.join('client', 'src', 'radar'),
};

if (!safeName || !ROLE_DIRS[safeName]) {
  console.error('Kullanım: npm run handoff -- <emirhan|ugur|yusuf-kaan|yusuf-eren>');
  process.exit(1);
}

const outDir = path.join(ROOT, 'handoff');
fs.mkdirSync(outDir, { recursive: true });

const hasGitRepo = fs.existsSync(path.join(ROOT, '.git'));
const gitProbe = hasGitRepo ? spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }) : { status: 1 };

if (gitProbe.status === 0) {
  const branch = gitProbe.stdout.trim();
  const bundlePath = path.join(outDir, `${safeName}.bundle`);
  const res = spawnSync('git', ['bundle', 'create', bundlePath, 'HEAD'], { cwd: ROOT, stdio: 'inherit' });
  if (res.status === 0) {
    console.log(`\n[OK] Git handoff paketi hazır: ${bundlePath} (branch: ${branch})`);
    console.log("Bu dosyayı Emirhan'a gönder; Emirhan 'npm run merge-team' ile tek komutla birleştirir.");
    process.exit(0);
  }
}

// Git yoksa (ZIP indirme senaryosu) rol klasörünü temiz bir .zip olarak paketle
const relDir = ROLE_DIRS[safeName];
const srcDir = path.join(ROOT, relDir);
const zipPath = path.join(outDir, `${safeName}.zip`);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

let ok = false;
if (process.platform === 'win32') {
  const ps = spawnSync(
    'powershell',
    ['-NoProfile', '-Command', `Compress-Archive -Path "${srcDir}" -DestinationPath "${zipPath}" -Force`],
    { stdio: 'inherit' }
  );
  ok = ps.status === 0;
} else {
  const z = spawnSync('zip', ['-rq', zipPath, relDir], { cwd: ROOT, stdio: 'inherit' });
  ok = z.status === 0;
}

if (!ok) {
  console.error(`Paket oluşturulamadı. Alternatif olarak "${relDir}" klasörünü zipleyip Emirhan'a gönder.`);
  process.exit(1);
}

console.log(`\n[OK] ZIP handoff paketi hazır: ${zipPath}`);
console.log("Bu dosyayı Emirhan'a (WhatsApp / Discord / USB) gönder; Emirhan 'npm run merge-team' ile tek komutla birleştirir.");
