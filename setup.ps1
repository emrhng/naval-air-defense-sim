# Naval Air Defense Sim — Windows Tek Satirlik Otomatik Kurucu
# Calistirmak icin PowerShell'e yapistir:
#   irm https://raw.githubusercontent.com/emrhng/naval-air-defense-sim/main/setup.ps1 | iex

$ErrorActionPreference = "Stop"

Write-Host "`n=== Naval Air Defense Sim — Windows Kurulumu Basliyor ===" -ForegroundColor Cyan

function Refresh-Path {
  $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $user = [Environment]::GetEnvironmentVariable("Path", "User")
  $env:Path = "$machine;$user"
}

function Has-Cmd($name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Ensure-WingetPackage($cmdName, $pkgId, $label) {
  if (Has-Cmd $cmdName) {
    Write-Host "[OK]   $label zaten kurulu." -ForegroundColor Green
    return $true
  }
  if (-not (Has-Cmd "winget")) {
    Write-Host "[WARN] $label yok ve winget bulunamadi." -ForegroundColor Yellow
    return $false
  }
  Write-Host "[KUR]  $label kuruluyor ($pkgId)..." -ForegroundColor Yellow
  winget install -e --id $pkgId --accept-source-agreements --accept-package-agreements --silent
  Refresh-Path
  if (Has-Cmd $cmdName) {
    Write-Host "[OK]   $label kuruldu." -ForegroundColor Green
    return $true
  }
  # Winget kurduysa ama PATH henuz yansimadiysa yaygin konumlari ekle
  $extraPaths = @(
    "C:\Program Files\Git\cmd",
    "C:\Program Files\nodejs"
  )
  foreach ($p in $extraPaths) {
    if (Test-Path $p) { $env:Path = "$p;$env:Path" }
  }
  return (Has-Cmd $cmdName)
}

$hasGit  = Ensure-WingetPackage "git"  "Git.Git"           "Git"
$hasNode = Ensure-WingetPackage "node" "OpenJS.NodeJS.LTS" "Node.js LTS"

$targetDir = Join-Path $HOME "naval-air-defense-sim"
$repoUrl   = "https://github.com/emrhng/naval-air-defense-sim.git"
$zipUrl    = "https://github.com/emrhng/naval-air-defense-sim/archive/refs/heads/main.zip"

if (Test-Path $targetDir) {
  Write-Host "[BILGI] Klasor zaten var: $targetDir" -ForegroundColor Cyan
  Set-Location $targetDir
  if ($hasGit -and (Test-Path (Join-Path $targetDir ".git"))) {
    git fetch origin 2>$null
  }
} elseif ($hasGit) {
  Write-Host "[INDIR] Git ile repo klonlaniyor..." -ForegroundColor Cyan
  git clone $repoUrl $targetDir
  Set-Location $targetDir
} else {
  Write-Host "[INDIR] Git olmadan ZIP olarak indiriliyor..." -ForegroundColor Cyan
  $tmpZip = Join-Path $env:TEMP "naval-ads-main.zip"
  $tmpExt = Join-Path $env:TEMP "naval-ads-extract"
  if (Test-Path $tmpExt) { Remove-Item -Recurse -Force $tmpExt }
  Invoke-WebRequest -Uri $zipUrl -OutFile $tmpZip
  Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force
  Move-Item (Join-Path $tmpExt "naval-air-defense-sim-main") $targetDir
  Remove-Item -Force $tmpZip
  Remove-Item -Recurse -Force $tmpExt
  Set-Location $targetDir
}

if ($hasNode) {
  Write-Host "[NPM]  Paketler kuruluyor (server + client)..." -ForegroundColor Cyan
  npm run install:all
} else {
  Write-Host "[UYARI] Node.js kurulumu icin bu pencereyi kapatip yeni PowerShell ac veya https://nodejs.org indir." -ForegroundColor Red
}

Write-Host "`n=========================================================" -ForegroundColor Green
Write-Host "  HAZIR! Klasor: $targetDir" -ForegroundColor Green
Write-Host "  Simdi bu klasorde agent'ini (agy veya codex) ac ve yaz:" -ForegroundColor White
Write-Host "    Ugur:       baslat - ugur" -ForegroundColor Yellow
Write-Host "    Yusuf Kaan: baslat - yusuf kaan" -ForegroundColor Yellow
Write-Host "    Yusuf Eren: baslat - yusuf eren" -ForegroundColor Yellow
Write-Host "=========================================================`n" -ForegroundColor Green
