@echo off
rem Starts the ChalkFlow local server (if not already running) and opens the app window.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org and run this again.
  pause
  exit /b 1
)
title ChalkFlow server - close this window to stop ChalkFlow
node server.js --open
