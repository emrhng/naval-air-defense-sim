#!/usr/bin/env node
// Cross-platform (Windows + Linux) ortam kontrol ve kurulum yardımcısı.
// Kullanım: node scripts/doctor.mjs [--role=emirhan|ugur|yusuf-kaan|yusuf-eren] [--fix]

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const roleArg = (args.find((a) => a.startsWith('--role=')) || '').split('=')[1] || 'all';
const autoFix = args.includes('--fix');
const isWin = process.platform === 'win32';

function run(cmd, cmdArgs, opts = {}) {
  const res = spawnSync(cmd, cmdArgs, {
    cwd: opts.cwd || ROOT,
    encoding: 'utf8',
    shell: isWin && (cmd === 'npm' || cmd === 'npx'),
    stdio: opts.inherit ? 'inherit' : 'pipe',
  });
  return {
    ok: res.status === 0,
    code: res.status,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
  };
}

const checks = [];
function record(name, ok, detail, hint = '') {
  checks.push({ name, ok, detail, hint });
  const mark = ok ? '[OK]  ' : '[WARN]';
  console.log(`${mark} ${name}: ${detail}`);
  if (!ok && hint) console.log(`       -> ${hint}`);
}

console.log(`\n=== Naval Air Defense Sim — Doctor (role=${roleArg}, platform=${process.platform}) ===\n`);

// 1. Node.js
const nodeMajor = Number(process.versions.node.split('.')[0]);
record(
  'Node.js',
  nodeMajor >= 18,
  `v${process.versions.node}`,
  'Node.js 20+ kur: https://nodejs.org veya Windows: winget install OpenJS.NodeJS.LTS'
);

// 2. Git + kullanıcı kimliği
const gitVer = run('git', ['--version']);
record('Git', gitVer.ok, gitVer.ok ? gitVer.stdout : 'bulunamadı', 'Windows: winget install Git.Git');

if (gitVer.ok) {
  const gitName = run('git', ['config', 'user.name']);
  const gitEmail = run('git', ['config', 'user.email']);
  const hasIdentity = Boolean(gitName.stdout && gitEmail.stdout);
  record(
    'Git kimlik',
    hasIdentity,
    hasIdentity ? `${gitName.stdout} <${gitEmail.stdout}>` : 'user.name / user.email eksik',
    'Çalıştır: git config --global user.name "Adin" && git config --global user.email "mail@ornek.com"'
  );
}

// 3. GitHub CLI (opsiyonel ama push/giriş kolaylaştırıcı)
const ghVer = run('gh', ['--version']);
if (ghVer.ok) {
  const ghAuth = run('gh', ['auth', 'status']);
  record(
    'GitHub CLI (gh)',
    ghAuth.ok,
    ghAuth.ok ? 'giriş yapılmış' : 'kurulu ama giriş yapılmamış',
    'Giriş yap: gh auth login (veya git push yetkin yoksa sonunda npm run handoff kullan)'
  );
} else {
  record(
    'GitHub CLI (gh)',
    false,
    'kurulu değil (opsiyonel)',
    'İstersen kur: winget install GitHub.cli && gh auth login (şart değil; git push veya npm run handoff yeter)'
  );
}

// 4. npm bağımlılıkları
const serverNm = fs.existsSync(path.join(ROOT, 'server', 'node_modules'));
const clientNm = fs.existsSync(path.join(ROOT, 'client', 'node_modules'));
if ((!serverNm || !clientNm) && autoFix) {
  console.log('\n[FIX] Eksik npm paketleri kuruluyor...');
  if (!serverNm) run('npm', ['install', '--prefix', 'server'], { inherit: true });
  if (!clientNm) run('npm', ['install', '--prefix', 'client'], { inherit: true });
}
record(
  'server/node_modules',
  fs.existsSync(path.join(ROOT, 'server', 'node_modules')),
  fs.existsSync(path.join(ROOT, 'server', 'node_modules')) ? 'hazır' : 'eksik',
  'Çalıştır: npm install --prefix server'
);
record(
  'client/node_modules',
  fs.existsSync(path.join(ROOT, 'client', 'node_modules')),
  fs.existsSync(path.join(ROOT, 'client', 'node_modules')) ? 'hazır' : 'eksik',
  'Çalıştır: npm install --prefix client'
);

// 5. Arduino araçları (özellikle Uğur & Emirhan için)
if (roleArg === 'ugur' || roleArg === 'emirhan' || roleArg === 'all') {
  const acli = run('arduino-cli', ['version']);
  record(
    'arduino-cli',
    acli.ok,
    acli.ok ? acli.stdout : 'kurulu değil',
    isWin
      ? 'Windows: winget install ArduinoSA.CLI  sonra: arduino-cli core install arduino:avr'
      : 'Linux: curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | sh'
  );
  if (acli.ok) {
    const cores = run('arduino-cli', ['core', 'list']);
    const hasAvr = cores.ok && cores.stdout.includes('arduino:avr');
    if (!hasAvr && autoFix) {
      console.log('\n[FIX] arduino:avr çekirdeği kuruluyor...');
      run('arduino-cli', ['core', 'update-index'], { inherit: true });
      run('arduino-cli', ['core', 'install', 'arduino:avr'], { inherit: true });
    }
    const coresAfter = run('arduino-cli', ['core', 'list']);
    const avrReady = coresAfter.ok && coresAfter.stdout.includes('arduino:avr');
    record(
      'arduino:avr (Uno)',
      avrReady,
      avrReady ? 'hazır' : 'eksik',
      'Çalıştır: arduino-cli core update-index && arduino-cli core install arduino:avr'
    );

    const libs = run('arduino-cli', ['lib', 'list']);
    const hasServo = libs.ok && /\bServo\b/.test(libs.stdout);
    if (!hasServo && autoFix) {
      console.log('\n[FIX] Arduino Servo kütüphanesi kuruluyor...');
      run('arduino-cli', ['lib', 'install', 'Servo'], { inherit: true });
    }
    const libsAfter = run('arduino-cli', ['lib', 'list']);
    const servoReady = libsAfter.ok && /\bServo\b/.test(libsAfter.stdout);
    record(
      'Arduino Servo lib',
      servoReady,
      servoReady ? 'hazır' : 'kurulu değil (opsiyonel; #if __has_include(<Servo.h>) önerilir)',
      'Çalıştır: arduino-cli lib install Servo'
    );

    const boards = run('arduino-cli', ['board', 'list']);
    const unoLine = boards.stdout
      .split(/\r?\n/)
      .find((l) => /uno|arduino|usb|ttyacm|ttyusb|com\d/i.test(l) && !/^Port\s/i.test(l));
    record(
      'Fiziksel Arduino',
      Boolean(unoLine),
      unoLine || 'takılı kart görülmedi (Sanal Uno modu ile sorunsuz çalışır)'
    );
  }

  const gpp = run('g++', ['--version']);
  const clang = !gpp.ok ? run('clang++', ['--version']) : { ok: false };
  record(
    'C++ derleyici (test)',
    gpp.ok || clang.ok,
    gpp.ok ? 'g++ hazır' : clang.ok ? 'clang++ hazır' : 'yok (opsiyonel; arduino-cli compile yine çalışır)',
    isWin ? 'Opsiyonel: winget install BrechtSanders.WinLibs.POSIX.UCRT' : 'Opsiyonel: g++ kur'
  );
}

// 6. Shared protokol testi
const protoTest = run('node', ['shared/protocol.test.mjs']);
record('shared/protocol testi', protoTest.ok, protoTest.ok ? 'PASS' : protoTest.stderr || protoTest.stdout);

const criticalFailed = checks.some(
  (c) => !c.ok && ['Node.js', 'server/node_modules', 'client/node_modules', 'shared/protocol testi'].includes(c.name)
);

console.log('\n=== Özet ===');
if (criticalFailed) {
  console.log('Kritik eksikler var. Yukarıdaki -> yönergelerini uygula veya: node scripts/doctor.mjs --fix');
  process.exit(1);
} else {
  console.log('Çalışmaya hazırsın!');
}
