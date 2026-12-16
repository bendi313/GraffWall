# Suivi — GraffWall

Mis à jour : 2026-12-16
Étape : Construction
En une phrase : Un mur de street-art géant et partagé, sur le web puis sur Android, où chacun peint à la bombe numérique et où la communauté décide par ses likes quels graffs survivent.

## Où j'en suis

Le cahier des charges V1 est fixé (`CAHIER_DES_CHARGES_V1.md`), avec toutes les décisions prises en conversation avec Claude le 8 décembre 2026 : règles du jeu, bombes, modération sous bâche, console admin, architecture gratuite sur Cloudflare. Les versions suivantes sont décrites dans `PISTES_EVOLUTION.md`. Le 16 décembre, j'ai validé le plan du MVP en 8 étapes (avec une alpha entre proches à l'étape 4), décidé qu'un visiteur sort de la bâche après 3 graffs validés, et rangé le projet en Labo +. Les étapes 0 à 3 sont faites. Le moteur de dessin marche : spray avec gouttelettes, accumulation et coulures, 10 pochoirs, 4 surfaces générées par programme. Le même graff se redessine à l'identique, et la peinture ne sort jamais d'un pochoir (vérifié par 11 tests automatiques et un test dans un navigateur, sur ordinateur et sur téléphone émulé). Une page d'essai, le bac à sable, s'ouvre en double-cliquant `Lancer le bac a sable.bat` ; les pochoirs s'y agrandissent et tournent avec une poignée ou deux doigts. Les règles du jeu (immunité, dislikes, usure, encre, bombes, signalements, bâche) sont écrites et testées (47 tests), et le serveur saura calculer seul les cases touchées par un graff et son coût en encre. Le grand mur (8 192 px, 16 zones aux noms provisoires) s'ouvre en double-cliquant `Lancer le mur.bat`. On s'y déplace et on zoome ; on peint en zoomant assez ; le brouillon reste après un rechargement ; on publie ; les cases protégées des graffs des autres sont hachurées et la peinture n'y passe pas. Un « serveur local » dans le navigateur applique les règles, avec deux joueurs d'essai et une horloge qu'on avance pour voir l'immunité et l'usure (vérifié par un test automatique complet dans un navigateur). Depuis : mes propres graffs ne me bloquent plus (pour faire des fresques en plusieurs graffs), je peux afficher une image modèle en transparence pour peindre par-dessus (elle reste sur mon appareil), et il y a des boutons de zoom et « Mes graffs ».

## En attente de moi

- [ ] Essayer le mur (`Lancer le mur.bat`) : poser plusieurs graffs, changer de joueur, liker, avancer l'horloge ; dire si l'espace réservé autour des graffs et la façon de choisir l'endroit conviennent
- [ ] Valider après essai : fresques (mes graffs ne me bloquent pas), image modèle locale ; décider si on choisit l'emplacement avant de peindre et si on fait un « grand format » à plusieurs bombes
- [ ] Double-cliquer `Mettre en ligne.bat` (connexion à Cloudflare la première fois), puis ouvrir l'adresse en .pages.dev sur mon téléphone, suivie de /bac-a-sable/ : geste au doigt, pincement des pochoirs
- [ ] Valider le coût en encre : largeur de la buse × chemin parcouru, plus un disque de buse par seconde passée immobile (un trait de 500 px avec une buse moyenne coûte environ 10 unités sur 100)
- [ ] Travailler le visuel avec Claude : style des pochoirs, rendu des surfaces, interface, logo
- [ ] Trouver 15 à 20 testeurs pour le test fermé Google Play (V1.5)

## À faire

- [x] Étape 0 : dépôt git, structure du projet, paramètres centralisés, quotas gratuits vérifiés
- [x] Étape 1 : moteur de rendu (spray, coulures, 10 pochoirs, 4 surfaces) et page bac à sable
- [ ] Ajuster le rendu selon mes retours sur le bac à sable
- [x] Étape 2 : règles du jeu en fonctions pures avec tests, calcul des cases touchées et du coût en encre
- [x] Étape 3 : le mur sur ma machine (zoom et déplacement sur le grand mur, mode dessin, brouillon gardé au rechargement, cases protégées hachurées)
- [ ] Ajuster le mur selon mes retours (placement, marge autour des graffs, noms des zones)
- [ ] Étapes 4 à 8 : serveur en ligne et alpha entre proches, vie du mur, modération, fil, finitions

## Pistes d'ouverture

- Importer des images : pochoir personnel, mur d'exposition à part, lien vers un portfolio (détail dans `PISTES_EVOLUTION.md`).
- Coopération : proposer une amélioration du graff d'un autre artiste, qu'il accepte ou non (détail dans `PISTES_EVOLUTION.md`).
- Crews, battles et défi du jour, selon les seuils de joueurs actifs.
- Murs privés pour événements (B2B), tirages physiques, murs reliés à de vrais lieux.
- Structure légale à créer avant tout paiement.
