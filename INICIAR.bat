@echo off
title DEC Tracker
cd /d "%~dp0"
echo Abriendo DEC Tracker en http://localhost:4321 ...
start "" http://localhost:4321
node start.js
pause
