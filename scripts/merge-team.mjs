#!/usr/bin/env node
// Entegrasyon Lideri (Emirhan) için tüm ekip branch'lerini, handoff/*.bundle veya handoff/*.zip dosyalarını main'e birleştirir.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEAM_BRANCHES = ['feat/emirhan', 'feat/ugur', 'feat/yusuf-kaan', 'feat/yusuf-eren'];
const ZIP_DEST = {
  'emirhan.zip': 'server',
  'ugur.zip': 'arduino',
  'yusuf-kaan.zip': path.join('client', 'src', 'scene3d'),
  'yusuf-eren.zip': path.join('client', 'src', 'radar'),
};

function git(args, allowFail = false) {
  const res = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (res.status !== 0 && !allowFail) {
    console.error(`git ${args.join(' ')} hata verdi:\n${res.stderr}`);
    process.exit(res.status || 1);
  }
  return res;
}

console.log('=== Ekip Birleştirme Başlıyor ===');
git(['fetch', '--all', '--prune'], true);
git(['checkout', 'main']);

// 1. Uzak branch'leri dene
for (const br of TEAM_BRANCHES) {
  const hasRemote = git(['rev-parse', '--verify', `origin/${br}`], true).status === 0;
  if (hasRemote) {
    console.log(`[MERGE] origin/${br} birleştiriliyor...`);
    git(['merge', '--no-ff', `origin/${br}`, '-m', `merge: ${br}`]);
  }
}

// 2. Yerel handoff/*.bundle ve handoff/*.zip dosyalarını dene
const handoffDir = path.join(ROOT, 'handoff');
if (fs.existsSync(handoffDir)) {
  for (const file of fs.readdirSync(handoffDir).filter((f) => f.endsWith('.bundle'))) {
    const full = path.join(handoffDir, file);
    console.log(`[BUNDLE] ${file} içe aktarılıyor...`);
    git(['fetch', full, 'HEAD:refs/heads/bundle-import']);
    git(['merge', '--no-ff', 'bundle-import', '-m', `merge: handoff ${file}`]);
    git(['branch', '-D', 'bundle-import'], true);
  }

  for (const file of fs.readdirSync(handoffDir).filter((f) => f.endsWith('.zip'))) {
    const destRel = ZIP_DEST[file.toLowerCase()];
    if (!destRel) continue;
    const full = path.join(handoffDir, file);
    const tmpDir = path.join(handoffDir, `_extract_${file.replace(/\.zip$/i, '')}`);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(tmpDir, { recursive: true });
    console.log(`[ZIP] ${file} -> ${destRel} içe aktarılıyor...`);
    const ex =
      process.platform === 'win32'
        ? spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Path "${full}" -DestinationPath "${tmpDir}" -Force`], { stdio: 'inherit' })
        : spawnSync('unzip', ['-qo', full, '-d', tmpDir], { stdio: 'inherit' });
    if (ex.status !== 0) continue;

    // ZIP kökü ya doğrudan hedef klasörü ya da onun üst klasörünü içerir
    const nestedExact = path.join(tmpDir, destRel);
    const nestedLeaf = path.join(tmpDir, path.basename(destRel));
    const srcCopy = fs.existsSync(nestedExact) ? nestedExact : fs.existsSync(nestedLeaf) ? nestedLeaf : tmpDir;
    fs.cpSync(srcCopy, path.join(ROOT, destRel), { recursive: true, force: true });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

console.log('\n[OK] Birleştirme tamamlandı. Doğrulama için: npm run test:shared && npm run test:server && npm run build');
