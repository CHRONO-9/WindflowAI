<#
.SYNOPSIS
  GitHub から最新を取り込んで WindFlow サーバーを起動し、ブラウザを開く
#>
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== WindFlow 最新同期 & 起動 ===" -ForegroundColor Cyan

# 未コミット変更の確認
$dirty = git status --porcelain
if ($dirty) {
    Write-Host "[WARN] ローカルに未コミットの変更があります。pull をスキップしてそのまま起動します。" -ForegroundColor Yellow
} else {
    Write-Host "[1/2] GitHub (origin/main) から最新を取得中..." -ForegroundColor Green
    git pull --ff-only origin main
}

Write-Host "[2/2] サーバーを起動します (http://localhost:8080)..." -ForegroundColor Green
Start-Job -ScriptBlock {
    Start-Sleep -Seconds 2
    Start-Process "http://localhost:8080"
} | Out-Null

python server.py
