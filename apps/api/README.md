# apps/api

Le serveur en ligne : un seul Worker Cloudflare qui sert le site (`apps/web/dist`), l'API (`/api/...`) et le Durable Object « Mur » (graffs, joueurs, direct par WebSocket), sur le plan gratuit.

- `src/index.ts` : entrée, sessions (pseudo + code d'invitation de l'alpha, jeton signé dans un cookie), transmission au mur.
- `src/mur.ts` : le Durable Object, base SQLite, direct. Les règles viennent de `packages/serveur` (le même cœur que le mode local).
- `src/jeton.ts` : signature des jetons (HMAC-SHA256).

- Console d'administration : page `/admin/` du site, API `POST /api/console` (une action par demande). Le rôle (admin, modérateur) est gardé dans le Durable Object et revérifié à chaque demande ; on devient admin avec le code secret CODE_ADMIN (`POST /api/console/admin`).

Secrets : SECRET_JETON (signe les sessions), CODE_ALPHA (code d'invitation), CODE_ADMIN (code de la console), CLE_ROBOT (robot de rendu).

Essayer sur la machine : `npx wrangler dev --config apps/api/wrangler.jsonc --var SECRET_JETON:essai --var CODE_ALPHA:graff --var CODE_ADMIN:admin` (après `npm run build -w @graff-wall/web`), puis ouvrir http://localhost:8787.
Mettre en ligne : `Mettre en ligne.bat`. Changer le code d'invitation : `Changer le code alpha.bat`. Changer le code admin : `Changer le code admin.bat`.
