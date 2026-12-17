# Cahier des charges — Graff Wall (V1)

Version du 16 décembre 2026 · @Benaissa Mehdi

## Mode d'emploi pour le développement

Ce document est la référence unique pour développer Graff Wall avec un agent de code dans VS Code. On construit le MVP d'abord, et rien d'autre tant que ses critères d'acceptation (dernière section) ne sont pas tous cochés.

Règles pour l'agent de code :

- Toute durée, tout seuil et toute taille cités ici est un paramètre de configuration côté serveur, jamais une valeur écrite en dur.
- Les règles du jeu (immunité, usure, encre) sont des fonctions pures dans un paquet partagé, testées unitairement, utilisées à l'identique par le client et le serveur.
- Le serveur ne fait jamais confiance au client : il recalcule l'encre, la taille et les zones protégées de chaque graff publié.
- En cas de doute sur une règle, l'agent s'arrête et pose la question plutôt que d'inventer.

### Glossaire

| Terme | Définition |
| --- | --- |
| Graff | Une œuvre publiée : un ensemble de tracés validés en une fois par « Publier ». C'est l'unité qu'on like, signale et protège. |
| Tracé | Un geste continu au spray ou dans un pochoir : liste de points, buse, couleur, pression. |
| Brouillon | Le graff en cours, visible uniquement par son auteur, stocké sur son appareil. |
| Immunité | Période pendant laquelle personne ne peut peindre sur les cellules d'un graff. |
| Usure | Baisse progressive d'opacité d'un graff sans activité, jusqu'à sa suppression. |
| Cellule | Case de 16 × 16 px du mur, unité de protection et de calcul d'encre. |
| Zone | Carré de 2 048 × 2 048 px du mur, unité de chargement et de temps réel. |
| Aplatissement | Conversion d'un graff très recouvert en simple image de fond. |
| Encre | Ressource limitée par joueur, consommée à la publication, rechargée avec le temps. |
| Hall of Fame | Galerie permanente des graffs ayant atteint le seuil de popularité. |

## Vision et concept

Graff Wall est un mur géant partagé où chacun peint à la bombe numérique, et où la communauté décide par ses likes quelles œuvres survivent. Il fonctionne dans le navigateur (web installable, ou PWA) puis sur Google Play, avec un hébergement gratuit au lancement.

Ce qui le distingue d'un mur de pixels type r/place ou d'un tableau blanc : il reproduit les règles de la rue.

- **Respect des belles pièces** : les likes donnent une immunité temporaire contre le recouvrement.
- **Usure naturelle** : un graff ignoré s'estompe puis disparaît.
- **Recouvrement** : un graff sans protection peut être repeint, les couches s'empilent.
- **Mémoire** : les graffs les plus aimés entrent au Hall of Fame et ne sont jamais perdus.

### Publics

| Public | Ce qu'il vient chercher |
| --- | --- |
| Créateurs | Un rendu spray réaliste, accessible même sans savoir dessiner grâce aux pochoirs. |
| Curateurs | Protéger leurs graffs préférés en les likant et en les partageant. |
| Spectateurs | Explorer le mur, suivre les zones disputées, regarder les time-lapses. |

### Hors périmètre

- Import d'images externes (droits d'auteur et contenus choquants).
- Texte libre sur les murs encadrés.
- Application iOS native (la PWA reste utilisable sur iPhone).

## Découpage en versions

Le MVP prouve une seule chose : des inconnus reviennent peindre et liker sur un mur partagé. Tout ce qui ne sert pas cette preuve attend la V2.

| Fonctionnalité | MVP | V1.5 | V2 | V3 et B2B |
| --- | --- | --- | --- | --- |
| Mur principal 8 192 × 8 192 px, 16 zones | Oui |  | Agrandissement par zones |  |
| Surfaces du mur | 4, décor seul |  | 8, effet sur le spray | Surfaces premium |
| Spray, pochoirs libres de droit | Oui, 10 pochoirs | Catalogue complet | Encres spéciales | Packs exclusifs |
| Likes, dislikes, immunité, usure, recouvrement | Oui |  |  |  |
| Bombes et jauge d'encre | Oui |  | Coup de pouce payant |  |
| Validation sous bâche, contestation | Oui |  | Membres de confiance (5 validations) |  |
| Console d'administration | Oui |  |  |  |
| Fil de découverte | Oui |  | Jury, tendances |  |
| Export image et partage | Oui |  |  |  |
| Tutoriel | Oui |  |  |  |
| Page B2B « Être prévenu » | Oui |  |  |  |
| Socle technique (wall\_id, registres, archivage) | Oui |  |  |  |
| Défi du jour |  | Oui |  |  |
| Comptes membres, galerie et profil, republication |  | Oui |  |  |
| Vidéo de création, atelier d'entraînement |  | Oui |  |  |
| Hall of Fame |  | Oui |  |  |
| Application Google Play |  | Oui |  |  |
| Crews, graff collectif, battles |  |  | Oui |  |
| Immersion (agiter, sons, jour et nuit) |  |  | Oui |  |
| Mur d'Amour, time-lapse du mur, notifications |  |  | Oui |  |
| Murs pour événements, tirages, murs liés à des lieux |  |  |  | Oui |
| Murs événementiels publics, modération par IA |  |  |  | Oui |

## Règles du jeu

Tout graff naît avec 6 h d'immunité de départ, chaque like la prolonge, et un graff sans activité s'estompe puis disparaît. Les états sont calculés à partir de dates stockées, jamais par une tâche planifiée : le client et le serveur appliquent les mêmes fonctions.

### Paramètres (valeurs de lancement)

| Paramètre | Valeur | Rôle |
| --- | --- | --- |
| IMMUNITE\_DEPART | 6 h | Protection d'un graff à sa publication. |
| IMMUNITE\_PAR\_LIKE\_MEMBRE | 30 min | Prolongation par like d'un compte. |
| IMMUNITE\_PAR\_LIKE\_VISITEUR | 10 min | Prolongation par like d'un visiteur. |
| IMMUNITE\_RESTANTE\_MAX | 72 h | Plafond de l'immunité restante à tout instant. |
| DELAI\_AVANT\_USURE | 24 h | Temps sans like avant le début de l'usure. |
| DUREE\_USURE | 72 h | Durée de l'estompage, de 100 % à 0 % d'opacité. |
| SEUIL\_APLATISSEMENT | 80 % | Part des cellules recouvertes déclenchant l'aplatissement. |
| ENCRE\_MAX | 100 unités | Réservoir d'un joueur (1 unité = 16 384 px² de mur occupés : un réservoir plein suffit au plus grand graff possible). |
| RECHARGE\_ENCRE | 60 min | Temps pour passer de 0 à ENCRE\_MAX, linéaire. |
| TAILLE\_MAX\_GRAFF | 1 024 × 1 024 px | Boîte englobante maximale d'un graff. |
| SEUIL\_SIGNALEMENT | 5 points | Score de signalement qui masque un graff. |
| SEUIL\_HALL\_OF\_FAME | 50 likes | Nombre de likes pondérés pour entrer au Hall of Fame (V1.5). |

Paramètres ajoutés : RATIO\_DISLIKE = 0,5 (un dislike vaut la moitié d'un like, en négatif), VUES\_CIBLE\_FIL = 20 (nombre de joueurs à qui le fil montre chaque nouveau graff).

En période de faible fréquentation, l'admin peut allonger DELAI\_AVANT\_USURE et DUREE\_USURE sans redéployer.

### Immunité

Chaque graff stocke `immunity_end`. À l'affichage (publication directe ou validation par les modérateurs), `immunity_end = published_at + IMMUNITE_DEPART`. À chaque like valide :

```latex
\text{immunity\_end} = \min\big(\max(\text{immunity\_end},\ \text{now}) + \text{gain},\ \text{now} + \text{IMMUNITE\_RESTANTE\_MAX}\big)
```

Le gain vaut 30 min pour un membre et 10 min pour un visiteur. Un graff est immunisé tant que now < immunity\_end. Le plafond porte sur le temps restant : un graff très aimé reste protégé tant qu'il reçoit des likes, mais jamais plus de 72 h d'avance.

- Un utilisateur ne like qu'une fois chaque graff et ne peut pas liker les siens.
- Le halo affiché autour d'un graff montre le temps restant (plein = 72 h, vide = 0).

### Dislikes

Un dislike dit « je n'aime pas », sans accuser le graff d'être interdit : ce n'est pas un signalement. Il pèse la moitié d'un like (RATIO\_DISLIKE = 0,5) et ne peut jamais retirer l'immunité de départ.

```latex
\text{immunity\_end} = \max\big(\text{immunity\_end} - \text{perte},\ \text{published\_at} + \text{IMMUNITE\_DEPART}\big)
```

La perte vaut 15 min pour un membre et 5 min pour un visiteur (le gain d'un like × RATIO\_DISLIKE). Si le graff n'est plus immunisé, le dislike avance son usure de la même durée (champ `usure_avancee`, soustrait de `debut_usure`). Un like remet `usure_avancee` à zéro.

- Un vote par personne et par graff : like ou dislike, définitif.
- Impossible de disliker ses propres graffs.
- Les dislikes ne touchent ni le Hall of Fame ni les statistiques d'un graff déjà archivé.
- Un graff avec beaucoup de likes et beaucoup de dislikes est marqué « disputé ». Les zones disputées ressortent sur la mini-carte.
- Limite visiteur : 30 votes par jour, likes et dislikes confondus.

### Usure

L'usure commence quand le graff n'est plus immunisé et n'a pas reçu de like depuis DELAI\_AVANT\_USURE :

```latex
\text{debut\_usure} = \max\big(\text{immunity\_end},\ \text{dernier\_like} + \text{DELAI\_AVANT\_USURE}\big)
```

```latex
\text{opacite} = \operatorname{clamp}\left(1 - \frac{\text{now} - \text{debut\_usure}}{\text{DUREE\_USURE}},\ 0,\ 1\right)
```

`dernier_like` vaut `published_at` si le graff n'a aucun like. Un like pendant l'usure remet l'opacité à 100 %. À 0 %, le graff passe au statut `efface` et n'est plus affiché ni envoyé aux clients.

### Recouvrement et strates

Le mur est découpé en cellules de 16 × 16 px. À la publication, le serveur calcule la liste des cellules touchées par le graff.

- Une cellule appartenant à un graff immunisé est verrouillée : le brouillon ne peut pas y peindre (le pinceau est découpé à la cellule près). Exception : les graffs d'un joueur ne verrouillent rien pour lui-même, pour qu'il puisse raccorder plusieurs graffs en fresque (décision du 16 décembre 2026).
- Sur une cellule non verrouillée, la nouvelle peinture se superpose. Les graffs sont dessinés du plus ancien au plus récent.
- Si un graff récent s'estompe, ce qu'il recouvrait réapparaît, comme une vieille affiche sous une affiche déchirée. C'est voulu.
- Le serveur refuse toute publication qui touche une cellule verrouillée.

### Aplatissement

Un graff non immunisé dont 80 % des cellules sont recouvertes par des graffs plus récents est aplati : sa partie visible est fusionnée dans l'image de fond de la zone et il ne peut plus être liké. Un graff entièrement estompé est supprimé sans aplatissement. Au MVP, l'aplatissement peut être reporté : il n'est nécessaire que pour limiter le nombre de graffs actifs par zone.

### Jauge d'encre

Le serveur stocke `encre` et `encre_maj_le` pour chaque joueur et calcule le niveau à la demande :

```latex
\text{encre\_actuelle} = \min\left(\text{ENCRE\_MAX},\ \text{encre} + \text{ENCRE\_MAX} \cdot \frac{\text{now} - \text{encre\_maj\_le}}{\text{RECHARGE\_ENCRE}}\right)
```

Le coût d'un graff est la place qu'il occupe sur le mur : le nombre de ses cases × 256 px², recalculé par le serveur à partir des tracés, jamais plus qu'un réservoir plein. Repasser plusieurs fois au même endroit ne coûte rien de plus (décision du 17 décembre 2026, qui remplace le coût à la surface pulvérisée). Le client affiche une estimation en direct pendant le dessin. Publication refusée si le coût dépasse l'encre disponible.

Un graff peut avoir un fond gratuit : une couleur unie qui remplit tout le rectangle de cases autour du dessin, sous la peinture. Le fond ne coûte rien en lui-même, mais le graff occupe alors tout ce rectangle (ses cases, son coût en encre et la zone protégée).

### Bombes

Chaque graff publié sur le mur principal coûte une bombe. La bombe limite le nombre de graffs, l'encre limite leur taille.

| Règle | Valeur de lancement |
| --- | --- |
| Bombe gratuite | 1 par jour à minuit (heure de Bruxelles), 3 par jour pendant les premières semaines |
| Stock maximum (gratuites + gagnées) | 3 |
| Bombes gagnées | 1 bombe pour 10 likes pondérés reçus, 2 gagnées par jour au maximum. Aussi : Hall of Fame (+2), 7 jours d'activité d'affilée (+1 par semaine), 20 votes de modération alignés (+1). |
| Plafond du mur principal | 3 graffs par jour au maximum, toutes sources confondues (gratuite, gagnées, abonnement, achat) |
| Bombe perdue | Si le graff est refusé par la modération. Un brouillon abandonné ne coûte rien. |
| Défi du jour (V1.5) | Quota séparé, hors plafond : 1 graff de défi gratuit par jour, 1 second achetable. |

Le nombre de likes par bombe (BOMBE\_PAR\_LIKES = 10) augmentera avec le volume de joueurs : c'est un paramètre de la console. Les likes venant de comptes liés à l'auteur ne comptent pas. Le solde se calcule à partir d'un registre de mouvements (table `bombes_mouvements` : joueur, quantité, raison, référence, date), jamais d'un simple compteur.

### Likes et signalements pondérés

| Identité | Poids d'un like | Poids d'un signalement |
| --- | --- | --- |
| Membre inscrit depuis plus de 7 jours | 1 (30 min) | 1 |
| Membre récent | 1 (30 min) | 0,5 |
| Visiteur anonyme | 1/3 (10 min) | 0,25 |

Un graff dont le score de signalement atteint 5 est masqué en attente de vérification par l'admin. Un visiteur est limité à 30 votes et 5 signalements par jour.

## Murs et zones

Le lancement se fait sur un seul mur de 8 192 × 8 192 px, découpé en 16 zones de 2 048 px. Le mur grandit par ajout de zones quand l'activité le justifie. Un mur trop grand et vide décourage les premiers visiteurs.

### Mur principal (Free Wall)

- **Fond** : chaque zone a sa propre surface (béton, brique, plaques de métal…), voir « Surfaces du mur » ci-dessous.
- **Zones nommées** : chaque zone a un nom (« Tunnel », « Quartier Néon »…) affiché sur la mini-carte.
- **Mini-carte** : vue du mur entier, zones colorées selon le nombre de publications de la dernière heure.
- **Agrandissement** : ajout d'une rangée ou d'une colonne de zones quand plus de 60 % des cellules des zones existantes portent un graff actif (seuil à ajuster). C'est un événement à annoncer.
- **Outils** : spray et tous les pochoirs disponibles.

### Surfaces du mur

Le mur n'est pas uniforme : chaque zone, ou portion de zone, a sa surface, comme une vraie rue où se succèdent un mur de brique, une palissade et un rideau de fer. La surface est un décor sous les graffs. Elle ne bloque rien et réapparaît quand un graff s'estompe.

| Surface | Aspect | Effet sur le spray |
| --- | --- | --- |
| Béton brut | Gris, grain fin, petites taches | Rendu standard. |
| Brique | Rangées de briques et joints de mortier | La peinture s'assombrit légèrement dans les joints. |
| Parpaings | Gros blocs gris, joints marqués | Idem brique. |
| Plaques de métal | Panneaux rivetés, reflets, un peu de rouille | Peinture plus brillante, coulures plus longues. |
| Rideau de fer | Lamelles horizontales ondulées | Ombres régulières par-dessus la peinture. |
| Carrelage | Carreaux blancs ou colorés, joints fins | Rendu standard, joints visibles. |
| Mur peint à motifs | Aplats colorés ou motifs géométriques anciens | Rendu standard. |
| Palissade bois | Planches verticales, veinures | Peinture légèrement absorbée (moins saturée). |

Règles techniques :

- Chaque surface est une texture carrée de 512 px qui se répète sans couture, avec une version « relief » (ombres et joints) dessinée par-dessus la peinture.
- Le découpage des surfaces est décrit dans un fichier de configuration du mur : liste de rectangles (x, y, largeur, hauteur, surface). On peut donc avoir plusieurs surfaces dans une zone.
- Les transitions entre surfaces suivent des lignes nettes, comme dans une vraie rue (un mur s'arrête, un autre commence).
- Les textures sont créées en interne ou générées par script, jamais copiées d'une banque d'images sans licence.
- MVP : 4 surfaces (béton, brique, plaques de métal, rideau de fer). Les autres arrivent en V2.
- L'« effet sur le spray » est un bonus de V2. Au MVP, la surface est seulement un décor.
- Les couleurs de fond par secteur (dégradé arc-en-ciel) deviennent une option parmi les surfaces : un « mur peint » d'une couleur donnée.

### Mur d'Amour (V2)

| Règle | Valeur |
| --- | --- |
| Outils | Pochoirs imposés uniquement : cadenas, cœurs, rubans. |
| Personnalisation | Couleurs + deux champs d'initiales, 3 caractères max chacun, lettres A–Z uniquement. |
| Texte libre | Interdit. |
| Durée de vie | Un an, renouvelé chaque 14 février. Pas d'usure ni de recouvrement. |
| Placement | Grille d'emplacements libres, pas de superposition. |

### Murs événementiels (V3)

Murs temporaires liés à une saison, un festival ou un événement sportif, avec leurs pochoirs dédiés. À la fin de l'événement, le mur est figé, son time-lapse est publié, puis il est archivé en lecture seule.

### Murs privés (V3)

Murs fermés pour un groupe, une école, un mariage ou une entreprise. Accès par lien secret, règles réglables par le créateur (durées, outils, modération). Option payante.

### Hall of Fame (V1.5)

Un graff qui atteint SEUIL\_HALL\_OF\_FAME likes pondérés est capturé en image et ajouté à une galerie permanente, avec son auteur, sa date et son lien d'origine. Il continue ensuite sa vie normale sur le mur. Personne ne perd définitivement une belle pièce.

## Outils de création

On dessine dans un brouillon privé, puis on publie le graff d'un coup. Le rendu est déterministe : les mêmes tracés et la même graine produisent la même image chez tout le monde.

### Spray

- **Buse** : diamètre de 4 à 96 px, curseur + préréglages fin, moyen, large.
- **Densité** : gouttelettes aléatoires dans un disque, plus nombreuses au centre. Rester immobile accumule la peinture.
- **Coulures** : au-delà d'un seuil d'accumulation, une coulure verticale de longueur aléatoire apparaît.
- **Pression** : la pression du stylet si disponible, sinon la durée d'appui et la vitesse du geste.
- **Palette** : 24 couleurs de base + sélecteur libre. Encres néon, métal et fluo en V2.
- **Annuler / rétablir** dans le brouillon, sans limite jusqu'à la publication.

L'aléatoire du spray vient d'un générateur pseudo-aléatoire à graine (par exemple mulberry32), initialisé par la graine du graff et le numéro du tracé. Jamais `Math.random()`.

### Pochoirs

- Un pochoir est un masque SVG en noir et blanc : le blanc laisse passer la peinture.
- L'utilisateur le place, le redimensionne (jusqu'à TAILLE\_MAX\_GRAFF), le fait pivoter, puis pulvérise : seule la peinture dans les découpes reste. Dégradés et remplissages partiels possibles.
- Plusieurs pochoirs et du spray libre peuvent se combiner dans un même graff.
- MVP : 10 pochoirs créés en interne (étoile, cœur, couronne, flèche, cadenas, éclair, cercle, carré, alphabet street-art, éclaboussure).
- Chaque pochoir a un fichier de licence. Seuls les pochoirs créés en interne ou sous licence commerciale libre sont acceptés.

### Sources libres de droit

Un pochoir ou une texture n'entre dans le dépôt qu'avec sa source et sa licence notées dans `assets/LICENCES.md`. Sources autorisées, par ordre de préférence :

| Source | Licence | Condition | Usage |
| --- | --- | --- | --- |
| Créations de l'équipe | Propriété du projet | Aucune | Pochoirs et textures, premier choix |
| [Poly Haven](https://polyhaven.com/license) | CC0 | Aucune, crédit apprécié | Textures de murs (brique, béton, métal) |
| [ambientCG](https://docs.ambientcg.com/license) | CC0 | Aucune | Textures de murs |
| [Tabler Icons](https://tabler.io/license) | MIT | Garder la notice de licence | Formes simples pour pochoirs (flèche, étoile, couronne) |
| [game-icons.net](https://game-icons.net/about.html) | CC BY 3.0 | Créditer l'auteur | Pochoirs plus illustrés, crédits dans une page « Crédits » |
| Polices sous licence OFL (Google Fonts) | SIL Open Font License | Ne pas revendre la police seule | Lettrages pochoir (par exemple des polices « Stencil ») transformés en formes |

À éviter :

- Les licences « NC » (non commerciale) : incompatibles avec la boutique.
- Les licences « SA » (partage à l'identique) : elles imposeraient la même licence aux pochoirs dérivés vendus.
- Les banques d'images gratuites sans licence claire, et toute image trouvée sur un moteur de recherche.
- Les logos, marques, personnages et éléments reconnaissables d'œuvres existantes, même redessinés.
- Les images générées par IA pour les packs vendus : leur statut de droit d'auteur reste incertain. Elles peuvent servir de brouillon, redessiné ensuite par l'équipe.

Textures et lettrages pochoir se convertissent en masques SVG au format du projet. Les pochoirs vendus (V3) sont créés par l'équipe ou par des graffeurs sous contrat de cession de droits.

### Parcours de publication

1. L'utilisateur passe en mode dessin. Le brouillon est enregistré en continu sur l'appareil (IndexedDB).
2. Les cellules verrouillées sont hachurées à l'écran, et la peinture n'y prend pas.
3. La jauge affiche l'encre restante et le coût estimé du brouillon.
4. « Publier » envoie les tracés au serveur.
5. Le serveur vérifie : identité, encre, taille, cellules verrouillées, nombre de points. Il recalcule tout lui-même.
6. Accepté : le graff reçoit son identifiant. Auteur de confiance : il apparaît chez tous avec son immunité de départ. Sinon : il passe sous bâche en attente de validation (section « Validation avant affichage »). Refusé : le brouillon est conservé, avec le motif du refus.
7. L'auteur voit le lien partageable de son graff.

### Export et partage

- **Export en image**, gratuit : à tout moment pendant la création (état du brouillon) et sur un graff publié. L'image est enregistrée dans la galerie photo du téléphone ou téléchargée sur ordinateur, avec une petite signature « Graff Wall » et l'adresse du site.
- **Bouton Partager** sur chaque graff : ouvre le menu de partage du téléphone (Instagram, TikTok, WhatsApp, Snapchat…) avec l'image et le lien du graff. Sur ordinateur : copier le lien, télécharger l'image.
- Formats proposés : carré (publications) et vertical 9:16 (Stories, TikTok).
- Technique : rendu par le moteur dans un canvas, puis l'API de partage du navigateur (Web Share). Aucun coût serveur.

### Tutoriel

Une minute à la première visite : un pochoir, un coup de spray, puis l'immunité, les likes et les bombes. Passable à tout moment, rejouable depuis le menu.

## Expérience utilisateur et anti-fraude

Un visiteur peut regarder, liker et publier un premier graff en moins d'une minute, sans créer de compte. La fraude aux likes est freinée par la pondération et un captcha invisible, pas par l'obligation de s'inscrire.

### Identités

| Mode | Comment | Ce qu'il peut faire |
| --- | --- | --- |
| Visiteur | Jeton anonyme signé par le serveur, stocké dans un cookie, obtenu après un passage Cloudflare Turnstile (captcha invisible gratuit) | Explorer, voter (poids réduit), signaler, publier sous bâche avec la jauge d'encre |
| Membre (V1.5) | Adresse e-mail unique et vérifiée, mot de passe, ou connexion Google. Le visiteur garde ses graffs en créant son compte | Tout, avec un poids plein, « Mon Book », statistiques, notifications |
| Modérateur, admin | Cloudflare Access (e-mails de l'équipe) | Console d'administration selon le rôle |

### Comptes membres

- **Une adresse e-mail = un compte.** L'adresse est vérifiée par un lien avant d'activer le compte.
- **Normalisation** avant de vérifier l'unicité : minuscules, et suppression des variantes d'une même boîte Gmail (points, « +quelquechose »).
- **Adresses jetables refusées**, à partir d'une liste publique de domaines jetables tenue à jour.
- **Connexion** : e-mail + mot de passe, ou Google. Mot de passe oublié par lien e-mail.
- **E-mails envoyés** : uniquement les e-mails de service (vérification, mot de passe oublié, décisions de modération). Jamais de newsletter ni de publicité, et c'est écrit dans la politique de confidentialité.
- **Inscription** : pseudo, e-mail, mot de passe, case d'acceptation des conditions d'utilisation, et déclaration d'avoir l'âge minimum.
- **Suppression du compte** en un clic dans les réglages, avec effacement de l'e-mail. Les graffs restent, signés « anonyme ».
- **Technique** : un service d'authentification géré avec quota gratuit (Firebase Authentication ou Supabase Auth, à trancher). Il gère le hachage des mots de passe, les e-mails de vérification et la connexion Google. Le Worker vérifie seulement le jeton reçu. Coder soi-même le hachage dans un Worker gratuit est déconseillé : le temps de calcul autorisé par requête est trop court pour un hachage solide.

### Faux comptes et appareils

Sur l'application Android, un téléphone correspond en général à une personne, mais ce n'est pas une garantie. Les applications de clonage existent, et un même foyer partage parfois un appareil. On ne bloque donc pas par appareil, on surveille des signaux :

- comptes créés depuis la même connexion en peu de temps ;
- comptes qui votent toujours ensemble, sur les mêmes graffs ;
- sur Android, le verdict de l'API Play Integrity (application modifiée, émulateur), à intégrer en V2.

Ces signaux ne sanctionnent rien automatiquement. Ils remplissent la fiche « comptes possiblement liés » dans la console, et l'admin décide. Utiliser une application de clonage reste aux risques du joueur : toléré tant que ça ne fausse pas les votes.

### Signaler un joueur

En plus du signalement d'un graff, chaque profil a un bouton « Signaler ce joueur », avec quatre motifs : faux comptes, manipulation de votes, harcèlement, spam. Le signalement part dans la file « Joueurs signalés » de la console. Il ne déclenche aucune sanction automatique.

### Navigation et gestes

- **Ordinateur** : molette pour zoomer, glisser pour se déplacer. En mode dessin, le clic peint et la barre espace + glisser déplace.
- **Mobile** : en mode exploration, un doigt déplace et deux doigts zooment. En mode dessin, un doigt peint et deux doigts déplacent et zooment.
- Un bouton bien visible bascule entre exploration et dessin.
- Le dessin n'est possible qu'à partir d'un niveau de zoom minimal (1 px de l'écran = 1 px du mur ou plus près).

### Liens partageables

- `/g/{id}` : centre la caméra sur un graff, l'entoure, et affiche « Soutenir ce graff » avec son immunité restante.
- `/@{x},{y},{zoom}` : position libre sur le mur.
- Chaque lien génère un aperçu pour les réseaux sociaux (image du graff, titre, immunité restante).

### Galerie (V1.5) et notifications (V2)

- Historique de ses graffs, y compris effacés, avec une capture de chacun.
- Statistiques : likes reçus, durée de survie record, entrées au Hall of Fame.
- Notification push quand l'immunité d'un de ses graffs passe sous 1 h, avec le lien à partager.

### Time-lapse (V2)

Le time-lapse est un rejeu dans le navigateur : on redessine les graffs dans l'ordre de publication, en accéléré. Aucune vidéo n'est calculée sur le serveur. Un bouton « Exporter » enregistre le rejeu en vidéo sur l'appareil de l'utilisateur pour le partager.

## Fil de découverte et modération communautaire

Le fil montre les nouveaux graffs un par un, à la verticale, avec like, dislike et signalement en un geste. Chaque nouveau graff est vu par une vingtaine de joueurs dans les heures qui suivent sa publication. Il reçoit ainsi ses premiers votes, et un contenu problématique est repéré vite.

### Ce que voit le joueur

- Un onglet « Fil » toujours visible dans la barre de navigation, pas caché dans les options.
- Une carte par graff : aperçu sur sa surface, zone, âge, immunité restante.
- Quatre actions : Like, Dislike, Signaler, Voir sur le mur. Glisser vers le haut passe au suivant sans voter.
- Les gestes de balayage restent en option : les boutons d'abord, pour éviter les votes par erreur.

### Ordre du fil

1. Les graffs de moins de 24 h vus par moins de VUES\_CIBLE\_FIL joueurs, du moins vu au plus vu.
2. Ensuite, les graffs dont l'immunité restante passe sous 1 h (« à sauver »).
3. Enfin, un tirage parmi les graffs actifs, en mélangeant les zones.

Un joueur ne voit jamais ses propres graffs, ni un graff pour lequel il a déjà voté, ni un graff masqué.

### Modération par la communauté

- **MVP** : les signalements faits depuis le fil comptent comme les autres. Le fil sert surtout à ce que chaque graff soit vu vite.
- **V2, jury** : un graff dont le score de signalement atteint 2 (sous le seuil de masquage) est montré en priorité à 5 membres de confiance (compte de plus de 30 jours, aucun signalement abusif). On leur demande : « Ce graff respecte-t-il les règles ? »
- Si 4 jurés sur 5 répondent non, le graff est masqué. Si 4 sur 5 répondent oui, son score de signalement revient à zéro. Sinon, il part dans la file de l'admin.
- Les jurés dont l'avis suit régulièrement la décision finale gagnent en confiance. Les autres sortent du jury.
- **V2, tendances** : un second onglet du fil montre les graffs les plus aimés et les plus disputés des dernières 24 h.

### Technique du fil

- L'aperçu est dessiné par le client à partir des tracés, avec le moteur partagé. Aucune image n'est stockée pour le fil.
- Une table D1 `fil` indexe les graffs de toutes les zones : graff\_id, zone\_id, publie\_le, vues, statut.
- Une table D1 `vues` (joueur\_id, graff\_id, vu\_le) évite de remontrer un graff. Elle est purgée après 7 jours.
- Les vues sont envoyées par lots (toutes les 10 cartes) pour rester sous les quotas gratuits.

## Validation avant affichage et contestation

Les graffs des visiteurs et des nouveaux comptes restent sous une bâche jusqu'à ce que des modérateurs les valident. Les auteurs de confiance publient directement. Un auteur refusé peut contester, et c'est un admin de l'équipe qui tranche.

### Pourquoi pas une validation pour tous

Tout valider avant affichage casserait le plaisir central du jeu : peindre et voir son graff sur le mur tout de suite. Au lancement, il n'y aura pas assez de modérateurs pour valider vite, et l'attente ferait fuir les nouveaux. La validation cible donc les profils à risque. L'admin peut l'étendre à tout le monde en cas d'attaque (paramètre MODE\_VALIDATION).

| MODE\_VALIDATION | Qui passe par la validation |
| --- | --- |
| `nouveaux` (par défaut) | Visiteurs et comptes qui n'ont pas encore NB\_GRAFFS\_CONFIANCE graffs validés (3 au lancement). |
| `tous` | Tout le monde, en cas de raid ou d'attaque. |
| `aucun` | Personne, seuls les signalements protègent (déconseillé). |

Un visiteur ou un compte sort de la validation après NB\_GRAFFS\_CONFIANCE graffs validés sans aucun refus (3 au lancement, décision du 16 décembre 2026). Pour un visiteur, cette confiance est attachée à son jeton. Il y retourne dès qu'un de ses graffs est refusé ou masqué.

### La bâche

- Pendant l'attente, l'auteur voit son graff normalement, avec le badge « En attente de validation ».
- Les autres joueurs voient une bâche de chantier sur l'emplacement, sans le contenu. C'est fidèle à l'esprit de la rue et ça montre que l'endroit est pris.
- Les cellules sous la bâche sont réservées : personne ne peut peindre dessus pendant l'attente.
- L'immunité de départ (6 h) démarre à la validation, pas à la publication.

### Le vote des modérateurs

1. Le graff en attente arrive en tête du fil des modérateurs, onglet « À valider ».
2. Chaque modérateur répond « OK pour le mur » ou « Pas OK », avec un motif s'il refuse (haine, contenu sexuel, données personnelles, harcèlement, autre).
3. NB\_VALIDATIONS réponses OK : la bâche tombe et le graff s'affiche pour tous.
4. NB\_REFUS réponses Pas OK : le graff est refusé, la bâche tombe et les cellules se libèrent. L'auteur reçoit le motif et le bouton « Contester ».
5. Aucune décision après DELAI\_VALIDATION\_MAX : le graff passe dans la file de l'admin.

| Paramètre | Au lancement | Quand la communauté grandit |
| --- | --- | --- |
| NB\_VALIDATIONS | 2 | 5 |
| NB\_REFUS | 2 | 3 |
| DELAI\_VALIDATION\_MAX | 12 h | 2 h |

Qui modère : au MVP, l'équipe et les testeurs du lancement, marqués « modérateur » par l'admin. En V2, les membres de confiance (compte de plus de 30 jours, aucun signalement abusif) rejoignent les modérateurs. Un modérateur ne valide jamais ses propres graffs.

### Contestation

1. L'auteur d'un graff refusé ou masqué voit le motif et peut cliquer sur « Contester », une seule fois par graff, dans les 7 jours.
2. Il choisit une raison dans une liste (« mal compris », « ce n'est pas ce que vous croyez », « autre ») et peut ajouter un message de 300 caractères, lu par l'admin uniquement.
3. Le graff entre dans la file de contestation de l'admin, avec son image, les votes et les motifs des modérateurs.
4. L'admin tranche : refus confirmé, ou graff rétabli. S'il est rétabli, il s'affiche avec une immunité de départ neuve. Si ses cellules ont été repeintes entre-temps, il se pose par-dessus.
5. L'auteur reçoit la décision et une phrase d'explication. La décision de l'admin est définitive.
6. Les modérateurs désavoués par l'admin perdent en confiance. Après 3 désaveux en 30 jours, ils sortent des modérateurs.

Ce circuit (motif communiqué, contestation possible, décision humaine) va dans le sens des exigences européennes sur la modération. Il est à faire valider avec le reste du cadre légal.

## Console d'administration

La console est l'outil de l'équipe pour trancher les cas difficiles. Elle lit et écrit directement dans les bases du jeu, et chaque décision part avec un message à l'auteur, préparé à partir d'un modèle ou écrit à la main.

### Files de travail

| File | Ce qui y arrive |
| --- | --- |
| Contestations | Graffs refusés ou masqués dont l'auteur a cliqué sur « Contester ». |
| Signalements mitigés | Jury partagé, ou score de signalement entre 2 et 5 depuis plus de 24 h. |
| Validations expirées | Graffs sous bâche sans décision après DELAI\_VALIDATION\_MAX. |
| Joueurs signalés | Comptes signalés pour faux comptes, manipulation de votes, harcèlement ou spam. |
| Graffs masqués | Graffs ayant atteint le seuil de signalement, en attente de confirmation. |

Chaque file se trie par ancienneté ou par gravité du motif. Le tableau d'accueil affiche le nombre de cas par file et le délai du plus ancien.

### Fiche d'un cas

- Le graff dessiné en grand, avec un lien qui l'ouvre à sa place sur le mur.
- L'historique complet : publication, votes des modérateurs avec motifs, signalements, contestation et message de l'auteur.
- La fiche de l'auteur : ancienneté, nombre de graffs, refus et sanctions passés, comptes possiblement liés.
- Les fiches des signaleurs et des modérateurs impliqués, avec leur taux d'accord avec les décisions finales.

### Actions

| Sur un graff | Sur un joueur |
| --- | --- |
| Rétablir | Avertir |
| Confirmer le refus | Retirer le droit de vote (poids 0) |
| Masquer | Suspendre 1, 7 ou 30 jours |
| Supprimer définitivement | Bannir |
| Archiver au Hall of Fame (V1.5) | Retirer ou donner le rôle de modérateur |
|  | Annuler le poids de ses signalements |

### Messages

1. L'admin choisit une décision. La console propose le modèle de message qui lui correspond.
2. Le modèle se remplit seul avec les variables du cas : {pseudo}, {motif}, {lien\_graff}, {date}, {duree\_sanction}.
3. L'admin peut modifier le texte, ou partir d'une page blanche pour un message entièrement libre.
4. Le message arrive dans la boîte de notifications du joueur, et par e-mail s'il a un compte membre.

Les modèles se créent et se modifient dans la console. Au lancement : refus confirmé, graff rétabli, avertissement, suspension, bannissement, contestation reçue.

### Journal et paramètres

- Chaque décision est enregistrée : date, admin, cas, action, motif, message envoyé. Rien ne s'efface. Ce journal sert aussi de preuve en cas de litige.
- Un écran modifie les paramètres du jeu (durées, seuils, MODE\_VALIDATION) avec un historique des changements.
- Un écran gère les modérateurs : liste, statistiques, ajout et retrait.

### Technique de la console

- Pages `/admin` du même site, avec l'API `/admin/*` qui lit et écrit dans D1 et dans les Durable Objects des zones.
- Accès protégé par Cloudflare Access : seuls les e-mails de l'équipe entrent, avec un code à usage unique. Au MVP, remplacé par un code admin secret et un rôle gardé par le serveur (décision du 17 décembre 2026, voir « Décisions »).
- Rôles : `admin` (tout) et `moderateur` (votes de validation, lecture des files).
- Nouvelles tables D1 : `decisions` (journal), `modeles_message`, `messages`, `sanctions`.
- La console est dans le MVP : sans elle, les contestations ne peuvent pas être traitées.

## Architecture technique

Tout tourne sur le plan gratuit de Cloudflare au lancement. Le passage au plan Workers Paid (environ 5 $ par mois) se fait seulement quand les quotas gratuits sont atteints, sans changer le code.

```mermaid
flowchart LR
  C["Client PWA<br/>PixiJS + moteur Canvas 2D<br/>brouillon IndexedDB"]
  P["Cloudflare Pages<br/>fichiers du site"]
  W["Worker API<br/>session, publication, votes"]
  DO["Durable Objects ×16<br/>un par zone : SQLite + WebSocket"]
  D1["Cloudflare D1<br/>joueurs, encre, bombes, signalements"]
  GH["GitHub Actions<br/>aperçus toutes les 30 min"]
  R2["Cloudflare R2<br/>textures, aperçus, tracés archivés"]
  C -- site --> P
  C -- HTTP --> W
  C <-- WebSocket --> DO
  W --> DO
  W --> D1
  GH -- lit --> DO
  GH -- écrit --> R2
  C -- images de fond et aperçus --> R2
```

Le client parle au Worker en HTTP pour les actions et à l'objet de sa zone en WebSocket pour le direct ; GitHub Actions lit les graffs et dépose les aperçus dans R2.

### Stack

| Couche | Choix | Pourquoi |
| --- | --- | --- |
| Langage | TypeScript partout | Un seul langage, règles partagées entre client et serveur. |
| Client | Vite + PixiJS (WebGL) | Zoom fluide sur un très grand mur, milliers de particules. |
| Moteur de rendu | Canvas 2D, fonctions pures | Dessine spray, pochoirs et surfaces. Tourne à l'identique dans le navigateur et dans un script Node (@napi-rs/canvas). PixiJS affiche le résultat. |
| Hébergement du site | Cloudflare Pages | Gratuit, rapide, déploiement depuis GitHub. |
| API | Cloudflare Workers | Gratuit jusqu'à 100 000 requêtes par jour. |
| Temps réel et données des zones | Durable Objects avec SQLite, un objet par zone | WebSocket par zone, données de la zone au même endroit. 5 Go gratuits. |
| Données globales | Cloudflare D1 | Joueurs, encre, sessions, signalements. |
| Images | Cloudflare R2 | Textures, aperçus de zones, captures Hall of Fame. Pas de frais de bande passante sortante. |
| Rendu des aperçus | GitHub Actions (tâche toutes les 30 min) | Calcule les images des zones pour le dézoom. Gratuit. |
| Captcha | Cloudflare Turnstile | Gratuit, invisible. |
| Tests | Vitest + Playwright | Règles testées unitairement, parcours de publication testé de bout en bout. |

Les Durable Objects utilisent la mise en veille des WebSockets (hibernation), pour ne pas consommer de temps de calcul quand personne ne dessine.

### Organisation du dépôt

```
graff-wall/
  apps/web/          site PWA (Vite, PixiJS)
  apps/api/          Worker + Durable Object Zone
  packages/engine/   rendu spray, pochoirs, surfaces (Canvas 2D)
  packages/rules/    immunité, usure, encre, cellules (fonctions pures + tests)
  packages/shared/   types, messages WebSocket, paramètres
  scripts/render/    rendu des aperçus de zones (GitHub Actions)
  assets/            pochoirs SVG, textures, licences
  config/wall.json   zones, noms, surfaces
```

### Rendu et niveaux de zoom

- **Zoom proche** (zones visibles) : le client télécharge les graffs actifs des zones à l'écran et les dessine avec le moteur, dans des textures en cache par tuile de 512 px.
- **Zoom lointain** : le client affiche les aperçus PNG des zones (R2), recalculés toutes les 30 min par GitHub Actions avec le même moteur.
- **Ordre de dessin** : surface, fond aplati de la zone, graffs du plus ancien au plus récent avec leur opacité, relief de la surface, halo d'immunité si sélectionné.

### Modèle de données

Dans chaque Durable Object de zone (SQLite) :

| Table | Champs principaux |
| --- | --- |
| graffs | id, auteur\_id, publie\_le, immunity\_end, dernier\_like, score\_likes, graine, bbox, cellules (binaire), traces (binaire compressé), statut (en\_attente, actif, refuse, conteste, masque, efface, aplati), votes\_moderation, score\_signalement |
| likes | graff\_id, votant\_id, sens (like ou dislike), poids, cree\_le (clé unique graff\_id + votant\_id) |
| cellules\_verrou | cellule, graff\_id, jusqu\_a (index pour vérifier vite les cellules verrouillées) |

Dans D1 (global) :

| Table | Champs principaux |
| --- | --- |
| joueurs | id, type (visiteur, membre), cree\_le, encre, encre\_maj\_le, banni |
| signalements | graff\_id, zone\_id, signaleur\_id, motif, poids, cree\_le |
| parametres | cle, valeur (tous les paramètres du jeu) |

Les tracés sont stockés en binaire : points en coordonnées relatives (entiers 16 bits), avec buse, couleur, pression et pochoir éventuel. Limite : 20 000 points par graff.

### Socle prévu pour les versions suivantes

Ces choix sont dans le MVP, invisibles pour les joueurs, pour que les versions suivantes n'exigent aucune réécriture :

- **`wall_id` partout** : chaque graff, zone, vote, paramètre et rôle porte le mur auquel il appartient. Le MVP n'a qu'un mur, `main`. Une table `murs` (id, type, propriétaire, config, début, fin, statut) existe dès le départ.
- **Règles par mur** : les paramètres sont lus pour un mur donné, avec repli sur les valeurs globales.
- **Rôles par mur** : `admin` et `moderateur` sont attachés à un mur ou à tous.
- **Registres de mouvements** pour les bombes et l'encre.
- **Temps de chaque point** dans les tracés (décalage en millisecondes), nécessaire aux vidéos de création.
- **Archivage des tracés** de chaque graff dans R2, même après effacement, pour la galerie et la republication.
- **Rendu à toute échelle** : le moteur dessine un graff en ×1, ×4 ou ×8 pour les exports, affiches et tirages.

### API

| Méthode | Route | Rôle |
| --- | --- | --- |
| POST | /api/session | Crée un visiteur après Turnstile, renvoie son jeton. |
| GET | /api/me | Encre actuelle, type de compte, limites du jour, statut de validation. |
| GET | /api/zones/{id}/graffs | Graffs actifs et bâches de la zone (option `since`). |
| POST | /api/zones/{id}/graffs | Publie un graff. Réponse : graff affiché, graff sous bâche, ou motif du refus. |
| GET | /api/graffs/{id} | Détail d'un graff (pour les liens partageables). |
| POST | /api/graffs/{id}/vote | Like ou dislike (`sens`). Renvoie la nouvelle immunity\_end. |
| POST | /api/graffs/{id}/report | Signalement avec motif. |
| POST | /api/graffs/{id}/moderation | Vote d'un modérateur : OK ou Pas OK avec motif. |
| POST | /api/graffs/{id}/contestation | Contestation de l'auteur : raison + message. |
| GET | /api/fil | 10 graffs suivants du fil (option `curseur`, option `a_valider` pour les modérateurs). |
| POST | /api/fil/vues | Lot de graffs vus. |
| WS | /api/zones/{id}/ws | Flux temps réel de la zone. |
| \* | /admin/\* | Panneau d'admin (files de validation, signalements, contestations), derrière Cloudflare Access. |

### Messages temps réel (serveur vers client)

- `graff_publie` : le graff complet.
- `graff_maj` : id, immunity\_end, dernier\_like, score\_likes.
- `graff_retire` : id, motif (efface, masque, aplati).
- `zone_aplatie` : nouvelle version de l'image de fond de la zone.

Le client n'envoie rien par WebSocket : likes et publications passent par l'API HTTP, plus simple à vérifier.

## Distribution : web puis Google Play

Le même code sert le site et l'application Android : la PWA est emballée pour Google Play avec une Trusted Web Activity (TWA). Il n'y a pas d'application native à développer ni à maintenir en parallèle.

### Étape 1 : PWA (MVP)

- Manifeste, icônes, écran de démarrage, service worker pour le mode hors ligne du brouillon.
- Installable depuis Chrome sur Android et depuis Safari sur iPhone (« Ajouter à l'écran d'accueil »).
- Note Lighthouse PWA sans erreur avant de passer à l'étape 2.

### Étape 2 : Google Play (V1.5)

1. Générer l'application Android avec Bubblewrap ou PWABuilder, à partir de l'URL de la PWA.
2. Publier le fichier Digital Asset Links sur le site, pour que l'application s'ouvre sans barre d'adresse.
3. Lancer le test fermé obligatoire pour les comptes développeur personnels récents : au moins 12 testeurs inscrits sans interruption pendant 14 jours ([aide Google Play](https://support.google.com/googleplay/android-developer/answer/14151465)).
4. Demander l'accès à la production dans la Play Console.

Conseils pour le test fermé :

- Recruter 15 à 20 testeurs plutôt que 12 : si un testeur se désinscrit, le compteur de 14 jours repart de zéro.
- Lancer le test quand le MVP est stable, avec une version qu'on ne change pas pendant les 14 jours.
- Demander aux testeurs d'ouvrir l'application régulièrement et de laisser des retours : Google regarde l'activité réelle.
- Un graff d'équipe sur le mur pendant le test donne une raison de revenir.

### Paiements dans l'application

Sur Google Play, la vente de biens numériques (pochoirs, encres, murs privés) doit en principe passer par la facturation Google Play, accessible depuis une TWA via l'API Digital Goods. Les règles et les alternatives possibles en Europe sont à vérifier au moment d'ouvrir la boutique (V3).

## Modération, sécurité et cadre légal

Au MVP, la modération repose sur le design, les signalements pondérés et un panneau d'admin. L'analyse automatique par IA arrive en V3, quand le volume la justifie. Les points légaux ci-dessous sont des repères, à faire valider par un juriste avant d'avoir du trafic.

### Prévention par le design

- Aucune image importée : tout est dessiné avec les outils du site.
- Pas de texte libre sur les murs encadrés (Mur d'Amour : initiales A–Z, 3 caractères max).
- La jauge d'encre et TAILLE\_MAX\_GRAFF limitent l'impact d'un seul joueur.
- Limites de débit par identité et par adresse IP sur toutes les routes d'écriture.

### Signalements et admin

- Bouton « Signaler » sur chaque graff, avec un motif : haine, contenu sexuel, données personnelles, harcèlement, autre.
- Score pondéré (voir Règles du jeu). À 5 points, le graff est masqué et entre dans la file de l'admin.
- Panneau d'admin : file des graffs masqués, rétablir, supprimer, bannir l'auteur, retirer le poids d'un signaleur abusif, modifier les paramètres.
- Toute décision est journalisée avec son motif.

### Modération automatique (V3)

- Capture de chaque graff à la publication, analysée par un modèle de détection (contenu sexuel, symboles haineux) et par une reconnaissance de texte pour repérer numéros de téléphone et adresses.
- Le résultat masque le graff ou l'envoie en file admin, jamais de suppression définitive sans humain.
- Option sans coût à évaluer : Cloudflare Workers AI (quota gratuit quotidien).

### Cadre légal (Belgique, Union européenne)

| Texte | Ce qu'il implique pour Graff Wall |
| --- | --- |
| Règlement sur les services numériques (DSA) | Mécanisme de signalement accessible, point de contact publié, conditions d'utilisation claires, explication envoyée à l'auteur quand son graff est retiré. |
| RGPD | Politique de confidentialité, consentement pour tout cookie non essentiel, suppression du compte et des données sur demande, hébergeur listé comme sous-traitant. |
| Âge minimum | À fixer dans les conditions d'utilisation. L'âge du consentement numérique en Belgique est de 13 ans. |
| Propriété intellectuelle | Licence de chaque pochoir et texture conservée dans le dépôt. Les conditions d'utilisation précisent que l'auteur garde ses droits et accorde au site le droit d'afficher et de rejouer son graff. |

### Sécurité

- Le jeton de session est signé côté serveur et transmis dans un cookie sécurisé (HttpOnly, Secure, SameSite).
- Toutes les entrées sont validées par un schéma (par exemple Zod) dans `packages/shared`.
- Le serveur recalcule encre, cellules et taille : aucune valeur envoyée par le client n'est crue telle quelle.
- Les secrets (clé de signature, clé Turnstile) sont dans les variables secrètes de Cloudflare, jamais dans le dépôt.

## Évolutions validées

Les versions suivantes sont décidées et s'ouvrent sur des seuils chiffrés, pas sur des dates. Le détail technique de chaque piste (règles, tables, garde-fous) est dans le document [Graff Wall — Pistes d'évolution](https://claude.ai/artifact/2dWyDvexoBxNJ3ofP1K5rL), qui fait référence.

| Phase | Seuil d'ouverture | Contenu |
| --- | --- | --- |
| MVP | Lancement | Mur, spray, pochoirs, surfaces, likes, dislikes, immunité, usure, bâche, contestation, fil, console admin, bombes, export et partage, tutoriel, page B2B « Être prévenu » |
| V1.5 | 100 joueurs actifs par semaine et 15 % de rétention à 7 jours | Défi du jour, comptes membres, galerie et profil, republication, vidéo de création, atelier d'entraînement, Hall of Fame, Google Play |
| V2 | 500 actifs par semaine et 200 graffs par jour | Crews et territoires, graff collectif, battles hebdomadaires, coup de pouce payant, immersion (agiter la bombe, sons, jour et nuit), Mur d'Amour |
| V3 et B2B | 2 000 actifs par semaine et 2 événements pilotes réussis | Murs pour événements, tirages physiques, murs reliés à des lieux, murs événementiels publics, modération par IA |

Un joueur actif a publié ou voté dans la semaine. Un pic viral peut justifier d'avancer une phase.

### Résumé des pistes

- **Défi du jour** : un thème ou une contrainte chaque jour, vérifiée par le serveur. Quota à part : 1 graff gratuit, 1 achetable.
- **Galerie et republication** : chaque joueur garde tous ses graffs, choisit lesquels sont publics sur son profil, et peut repartir d'un ancien graff pour 1 bombe. L'encre n'est débitée que pour les tracés ajoutés. Likes et immunité repartent de zéro, une republication par graff toutes les 24 h, et un graff refusé doit changer d'au moins 30 %.
- **Vidéo de création** : rejeu accéléré de chaque graff au format 9:16, fabriqué sur le téléphone, avec lien et QR code.
- **Atelier d'entraînement** : petit mur privé sans bombe ni encre, rien n'est publié.
- **Crews** : équipes de 2 à 12, tag de crew, territoires de prestige sur la mini-carte, graff collectif à 5 en direct.
- **Battles** : thème hebdomadaire, panneaux sur un mur « Arène », vote par duels anonymes et classement Elo.
- **Immersion** : secouer le téléphone pour agiter la bombe, sons et vibrations, mur de nuit où les encres néon brillent.
- **Murs pour événements** : murs privés loués (fêtes, entreprises, festivals, écoles) avec règles adaptées, mode projection, console client, affiche et time-lapse livrés.
- **Tirages physiques** : affiches, autocollants et t-shirts des graffs aimés, en impression à la demande, avec l'accord de l'auteur et une part pour lui.
- **Murs reliés à des lieux** : un QR code sur place ouvre le mur d'un lieu réel. On le regarde de partout, on y peint sur place.

## Monétisation

Dessiner, explorer et liker restent gratuits pour toujours. On vend du cosmétique, des espaces privés et un petit coup de pouce limité, jamais l'immunité, l'encre ou les likes. Un graff payé suit exactement les mêmes règles que les autres, et le plafond de 3 graffs par jour sur le mur principal s'applique à tous.

| Offre | Contenu | Phase |
| --- | --- | --- |
| Bombe à l'unité | 1 bombe par jour au maximum, environ 0,99 €. Aussi 1 graff de défi supplémentaire par jour. | V2 |
| Abonnement Supporter | Environ 2,99 € par mois : +1 bombe par jour, badge, encres premium | V2 |
| Encres et pochoirs | Paillettes, néon, chrome, packs de pochoirs dont des collaborations avec des graffeurs | V2 et V3 |
| Murs pour événements | Fêtes (49 à 99 €), entreprises (199 à 499 €), festivals (sur devis), écoles (tarif réduit) | V3 |
| Tirages physiques | Affiches, autocollants, t-shirts, part reversée à l'auteur | V3 |
| Surfaces premium | Surfaces rares pour murs privés | V3 |

Aucun paiement n'est activé avant la création d'une structure légale (indépendant ou société, TVA). Ventes web par Stripe, ventes dans l'application Android par la facturation Google Play. Le B2B se vend sur le web.

## Critères d'acceptation du MVP

Le MVP est terminé quand chaque point ci-dessous est vérifié, sur ordinateur et sur un téléphone Android réel.

- [ ] Un visiteur arrive, passe Turnstile sans action visible et voit le mur en moins de 3 s sur une connexion 4G.
- [ ] Le zoom et le déplacement restent fluides (60 images par seconde visées) sur le mur entier de 8 192 × 8 192 px.
- [ ] Les 4 surfaces du MVP s'affichent selon `config/wall.json`, avec des transitions nettes.
- [ ] Le spray produit des gouttelettes, de l'accumulation et des coulures. Le même graff est identique chez deux visiteurs.
- [ ] Les 10 pochoirs se placent, se redimensionnent, pivotent, et la peinture ne déborde jamais.
- [ ] Le brouillon survit à un rechargement de la page.
- [ ] Publier un graff le fait apparaître chez un autre visiteur de la zone en moins de 2 s.
- [ ] Un graff publié est protégé 6 h. Impossible de peindre sur ses cellules, côté client comme côté serveur.
- [ ] Un like prolonge l'immunité selon la formule, avec le plafond de 72 h restantes.
- [ ] Un graff sans like s'estompe selon la formule puis disparaît, et ce qui était dessous réapparaît.
- [ ] La jauge d'encre bloque une publication trop coûteuse et se recharge en 60 min.
- [ ] Un client modifié qui envoie un faux coût d'encre ou peint sur une cellule verrouillée est refusé.
- [ ] Le lien `/g/{id}` centre la caméra sur le graff et affiche un aperçu sur les réseaux sociaux.
- [ ] 5 points de signalement masquent un graff. L'admin peut le rétablir ou le supprimer.
- [ ] Tous les paramètres du jeu se modifient depuis l'admin sans redéploiement.
- [ ] Les fonctions de `packages/rules` ont des tests unitaires qui couvrent chaque formule.
- [ ] Le site s'installe comme PWA sur Android et iPhone.
- [ ] Une journée de test à 20 joueurs reste dans les quotas gratuits de Cloudflare.
- [ ] Un dislike retire la moitié du gain d'un like, sans jamais toucher aux 6 h d'immunité de départ.
- [ ] Le fil montre d'abord les graffs de moins de 24 h les moins vus, jamais les siens ni ceux déjà votés.
- [ ] Depuis le fil, like, dislike, signalement et « Voir sur le mur » fonctionnent en un geste.
- [ ] Le graff d'un visiteur apparaît sous bâche pour les autres et en clair pour son auteur, et ses cellules sont réservées.
- [ ] Après NB\_VALIDATIONS votes OK, la bâche tombe et l'immunité de départ démarre.
- [ ] Un graff refusé affiche son motif à l'auteur, qui peut le contester une fois. L'admin le rétablit ou confirme le refus, et l'auteur reçoit la décision.
- [ ] Passer MODE\_VALIDATION à `tous` depuis l'admin met immédiatement tous les nouveaux graffs sous bâche.
- [ ] La console affiche les 5 files avec leur nombre de cas, ouvre la fiche complète d'un cas et applique chaque action.
- [ ] Chaque décision envoie au joueur un message issu d'un modèle modifiable, ou un message libre, et s'inscrit dans le journal.
- [ ] Seuls les e-mails de l'équipe accèdent à `/admin`, et un modérateur ne voit pas les actions réservées à l'admin.
- [ ] Chaque pochoir et chaque texture du dépôt a sa source et sa licence dans `assets/LICENCES.md`, et la page « Crédits » liste les auteurs à citer.
- [ ] Publier sur le mur principal coûte une bombe, le solde suit le registre, et un 4e graff dans la journée est refusé quelle que soit la source des bombes.
- [ ] 10 likes pondérés reçus donnent une bombe, dans la limite de 2 par jour et d'un stock de 3.
- [ ] Un brouillon et un graff publié s'exportent en image dans la galerie photo du téléphone, et le bouton Partager ouvre le menu de partage avec l'image et le lien.
- [ ] Le tutoriel se lance à la première visite, se passe et se rejoue depuis le menu.
- [ ] Toutes les tables portent `wall_id`, les tracés contiennent le temps de chaque point, et les tracés d'un graff effacé restent dans R2.
- [ ] La page B2B enregistre les demandes « Être prévenu », consultables dans la console.

## Points ouverts

- Valeurs des paramètres : celles de ce document sont des valeurs de départ, à ajuster après une ou deux semaines d'observation.
- Noms des 16 zones et répartition des 4 surfaces sur le mur de lancement.
- Nom de domaine et identité visuelle du site.
- Liste des 15 à 20 testeurs pour le test fermé Google Play.
- Validation juridique des conditions d'utilisation et de la politique de confidentialité.
- Direction visuelle à travailler ensemble : style des pochoirs, rendu des surfaces, interface, logo.
- Service d'authentification des membres : Firebase Authentication ou Supabase Auth.
- Textes des modèles de message de la console.
- Structure légale pour encaisser (indépendant ou société, TVA) : à créer avant tout paiement, pas avant le MVP.

## Sources

- [Limites des Durable Objects, Cloudflare](https://developers.cloudflare.com/durable-objects/platform/limits/)
- [Tarifs des Durable Objects, Cloudflare](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Exigences de test pour les nouveaux comptes développeur personnels, Google Play](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Licence Poly Haven](https://polyhaven.com/license)
- [Licence ambientCG](https://docs.ambientcg.com/license)
- [Licence Tabler Icons](https://tabler.io/license)
- [Licence game-icons.net](https://game-icons.net/about.html)
- [FAQ de la SIL Open Font License](https://openfontlicense.org/ofl-faq/)

## Décisions

| Date | Décision |
| --- | --- |
| 2026-12-16 | Plan du MVP validé en 8 étapes : 0 fondations, 1 moteur de rendu (bac à sable), 2 règles du jeu et tests, 3 mur en local, 4 serveur en ligne, 5 vie du mur, 6 modération et console, 7 fil, 8 finitions et lancement public. |
| 2026-12-16 | Ajout d'une « alpha entre proches » à la fin de l'étape 4 : mur en ligne à accès restreint, sans modération, pour vérifier que le jeu est amusant. Le public n'y accède qu'après l'étape 8. |
| 2026-12-16 | Un visiteur peut sortir de la validation sous bâche, comme un compte : après NB\_GRAFFS\_CONFIANCE = 3 graffs validés sans refus, confiance attachée à son jeton. |
| 2026-12-16 | Projet rangé dans les Labos, genre Labo + (piste rentable assumée). |
| 2026-12-16 | Quotas gratuits vérifiés sur les pages officielles : voir `docs/QUOTAS_GRATUITS.md`. Point d'attention : un Worker gratuit n'a que 10 ms de calcul par requête, la vérification d'un graff (encre, cellules) doit tenir dans ce temps. |
| 2026-12-16 | Étape 1 : les 10 pochoirs du MVP sont des formes SVG écrites en code (`packages/engine/src/pochoirs.ts`) et les 4 surfaces sont générées par programme (`packages/engine/src/surfaces.ts`), propriété du projet. L'alphabet est provisoire (lettres en barres de 5 × 7) : le style définitif sera choisi lors du travail sur le visuel. |
| 2026-12-16 | Dépôt GitHub public : les aperçus du mur (GitHub Actions) restent gratuits sans limite, et le projet pourra être montré à d'autres. Un dépôt public peut redevenir privé plus tard, mais ce qui a été publié a pu être copié entre-temps. |
| 2026-12-16 | Pochoirs du bac à sable : poignée dans le coin du carton pour agrandir, rapetisser et tourner, pincement à deux doigts sur téléphone. Plus de pochoirs : au catalogue complet de la V1.5, dessinés pendant le travail sur le visuel. |
| 2026-12-16 | Étape 2 : la géométrie du spray (position des jets, accumulation, coulures) est dans `packages/rules`, utilisée à l'identique par le moteur de dessin et par le serveur. Le serveur calcule ainsi, sans dessiner, les cases touchées par un graff (coulures et pochoirs compris) et la surface pulvérisée. Un test dessine des graffs variés et vérifie qu'aucun pixel peint ne sort des cases calculées. Ce calcul est prudent : environ la moitié des cases réservées reçoivent réellement de la peinture. |
| 2026-12-16 | Choix provisoires, à valider par l'utilisateur : (1) coût en encre = largeur de la buse × chemin parcouru + un disque de buse par seconde de pulvérisation sur place (paramètre ENCRE_DUREE_SUR_PLACE = 1 000 ms). (2) Une tranche de 10 likes qui tombe sur un plafond (2 bombes gagnées par jour, stock de 3) est consommée sans donner de bombe. |
| 2026-12-16 | Vérifier un graff de 20 000 points prend 4 à 9 ms sur le PC de développement, près de la limite de 10 ms d'un Worker gratuit. À l'étape 4, la vérification sera faite dans le Durable Object de la zone si sa limite de calcul est plus large (à vérifier sur la page officielle), sinon le calcul sera optimisé. |
| 2026-12-16 | Immunité de départ portée de 2 h à 6 h (IMMUNITE\_DEPART), pour ne pas frustrer les joueurs. |
| 2026-12-16 | Avec un pochoir, seule la peinture qui atteint le mur (dans la découpe) coûte de l'encre, pas celle tombée sur le carton. Le serveur le calcule grâce à une carte de découpe de 32 × 32 par pochoir, générée à partir des formes (`packages/rules/src/masques-pochoirs.ts`). |
| 2026-12-16 | Plafond des bombes gagnées confirmé : une tranche de 10 likes qui tombe sur le plafond ne donne pas de bombe. Le nombre de likes par bombe (BOMBE\_PAR\_LIKES) augmentera avec le nombre de joueurs : large au début, plus strict ensuite. |
| 2026-12-16 | Enregistrements git signés avec l'adresse anonyme GitHub de l'utilisateur (compte bendi313), pas son adresse personnelle. |
| 2026-12-16 | Mise en ligne du site par `Mettre en ligne.bat` (Cloudflare Pages), pour essayer sur téléphone sans dépendre du wifi local. |
| 2026-12-16 | Étape 3 : le mur est affiché avec PixiJS. Chaque graff est dessiné dans un fil de calcul séparé (Web Worker), en deux finesses : une image réduite au quart pour la vue de loin, une image nette quand on zoome (40 au plus en même temps). On ne peint qu'à partir du zoom 1 (un pixel d'écran par pixel du mur). Un « serveur local » dans le navigateur (données dans IndexedDB) tient lieu de serveur jusqu'à l'étape 4 ; il recalcule les cases et refuse une publication qui ne correspond pas. |
| 2026-12-16 | Mur principal provisoire dans `config/wall.json` : 8 192 × 8 192 px, 16 zones de 2 048 px aux noms provisoires (Tunnel, Quartier Néon…), 37 pans de surfaces. Noms et dessin des surfaces à revoir avec l'utilisateur. |
| 2026-12-16 | Fresques : les graffs d'un joueur ne verrouillent aucune case pour lui-même. Il peut coller ou superposer ses propres graffs ; les autres joueurs gardent la protection habituelle. Le serveur applique la même règle. À valider par l'utilisateur après essai. |
| 2026-12-16 | Image modèle : un joueur peut afficher une image à lui en transparence sous son brouillon, pour peindre par-dessus. Elle reste sur son appareil, n'est jamais envoyée ni publiée. L'import d'images publiées est reporté (pistes dans `PISTES_EVOLUTION.md`, « Importer des images »). |
| 2026-12-16 | Ergonomie du mur : boutons de zoom − et + (pour les écrans sans molette ni pincement), et bouton « Mes graffs » qui amène tour à tour sur chacun de ses graffs. |
| 2026-12-16 | Étape 4 : un seul Worker Cloudflare sert le site (fichiers statiques, gratuits et illimités d'après la page officielle des Workers vérifiée le 16 décembre 2026), l'API et le Durable Object du mur. Cloudflare Pages n'est plus utilisé : une seule adresse, et le cookie de session reste sur le même site. |
| 2026-12-16 | Étape 4 : un Durable Object par mur au MVP (au lieu d'un par zone). Un graff peut chevaucher deux zones ; avec un seul objet, la vérification des cases protégées reste simple et sans conflit. Un objet suffit largement pour l'alpha et le lancement ; on découpera par zone si la charge l'exige. Les joueurs (encre, bombes) sont gardés dans ce même objet, D1 viendra avec les comptes membres (V1.5). |
| 2026-12-16 | Étape 4 : le cœur du serveur (`packages/serveur`) est le même code dans Cloudflare et dans le mode local du navigateur, pour qu'une règle ne soit écrite et testée qu'une fois. |
| 2026-12-16 | Alpha entre proches : on entre avec un pseudo et un code d'invitation (secret CODE_ALPHA, modifiable par `Changer le code alpha.bat`). Le jeton du joueur est signé par le serveur (HMAC) et rangé dans un cookie protégé. Turnstile (captcha invisible) sera ajouté avant l'ouverture au public. |
| 2026-12-16 | Tracés envoyés et stockés en binaire compact (9 octets par point, en base64), conformément au modèle de données. |
| 2026-12-16 | Temps de calcul d'un Durable Object en plan gratuit : la page officielle des limites est contradictoire (30 s, ou « comme les Workers », soit 10 ms). À mesurer pendant l'alpha dans le tableau de bord Cloudflare avec un gros graff ; optimiser le calcul de l'empreinte si besoin. |
| 2026-12-16 | En ligne, l'état du joueur (encre, bombes) est relu chaque minute et après chaque action, pas toutes les 3 secondes, pour rester loin du quota de 100 000 requêtes par jour. |
| 2026-12-17 | Encre multipliée par 12 (PX2\_PAR\_UNITE\_ENCRE : 1 000 → 12 000 px² par unité) : un réservoir plein permet de remplir tout le cadre maximal d'un graff (1 024 × 1 024 px), pour que les joueurs aient l'impression de peindre beaucoup. Demande de l'utilisateur après essai. |
| 2026-12-17 | Le brouillon n'enregistre pas les points trop rapprochés (moins de 2 px et moins de 16 ms après le précédent) : le dessin est le même, le graff pèse moins lourd et sa vérification par le serveur est plus rapide. Un message prévient quand un graff atteint POINTS\_MAX\_GRAFF. |
| 2026-12-17 | Image modèle : visible seulement en mode dessin, encadrée en pointillés avec la mention « visible par toi seul, jamais publié », déplaçable et orientable avec une poignée comme les pochoirs, et cachée automatiquement après chaque publication. |
| 2026-12-17 | Boutons Explorer, Peindre, Placer et Outils regroupés en bas à gauche, le panneau des outils s'ouvre juste au-dessus. Publier reste à droite. |
| 2026-12-17 | Étape 5 : liens partageables `/g/{id}` (caméra centrée sur le graff, fiche « Soutiens ce graff ») et `/@x,y,zoom`. La page `/g/{id}` porte l'aperçu pour les réseaux sociaux (titre, immunité restante, image), lisible sans session. |
| 2026-12-17 | Étape 5 : bouton Partager (menu de partage du téléphone avec l'image et le lien, sinon lien copié) et images téléchargeables, carrée et verticale (stories), d'un graff publié ou du brouillon. Rendu sur l'appareil par le moteur, sans coût serveur. Le graff est montré seul sur son morceau de mur, sans les graffs voisins des autres. |
| 2026-12-17 | Étape 5 : le robot de rendu (GitHub Actions, aux minutes 7 et 37 de chaque heure) calcule l'aperçu des zones qui ont changé et l'image de partage des nouveaux graffs, avec le même code de composition que le navigateur (`packages/engine/src/composition.ts`). Les images sont rangées dans la base SQLite du Durable Object (table `apercus`), pas dans R2 : R2 n'est pas nécessaire au MVP et son activation n'est pas vérifiée (moyen de paiement demandé ?). Le robot s'authentifie par une clé (CLE\_ROBOT). |
| 2026-12-17 | Étape 5 : de loin, la page affiche l'aperçu de chaque zone et ne dessine plus un par un les graffs qu'il contient déjà ; les graffs plus récents que l'aperçu restent dessinés par-dessus. |
| 2026-12-17 | Aplatissement reporté (le cahier le permet au MVP) : à faire si le nombre de graffs actifs par zone devient gênant. |
| 2026-12-17 | À faire avant l'ouverture au public : la page télécharge encore tous les graffs du mur au démarrage. Il faudra ne charger que les graffs des zones proches de l'écran (la vue de loin passe déjà par les aperçus). |
| 2026-12-17 | Fond gratuit : l'artiste choisit une couleur (palette ou roue) qui remplit tout le rectangle de cases autour de son dessin, sous la peinture, pour peindre couche par couche. Demande de l'utilisateur. Le fond grandit avec le dessin ; il se choisira dans le cadre réservé quand on choisira l'emplacement avant de peindre. |
| 2026-12-17 | L'encre paie la place occupée sur le mur (les cases du graff), et non plus la peinture pulvérisée : repasser au même endroit ne coûte rien, « un graff fini, une bombe, et sa taille fixe l'encre » (demande de l'utilisateur). PX2\_PAR\_UNITE\_ENCRE = 16 384 : un réservoir plein suffit au plus grand graff possible, coulures comprises, et un graff ne coûte jamais plus qu'un réservoir. Un graff avec fond paie tout son rectangle : sinon quatre points aux coins et un fond réserveraient 1 024 × 1 024 px presque gratuitement. |
| 2026-12-17 | Image modèle : bouton « Masquer le modèle » / « Montrer le modèle » à côté des modes, en dessin, pour voir le rendu sans elle en un geste. |
| 2026-12-17 | Étape 6 : bâche, vote des modérateurs, signalements (graff et joueur), contestation, messages aux joueurs, journal et réglages vivent dans le Durable Object du mur (tables `decisions` et `reglages` en plus), comme les graffs et les joueurs. D1 reste prévu avec les comptes membres (V1.5). |
| 2026-12-17 | Étape 6 : accès à la console par un code admin secret (CODE\_ADMIN, `Changer le code admin.bat`) qui fait de son joueur un admin ; le rôle est gardé et revérifié par le serveur à chaque demande. Cloudflare Access (cahier) n'est pas utilisé au MVP : l'équipe n'a pas encore d'adresses e-mail dédiées, et la gratuité et le fonctionnement d'Access sur une adresse .workers.dev sont à vérifier. À reconsidérer avant l'ouverture au public. |
| 2026-12-17 | Étape 6 : un graff sous bâche n'est jamais envoyé en clair à un autre que son auteur, ni au robot de rendu, ni dans l'aperçu des réseaux sociaux (le serveur filtre, la page ne fait qu'afficher). Les modérateurs le voient dans la console, onglet « À valider ». |
| 2026-12-17 | Étape 6 : seules les décisions de l'équipe (admin) vont au journal ; les avis des modérateurs et les signalements figurent dans l'historique de chaque cas. Les modérateurs ne voient que l'accueil, « À valider » et la lecture des cas. |
| 2026-12-17 | Étape 6 : paramètres ajoutés SEUIL\_SIGNALEMENT\_MITIGE (2) et DELAI\_SIGNALEMENT\_MITIGE (24 h) pour la file « Signalements mitigés ». TAILLE\_CELLULE et TAILLE\_ZONE ne se changent pas depuis la console (les graffs existants en dépendent). Action « Garder » : l'admin remet à zéro le score de signalement d'un graff qu'il juge correct. |
| 2026-12-17 | Étape 6, reporté : la bombe gagnée pour 20 votes de modération alignés, et le signal « comptes possiblement liés » (il viendra avec les comptes membres). Au MVP tout le monde signale avec le poids visiteur (0,25) : il faut 20 signalements pour masquer un graff ; pour l'alpha entre proches, SEUIL\_SIGNALEMENT peut être baissé dans la console. |
