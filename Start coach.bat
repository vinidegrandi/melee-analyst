@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and open this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing for the first time...
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node src\cli.js --abrir
pause
