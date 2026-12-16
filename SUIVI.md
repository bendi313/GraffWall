# Suivi — GraffWall

Mis à jour : 2026-12-16
Étape : Construction
En une phrase : Un mur de street-art géant et partagé, sur le web puis sur Android, où chacun peint à la bombe numérique et où la communauté décide par ses likes quels graffs survivent.

## Où j'en suis

Le cahier des charges V1 est fixé (`CAHIER_DES_CHARGES_V1.md`), avec toutes les décisions prises en conversation avec Claude le 8 décembre 2026 : règles du jeu, bombes, modération sous bâche, console admin, architecture gratuite sur Cloudflare. Les versions suivantes sont décrites dans `PISTES_EVOLUTION.md`. Le 16 décembre, j'ai validé le plan du MVP en 8 étapes (avec une alpha entre proches à l'étape 4), décidé qu'un visiteur sort de la bâche après 3 graffs validés, et rangé le projet en Labo +. L'étape 0 est faite : dépôt git, structure du projet, paramètres du jeu centralisés, quotas gratuits vérifiés (`docs/QUOTAS_GRATUITS.md`). Prochaine étape : le moteur de rendu.

## En attente de moi

- [ ] Dépôt GitHub public ou privé ? Public : les aperçus du mur (GitHub Actions) sont gratuits sans limite, mais le code est visible de tous. Privé : environ 2 000 minutes gratuites par mois, il faudra calculer les aperçus moins souvent.
- [ ] Travailler le visuel avec Claude : style des pochoirs, rendu des surfaces, interface, logo
- [ ] Trouver 15 à 20 testeurs pour le test fermé Google Play (V1.5)

## À faire

- [x] Étape 0 : dépôt git, structure du projet, paramètres centralisés, quotas gratuits vérifiés
- [ ] Étape 1 : moteur de rendu (spray, coulures, 10 pochoirs, 4 surfaces) et page bac à sable à essayer sur PC et téléphone
- [ ] Étape 2 : règles du jeu en fonctions pures avec tests, et mesure du temps de vérification d'un graff (limite de 10 ms par requête sur Cloudflare gratuit)
- [ ] Étapes 3 à 8 : mur en local, serveur en ligne et alpha entre proches, vie du mur, modération, fil, finitions

## Pistes d'ouverture

- Crews, battles et défi du jour, selon les seuils de joueurs actifs.
- Murs privés pour événements (B2B), tirages physiques, murs reliés à de vrais lieux.
- Structure légale à créer avant tout paiement.
