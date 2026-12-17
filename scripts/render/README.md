# scripts/render

Robot de rendu (`rendre.ts`) : calcule avec le moteur les aperçus des zones (vue de loin) et l'image de partage de chaque graff, puis les dépose sur le serveur. Lancé toutes les 30 min par GitHub Actions (`.github/workflows/apercus.yml`), ou à la main :

    GRAFFWALL_URL=https://… GRAFFWALL_CLE_ROBOT=… npm run apercus

La clé du robot est un secret : `CLE_ROBOT` côté Cloudflare, `GRAFFWALL_CLE_ROBOT` côté GitHub (même valeur). `Mettre en ligne.bat` la crée.
