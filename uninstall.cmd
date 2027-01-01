@echo off
setlocal
cd /d "%~dp0" || exit /b 1
choice /c YN /n /m "Remove CodexWallpaper and all its settings? [Y/N] "
if not "%errorlevel%"=="1" exit /b
node setup.mjs uninstall
if errorlevel 1 pause
