// Le mur en ligne, avec le serveur Cloudflare simulé sur la machine (wrangler).
// Deux joueurs, chacun dans son navigateur : ce que l'un publie apparaît chez
// l'autre en direct, et le serveur refuse la triche.

import { expect, test, type Browser, type Page } from "@playwright/test";

async function entrer(browser: Browser, nom: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  (page as unknown as { erreurs: string[] }).erreurs = erreurs;
  await page.goto("/#@3000,3000,1.000");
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

async function peindre(page: Page): Promise<void> {
  const b = (await page.locator("#scene").boundingBox())!;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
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
