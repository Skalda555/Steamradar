@echo off
title SteamRadar - nahrani na Synology
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Upload-Synology.ps1"
set "STEAMRADAR_EXIT=%ERRORLEVEL%"
echo.
if not "%STEAMRADAR_EXIT%"=="0" echo Nahravani selhalo. Zkontrolujte zpravu vyse.
pause
exit /b %STEAMRADAR_EXIT%
