@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GraffWall - code d'invitation de l'alpha
echo Le code d'invitation ouvre le mur aux personnes qui l'ont (majuscules indifferentes).
echo Laisse vide et tape Entree pour garder le code actuel.
set "CODE="
set /p "CODE=Nouveau code d'invitation : "
if "%CODE%"=="" goto fin
echo|set /p="%CODE%" | npx wrangler secret put CODE_ALPHA --config apps/api/wrangler.jsonc || goto erreur
echo Code change. Les joueurs deja entres gardent leur session.
:fin
if not "%~1"=="sans-pause" pause
exit /b 0
:erreur
echo Une erreur est survenue : copie le message ci-dessus a Claude.
if not "%~1"=="sans-pause" pause
exit /b 1
