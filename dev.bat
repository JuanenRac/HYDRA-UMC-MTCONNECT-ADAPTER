@echo off
cd /d "%~dp0"
rem Keep the window open for people, never in automation (CI / HYDRA_UMC_CI).
set "KEEP_OPEN=pause"
if defined CI set "KEEP_OPEN=ver >nul"
if "%HYDRA_UMC_CI%"=="1" set "KEEP_OPEN=ver >nul"
REM =============================================================================
REM HYDRA-UMC MTCONNECT ADAPTER - Development Server Start Script
REM Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
REM GPL-3.0-or-later - see LICENSE
REM =============================================================================

echo ========================================
echo  HYDRA-UMC MTCONNECT ADAPTER
echo  Development Server Start Script - installs dependencies and starts the dev server
echo  Author: JuanenRac (Electro Hobby 3D)
echo  E-mail: electrohobby3d@gmail.com
echo  License: GPL-3.0-or-later - see LICENSE
echo ========================================
echo.

echo ========================================
echo  Installing dependencies...
echo ========================================
REM exactly what the lock file says; only the install scripts listed in package.json (allowScripts) may run
call npm ci

echo ========================================
echo  Starting HYDRA-UMC MTCONNECT ADAPTER (Dev Mode)
echo ========================================
call npm run dev
if errorlevel 1 (
  echo.
  echo HYDRA-UMC MTCONNECT ADAPTER exited with an error.
  %KEEP_OPEN%
  exit /b 1
)
%KEEP_OPEN%
