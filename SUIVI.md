# Suivi — GraffWall

Mis à jour : 2026-12-17
Étape : Construction
En une phrase : Un mur de street-art géant et partagé, sur le web puis sur Android, où chacun peint à la bombe numérique et où la communauté décide par ses likes quels graffs survivent.

## Où j'en suis

Cahier des charges V1 fixé, plan du MVP en 8 étapes validé le 16 décembre 2026 (projet rangé en Labo +). Étapes 0 à 3 faites : moteur de dessin (spray, coulures, 10 pochoirs, 4 surfaces), règles du jeu testées, grand mur de 8 192 px avec zoom, brouillon gardé, cases protégées hachurées, fresques entre ses propres graffs, image modèle locale. Étape 4 écrite le 16 décembre : le vrai serveur, gratuit sur Cloudflare (un seul Worker pour le site et le serveur, données du mur dans une base SQLite). On entre avec un pseudo et le code d'invitation de l'alpha ; ce qu'un joueur publie apparaît chez les autres en direct ; le serveur recalcule tout et refuse la triche (vérifié sur la machine avec deux joueurs simulés : graff reçu en moins de 0,1 s). Le 17 décembre, après mes essais : encre ×12 (un réservoir remplit tout le cadre d'un graff), boutons de mode regroupés avec les outils, image modèle déplaçable et orientable, visible seulement en dessin et jamais publiée. Étape 5 écrite et testée sur la machine : liens `/g/…` avec aperçu pour les réseaux sociaux, bouton Partager, images carrée et story, et un robot GitHub qui calcule toutes les 30 min les aperçus du mur vu de loin. Rien n'est encore en ligne : il faut que je lance `Mettre en ligne.bat`. Sans serveur (`Lancer le mur.bat`), le mur passe en mode local avec joueurs d'essai et horloge avançable.

## En attente de moi

- [ ] Essayer le mur (`Lancer le mur.bat`) : poser plusieurs graffs, changer de joueur, liker, avancer l'horloge ; dire si l'espace réservé autour des graffs et la façon de choisir l'endroit conviennent
- [ ] Valider après essai : nouvelle quantité d'encre, image modèle (déplacer, tourner) ; décider si on choisit l'emplacement avant de peindre et si on fait un « grand format » à plusieurs bombes
- [ ] Double-cliquer `Mettre en ligne.bat` : connexion à Cloudflare la première fois, puis choisir le code d'invitation de l'alpha. Ouvrir l'adresse en .workers.dev sur mon téléphone, et la tester avec 2 ou 3 proches
- [ ] Dire si un graff publié est bien apparu chez les autres, et si quelque chose bloque sur téléphone
- [ ] Dire à Claude s'il peut créer le dépôt public GitHub « graffwall » et y envoyer le code (nécessaire au robot de rendu), puis double-cliquer `Brancher le robot.bat`
- [ ] Partager un lien de graff sur WhatsApp pour voir l'aperçu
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
- [x] Étape 4 (écrite et testée sur la machine) : serveur en ligne, sessions par pseudo et code d'invitation, publication et likes en direct
- [ ] Alpha entre proches : mise en ligne, retours, mesure du temps de calcul réel d'un gros graff sur Cloudflare
- [x] Étape 5 (écrite et testée sur la machine) : liens /g/{id} et /@x,y,zoom, partage et images, robot de rendu des aperçus ; aplatissement reporté
- [ ] Avant le public : ne charger que les graffs des zones proches de l'écran
- [ ] Étapes 6 à 8 : modération et console, fil, finitions (tutoriel guidé avec points d'interrogation, aperçu avant publication avec rotation et petit déplacement, couleurs récentes et favorites, curseur en forme de bombe sur ordinateur)

## Pistes d'ouverture

- Bombes spéciales : dorée, argentée, effets métalliques, arc-en-ciel, rangées en catégories.
- Outils de croquis (stylo, crayon, pinceau) en plus de la bombe, comme un autre style.
- Gestion de l'espace quand les murs seront pleins (choisir l'endroit avant de peindre, autre façon de répartir la place).
- Importer des images : pochoir personnel, mur d'exposition à part, lien vers un portfolio (détail dans `PISTES_EVOLUTION.md`).
- Coopération : proposer une amélioration du graff d'un autre artiste, qu'il accepte ou non (détail dans `PISTES_EVOLUTION.md`).
- Crews, battles et défi du jour, selon les seuils de joueurs actifs.
- Murs privés pour événements (B2B), tirages physiques, murs reliés à de vrais lieux.
- Structure légale à créer avant tout paiement.
