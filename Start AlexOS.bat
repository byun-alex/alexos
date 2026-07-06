@echo off
title AlexOS
cd /d "%~dp0"
echo.
echo   Starting AlexOS...
echo   (keep this window open while you use it)
echo.
start "" http://127.0.0.1:4319
node server\index.js
pause
