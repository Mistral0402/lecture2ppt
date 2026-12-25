@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
    echo [Error] Node.js 18+ is required. Install from https://nodejs.org/
    pause
    exit /b 1
)

echo Starting Lecture2PPT Web Studio...
node "%~dp0web\server.js" --open
pause
