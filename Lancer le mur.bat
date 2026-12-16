@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GraffWall - le mur
if not exist node_modules (
  echo Installation des outils, une seule fois...
  call npm install
)
echo.
echo Le mur va s'ouvrir dans ton navigateur.
echo Pour essayer sur ton telephone : connecte-le au meme wifi que ce PC,
echo puis ouvre dans son navigateur l'adresse "Network" affichee ci-dessous.
echo Pour arreter : ferme cette fenetre.
echo.
call npx vite apps/web --host --open /
pause
