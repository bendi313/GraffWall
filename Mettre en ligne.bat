@echo off
chcp 65001 >nul
cd /d "%~dp0"
title GraffWall - mise en ligne
if not exist node_modules call npm install
echo Construction du site...
call npm run build -w @graff-wall/web || goto erreur
echo.
echo Connexion a Cloudflare. La premiere fois, ton navigateur s'ouvre : connecte-toi et clique sur Allow.
call npx wrangler whoami | findstr /i "not authenticated" >nul && call npx wrangler login
call npx wrangler pages project create graffwall --production-branch main >nul 2>&1
call npx wrangler pages deploy apps/web/dist --project-name graffwall --branch main --commit-dirty=true || goto erreur
echo.
echo C'est en ligne. L'adresse est affichee ci-dessus, elle finit par .pages.dev
echo Sur ton telephone, ouvre-la en ajoutant /bac-a-sable/ a la fin.
pause
exit /b
:erreur
echo.
echo Une erreur est survenue : copie le message ci-dessus a Claude.
pause
