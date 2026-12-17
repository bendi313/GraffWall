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
echo.
echo Envoi du site et du serveur...
call npx wrangler deploy --config apps/api/wrangler.jsonc || goto erreur
echo.
call npx wrangler secret list --config apps/api/wrangler.jsonc > "%TEMP%\graffwall-secrets.txt" 2>nul
findstr /c:"SECRET_JETON" "%TEMP%\graffwall-secrets.txt" >nul || (
  echo Premiere mise en ligne : creation de la cle qui signe les sessions des joueurs...
  node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | npx wrangler secret put SECRET_JETON --config apps/api/wrangler.jsonc || goto erreur
)
findstr /c:"CODE_ALPHA" "%TEMP%\graffwall-secrets.txt" >nul || (
  echo.
  echo Pendant l'alpha, le mur est reserve aux personnes qui ont le code d'invitation.
  call "Changer le code alpha.bat" sans-pause || goto erreur
)
findstr /c:"CODE_ADMIN" "%TEMP%\graffwall-secrets.txt" >nul || (
  echo.
  echo La console d'administration (adresse/admin/) s'ouvre avec un code admin, a garder pour toi.
  call "Changer le code admin.bat" sans-pause || goto erreur
)
del "%TEMP%\graffwall-secrets.txt" >nul 2>&1
echo.
echo C'est en ligne. L'adresse est affichee plus haut, elle finit par .workers.dev
echo Envoie-la avec le code d'invitation a tes proches.
echo Le bac a sable : meme adresse suivie de /bac-a-sable/
echo La console d'administration : meme adresse suivie de /admin/ (avec ton code admin)
pause
exit /b
:erreur
echo.
echo Une erreur est survenue : copie le message ci-dessus a Claude.
pause
exit /b 1
