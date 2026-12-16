# Quotas gratuits vérifiés

Vérifiés le 16 décembre 2026 sur les pages officielles. À revérifier avant le lancement public.

| Service | Limite du plan gratuit | Page |
| --- | --- | --- |
| Workers | 100 000 requêtes par jour, **10 ms de calcul par requête**, 50 sous-requêtes par requête | [tarifs](https://developers.cloudflare.com/workers/platform/pricing/), [limites](https://developers.cloudflare.com/workers/platform/limits/) |
| Durable Objects | Disponibles en gratuit avec stockage SQLite uniquement. 100 000 requêtes par jour, 13 000 Go-s par jour, 5 millions de lignes lues et 100 000 écrites par jour, 5 Go au total. Messages WebSocket entrants comptés 20 pour 1 requête, sortants gratuits | [tarifs](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limites](https://developers.cloudflare.com/durable-objects/platform/limits/) |
| D1 | 5 millions de lignes lues et 100 000 écrites par jour, 5 Go, 10 bases. Au-delà, les requêtes échouent jusqu'à minuit UTC | [tarifs](https://developers.cloudflare.com/d1/platform/pricing/) |
| R2 | 10 Go par mois, 1 million d'opérations d'écriture et 10 millions de lectures par mois, sortie gratuite | [tarifs](https://developers.cloudflare.com/r2/pricing/) |
| Pages | 500 déploiements par mois, 20 000 fichiers par site, 25 Mo par fichier | [limites](https://developers.cloudflare.com/pages/platform/limits/) |
| Turnstile | Gratuit, vérifications illimitées, 20 widgets | [plans](https://developers.cloudflare.com/turnstile/plans/) |
| Access (Zero Trust) | 50 utilisateurs gratuits | [plans](https://www.cloudflare.com/plans/zero-trust-services/) |
| GitHub Actions | Gratuit et illimité pour un dépôt **public**. Dépôt privé : 12 $ de calcul par mois inclus (environ 2 000 minutes, calcul de Claude), bloqué ensuite sans moyen de paiement. Tâches planifiées : retards possibles, surtout en début d'heure | [facturation](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions) |

## Non vérifié

- R2 : la page ne dit pas si l'activation demande d'enregistrer un moyen de paiement. À vérifier en ouvrant R2 dans le tableau de bord Cloudflare.
- Durable Objects : stockage maximal par objet en gratuit, contradictoire sur la page (10 Go dans le tableau, 1 Go dans la FAQ). Sans conséquence au MVP : une zone pèse bien moins.

## Conséquences pour GraffWall

- **10 ms de calcul par requête** : la vérification d'un graff par le serveur (encre, cellules touchées, cellules verrouillées) doit être un calcul géométrique rapide, sans dessin. À mesurer dès l'étape 2 sur un graff de 20 000 points.
- **Aperçus toutes les 30 min** (GitHub Actions) : environ 1 440 lancements par mois. Gratuit si le dépôt est public ; en dépôt privé, il faudra calculer moins souvent ou seulement les zones modifiées.
- **Écritures** : 100 000 lignes par jour suffisent largement pour une journée à 20 joueurs ; les vues du fil sont envoyées par lots comme prévu.
