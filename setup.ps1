<#
.SYNOPSIS
  WindFlow Flute Ensemble 別PC向け初回セットアップスクリプト
#>
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

Write-Host "=== WindFlow Flute Ensemble 初回セットアップ ===" -ForegroundColor Cyan

# 1. Python チェック & pymupdf インストール
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) {
    Write-Host "[ERROR] Python が見つかりません。Python 3.12 以上をインストールしてください。" -ForegroundColor Red
    exit 1
}
Write-Host "[1/3] Python 確認OK: $($py.Source)" -ForegroundColor Green
Write-Host "      pymupdf / imageio-ffmpeg を確認/インストール中..."
python -c "import pymupdf, imageio_ffmpeg" 2>$null
if ($LASTEXITCODE -ne 0) {
    pip install pymupdf imageio-ffmpeg
} else {
    Write-Host "      pymupdf / imageio-ffmpeg は既に導入済みです。" -ForegroundColor Green
}

# 2. MuseScore 4 チェック
$msPaths = @(
    "$env:ProgramFiles\MuseScore 4\bin\MuseScore4.exe",
    "${env:ProgramFiles(x86)}\MuseScore 4\bin\MuseScore4.exe"
)
$msFound = $msPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($msFound) {
    Write-Host "[2/3] MuseScore 4 確認OK: $msFound" -ForegroundColor Green
} else {
    Write-Host "[2/3] MuseScore 4 が見つかりません。winget でインストールを試みます..." -ForegroundColor Yellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        winget install --id MuseScore.MuseScore -e --accept-package-agreements --accept-source-agreements
    } else {
        Write-Host "[WARN] winget が利用できません。https://musescore.org/ から MuseScore 4 を手動インストールしてください。" -ForegroundColor Yellow
    }
}

# 3. Antigravity CLI (agy) チェック & インストール
$agyExe = "$env:LOCALAPPDATA\agy\bin\agy.exe"
if ((Get-Command agy -ErrorAction SilentlyContinue) -or (Test-Path $agyExe)) {
    Write-Host "[3/3] Antigravity CLI (agy) 確認OK" -ForegroundColor Green
} else {
    Write-Host "[3/3] Antigravity CLI (agy) をインストール中..." -ForegroundColor Yellow
    irm https://antigravity.google/cli/install.ps1 | iex
    Write-Host "      ※ 初回のみ agy を起動して Google アカウントでログインしてください（Antigravityアプリにログイン済みなら不要な場合があります）。" -ForegroundColor Cyan
}

Write-Host "`nセットアップ完了！次回からは .\sync_and_start.ps1 で最新同期＆起動ができます。" -ForegroundColor Cyan
