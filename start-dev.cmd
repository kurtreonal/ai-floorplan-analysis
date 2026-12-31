@echo off
rem Start MySQL, the API and the frontend behind a VED icon beside the clock. Double-click this file or run: start-dev
rem Options are passed through, for example: start-dev -NoBrowser, start-dev -Restart, start-dev -Quit
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dev.ps1" %*
