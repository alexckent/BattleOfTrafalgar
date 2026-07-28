@echo off
rem ===========================================================================
rem  Trafalgar 1805 - look at the built site on this machine
rem
rem  Serves the dist\ folder that build.cmd produced, exactly as a web host
rem  would, with the offline service worker active. Run build.cmd first.
rem
rem  This is not the development server: it serves the finished files, so what
rem  you see here is what you would get after uploading them.
rem
rem  Press Ctrl+C in this window to stop it.
rem ===========================================================================

setlocal
pushd "%~dp0"

if not exist "dist\index.html" (
  echo.
  echo  There is nothing built yet: dist\index.html does not exist.
  echo  Run build.cmd first.
  echo.
  popd
  endlocal
  pause
  exit /b 1
)

rem The same version check build.cmd makes, for anyone who runs this on its own.
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js was not found. Install the LTS version from https://nodejs.org/ ,
  echo  close this window, open a new one, and run this script again.
  echo.
  popd
  endlocal
  pause
  exit /b 1
)
call node "%~dp0scripts\check-node.mjs"
if errorlevel 1 (
  echo.
  popd
  endlocal
  pause
  exit /b 1
)

echo.
echo  Serving dist\ at http://127.0.0.1:4173/
echo.
echo  127.0.0.1 counts as a secure address, so the offline mode and the
echo  position features work here just as they would over HTTPS.
echo.
echo  Press Ctrl+C to stop.
echo.
call npm run preview

popd
endlocal
