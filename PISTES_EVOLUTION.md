# Graff Wall — Pistes d'évolution (conception)

Document de conception du 8 décembre 2026, décisions prises le 8 décembre 2026

Document de réflexion, séparé du cahier des charges V1. Rien ici n'est encore décidé : les choix retenus seront reportés dans la V1 après discussion.

## Système de bombes

Chaque graff publié coûte une bombe. On en reçoit une gratuite par jour, on en gagne grâce aux likes, et on peut en acheter au plus une par jour comme coup de pouce. La bombe limite le nombre de graffs, et la jauge d'encre de la V1 limite toujours leur taille.

### Règles proposées

| Règle | Valeur de départ |
| --- | --- |
| Bombe gratuite | 1 par jour, à minuit heure de Bruxelles |
| Stock maximum de bombes gratuites et gagnées | 3 |
| Lancement (mur encore vide) | 3 bombes gratuites par jour pendant les premières semaines |
| Graff refusé par la modération | Bombe perdue |
| Brouillon abandonné | Gratuit : la bombe n'est débitée qu'à « Publier » |

### Bombes gagnées

| Action | Gain | Plafond |
| --- | --- | --- |
| 10 likes pondérés reçus sur ses graffs | 1 bombe | 2 bombes gagnées par jour, toutes sources confondues |
| Graff entré au Hall of Fame | 2 bombes |  |
| 7 jours d'activité d'affilée | 1 bombe | Une fois par semaine |
| 20 votes de modération alignés sur la décision finale | 1 bombe | Modérateurs uniquement |
| Première participation au défi du jour | 1 bombe | Une fois par jour |

Anti-triche : les likes venant de comptes repérés comme liés à l'auteur ne comptent pas pour les bombes. Les likes de visiteurs comptent pour un tiers, comme pour l'immunité.

### Coup de pouce payant

- **Achat ponctuel** : une bombe à l'unité, au plus une par jour, quel que soit le stock.
- **Abonnement Supporter** : une bombe en plus chaque jour (pas cumulable avec l'achat ponctuel), un badge, les encres premium.
- **Garde-fou** : un graff peint avec une bombe payée suit exactement les mêmes règles (immunité, usure, validation). Personne ne peut dépasser 2 graffs payés par jour.
- **Prix indicatifs** : 0,99 € la bombe, 2,99 € par mois l'abonnement.

### Technique

- Table `bombes_mouvements` dans D1 : joueur\_id, quantité (+ ou −), raison, référence (graff, achat), créé\_le. Le solde est la somme des mouvements : on peut tout tracer, rembourser ou corriger depuis la console.
- La bombe gratuite du jour est calculée à la demande (dernière attribution + date du jour), sans tâche planifiée.
- Paiements : Stripe sur le web, facturation Google Play dans l'application Android. Un achat confirmé crée un mouvement « achat ».
- L'achat et l'abonnement supposent une structure légale pour encaisser (indépendant ou société, TVA). À prévoir avant d'activer le paiement.

## Socle à préparer dès le MVP

Cinq choix techniques ne coûtent presque rien au MVP mais évitent de tout réécrire le jour où crews, battles ou B2B arrivent. Ce sont les seuls éléments de ce document à intégrer tout de suite dans la V1.

| Choix | Ce que ça change au MVP | Ce que ça permet ensuite |
| --- | --- | --- |
| Un identifiant `wall_id` partout | Chaque graff, zone, vote et paramètre porte le mur auquel il appartient. Le MVP n'a qu'un mur : `main`. | Murs d'événement, arène de battle, murs privés, murs liés à des lieux, sans migration. |
| Des règles par mur | Les paramètres du jeu sont lus pour un mur donné, avec repli sur les valeurs globales. | Un mariage sans usure, un festival sans dislikes, une école en validation `tous`. |
| Des rôles par mur | Le rôle `admin` ou `moderateur` est attaché à un mur (ou à tous). | Un client B2B modère son propre mur sans accès au reste. |
| Un registre de mouvements | Bombes et encre passent par une table de mouvements, pas par un simple compteur. | Achats, remboursements, récompenses de battle, cadeaux d'événement. |
| Le rendu vectoriel haute définition | Le moteur sait dessiner un graff à n'importe quelle échelle (×1, ×4, ×8). | Tirages physiques nets, affiches d'événement, aperçus de partage. |

Coût estimé au MVP : une colonne et un index de plus par table, et un paramètre d'échelle dans le moteur. Le reste du MVP ne change pas.

## Crews

Un crew est une équipe de 2 à 12 graffeurs qui signent ensemble, peignent à plusieurs et se disputent les quartiers du mur. C'est le moteur de rétention le plus fort : on revient pour son équipe, pas seulement pour soi.

### Règles

- **Création** : par un membre inscrit depuis au moins 7 jours. Nom unique, tag de 2 à 4 lettres (A–Z, 0–9), couleur.
- **Adhésion** : sur invitation du chef ou d'un adjoint. Un joueur n'appartient qu'à un crew à la fois. Après un départ, 7 jours d'attente avant d'en rejoindre un autre.
- **Tag de crew** : un pochoir généré à partir du tag, utilisable uniquement par les membres. Le nom et le tag passent par la validation des modérateurs.
- **Pas de discussion libre** au début : des réactions et des signaux prédéfinis (« viens peindre », « à sauver », « bien joué »). Un chat libre demanderait une modération bien plus lourde.

### Territoires

- Chaque zone du mur a un score par crew : la somme, sur 7 jours glissants, des cellules couvertes par ses graffs actifs, pondérée par leurs likes.
- Le crew en tête « tient » la zone : son tag et sa couleur apparaissent sur la mini-carte, et un classement hebdomadaire est publié.
- Tenir une zone ne donne aucun avantage de jeu (ni immunité, ni encre). C'est du prestige, pour ne pas décourager les joueurs solos.
- Le score est recalculé par chaque Durable Object de zone quand un graff change d'état.

### Graff collectif

1. Un membre ouvre un atelier sur un emplacement libre et invite jusqu'à 4 membres de son crew.
2. Chacun peint en direct dans le même brouillon et voit les gestes des autres.
3. L'initiateur publie. Le graff coûte 1 bombe à l'initiateur, et chaque participant paie l'encre de ses propres tracés.
4. Le graff est signé par tous les participants. Les likes reçus comptent pour chacun dans le calcul des bombes gagnées.

Technique : un Durable Object « Atelier » par graff collectif, avec WebSocket, qui diffuse les tracés en cours. Il disparaît à la publication ou après 2 h d'inactivité. Les cellules de l'emplacement sont réservées pendant l'atelier, comme sous une bâche.

### Données

| Table | Champs principaux |
| --- | --- |
| crews | id, nom, tag, couleur, chef\_id, cree\_le, statut |
| crew\_membres | crew\_id, joueur\_id, role (chef, adjoint, membre), rejoint\_le |
| crew\_invitations | crew\_id, joueur\_id, invite\_par, expire\_le |
| territoires | wall\_id, zone\_id, crew\_id, score, calcule\_le |
| graff\_auteurs | graff\_id, joueur\_id (pour les graffs collectifs) |

Modération : le crew entier peut être suspendu depuis la console. Le chef reçoit les messages de l'admin pour le crew.

## Battles et défi du jour

Le défi du jour donne une raison de revenir chaque jour, et la battle hebdomadaire crée un événement qu'on partage. Les deux réutilisent le mur, le fil et les bombes : peu de technique nouvelle.

### Défi du jour

- Chaque jour à minuit : un thème et une contrainte. Exemples : « Trois couleurs seulement », « Pochoir étoile obligatoire », « Sur plaque de métal », « Moins de 256 px ».
- À la publication, l'auteur coche « Je participe au défi ». Le serveur vérifie la contrainte à partir des tracés (couleurs utilisées, pochoirs, surface sous le graff, taille).
- Les graffs du défi ont un badge et leur propre onglet dans le fil. Le classement du jour se fait aux likes pondérés sur 24 h.
- Première participation du jour : +1 bombe. Gagnant du jour : badge et entrée directe dans le fil des tendances.
- Les défis se planifient 30 jours à l'avance depuis la console (table `defis` : date, thème, type de contrainte, valeur).
- Faisable en V1.5, juste après le MVP : c'est surtout de la configuration et une vérification côté serveur.

### Battles

1. **Annonce** (lundi) : thème de la semaine, inscriptions ouvertes jusqu'à mercredi. Membres inscrits depuis au moins 7 jours.
2. **Peinture** (mercredi à vendredi) : chaque participant reçoit un panneau de 1 024 × 1 024 px sur le mur « Arène » de la semaine. Un seul graff par panneau, sans coût de bombe.
3. **Vote** (samedi et dimanche) : le fil propose des duels, deux panneaux côte à côte, et on choisit son préféré. Les auteurs restent anonymes jusqu'à la fin du vote.
4. **Résultats** (lundi) : classement, time-lapse de l'arène, récompenses. L'arène passe en lecture seule et reste consultable.

Classement : chaque duel met à jour un score Elo (départ 1 000, facteur K = 32). Le fil choisit en priorité les paires les moins comparées et de score proche. Un votant ne voit jamais deux fois la même paire et ne vote jamais sur son propre panneau.

Récompenses proposées : 5 bombes au premier, 3 au deuxième, 2 au troisième, un pochoir exclusif pour le gagnant et un badge de saison. Plus tard, des battles de crews (un panneau par crew, 3 à 5 joueurs dessus en graff collectif).

Anti-triche : votes réservés aux membres de plus de 7 jours, comptes liés exclus, l'admin peut annuler des votes depuis la console.

| Table | Champs principaux |
| --- | --- |
| battles | id, wall\_id (arène), theme, debut, fin\_inscriptions, fin\_peinture, fin\_vote, statut |
| battle\_participants | battle\_id, joueur\_id, panneau, graff\_id, elo, nb\_duels |
| battle\_duels | battle\_id, votant\_id, gagnant\_id, perdant\_id, cree\_le |
| defis | date, theme, contrainte\_type, contrainte\_valeur |

## Murs pour événements (B2B)

Un client loue un mur privé pour son événement : ses invités peignent depuis leur téléphone, le mur est projeté sur grand écran, et le client repart avec une affiche et un time-lapse. Le lancement attend une notoriété suffisante, mais la page d'attente et le socle technique se préparent dès maintenant.

### Offres envisagées

| Offre | Durée | Invités | Prix indicatif |
| --- | --- | --- | --- |
| Fête (anniversaire, mariage) | 1 à 3 jours | Jusqu'à 150 | 49 à 99 € |
| Entreprise (team building, salon) | 1 à 5 jours | Jusqu'à 500 | 199 à 499 € |
| Festival, événement public | 3 à 10 jours | Illimité | Sur devis |
| École, association | Un trimestre | Une classe ou un groupe | Tarif réduit |

### Fonctionnalités du mur client

- **Préréglages de règles** : « Bienveillant » (pas de dislike, pas d'usure, pas de recouvrement), « Street » (règles du mur public), « Personnalisé ».
- **Habillage** : surfaces au choix, couleurs, et un cartouche réservé pour le logo du client. C'est la seule image importée autorisée : non peignable, validée par l'admin, droits garantis par le client dans le contrat.
- **Pochoirs dédiés** : initiales des mariés, logo simplifié de l'entreprise, à partir des fichiers fournis par le client et validés.
- **Accès invités** : lien et QR code, avec un code optionnel. Pas de compte : un jeton visiteur limité à ce mur.
- **Mode projection** : plein écran pour vidéoprojecteur, la caméra se déplace seule vers les graffs qui viennent d'être publiés.
- **Console client** : la console d'administration limitée à son mur (validation, masquage, règles, liste des invités).
- **Livrables** : affiche haute définition (PNG et PDF) grâce au rendu vectoriel, time-lapse vidéo, galerie en ligne conservée un an.

### Technique

- Table `murs` : id, type (public, arène, evenement, prive, lieu), proprietaire\_id, config (règles, surfaces, dimensions), debut, fin, statut. Le mur public du MVP en est simplement la première ligne.
- Tables `clients` (société, TVA, contact) et `commandes` (offre, montant, statut, facture).
- Paiement par Stripe Checkout sur le site web. Vendu hors application, il échappe à la commission Google Play.
- Time-lapse vidéo : généré par GitHub Actions avec le moteur de rendu et ffmpeg, déposé dans R2.
- Charge : un événement de 500 invités tient sur un mur de quelques zones, donc quelques Durable Objects. Le premier client payant justifie de passer au plan Workers Paid (environ 5 $ par mois).

### À préparer avant le lancement B2B

1. Une page « Graff Wall pour vos événements » avec un formulaire « Être prévenu », en ligne dès le MVP. Elle mesure l'intérêt sans rien coûter.
2. Deux ou trois événements pilotes gratuits (une fête, une école, un petit festival local) pour obtenir photos, vidéos et témoignages.
3. Une structure légale pour facturer, des conditions générales de vente et un contrat type.

## Tirages physiques et murs reliés à des lieux

Ces deux pistes font sortir Graff Wall de l'écran. Les tirages transforment un graff aimé en objet vendu, avec une part pour l'artiste. Les murs liés à des lieux relient le mur numérique à de vrais endroits, et ouvrent des partenariats avec des villes, des festivals ou des commerces.

### Tirages physiques

- **Graffs éligibles** : Hall of Fame, ou plus de 50 likes pondérés, et seulement si l'auteur a coché « Autoriser les tirages » sur ce graff.
- **Produits** : affiche A3 et A2, autocollant, t-shirt. Le graff est rendu en haute définition à partir de ses tracés, sur sa surface d'origine ou sur fond blanc.
- **Fabrication et envoi** : un service d'impression à la demande avec API (Printful, Gelato ou équivalent, à comparer sur prix et livraison en Europe). Aucun stock.
- **Parcours** : bouton « Commander un tirage » sur le graff, paiement Stripe sur le site, fichier HD généré puis envoyé au service d'impression, suivi de commande par e-mail.
- **Part de l'artiste** : par exemple 20 % de la marge. Au début, versée en bombes ou en crédits boutique. Le versement en argent (Stripe Connect) suppose de vérifier l'identité, l'âge et les obligations fiscales de l'artiste : à faire plus tard.
- **Droits** : l'activation des tirages vaut licence non exclusive de reproduction, écrite dans les conditions d'utilisation. L'auteur peut la retirer pour les commandes futures.

Technique : table `tirages_commandes` (graff\_id, produit, acheteur, montant, statut, id chez l'imprimeur). Rendu HD par GitHub Actions déclenché à la commande, fichier déposé dans R2.

### Murs reliés à des lieux

- Un mur de type `lieu` porte une position (latitude, longitude) et un rayon, par exemple 200 m autour d'un festival, d'une place ou d'un bar partenaire.
- **Accès** : un QR code affiché sur place ouvre le mur. Tout le monde peut le regarder à distance, mais on ne peut peindre que sur place.
- **Vérification sur place** : soit un QR code qui change chaque jour (affiché sur un écran), soit une vérification ponctuelle de la position du téléphone au moment de publier. La position n'est pas conservée.
- **Partenaires possibles** : villes et leurs murs d'expression libre, festivals, offices du tourisme, musées, bars et salles de concert.
- **Usages** : le jumeau numérique d'un vrai mur de graffiti légal, un livre d'or géant pour un lieu touristique, une chasse aux murs dans une ville avec un badge par mur peint.

Limites : une fausse position reste possible avec des outils spécialisés, ce qui est acceptable pour un jeu. Les partenariats se concluent un par un, donc c'est une piste de croissance, pas de lancement.

## Feuille de route et seuils

On passe à la phase suivante sur des chiffres, pas sur des dates. Le B2B ne s'ouvre qu'au troisième seuil, mais sa page d'attente et son socle technique sont prêts dès le MVP.

| Phase | Contenu | Seuil pour ouvrir la phase suivante |
| --- | --- | --- |
| MVP | Mur, spray, pochoirs, likes, dislikes, bâche, fil, console admin, bombes, page B2B d'attente | 100 actifs par semaine, rétention J7 ≥ 15 % |
| V1.5 | Défi du jour, comptes membres, Hall of Fame, Google Play | 500 actifs par semaine, 200 graffs par jour |
| V2 | Crews et territoires, graff collectif, battles hebdo, coup de pouce payant | 2 000 actifs par semaine, 2 pilotes B2B réussis |
| V3 · B2B | Murs événements, tirages physiques, murs liés à des lieux | |

Un joueur actif est un joueur qui a publié ou voté dans la semaine. La rétention J7 est la part des nouveaux joueurs revenus 7 jours après leur arrivée. Ces seuils sont des propositions, à ajuster une fois les premières mesures en main. Un pic viral (une vidéo qui décolle, un article) peut justifier d'avancer une phase.

## Trois améliorations supplémentaires

Une pour la viralité, une pour la qualité des graffs, une pour l'immersion. Les trois coûtent peu car elles réutilisent le moteur de rendu, et la première demande une petite précaution dès le MVP.

### 1. Chaque graff a sa vidéo de création

On rejoue la création d'un graff geste par geste, en accéléré, au format vertical 9:16 des Stories et de TikTok. Elle se termine sur le graff fini, le lien et un QR code vers le mur. Le bouton « Partager ma création » devient le premier moteur de bouche-à-oreille : chaque partage montre le jeu en action.

- La vidéo est fabriquée sur le téléphone du joueur (enregistrement du canvas par le navigateur), sans coût serveur.
- La vidéo reprend le son du spray.
- **Précaution MVP** : enregistrer le temps de chaque point dans les tracés (quelques octets de plus). Sans ça, le rejeu ne peut pas reproduire le rythme réel du geste, et les graffs publiés avant ne pourront jamais avoir leur vidéo.

### 2. Atelier d'entraînement et tutoriel

- **Tutoriel de 60 secondes** à la première visite : un pochoir, un coup de spray, puis l'explication de l'immunité et des likes. Passable à tout moment.
- **Atelier privé** : un petit mur personnel, sur sa surface préférée, où l'on s'entraîne sans bombe ni encre. Rien n'est publié, tout reste sur l'appareil.
- Un brouillon d'atelier peut être placé sur le grand mur. Il passe alors par la publication normale et coûte une bombe.
- Effet attendu : des graffs plus soignés, moins de gribouillis, donc moins de travail de modération. Les nouveaux venus moins sûrs d'eux osent publier.

### 3. Immersion : agiter la bombe, jour et nuit

- **Agiter la bombe** : sur téléphone, secouer l'appareil avant de peindre fait cliqueter la bille, avec son et vibration. Un geste signature, très partageable. Toujours facultatif.
- **Son et vibration** : sifflement du spray qui suit la pression, petite vibration aux coulures. Désactivables.
- **Mur jour et nuit** : le soir (heure de Bruxelles), le mur s'assombrit, des lampadaires éclairent certaines zones, et les encres néon brillent. Le mur ne se ressemble pas à 18 h et à minuit, et les encres néon deviennent plus désirables.
- Technique : capteurs de mouvement du navigateur (autorisation demandée sur iPhone), couche d'éclairage dans PixiJS par-dessus le rendu, aucune donnée serveur.

## Galerie personnelle et republication

Chaque joueur garde pour toujours la galerie de tous ses graffs, même effacés ou recouverts, et choisit lesquels les autres voient sur son profil. Depuis cette galerie, il peut republier ou modifier un graff pour le prix d'une bombe, en repartant de ce qu'il a déjà fait.

### Galerie

- Elle contient tous les graffs publiés par le joueur, quel que soit leur état sur le mur : actif, estompé, recouvert, aplati. Chacun garde sa date, ses likes et sa durée de survie.
- **Visibilité par graff** : « Public » (visible sur le profil) ou « Privé » (visible par l'auteur seul). Par défaut : public.
- **À la une** : jusqu'à 6 graffs épinglés en haut du profil.
- Un graff refusé ou masqué par la modération reste dans la galerie de l'auteur, mais ne peut jamais être rendu public.
- L'auteur peut supprimer définitivement un graff de sa galerie. S'il est encore sur le mur, il en est aussi retiré.
- Elle remplace et étend le « Mon Book » de la V1.

### Republier ou modifier

1. Depuis la galerie, le joueur choisit « Repartir de ce graff ».
2. Le graff s'ouvre comme un brouillon contenant tous ses tracés d'origine. Le joueur peut en retirer, en ajouter, changer de place ou garder l'emplacement d'origine si ses cellules sont libres.
3. La publication coûte une bombe. L'encre n'est débitée que pour les tracés ajoutés (point à trancher, voir plus bas).
4. Le résultat est un nouveau graff : nouvelle immunité de départ, compteur de likes à zéro, lien « version 2 de… » vers l'original dans la galerie.
5. Si l'original est encore actif sur le mur et que le joueur garde le même emplacement, c'est une modification : l'original est retiré et la nouvelle version prend sa place.

### Garde-fous

- **Pas de transfert de likes ni d'immunité** vers la nouvelle version. Sinon, modifier un graff très aimé permettrait de le protéger indéfiniment.
- **Une republication par graff toutes les 24 h**, pour éviter qu'un joueur recopie le même graff partout.
- **Même validation qu'un nouveau graff** : sous bâche si l'auteur est encore en période de validation.
- **Un graff refusé ne peut pas être republié** tel quel. Le serveur compare les tracés : au moins 30 % de tracés nouveaux ou retirés, sinon refus automatique.
- Les graffs collectifs ne sont republiables que par l'initiateur, et la nouvelle version est signée par lui seul.

### Technique

- Les tracés d'un graff sont conservés après son effacement : archivés dans R2 (un fichier compressé de quelques kilo-octets par graff), tandis que la zone du mur ne garde que les graffs actifs.
- Nouveaux champs : `graffs.parent_id` (version précédente), `graffs.version`, `galerie.visibilite` (public, prive), `galerie.a_la_une`.
- Une page profil publique `/@pseudo` affiche les graffs publics, les graffs à la une, le crew et les badges.
- Proposition de phase : galerie avec visibilité en V1.5 (elle demande des comptes membres), republication dans la même phase. Les tracés doivent être archivés dès le MVP, sinon les premiers graffs effacés seront perdus.

## Idées à étudier

Idées proposées par l'utilisateur après le cahier V1, pas encore décidées ni placées dans une phase.

### Coopération entre artistes (idée du 16 décembre 2026)

Un joueur propose à l'auteur d'un graff une amélioration de ce graff. L'auteur la regarde et choisit :

- **l'accepter sur le mur** : la version améliorée remplace l'original à sa place, signée par les deux ;
- **l'accepter dans sa galerie seulement** : la version améliorée rejoint la galerie de l'auteur (et celle du contributeur), sans toucher au mur ;
- **la refuser** : rien ne change, le contributeur garde son essai dans sa galerie privée.

Points à trancher : coût pour le contributeur (une bombe ? de l'encre seulement pour ses tracés ?), sort des likes et de l'immunité de l'original (la règle de la republication dit : pas de transfert), délai de réponse de l'auteur, limite de propositions par graff pour éviter le harcèlement, modération de la proposition. Proche de la republication (V1.5) et du graff collectif (V2), dont elle peut réutiliser le socle : brouillon partant des tracés d'origine, signature à plusieurs (`graff_auteurs`).

### Choisir l'emplacement avant de peindre (idée du 16 décembre 2026)

L'utilisateur pense qu'à terme on choisira l'endroit d'abord : on regarde ce qui entoure, on choisit ses couleurs selon le contraste, puis on peint. Proposition : en mode Peindre, un premier appui pose un cadre (taille maximale d'un graff) que l'on peut déplacer ; la peinture ne sort pas du cadre ; une pipette prend une couleur du mur pour faire des raccords ou chercher le contraste. À décider après les essais du mur sur la machine.

### Fresques et grands formats (idée du 16 décembre 2026)

But : permettre une œuvre faite de plusieurs graffs, ou un graff plus grand qui utilise plusieurs bombes.

- Fait le 16 décembre 2026 : les graffs d'un joueur ne lui bloquent aucune case. Il peut donc coller un deuxième graff au premier, ou le faire déborder dessus, pour composer une fresque. Pour les autres joueurs, la marge prudente autour de chaque graff reste.
- À étudier : un « grand format » qui coûte 2 ou 3 bombes et accepte un cadre de 2 048 px au lieu de 1 024, avec plus d'encre. À régler avec le serveur de l'étape 4 (temps de calcul de la vérification).
- À étudier : relier les graffs d'une fresque (un lien « fait partie de… ») pour qu'un like sur l'un profite aux autres et qu'ils s'effacent ensemble.

### Importer des images (idée du 16 décembre 2026)

Demande : laisser les artistes qui dessinent sur tablette, dans d'autres logiciels, montrer leur travail. Risques : images prises sur Internet (droit d'auteur), images générées par IA, contenus choquants, et rupture avec le principe du mur (tout le monde peint à la bombe, à égalité). Le stockage d'images coûte aussi de la place (quota gratuit), et le serveur ne pourrait plus recalculer un graff à partir de ses gestes.

Pistes, de la plus sûre à la plus risquée :

1. **Image modèle (faite le 16 décembre 2026).** L'artiste charge son croquis, qui s'affiche en transparence sous sa peinture, sur son appareil seulement. Il repeint par-dessus à la bombe. Rien n'est envoyé ni publié : aucun risque d'abus, et le graff reste un vrai graff.
2. **Pochoir personnel.** L'image devient une silhouette (noir et blanc) utilisée comme pochoir. Le graff reste peint à la bombe. Il faut une modération des formes (passage sous bâche, comme un graff de visiteur).
3. **Mur d'exposition à part.** Un mur séparé du mur principal pour les images importées, avec la mention « image importée », modération obligatoire avant affichage, une limite par semaine, et l'engagement d'en être l'auteur. Plus coûteux à tenir ; possible offre payante (Labo +).
4. **Lien vers un portfolio** dans le profil de l'artiste : simple, sans risque pour le mur.

Avis de Claude : garder 1 (fait), ajouter 4 avec les profils, étudier 2 en V1.5, et 3 seulement si une vraie demande apparaît.

### Idées du 16 décembre 2026 (soir)

- **Aperçu avant publication** : voir son graff avant de le publier, le faire pivoter et le déplacer un peu dans l'espace qui lui est réservé, sans l'agrandir. Prévu à l'étape 8 (finitions). Pivoter ou déplacer change les cases touchées : le serveur les recalcule comme pour tout graff.
- **Couleurs récentes et barre de couleurs favorites.** Prévu à l'étape 8.
- **Curseur en forme de bombe** sur ordinateur quand on peint. Prévu à l'étape 8. Rien sur téléphone (pas de pointeur visible).
- **Tutoriel guidé** : écran grisé, boutons mis en valeur (bombes, encre…), et points d'interrogation qui expliquent chaque élément. Prévu à l'étape 8 (le tutoriel fait partie des critères du MVP).
- **Bombes spéciales** : dorée, argentée, effets métalliques avec reflets, arc-en-ciel ; plus tard des catégories de bombes prêtes à l'emploi. Demande un ajout au moteur de dessin (un « effet » par tracé), sans changer les graffs existants. V1.5.
- **Outils de croquis** : stylo, crayon, pinceau, pour ceux qui dessinent bien sans maîtriser la bombe. La bombe reste le style principal ; ces outils seraient un autre style. À cadrer (mêmes règles d'encre ? mêmes murs ?). V1.5 ou plus tard.
- **Murs pleins** : quand il y aura foule, il faudra une autre gestion de la place (choisir l'endroit avant de peindre, réservation, murs supplémentaires). À penser avant l'ouverture au public.
- Vibration du téléphone : écartée pour l'instant.

## Décisions à prendre

Ces points sont à trancher ensemble avant de mettre à jour le cahier des charges V1. Les deux premiers concernent le MVP et sont les plus urgents.

- [ ] Intégrer le socle dès le MVP : `wall_id`, règles et rôles par mur, registre de mouvements, rendu haute définition, temps de chaque point dans les tracés.
- [ ] Adopter les bombes au MVP : 1 gratuite par jour (3 au lancement), stock de 3, gains par les likes.
- [ ] Valider le coup de pouce payant : 1 bombe achetable par jour, abonnement Supporter, plafond de 2 graffs payés par jour.
- [ ] Placer le défi du jour en V1.5, et crews et battles en V2.
- [ ] Valider les seuils de passage d'une phase à l'autre.
- [ ] Mettre en ligne la page B2B d'attente dès le MVP.
- [ ] Retenir tout ou partie des trois améliorations, et dans quelle phase.
- [ ] Choisir la structure légale pour encaisser (avant tout paiement).
- [ ] Archiver les tracés de chaque graff dès le MVP, pour que la galerie soit complète.
- [ ] Valider la galerie et la republication en V1.5, avec leurs garde-fous.
- [ ] Encre lors d'une republication : seulement pour les tracés ajoutés, ou pour le graff entier ?

### Décisions retenues

| Sujet | Décision |
| --- | --- |
| Socle technique dès le MVP | Oui, tout : `wall_id`, règles et rôles par mur, registre de mouvements, rendu HD, temps de chaque point, archivage des tracés. |
| Bombes au MVP | Oui : 1 gratuite par jour (3 au lancement), stock de 3, 1 bombe pour 10 likes, 2 gagnées par jour au maximum. Valeurs évolutives : le nombre de likes par bombe augmentera avec le volume de joueurs. |
| Coup de pouce payant | Les deux formules : 1 bombe à l'unité par jour et abonnement Supporter. Plafond de 2 graffs payés par jour. Activé quand la structure légale existe. |

| Sujet | Décision |
| --- | --- |
| Ordre des phases | Défi du jour en V1.5, crews et battles en V2. |
| Bombes du défi du jour | Quota séparé du mur principal : 1 graff de défi gratuit par jour, 1 second achetable. Hors du plafond du mur principal. Le gain « +1 bombe pour la première participation au défi » est supprimé. |
| Plafond du mur principal (confirmé) | 3 graffs par jour au maximum, toutes sources confondues : gratuite, gagnées par les likes, abonnement, achat à l'unité. |
| Seuils de phase | Validés : 100 actifs et 15 % de rétention J7, puis 500 actifs et 200 graffs par jour, puis 2 000 actifs et 2 pilotes B2B. |
| Page B2B d'attente | En ligne dès le MVP. |

| Sujet | Décision |
| --- | --- |
| Améliorations | Les trois retenues : tutoriel au MVP, vidéo de création et atelier en V1.5, immersion en V2. |
| Export et partage (ajout) | Export en image vers la galerie photo du téléphone, pendant la création et à la fin, gratuit. Bouton de partage vers Instagram, TikTok et les autres applications. Dès le MVP. |
| Encre d'une republication | Seulement pour les tracés ajoutés. Galerie et republication en V1.5. |
| Statut légal | Rien encore : à créer avant le premier paiement. |

Toutes les décisions sont prises. Elles sont reportées dans le cahier des charges V1.
