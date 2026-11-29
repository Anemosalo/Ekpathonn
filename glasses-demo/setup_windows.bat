@echo off
REM One-time setup on the Windows laptop. Needs Python 3.10-3.12 from python.org (tick "Add python.exe to PATH").
REM Run it while you have internet: it installs the libraries and downloads the depth model (about 100 MB).
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3.12 -m venv .venv 2>nul || py -3.11 -m venv .venv 2>nul || py -3.10 -m venv .venv 2>nul || py -3 -m venv .venv
) else (
  python -m venv .venv
)
if not exist .venv\Scripts\python.exe (
  echo Could not create the Python environment. Install Python 3.12 from python.org and try again.
  pause
  exit /b 1
)
.venv\Scripts\python -m pip install --upgrade pip
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -c "import compass_glasses as c; c.ensure_model('fast'); s, e = c.make_session('auto'); print('Depth AI ready on', e)"
echo.
echo Setup done. Plug in the webcam and double-click run.bat
pause
