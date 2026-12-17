@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GraffWall - brancher le robot de rendu
echo Le robot calcule toutes les 30 min les apercus du mur (vue de loin)
echo et l'image de chaque graff pour les reseaux sociaux. Il tourne gratuitement sur GitHub.
echo A faire une seule fois, apres "Mettre en ligne.bat", quand le code est sur GitHub.
echo.
node scripts\brancher-robot.mjs || goto erreur
pause
exit /b
:erreur
echo.
echo Une erreur est survenue : copie le message ci-dessus a Claude.
pause
exit /b 1
