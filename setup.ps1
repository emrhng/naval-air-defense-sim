# Naval Air Defense Sim - Windows Otomatik Kurucu (Git + GitHub Girisi + Clone)
# PowerShell'de tek satirda calistir:
#   irm https://raw.githubusercontent.com/emrhng/naval-air-defense-sim/main/setup.ps1 | iex

$ErrorActionPreference = "Continue"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

Write-Host "`n=== Naval Air Defense Sim - Kurulum Basliyor ===" -ForegroundColor Cyan

function Refresh-Path {
  $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $user = [Environment]::GetEnvironmentVariable("Path", "User")
  $env:Path = "$machine;$user"
  $extraPaths = @(
    "C:\Program Files\Git\cmd",
    "C:\Program Files\GitHub CLI",
    "C:\Program Files\nodejs",
    (Join-Path $env:APPDATA "npm")
  )
  foreach ($p in $extraPaths) {
    if ($p -and (Test-Path $p) -and ($env:Path -notlike "*$p*")) {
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
    Write-Host "[HATA] $label kurulu degil ve winget bulunamadi." -ForegroundColor Red
    Write-Host "       Buradan indirip kur ve script'i tekrar calistir: $fallbackUrl" -ForegroundColor Yellow
    return
  }
  Write-Host "[KUR]  $label kuruluyor ($pkgId)..." -ForegroundColor Yellow
  & winget install -e --id $pkgId --accept-source-agreements --accept-package-agreements --silent
  Refresh-Path
  if (-not (Has-Cmd $cmdName)) {
    Write-Host "[UYARI] $label kuruldu ama PATH henuz yenilenmedi." -ForegroundColor Yellow
    Write-Host "        Bu PowerShell penceresini kapatip YENI bir PowerShell ac ve ayni komutu tekrar yapistir." -ForegroundColor Yellow
    throw "PATH_REFRESH_REQUIRED"
  }
  Write-Host "[OK]   $label kuruldu." -ForegroundColor Green
}

try {
  # 1. Gerekli araclari kur: Git, GitHub CLI (gh), Node.js LTS
  Ensure-WingetPackage "git"  "Git.Git"           "Git"          "https://git-scm.com/download/win"
  Ensure-WingetPackage "gh"   "GitHub.cli"        "GitHub CLI"   "https://cli.github.com/"
  Ensure-WingetPackage "node" "OpenJS.NodeJS.LTS" "Node.js LTS"  "https://nodejs.org/"

  if (-not (Has-Cmd "git") -or -not (Has-Cmd "gh") -or -not (Has-Cmd "node")) {
    Write-Host "[HATA] Eksik araclar var. Yukaridaki linklerden kurup tekrar dene." -ForegroundColor Red
    return
  }

  # 2. GitHub hesap girisi kontrolu (yoksa tarayicidan giris/kayit acar)
  & gh auth status 2>$null | Out-Null
  $authOk = ($LASTEXITCODE -eq 0)

  if (-not $authOk) {
    Write-Host "`n[GIRIS] GitHub hesabina giris yapman gerekiyor (hesabin yoksa acilan sayfadan hemen olusturabilirsin)." -ForegroundColor Yellow
    Write-Host "        Ekranda cikan 8 haneli kodu kopyala, Enter'a basinca acilan tarayiciya yapistir.`n" -ForegroundColor White
    & gh auth login --hostname github.com --git-protocol https --web
    if ($LASTEXITCODE -ne 0) {
      Write-Host "[HATA] GitHub girisi tamamlanamadi. Script'i tekrar calistir." -ForegroundColor Red
      return
    }
  } else {
    Write-Host "[OK]   GitHub girisi zaten aktif." -ForegroundColor Green
  }

  # Git'in sifre sormadan gh kimligini kullanmasini sagla
  & gh auth setup-git 2>$null | Out-Null

  # 3. Git kullanici adi ve e-postasini GitHub hesabindan otomatik ayarla
  $ghLogin = ((& gh api user --jq ".login" 2>$null) -join "").Trim()
  $ghName  = ((& gh api user --jq ".name // .login" 2>$null) -join "").Trim()
  $ghEmail = ((& gh api user --jq ".email // empty" 2>$null) -join "").Trim()
  if (-not $ghEmail -and $ghLogin) {
    $ghEmail = "$ghLogin@users.noreply.github.com"
  }

  $curName = ((& git config --global user.name 2>$null) -join "").Trim()
  $curMail = ((& git config --global user.email 2>$null) -join "").Trim()
  if (-not $curName -and $ghName) { & git config --global user.name "$ghName" }
  if (-not $curMail -and $ghEmail) { & git config --global user.email "$ghEmail" }
  Write-Host "[OK]   Git kimligi: $((& git config --global user.name) -join '') <$((& git config --global user.email) -join '')>" -ForegroundColor Green

  # 4. Repoyu git clone ile indir (zaten varsa guncelle)
  $targetDir = Join-Path $HOME "naval-air-defense-sim"
  $repoUrl   = "https://github.com/emrhng/naval-air-defense-sim.git"

  if (Test-Path (Join-Path $targetDir ".git")) {
    Write-Host "[GIT]  Repo zaten mevcut, guncelleniyor: $targetDir" -ForegroundColor Cyan
    Set-Location $targetDir
    & git fetch origin
    & git pull --ff-only origin main
  } else {
    if (Test-Path $targetDir) {
      $bak = "$targetDir-backup-$(Get-Date -Format 'HHmmss')"
      Write-Host "[UYARI] $targetDir klasoru var ama .git icermiyor; yedekleniyor -> $bak" -ForegroundColor Yellow
      Move-Item $targetDir $bak
    }
    Write-Host "[CLONE] Repo indiriliyor: $repoUrl" -ForegroundColor Cyan
    & git clone $repoUrl $targetDir
    if ($LASTEXITCODE -ne 0) {
      Write-Host "[HATA] git clone basarisiz oldu." -ForegroundColor Red
      return
    }
    Set-Location $targetDir
  }

  # 5. Paketleri kur (PowerShell ExecutionPolicy engelini kalici ac + npm.cmd kullan)
  try { Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned -Force -ErrorAction SilentlyContinue } catch {}
  Write-Host "[NPM]  Bagimliliklar kuruluyor (server + client)..." -ForegroundColor Cyan
  & npm.cmd run install:all
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[UYARI] npm install sirasinda uyari/hata cikti, agent doctor adiminda tekrar kontrol edecek." -ForegroundColor Yellow
  }

  Write-Host "`n================================================================" -ForegroundColor Green
  Write-Host "  KURULUM TAMAMLANDI! Klasor: $targetDir" -ForegroundColor Green
  if ($ghLogin) {
    Write-Host "  GitHub kullanici adin: $ghLogin" -ForegroundColor Cyan
    Write-Host "  -> Bunu Emirhan'a soyle (push izni icin):" -ForegroundColor Yellow
    Write-Host "     gh api -X PUT repos/emrhng/naval-air-defense-sim/collaborators/$ghLogin" -ForegroundColor DarkGray
  }
  Write-Host ""
  Write-Host "  Simdi bu klasorde agent'i (agy veya codex) ac ve sadece yaz:" -ForegroundColor White
  Write-Host "    Ugur:       baslat - ugur" -ForegroundColor Yellow
  Write-Host "    Yusuf Kaan: baslat - yusuf kaan" -ForegroundColor Yellow
  Write-Host "    Yusuf Eren: baslat - yusuf eren" -ForegroundColor Yellow
  Write-Host "================================================================`n" -ForegroundColor Green
} catch {
  if ($_.Exception.Message -ne "PATH_REFRESH_REQUIRED") {
    Write-Host "[HATA] $($_.Exception.Message)" -ForegroundColor Red
  }
}
