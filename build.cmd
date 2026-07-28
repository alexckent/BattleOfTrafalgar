@echo off
rem ===========================================================================
rem  Trafalgar 1805 - build the web app on Windows
rem
rem  Double-click this file, or run it from a command prompt. It installs the
rem  dependencies and produces the finished, deployable site in the "dist"
rem  folder, replacing whatever was there before.
rem
rem  What it runs, and why:
rem
rem    npm ci        Installs the exact library versions recorded in
rem                  package-lock.json. "ci" means clean install: it deletes
rem                  node_modules first, so you always get the same thing.
rem
rem    npm run build Checks the historical data, checks the types, compiles
rem                  everything into dist\, then writes the integrity manifest
rem                  the offline mode verifies itself against, and fails if the
rem                  package has grown beyond its size budget.
rem
rem  You do NOT need "npm run dev" for this. That starts a development server
rem  for working on the code; it does not write anything to dist.
rem
rem  Upload the CONTENTS of dist\ to any HTTPS web host. See INSTALL.md.
rem ===========================================================================

setlocal
rem Work in the folder this script lives in, wherever it was launched from.
pushd "%~dp0"

echo.
echo  Trafalgar 1805 - building the web app
echo  =====================================
echo.

rem --- Is Node.js installed? --------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js was not found.
  echo.
  echo  Install the LTS version from https://nodejs.org/ , close this window,
  echo  open a new one, and run this script again.
  goto :failed
)

for /f "delims=" %%v in ('node --version') do set NODE_VERSION=%%v
echo  Node.js %NODE_VERSION%

rem Node 22.22.2 or later: that is what the test environment requires. The app
rem itself builds on older versions, so this is a warning rather than a stop.
for /f "tokens=1 delims=." %%m in ("%NODE_VERSION:v=%") do set NODE_MAJOR=%%m
if %NODE_MAJOR% LSS 22 (
  echo.
  echo  Warning: this project expects Node.js 22.22.2 or later. The build will
  echo  probably still work, but npm may print warnings about it. The LTS
  echo  installer at https://nodejs.org/ is the easy fix.
)
echo.

rem --- Step 1 of 2: dependencies ---------------------------------------------
echo  [1/2] Installing dependencies ^(npm ci^)...
echo        This takes a few minutes the first time.
echo.
call npm ci
if errorlevel 1 (
  echo.
  echo  Installing the dependencies failed.
  echo.
  echo  The usual cause is no internet connection. This step is the only one
  echo  that needs one; everything after it works offline.
  goto :failed
)

rem --- Step 2 of 2: build -----------------------------------------------------
echo.
echo  [2/2] Building the site ^(npm run build^)...
echo.
call npm run build
if errorlevel 1 (
  echo.
  echo  The build failed. Nothing was written to dist\, so whatever was there
  echo  before is untouched. The messages above say what went wrong.
  goto :failed
)

echo.
echo  =====================================
echo  Done. The finished site is in:
echo.
echo      %CD%\dist
echo.
echo  Upload the CONTENTS of that folder ^(not the folder itself^) to any HTTPS
echo  web host. It needs no server software of any kind.
echo.
echo  To try it on this machine first, run preview.cmd and open the address it
echo  prints. HTTPS is required in production: without it the app will still
echo  draw, but it will not install to a Home Screen and will not work offline.
echo.
popd
endlocal
pause
exit /b 0

:failed
echo.
popd
endlocal
pause
exit /b 1
