# GraffWall

Un mur de street-art géant et partagé, où chacun peint à la bombe numérique et où la communauté décide par ses likes quels graffs survivent.

- Cahier des charges : `CAHIER_DES_CHARGES_V1.md`
- Versions suivantes et décisions : `PISTES_EVOLUTION.md`
- Où en est le projet : `SUIVI.md`
- Consigne pour Claude Code : `CLAUDE.md`
- Quotas gratuits vérifiés : `docs/QUOTAS_GRATUITS.md`
- Licences des pochoirs et textures : `assets/LICENCES.md`

## Commandes

- `npm install` : installe les outils (une fois)
- `npm test` : lance les tests automatiques
- `npm run typecheck` : vérifie le code TypeScript
- `npm run test:e2e` : tests dans un navigateur (mode local et serveur Cloudflare simulé)

Sous Windows, lancer les tests depuis un chemin qui commence par `C:` en majuscule (PowerShell) : avec `c:` en minuscule, Vitest charge deux fois son module et tous les tests échouent avec « reading 'config' ».

## Raccourcis (double-clic)

- `Lancer le mur.bat` : le mur sur la machine, en mode local (joueurs d'essai, horloge avançable)
- `Lancer le bac a sable.bat` : la page d'essai du spray et des pochoirs
- `Mettre en ligne.bat` : envoie le site et le serveur sur Cloudflare (adresse en .workers.dev)
- `Changer le code alpha.bat` : change le code d'invitation de l'alpha
- `Changer le code admin.bat` : change le code qui ouvre la console d'administration (`/admin/`)
- `Brancher le robot.bat` : branche le robot de rendu GitHub (aperçus des zones, images de partage), une fois le code sur GitHub
- `npm run apercus` : lance le robot de rendu à la main (variables GRAFFWALL_URL et GRAFFWALL_CLE_ROBOT)
