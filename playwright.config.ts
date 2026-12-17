import { defineConfig, devices } from "@playwright/test";

// Deux serveurs : le site seul (mode local, port 4173), et le serveur Cloudflare
// simulé sur la machine par wrangler (port 8787), repartant d'un mur vide.
export default defineConfig({
  testDir: "apps/web/e2e",
  // Deux navigateurs à la fois au plus : au-delà, le PC de développement sature et les gestes ralentissent.
  workers: 2,
  use: { baseURL: "http://localhost:4173" },
  projects: [
    { name: "ordinateur", use: { ...devices["Desktop Chrome"] }, testIgnore: /en-ligne/ },
    { name: "telephone", use: { ...devices["Pixel 7"] }, testIgnore: /en-ligne/ },
    { name: "en-ligne", use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:8787" }, testMatch: /en-ligne/ },
  ],
  webServer: [
    {
      command: "npm run build -w @graff-wall/web && npx vite preview apps/web --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: true,
    },
    {
      command:
        'node -e "require(\'fs\').rmSync(\'test-results/wrangler-etat\',{recursive:true,force:true})" && npx wrangler dev --config apps/api/wrangler.jsonc --port 8787 --persist-to test-results/wrangler-etat --var SECRET_JETON:secret-de-test --var CODE_ALPHA:graff --var CLE_ROBOT:cle-robot-test --var CODE_ADMIN:admin-test',
      url: "http://localhost:8787/api/sante",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
