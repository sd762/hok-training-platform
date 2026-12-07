@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 教育訓練整合平台 - 啟動地端測試網站
echo.
where npm >nul 2>nul || (echo 找不到 Node.js，請先安裝 Node.js 22 以上：https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules (
  echo 第一次使用，正在安裝套件（約 1 分鐘）...
  call npm install || (echo 安裝失敗，請把上面的訊息拍照給我 & pause & exit /b 1)
)
echo.
echo 啟動中，瀏覽器會自動打開 http://localhost:5173
echo 這個黑色視窗要留著，關掉就等於關閉網站。
echo.
call npm run dev -- --open
pause
