@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node setup.mjs update
if errorlevel 1 pause
