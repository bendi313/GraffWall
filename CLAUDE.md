# GraffWall — consigne pour Claude Code

Ce projet a été créé le 2026-12-08. Le cahier des charges V1 est fixé depuis le 2026-12-16. Rien n'est encore codé.
Lire aussi `..\CLAUDE.md` (consigne commune à tous les projets d'Applizzz).

## Au démarrage d'une séance

1. Lire `SUIVI.md`, puis `CAHIER_DES_CHARGES_V1.md`. C'est la référence du projet : sa première section, « Mode d'emploi pour le développement », donne les règles à suivre pour le code.
2. Pour le détail des versions suivantes (bombes, crews, battles, B2B, tirages), lire `PISTES_EVOLUTION.md`. Sa section « Décisions retenues » fait foi.
3. Lire `..\_Tableau-de-bord\vision.json` et `..\_Tableau-de-bord\pilotage.json`, sans les modifier.
4. À la première séance : dire en quelques lignes ce que tu as compris, signaler les points risqués, puis proposer un plan par étapes du MVP. Ne rien coder avant que l'utilisateur l'ait validé.

## Pendant tout le projet

- L'utilisateur n'est pas développeur de métier : expliquer en français clair, sans jargon.
- Construire le MVP d'abord, et rien d'autre tant que ses critères d'acceptation (fin du cahier) ne sont pas tous cochés. Ne pas passer à la phase suivante sans l'accord de l'utilisateur.
- Toute durée, tout seuil et toute taille du cahier est un paramètre de configuration côté serveur, jamais une valeur écrite en dur.
- Le serveur ne fait jamais confiance au client : il recalcule l'encre, les bombes, la taille et les cellules verrouillées.
- Ne copier aucun pochoir, texture ou police sans noter sa source et sa licence dans `assets/LICENCES.md` (règles dans le cahier, « Sources libres de droit »).
- Avant de proposer un service externe (Cloudflare, Firebase, Stripe…), vérifier sur sa page officielle que l'accès est gratuit et ouvert, sinon écrire « à vérifier ».
- Ajouter chaque nouvelle décision, datée, dans une section « Décisions » en bas de `CAHIER_DES_CHARGES_V1.md` (à créer à la première décision).
- Tenir `SUIVI.md` à jour comme le demande la consigne commune.
