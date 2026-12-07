@echo off
cd /d "%~dp0"
echo === Upload to GitHub: sd762/hok-training-platform ===
echo.
where git >nul 2>nul
if errorlevel 1 goto nogit
if not exist .git (
  git init -b main
  git remote add origin https://github.com/sd762/hok-training-platform.git
)
git config user.name >nul 2>nul
if errorlevel 1 git config user.name "sd762"
git config user.email >nul 2>nul
if errorlevel 1 git config user.email "sd762@users.noreply.github.com"
git add -A
git commit -q -m "Update hok-training-platform" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01Bpe1JutMZaNHMYwLAAaP4m"
echo.
echo Uploading... If a GitHub login window appears, sign in as sd762.
git push -u origin main
if errorlevel 1 goto failed
echo.
echo DONE. The site will be ready in about 2 minutes:
echo https://sd762.github.io/hok-training-platform/
pause
exit /b 0
:nogit
echo Git is not installed. Please install it from https://git-scm.com/download/win and run this again.
pause
exit /b 1
:failed
echo.
echo UPLOAD FAILED. Please take a photo of this window.
pause
exit /b 1
