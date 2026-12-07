@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 教育訓練整合平台 - 上傳到 GitHub（sd762/hok-training-platform）
echo.
where git >nul 2>nul || (echo 找不到 Git，請先安裝：https://git-scm.com/download/win ，裝好後再雙擊一次 & pause & exit /b 1)
if not exist .git (
  git init -b main
  git remote add origin https://github.com/sd762/hok-training-platform.git
)
git config user.name >nul 2>nul || git config user.name "sd762"
git config user.email >nul 2>nul || git config user.email "sd762@users.noreply.github.com"
git add -A
git commit -q -m "更新教育訓練整合平台" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01Bpe1JutMZaNHMYwLAAaP4m" || echo （沒有新的變更需要提交）
echo.
echo 正在上傳…第一次可能會跳出 GitHub 登入視窗，請用 sd762 帳號登入。
git push -u origin main || (echo. & echo 上傳失敗，請把上面的訊息拍照給我 & pause & exit /b 1)
echo.
echo 上傳完成。GitHub 會自動建置，約 2 分鐘後可開啟：
echo https://sd762.github.io/hok-training-platform/
pause
