@echo off
cd /d "%~dp0"
echo === hok-training-platform: local test site ===
echo.
where npm >nul 2>nul
if errorlevel 1 goto nonode
if not exist node_modules (
  echo First run: installing packages, about 1 minute...
  call npm install
  if errorlevel 1 goto failed
)
echo.
echo Starting. The browser will open http://localhost:5173
echo Keep this window open. Closing it stops the site.
echo.
call npm run dev -- --open
pause
exit /b 0
:nonode
echo Node.js is not installed. Please install Node.js 22 or newer from https://nodejs.org/
pause
exit /b 1
:failed
echo Install failed. Please take a photo of this window.
pause
exit /b 1
