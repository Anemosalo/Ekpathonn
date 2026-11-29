@echo off
REM Starts Compass Glasses full screen. Uses camera 1 by default: on a laptop, 0 is usually the built-in camera
REM and 1 the USB webcam. Wrong camera? Press C in the window to switch. Q or Esc quits.
cd /d "%~dp0"
.venv\Scripts\python compass_glasses.py --camera 1 --fullscreen %*
if errorlevel 1 (
  echo.
  echo Camera 1 didn't open. Trying camera 0...
  .venv\Scripts\python compass_glasses.py --camera 0 --fullscreen %*
)
pause
