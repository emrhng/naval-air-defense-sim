# Naval Air Defense Sim — Windows Otomatik Kurucu (Git + GitHub Girişi + Clone)
# PowerShell'de tek satırda çalıştır:
#   irm https://raw.githubusercontent.com/emrhng/naval-air-defense-sim/main/setup.ps1 | iex

$ErrorActionPreference = "Stop"

Write-Host "`n=== Naval Air Defense Sim — Kurulum Başlıyor ===" -ForegroundColor Cyan

function Refresh-Path {
  $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $user = [Environment]::GetEnvironmentVariable("Path", "User")
  $env:Path = "$machine;$user"
  $extraPaths = @(
    "C:\Program Files\Git\cmd",
    "C:\Program Files\GitHub CLI",
    "C:\Program Files\nodejs"
  )
  foreach ($p in $extraPaths) {
    if ((Test-Path $p) -and ($env:Path -notlike "*$p*")) {
      $env:Path = "$p;$env:Path"
    }
  }
}

function Has-Cmd($name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Ensure-WingetPackage($cmdName, $pkgId, $label, $fallbackUrl) {
  Refresh-Path
  if (Has-Cmd $cmdName) {
    Write-Host "[OK]   $label zaten kurulu." -ForegroundColor Green
    return
  }
  if (-not (Has-Cmd "winget")) {
    Write-Host "[HATA] $label kurulu değil ve winget bulunamadı." -ForegroundColor Red
    Write-Host "       Buradan indirip kur ve script'i tekrar çalıştır: $fallbackUrl" -ForegroundColor Yellow
    exit 1
  }
  Write-Host "[KUR]  $label kuruluyor ($pkgId)..." -ForegroundColor Yellow
  winget install -e --id $pkgId --accept-source-agreements --accept-package-agreements --silent
  Refresh-Path
  if (-not (Has-Cmd $cmdName)) {
    Write-Host "[UYARI] $label kuruldu ama PATH henüz yenilenmedi. PowerShell'i kapatıp yeniden aç ve aynı komutu tekrar yapıştır." -ForegroundColor Yellow
    exit 1
  }
  Write-Host "[OK]   $label kuruldu." -ForegroundColor Green
}

# 1. Gerekli araçları kur: Git, GitHub CLI (gh), Node.js LTS
Ensure-WingetPackage "git"  "Git.Git"           "Git"          "https://git-scm.com/download/win"
Ensure-WingetPackage "gh"   "GitHub.cli"        "GitHub CLI"   "https://cli.github.com/"
Ensure-WingetPackage "node" "OpenJS.NodeJS.LTS" "Node.js LTS"  "https://nodejs.org/"

# 2. GitHub hesap girişi kontrolü (yoksa tarayıcıdan giriş/kayıt açar)
$authOk = $false
try {
  gh auth status 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) { $authOk = $true }
} catch {
  $authOk = $false
}

if (-not $authOk) {
  Write-Host "`n[GİRİŞ] GitHub hesabına giriş yapman gerekiyor (hesabın yoksa açılan sayfadan hemen oluşturabilirsin)." -ForegroundColor Yellow
  Write-Host "        Ekranda çıkan 8 haneli kodu kopyala, Enter'a basınca açılan tarayıcıya yapıştır.`n" -ForegroundColor White
  gh auth login --hostname github.com --git-protocol https --web
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[HATA] GitHub girişi tamamlanamadı. Script'i tekrar çalıştır." -ForegroundColor Red
    exit 1
  }
} else {
  Write-Host "[OK]   GitHub girişi zaten aktif." -ForegroundColor Green
}

# Git'in şifre sormadan gh kimliğini kullanmasını sağla
gh auth setup-git | Out-Null

# 3. Git kullanıcı adı ve e-postasını GitHub hesabından otomatik ayarla
$ghLogin = (gh api user --jq ".login" 2>$null).Trim()
$ghName  = (gh api user --jq ".name // .login" 2>$null).Trim()
$ghEmail = (gh api user --jq ".email // empty" 2>$null).Trim()
if (-not $ghEmail -and $ghLogin) {
  $ghEmail = "$ghLogin@users.noreply.github.com"
}

if (-not (git config --global user.name)) {
  if ($ghName) { git config --global user.name "$ghName" }
}
if (-not (git config --global user.email)) {
  if ($ghEmail) { git config --global user.email "$ghEmail" }
}
Write-Host "[OK]   Git kimliği: $(git config --global user.name) <$(git config --global user.email)>" -ForegroundColor Green

# 4. Repoyu git clone ile indir (zaten varsa güncelle)
$targetDir = Join-Path $HOME "naval-air-defense-sim"
$repoUrl   = "https://github.com/emrhng/naval-air-defense-sim.git"

if (Test-Path (Join-Path $targetDir ".git")) {
  Write-Host "[GİT]  Repo zaten mevcut, güncelleniyor: $targetDir" -ForegroundColor Cyan
  Set-Location $targetDir
  git fetch origin
  git pull --ff-only origin main 2>$null
} else {
  if (Test-Path $targetDir) {
    Write-Host "[UYARI] $targetDir klasörü var ama .git içermiyor; yeniden klonlamak için yedekleniyor." -ForegroundColor Yellow
    Move-Item $targetDir "$targetDir-backup-$(Get-Date -Format 'HHmmss')"
  }
  Write-Host "[CLONE] Repo indiriliyor: $repoUrl" -ForegroundColor Cyan
  git clone $repoUrl $targetDir
  Set-Location $targetDir
}

# 5. Paketleri kur
Write-Host "[NPM]  Bağımlılıklar kuruluyor (server + client)..." -ForegroundColor Cyan
npm run install:all

Write-Host "`n================================================================" -ForegroundColor Green
Write-Host "  KURULUM TAMAMLANDI! Klasör: $targetDir" -ForegroundColor Green
if ($ghLogin) {
  Write-Host "  GitHub kullanıcı adın: $ghLogin" -ForegroundColor Cyan
  Write-Host "  -> Bunu Emirhan'a söyle (push izni için):" -ForegroundColor Yellow
  Write-Host "     gh api -X PUT repos/emrhng/naval-air-defense-sim/collaborators/$ghLogin" -ForegroundColor DarkGray
}
Write-Host ""
Write-Host "  Şimdi bu klasörde agent'ı (agy veya codex) aç ve sadece yaz:" -ForegroundColor White
Write-Host "    Uğur:       başlat - uğur" -ForegroundColor Yellow
Write-Host "    Yusuf Kaan: başlat - yusuf kaan" -ForegroundColor Yellow
Write-Host "    Yusuf Eren: başlat - yusuf eren" -ForegroundColor Yellow
Write-Host "================================================================`n" -ForegroundColor Green
