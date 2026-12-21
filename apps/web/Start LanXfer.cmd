@echo off
cd /d "%~dp0"
if not exist node_modules\qrcode\package.json (
  call npm ci --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
start "" "http://127.0.0.1:8787/"
node server.js
if errorlevel 1 pause
