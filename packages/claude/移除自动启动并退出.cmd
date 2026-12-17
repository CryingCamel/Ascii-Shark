@echo off
setlocal
where pwsh >nul 2>nul
if %errorlevel%==0 (
  start "" pwsh -NoProfile -WindowStyle Hidden -File "%~dp0scripts\control.ps1" -Action Remove
) else (
  start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\control.ps1" -Action Remove
)
