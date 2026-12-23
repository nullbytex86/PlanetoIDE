@echo off
rem Opens a folder or file in PlanetoIDE, for example: planeto .
setlocal
set "ELECTRON_RUN_AS_NODE="
start "" "%~dp0..\PlanetoIDE.exe" %*
