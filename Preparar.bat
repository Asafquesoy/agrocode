@echo off
rem Doble clic para preparar esta PC. El trabajo lo hace scripts\preparar.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\preparar.ps1" %*
set "RESULTADO=%ERRORLEVEL%"
pause
exit /b %RESULTADO%
