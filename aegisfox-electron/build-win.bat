@echo off
title Build AegisFox 2.0
echo ================================================
echo  Building AegisFox 2.0 Windows installer
echo ================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js not found.
  echo Install it from https://nodejs.org  ^(LTS, click Next/Next/Finish^)
  echo then double-click this file again.
  pause
  exit /b 1
)

echo [1/3] Installing build dependencies (one time, ~1-2 min)...
call npm install --no-audit --no-fund
if %errorlevel% neq 0 ( echo npm install failed & pause & exit /b 1 )

echo.
echo [2/3] Running AegisFox (close it to continue)...
call npx electron .
echo.
echo [3/3] Packaging the installer...
call npx electron-builder --win nsis
if %errorlevel% neq 0 ( echo Build failed & pause & exit /b 1 )

echo.
echo ================================================
echo  DONE. Your installer is in:  dist\
echo ================================================
dir /b dist\*.exe
start "" dist
pause
