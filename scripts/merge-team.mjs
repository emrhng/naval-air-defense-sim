#!/usr/bin/env node
// Entegrasyon Lideri (Emirhan) için tüm ekip branch'lerini veya handoff/*.bundle dosyalarını main'e birleştirir.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEAM_BRANCHES = ['feat/emirhan', 'feat/ugur', 'feat/yusuf-kaan', 'feat/yusuf-eren'];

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

// 2. Yerel handoff/*.bundle dosyalarını dene
const handoffDir = path.join(ROOT, 'handoff');
if (fs.existsSync(handoffDir)) {
  for (const file of fs.readdirSync(handoffDir).filter((f) => f.endsWith('.bundle'))) {
    const full = path.join(handoffDir, file);
    console.log(`[BUNDLE] ${file} içe aktarılıyor...`);
    git(['fetch', full, 'HEAD:refs/heads/bundle-import']);
    git(['merge', '--no-ff', 'bundle-import', '-m', `merge: handoff ${file}`]);
    git(['branch', '-D', 'bundle-import'], true);
  }
}

console.log('\n[OK] Birleştirme tamamlandı. Doğrulama için: npm run test:shared && npm run test:server && npm run build');
