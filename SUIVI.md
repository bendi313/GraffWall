# Suivi — GraffWall

Mis à jour : 2026-12-17
Étape : Construction
En une phrase : Un mur de street-art géant et partagé, sur le web puis sur Android, où chacun peint à la bombe numérique et où la communauté décide par ses likes quels graffs survivent.

## Où j'en suis

Plan du MVP en 8 étapes validé le 16 décembre 2026 (Labo +). Étapes 0 à 6 écrites et testées sur la machine. Il y a le moteur de dessin, les règles du jeu, le grand mur et le serveur gratuit sur Cloudflare (pseudo et code d'invitation, publication et likes en direct, triche refusée). Il y a aussi les liens partageables avec aperçu pour les réseaux sociaux, les images carrée et story, et le robot d'aperçus. Le 17 décembre, après mes essais, on a ajouté un fond gratuit (une couleur unie qui remplit le rectangle autour du dessin). L'encre se paie maintenant à la place occupée : repasser au même endroit ne coûte rien. Un bouton à côté des modes masque ou remontre l'image modèle. L'étape 6 est faite. Les graffs des nouveaux passent sous une bâche jusqu'à ce que 2 modérateurs disent OK. Les joueurs peuvent signaler un graff ou un artiste. Un graff refusé ou masqué peut être contesté une fois. Les messages de l'équipe arrivent dans une boîte « Messages ». La console `/admin/` a les 5 files de travail, la fiche de chaque cas, les décisions avec un message modifiable, les paramètres, les modèles de message et le journal. Le code est sur GitHub (dépôt public). Rien n'est encore en ligne : il faut que je lance `Mettre en ligne.bat`.

## En attente de moi

- [ ] Double-cliquer `Mettre en ligne.bat` : connexion à Cloudflare la première fois, puis choisir le code d'invitation et le code admin (à garder pour moi). Ouvrir l'adresse en .workers.dev sur mon téléphone
- [ ] Ouvrir la console (adresse suivie de `/admin/`), entrer le code admin. Décider pour l'alpha : nommer 2 proches modérateurs (bâche active), ou passer MODE_VALIDATION à « aucun » (pas de bâche entre proches)
- [ ] Double-cliquer `Brancher le robot.bat` (il demande l'adresse du site) pour les aperçus du mur vu de loin
- [ ] Tester avec 2 ou 3 proches ; partager un lien de graff sur WhatsApp pour voir l'aperçu
- [ ] Essayer le fond gratuit et le nouveau coût en encre (à la place occupée) ; dire si ça convient
- [ ] Décider si on choisit l'emplacement avant de peindre et si on fait un « grand format » à plusieurs bombes
- [ ] Travailler le visuel avec Claude : style des pochoirs, rendu des surfaces, interface, logo
- [ ] Trouver 15 à 20 testeurs pour le test fermé Google Play (V1.5)

## À faire

- [x] Étapes 0 à 5 : fondations, moteur de dessin, règles, mur, serveur en ligne, liens et partage
- [x] Retours du 17 décembre : fond gratuit, encre à la place occupée, bouton pour masquer l'image modèle
- [x] Étape 6 (écrite et testée sur la machine) : bâche, modérateurs, signalements, contestation, messages, console d'administration
- [ ] Alpha entre proches : mise en ligne, retours, mesure du temps de calcul réel d'un gros graff sur Cloudflare
- [ ] Étape 7 : le fil de découverte (nouveaux graffs un par un, like, dislike, signaler, voir sur le mur)
- [ ] Étape 8 : finitions et lancement (tutoriel guidé, aperçu avant publication avec rotation, couleurs récentes et favorites, curseur en forme de bombe, Turnstile, ne charger que les graffs des zones proches de l'écran)
- [ ] Ajuster le rendu et le mur selon mes retours (placement, marge autour des graffs, noms des zones)

## Pistes d'ouverture

- Bombes spéciales : dorée, argentée, effets métalliques, arc-en-ciel, rangées en catégories.
- Outils de croquis (stylo, crayon, pinceau) en plus de la bombe, comme un autre style.
- Gestion de l'espace quand les murs seront pleins (choisir l'endroit avant de peindre, autre façon de répartir la place).
- Importer des images : pochoir personnel, mur d'exposition à part, lien vers un portfolio (détail dans `PISTES_EVOLUTION.md`).
- Coopération : proposer une amélioration du graff d'un autre artiste, qu'il accepte ou non (détail dans `PISTES_EVOLUTION.md`).
- Crews, battles et défi du jour, selon les seuils de joueurs actifs.
- Murs privés pour événements (B2B), tirages physiques, murs reliés à de vrais lieux.
- Structure légale à créer avant tout paiement.
