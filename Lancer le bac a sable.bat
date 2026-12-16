@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GraffWall - bac a sable
if not exist node_modules (
  echo Installation des outils, une seule fois...
  call npm install
)
echo.
echo Le bac a sable va s'ouvrir dans ton navigateur.
echo Pour essayer sur ton telephone : connecte-le au meme wifi que ce PC,
echo puis ouvre dans son navigateur l'adresse "Network" affichee ci-dessous,
echo en ajoutant /bac-a-sable/ a la fin.
echo Si Windows demande l'autorisation du pare-feu, accepte pour les reseaux prives.
echo Pour arreter : ferme cette fenetre.
echo.
call npm run dev -w @graff-wall/web
pause
