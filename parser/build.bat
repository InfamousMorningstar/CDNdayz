@echo off
REM Builds dist\cdn-pvp-parser.exe. Run it from the parser folder, needs Python 3.10+.

setlocal

where python >nul 2>&1
if errorlevel 1 (
  echo ERROR: python is not on PATH. Install Python 3.10+ from python.org and re-run.
  exit /b 1
)

if not exist .venv (
  echo Creating virtualenv...
  python -m venv .venv
  if errorlevel 1 exit /b 1
)

call .venv\Scripts\activate.bat

echo Installing build dependencies...
python -m pip install --upgrade pip >nul
pip install -r requirements.txt
if errorlevel 1 exit /b 1
pip install pyinstaller
if errorlevel 1 exit /b 1

echo Running parser tests...
python -m unittest discover
if errorlevel 1 exit /b 1

echo Building cdn-pvp-parser.exe...
pyinstaller ^
  --onefile ^
  --add-data "season-labels.json;." ^
  --name cdn-pvp-parser ^
  --console ^
  --clean ^
  parser.py
if errorlevel 1 exit /b 1

for %%F in (config.example.yaml install-service.bat uninstall-service.bat SETUP.md POPULATION.md) do copy /y %%F dist\ >nul

echo.
echo BUILD OK
echo Executable: %CD%\dist\cdn-pvp-parser.exe
echo.
dist\cdn-pvp-parser.exe --version
echo Next: copy the new files in dist to the target machine and add nssm.exe,
echo       rename config.example.yaml to config.yaml, fill it in, then:
echo         cdn-pvp-parser.exe test-config
echo         cdn-pvp-parser.exe ping
echo         cdn-pvp-parser.exe run

endlocal
