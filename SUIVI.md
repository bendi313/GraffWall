# Suivi — GraffWall

Mis à jour : 2026-12-16
Étape : Construction
En une phrase : Un mur de street-art géant et partagé, sur le web puis sur Android, où chacun peint à la bombe numérique et où la communauté décide par ses likes quels graffs survivent.

## Où j'en suis

Le cahier des charges V1 est fixé (`CAHIER_DES_CHARGES_V1.md`), avec toutes les décisions prises en conversation avec Claude le 8 décembre 2026 : règles du jeu, bombes, modération sous bâche, console admin, architecture gratuite sur Cloudflare. Les versions suivantes sont décrites dans `PISTES_EVOLUTION.md`. Le 16 décembre, j'ai validé le plan du MVP en 8 étapes (avec une alpha entre proches à l'étape 4), décidé qu'un visiteur sort de la bâche après 3 graffs validés, et rangé le projet en Labo +. Les étapes 0, 1 et 2 sont faites. Le moteur de dessin marche : spray avec gouttelettes, accumulation et coulures, 10 pochoirs, 4 surfaces générées par programme. Le même graff se redessine à l'identique, et la peinture ne sort jamais d'un pochoir (vérifié par 11 tests automatiques et un test dans un navigateur, sur ordinateur et sur téléphone émulé). Une page d'essai, le bac à sable, s'ouvre en double-cliquant `Lancer le bac a sable.bat` ; les pochoirs s'y agrandissent et tournent avec une poignée ou deux doigts. Les règles du jeu (immunité, dislikes, usure, encre, bombes, signalements, bâche) sont écrites et testées (47 tests), et le serveur saura calculer seul les cases touchées par un graff et son coût en encre.

## En attente de moi

- [ ] Valider le coût en encre : largeur de la buse × chemin parcouru, plus un disque de buse par seconde passée immobile (exemple : un trait de 500 px avec une buse moyenne de 20 coûte environ 10 unités sur 100)
- [ ] Valider : quand le plafond de bombes du jour est atteint, les 10 likes suivants sont « perdus » pour les bombes (ils comptent toujours pour l'immunité)
- [ ] Essayer le bac à sable sur mon téléphone, à la maison (au bureau, le réseau bloque) : geste au doigt, pincement des pochoirs à deux doigts
- [ ] Travailler le visuel avec Claude : style des pochoirs, rendu des surfaces, interface, logo
- [ ] Trouver 15 à 20 testeurs pour le test fermé Google Play (V1.5)

## À faire

- [x] Étape 0 : dépôt git, structure du projet, paramètres centralisés, quotas gratuits vérifiés
- [x] Étape 1 : moteur de rendu (spray, coulures, 10 pochoirs, 4 surfaces) et page bac à sable
- [ ] Ajuster le rendu selon mes retours sur le bac à sable
- [x] Étape 2 : règles du jeu en fonctions pures avec tests, calcul des cases touchées et du coût en encre
- [ ] Étape 3 : le mur sur ma machine (zoom et déplacement sur le grand mur, mode dessin, brouillon gardé au rechargement, cases protégées hachurées)
- [ ] Étapes 4 à 8 : serveur en ligne et alpha entre proches, vie du mur, modération, fil, finitions

## Pistes d'ouverture

- Crews, battles et défi du jour, selon les seuils de joueurs actifs.
- Murs privés pour événements (B2B), tirages physiques, murs reliés à de vrais lieux.
- Structure légale à créer avant tout paiement.
