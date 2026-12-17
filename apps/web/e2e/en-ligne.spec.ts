// Le mur en ligne, avec le serveur Cloudflare simulé sur la machine (wrangler).
// Deux joueurs, chacun dans son navigateur : ce que l'un publie apparaît chez
// l'autre en direct, et le serveur refuse la triche.

import { writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

// Les tests partagent le même serveur et changent ses réglages : l'un après l'autre.
test.describe.configure({ mode: "serial" });

// Les deux premiers tests regardent le jeu sans la bâche (MODE_VALIDATION « aucun »),
// le dernier teste la modération (retour à « nouveaux »).
test.beforeAll(async ({ playwright }) => {
  const api = await playwright.request.newContext({ baseURL: "http://localhost:8787" });
  expect((await api.post("/api/session", { data: { nom: "Réglages", code: "graff" } })).ok()).toBe(true);
  expect((await api.post("/api/console/admin", { data: { code: "mauvais" } })).status()).toBe(403);
  expect((await api.post("/api/console/admin", { data: { code: "admin-test" } })).ok()).toBe(true);
  const r = await api.post("/api/console", { data: { action: "changer_parametres", valeurs: { MODE_VALIDATION: "aucun" } } });
  expect(await r.json()).toMatchObject({ ok: true });
  await api.dispose();
});

async function entrer(browser: Browser, nom: string, position = "3000,3000"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  (page as unknown as { erreurs: string[] }).erreurs = erreurs;
  await page.goto(`/#@${position},1.000`);
  await expect(page.locator("#session")).toBeVisible();
  await expect(page.locator("#session-code-ligne")).toBeVisible();
  await page.fill("#session-nom", nom);
  await page.fill("#session-code", "mauvais");
  await page.click("#session button");
  await expect(page.locator("#session-erreur")).toContainText("Code d'invitation incorrect");
  await page.fill("#session-code", "GRAFF");
  await page.click("#session button");
  await page.waitForFunction(() => (window as any).graffwall?.serveur?.connecte);
  await expect(page.locator("#joueur")).toContainText(nom);
  return page;
}

async function peindre(page: Page, dx = 0): Promise<void> {
  const b = (await page.locator("#scene").boundingBox())!;
  const cx = b.x + b.width / 2 + dx, cy = b.y + b.height / 2;
  await page.mouse.move(cx - 80, cy - 40);
  await page.mouse.down();
  for (let i = 0; i <= 24; i++) {
    await page.mouse.move(cx - 80 + i * 7, cy - 40 + (i % 2) * 60, { steps: 3 });
    await page.waitForTimeout(15);
  }
  await page.mouse.up();
}

const nbGraffs = (p: Page) => p.evaluate(() => (window as any).graffwall.serveur.graffs().length);

test("deux joueurs en ligne : publication en direct, like, triche refusée", async ({ browser }) => {
  test.setTimeout(120_000);
  const alice = await entrer(browser, "Alice");
  const bob = await entrer(browser, "Bob");
  await expect(alice.locator("#outils-essai")).toBeHidden();

  // Alice publie ; Bob le voit arriver en moins de 2 s, sans recharger.
  await alice.click('[data-mode="peindre"]');
  await peindre(alice);
  await alice.click("#publier");
  await expect(alice.locator("#message")).toContainText("Publié");
  const debut = Date.now();
  await expect.poll(() => nbGraffs(bob), { timeout: 2000, intervals: [100] }).toBe(1);
  console.log(`Graff reçu par Bob en ${Date.now() - debut} ms`);
  await expect(alice.locator("#bombes")).toContainText("Graffs aujourd'hui : 1");

  // Bob triche : il envoie à la main un graff sur les cases protégées d'Alice.
  const triche = await bob.evaluate(async () => {
    const g = (window as any).graffwall.serveur.graffs()[0];
    const r = await fetch("/api/murs/main/graffs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origine: g.origine, graine: 1, cellules: g.cellules, traces: [{ couleur: "#000000", buse: 24, points: btoa("\0\0\0\0\0\0\0\0\xff") }] }),
    });
    return { statut: r.status, corps: await r.json() };
  });
  expect(triche.statut).toBe(409);

  // Bob like le graff d'Alice ; Alice voit le like arriver en direct.
  await bob.click('[data-mode="explorer"]');
  const b = (await bob.locator("#scene").boundingBox())!;
  await bob.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(bob.locator("#carte-texte")).toContainText("Graff de Alice");
  await bob.click("#like");
  await expect(bob.locator("#like")).toBeDisabled();
  await expect.poll(() => alice.evaluate(() => (window as any).graffwall.serveur.graffs()[0].likes), { timeout: 2000 }).toBe(1);

  // Alice ne peut pas liker son propre graff, même en appelant l'API à la main.
  const autoLike = await alice.evaluate(async () => {
    const id = (window as any).graffwall.serveur.graffs()[0].id;
    return (await fetch(`/api/graffs/${id}/vote`, { method: "POST", body: JSON.stringify({ sens: "like" }) })).status;
  });
  expect(autoLike).toBe(409);

  // Sans jeton, l'API refuse.
  const sansJeton = await (await browser.newContext()).request.get("/api/murs/main/graffs");
  expect(sansJeton.status()).toBe(401);

  // Rechargement : la session reste (cookie), le graff aussi.
  await alice.reload();
  await alice.waitForFunction(() => (window as any).graffwall?.serveur?.connecte);
  await expect(alice.locator("#session")).toBeHidden();
  expect(await nbGraffs(alice)).toBe(1);
  await alice.screenshot({ path: "test-results/en-ligne-alice.png" });

  for (const p of [alice, bob]) expect((p as unknown as { erreurs: string[] }).erreurs).toEqual([]);
});

test("vie du mur : robot de rendu, lien /g/{id}, aperçu réseaux sociaux, image", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const alice = await entrer(browser, "Alice");
  await alice.goto("/@5000,5000,1.000");
  await alice.waitForFunction(() => (window as any).graffwall?.serveur?.connecte);
  await alice.click('[data-mode="peindre"]');
  await peindre(alice);
  await alice.click("#publier");
  await expect(alice.locator("#message")).toContainText("Publié");
  const id: string = await alice.evaluate(() => (window as any).graffwall.serveur.graffs().at(-1).id);

  // Avant le robot : l'image du graff renvoie vers l'image par défaut.
  const avant = await alice.request.get(`/api/apercus/graffs/${id}`, { maxRedirects: 0 });
  expect(avant.status()).toBe(302);

  // Le robot de rendu (comme GitHub Actions) calcule les aperçus et les dépose.
  const { execFileSync } = await import("node:child_process");
  const sortie = execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/render/rendre.ts"], {
    env: { ...process.env, GRAFFWALL_URL: baseURL!, GRAFFWALL_CLE_ROBOT: "cle-robot-test" },
    encoding: "utf8",
  });
  console.log(sortie.trim());
  expect(sortie).toContain("Aperçus de zones recalculés : 16");

  // Sans la clé, le robot est refusé.
  expect((await alice.request.get("/api/robot/graffs")).status()).toBe(403);

  const liste = await (await alice.request.get("/api/apercus")).json();
  expect(liste.zones).toHaveLength(16);
  expect(liste.zones.some((z: { graffs: string[] }) => z.graffs.includes(id))).toBe(true);
  const image = await alice.request.get(`/api/apercus/graffs/${id}`);
  expect(image.headers()["content-type"]).toBe("image/jpeg");
  writeFileSync("test-results/partage-graff.jpg", await image.body());
  const zone = await alice.request.get(`/api/apercus/zones/z22`);
  expect(zone.headers()["content-type"]).toBe("image/jpeg");
  writeFileSync("test-results/apercu-zone.jpg", await zone.body());

  // La page /g/{id} porte l'aperçu pour les réseaux sociaux, même sans session.
  const html = await (await (await browser.newContext()).request.get(`/g/${id}`)).text();
  expect(html).toContain('property="og:title" content="Graff de Alice sur GraffWall"');
  expect(html).toContain(`/api/apercus/graffs/${id}`);

  // Bob arrive par le lien : la caméra va sur le graff et la fiche l'invite à le soutenir.
  const bob = await entrer(browser, "Bob");
  await bob.goto(`/g/${id}`);
  await bob.waitForFunction(() => (window as any).graffwall?.serveur?.connecte);
  await expect(bob.locator("#carte-texte")).toContainText("Graff de Alice");
  await expect(bob.locator("#carte-texte")).toContainText("Soutiens ce graff");
  const telechargement = bob.waitForEvent("download");
  await bob.click("#image-story");
  const fichier = await telechargement;
  expect(fichier.suggestedFilename()).toMatch(/graffwall-.*-story\.png/);
  await fichier.saveAs("test-results/image-story.png");

  // Vue de loin : les aperçus des zones remplacent les graffs dessinés un par un.
  await bob.evaluate(() => {
    const g = (window as any).graffwall;
    g.cam.centrerSur(4096, 4096, 0.01);
    g.rafraichir();
  });
  await bob.waitForTimeout(1500);
  await bob.screenshot({ path: "test-results/en-ligne-loin.png" });
  for (const p of [alice, bob]) expect((p as unknown as { erreurs: string[] }).erreurs).toEqual([]);
});

test("modération en ligne : bâche, validation, refus, contestation, rétablissement", async ({ browser }) => {
  test.setTimeout(180_000);
  const ici = "1500,1500";
  const chef = await entrer(browser, "Chef", ici);

  // Le chef entre dans la console avec le code admin, et remet la bâche pour les nouveaux.
  await chef.goto("/admin/");
  await expect(chef.locator("#form-admin")).toBeVisible();
  await chef.fill("#code-admin", "faux");
  await chef.click("#form-admin button");
  await expect(chef.locator("#erreur-admin")).toContainText("Code admin incorrect");
  await chef.fill("#code-admin", "admin-test");
  await chef.click("#form-admin button");
  await expect(chef.locator("#qui")).toContainText("Chef · admin");
  await chef.click('[data-vue="parametres"]');
  await chef.selectOption('[data-cle="MODE_VALIDATION"]', "nouveaux");
  await chef.click("#enregistrer");
  await expect(chef.locator("#etat-parametres")).toContainText("Enregistré");
  await chef.screenshot({ path: "test-results/console-parametres.png", fullPage: true });

  const nouvelle = await entrer(browser, "Nouvelle", ici);
  const temoin = await entrer(browser, "Témoin", ici);
  const appel = (p: Page, r: object) => p.evaluate(async (r) => (await fetch("/api/console", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) })).json(), r);
  const idTemoin = await temoin.evaluate(() => (window as any).graffwall.serveur.joueurId);
  // Un joueur ordinaire n'entre pas dans la console.
  expect(await appel(temoin, { action: "tableau" })).toMatchObject({ ok: false });

  // 1. Nouvelle publie : sous bâche. Le témoin voit une bâche (sans le contenu), en direct.
  await nouvelle.click('[data-mode="peindre"]');
  await peindre(nouvelle);
  await nouvelle.click("#publier");
  await expect(nouvelle.locator("#message")).toContainText("sous bâche");
  const g1: string = await nouvelle.evaluate(() => (window as any).graffwall.serveur.graffs().at(-1).id);
  await expect.poll(() => temoin.evaluate((id) => (window as any).graffwall.serveur.graffs().find((g: any) => g.id === id)?.traces.length, g1), { timeout: 3000 }).toBe(0);
  await temoin.evaluate(() => (window as any).graffwall.majMur());
  await temoin.waitForTimeout(800);
  await temoin.screenshot({ path: "test-results/en-ligne-bache.png" });
  // Même en appelant l'API à la main, le témoin ne reçoit pas les tracés.
  const brut = await temoin.evaluate(async (id) => (await (await fetch("/api/murs/main/graffs")).json()).graffs.find((g: any) => g.id === id), g1);
  expect(brut.traces).toEqual([]);

  // 2. Le chef nomme le témoin modérateur ; les deux disent OK : la bâche tombe chez tout le monde.
  expect(await appel(chef, { action: "agir_joueur", joueurId: idTemoin, quoi: "nommer_moderateur" })).toMatchObject({ ok: true });
  await chef.goto("/admin/#a_valider");
  await expect(chef.locator(".valider article")).toHaveCount(1);
  await chef.click(".valider .ok");
  await expect(chef.locator(".valider article")).toHaveCount(0);
  expect(await appel(temoin, { action: "moderer", graffId: g1, ok: true })).toMatchObject({ ok: true, issue: "valide" });
  await expect.poll(() => temoin.evaluate((id) => (window as any).graffwall.serveur.graffs().find((g: any) => g.id === id)?.traces.length, g1), { timeout: 3000 }).toBeGreaterThan(0);
  await nouvelle.click("#boite");
  await expect(nouvelle.locator("#liste-messages")).toContainText("Ton graff est sur le mur");
  await nouvelle.click("#fermer-messages");

  // 3. Deuxième graff de Nouvelle (toujours sous bâche) : refusé par les deux modérateurs.
  await nouvelle.click('[data-mode="peindre"]');
  await peindre(nouvelle, 260);
  await nouvelle.click("#publier");
  await expect(nouvelle.locator("#message")).toContainText("sous bâche");
  const g2: string = await nouvelle.evaluate(() => (window as any).graffwall.serveur.graffs().at(-1).id);
  expect(await appel(chef, { action: "moderer", graffId: g2, ok: false, motif: "autre" })).toMatchObject({ ok: true });
  expect(await appel(temoin, { action: "moderer", graffId: g2, ok: false, motif: "autre" })).toMatchObject({ ok: true, issue: "refuse" });
  await expect.poll(() => nouvelle.evaluate((id) => (window as any).graffwall.serveur.graffs().some((g: any) => g.id === id), g2), { timeout: 3000 }).toBe(false);

  // 4. Nouvelle conteste depuis ses messages.
  await nouvelle.click('[data-mode="explorer"]');
  await nouvelle.click("#boite");
  await expect(nouvelle.locator("#liste-messages")).toContainText("n'a pas été accepté");
  await nouvelle.click("[data-contester]");
  await nouvelle.selectOption("#contester-raison", "pas_ce_que_vous_croyez");
  await nouvelle.fill("#contester-message", "C'est un oiseau, pas un symbole.");
  await nouvelle.click("#form-contester .principal");
  await expect(nouvelle.locator("#message")).toContainText("Contestation envoyée");
  await expect(nouvelle.locator("[data-contester]")).toHaveCount(0); // une seule fois
  await nouvelle.click("#fermer-messages");

  // 5. Le chef ouvre la file des contestations, lit le cas et rétablit le graff, avec le message du modèle.
  await chef.goto("/admin/#accueil");
  await expect(chef.locator('[data-file="contestations"] .nombre')).toHaveText("1");
  await chef.click('[data-file="contestations"]');
  await chef.click(".ligne");
  await expect(chef.locator("main")).toContainText("C'est un oiseau");
  await expect(chef.locator("canvas.graff")).toBeVisible();
  await chef.click("text=Rétablir");
  await expect(chef.locator(".panneau .texte")).toHaveValue(/rétabli/);
  await chef.screenshot({ path: "test-results/console-cas.png", fullPage: true });
  await chef.click(".panneau .confirmer");
  await expect(chef.locator("main")).toContainText("Fait : Rétablir");
  await expect.poll(() => temoin.evaluate((id) => (window as any).graffwall.serveur.graffs().find((g: any) => g.id === id)?.traces.length ?? -1, g2), { timeout: 3000 }).toBeGreaterThan(0);
  await nouvelle.click("#boite");
  await expect(nouvelle.locator("#liste-messages")).toContainText("Ton graff est rétabli");

  // 6. Le journal garde tout ; un signalement du témoin arrive bien.
  await chef.goto("/admin/#journal");
  await expect(chef.locator("main")).toContainText("retablir");
  await expect(chef.locator("main")).toContainText("nommer_moderateur");
  const signal = await temoin.evaluate(async (id) => (await fetch(`/api/graffs/${id}/report`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ motif: "haine" }) })).json(), g1);
  expect(signal).toMatchObject({ ok: true, masque: false });

  for (const p of [chef, nouvelle, temoin]) expect((p as unknown as { erreurs: string[] }).erreurs).toEqual([]);
});
