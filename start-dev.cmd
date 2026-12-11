@echo off
rem Start MySQL, the API and the frontend in one go. Double-click this file or run: start-dev
rem Options are passed through, for example: start-dev -NoBrowser
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dev.ps1" %*
