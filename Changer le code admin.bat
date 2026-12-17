@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GraffWall - code admin de la console
echo Le code admin fait de ton joueur un admin de la console d'administration
echo (adresse du site suivie de /admin/). Ne le donne qu'a l'equipe.
echo Choisis un code long et difficile a deviner. Laisse vide et tape Entree pour garder le code actuel.
set "CODE="
set /p "CODE=Nouveau code admin : "
if "%CODE%"=="" goto fin
echo|set /p="%CODE%" | npx wrangler secret put CODE_ADMIN --config apps/api/wrangler.jsonc || goto erreur
echo Code admin enregistre. Note-le dans un endroit sur.
:fin
if not "%~1"=="sans-pause" pause
exit /b 0
:erreur
echo Une erreur est survenue : copie le message ci-dessus a Claude.
if not "%~1"=="sans-pause" pause
exit /b 1
