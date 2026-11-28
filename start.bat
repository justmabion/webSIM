@echo off
cd /d "%~dp0"
echo Menjalankan Server Burjo Mang Kusnadi (Midtrans Sandbox)...
start "" http://localhost:3000
node server.js
pause
