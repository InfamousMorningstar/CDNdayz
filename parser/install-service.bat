@echo off
REM Install or upgrade cdn-pvp-parser as a Windows service via NSSM.
REM
REM Prerequisites:
REM   1. cdn-pvp-parser.exe and config.yaml in the SAME folder as this script.
REM   2. nssm.exe in the same folder (https://nssm.cc/download - pick win64).
REM   3. Run this script "As Administrator".
REM
REM The service runs as its own low-privilege account, not as LocalSystem. It
REM can read this folder and the configured log folders, and write only to
REM %ProgramData%\CDN-PvP-Parser.

setlocal

set "SERVICE_NAME=CDN-PvP-Parser"
set "ACCOUNT=NT SERVICE\%SERVICE_NAME%"
set "WORKDIR=%~dp0"
REM Strip trailing backslash from WORKDIR (NSSM and icacls are picky).
if "%WORKDIR:~-1%"=="\" set "WORKDIR=%WORKDIR:~0,-1%"
set "EXE=%WORKDIR%\cdn-pvp-parser.exe"
set "NSSM=%WORKDIR%\nssm.exe"
set "CONFIG=%WORKDIR%\config.yaml"
set "DATA=%ProgramData%\CDN-PvP-Parser"

net session >nul 2>&1
if errorlevel 1 (
  echo ERROR: right-click this script and choose "Run as administrator".
  goto :fail
)
if not exist "%EXE%" (
  echo ERROR: cdn-pvp-parser.exe not found next to this script.
  goto :fail
)
if not exist "%NSSM%" (
  echo ERROR: nssm.exe not found next to this script.
  echo Download the win64 build from https://nssm.cc/download and drop it here.
  goto :fail
)
if not exist "%CONFIG%" (
  echo ERROR: config.yaml not found next to the .exe. Create it first.
  goto :fail
)

REM Check everything we can before touching a service that may already work.
echo Checking config.yaml...
"%EXE%" --config "%CONFIG%" test-config
if errorlevel 1 (
  echo ERROR: fix config.yaml and run this again. Nothing was changed.
  goto :fail
)
echo Checking the keys with the website...
"%EXE%" --config "%CONFIG%" ping
if errorlevel 1 (
  echo ERROR: the website did not accept every server above. Nothing was changed.
  goto :fail
)

echo Removing any existing service (ignore errors if absent)...
"%NSSM%" stop %SERVICE_NAME% >nul 2>&1
"%NSSM%" remove %SERVICE_NAME% confirm >nul 2>&1

echo Installing service %SERVICE_NAME%...
if not exist "%DATA%" mkdir "%DATA%"
"%NSSM%" install %SERVICE_NAME% "%EXE%" run
if errorlevel 1 (
  echo ERROR: could not create the service. Close services.msc if it is open, then try again.
  goto :fail
)

"%NSSM%" set %SERVICE_NAME% AppDirectory "%WORKDIR%"
"%NSSM%" set %SERVICE_NAME% Start SERVICE_AUTO_START
"%NSSM%" set %SERVICE_NAME% AppStdout "%DATA%\service-stdout.log"
"%NSSM%" set %SERVICE_NAME% AppStderr "%DATA%\service-stderr.log"
"%NSSM%" set %SERVICE_NAME% AppRotateFiles 1
"%NSSM%" set %SERVICE_NAME% AppRotateBytes 5242880
"%NSSM%" set %SERVICE_NAME% AppExit Default Restart
"%NSSM%" set %SERVICE_NAME% AppRestartDelay 5000
"%NSSM%" set %SERVICE_NAME% Description "Ships DayZ player activity (.ADM logs) to the CDN website."

REM A virtual account: Windows manages it, so there is no password to store.
sc.exe config %SERVICE_NAME% obj= "%ACCOUNT%" >nul
if errorlevel 1 (
  echo ERROR: could not switch the service to its restricted account.
  goto :undo
)

echo Setting folder permissions...
icacls "%WORKDIR%" /grant "%ACCOUNT%:(OI)(CI)RX" >nul || goto :aclfail
icacls "%DATA%" /grant "%ACCOUNT%:(OI)(CI)M" /T >nul || goto :aclfail
REM The config holds the keys: administrators, SYSTEM and this service only.
icacls "%CONFIG%" /inheritance:r /grant:r "*S-1-5-32-544:F" "*S-1-5-18:F" "%ACCOUNT%:R" >nul || goto :aclfail
for /f "usebackq delims=" %%D in (`""%EXE%" --config "%CONFIG%" log-dirs"`) do (
  echo   read-only: %%D
  icacls "%%D" /grant "%ACCOUNT%:(OI)(CI)RX" >nul || echo   WARNING: could not grant access to %%D
)

echo Starting service...
"%NSSM%" start %SERVICE_NAME%
if errorlevel 1 (
  echo Service installed but failed to start. Check %DATA%\service-stderr.log
  goto :fail
)

echo.
echo OK - %SERVICE_NAME% installed and running as %ACCOUNT%.
echo Logs:    %DATA%
echo Stop:    "%NSSM%" stop %SERVICE_NAME%
echo Remove:  run uninstall-service.bat as administrator
echo config.yaml now opens only for administrators.
pause
endlocal
exit /b 0

:aclfail
echo ERROR: could not set folder permissions.
:undo
"%NSSM%" remove %SERVICE_NAME% confirm >nul 2>&1
echo The service was removed again. Nothing is running.
:fail
pause
endlocal
exit /b 1
