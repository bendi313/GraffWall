// Mode local : bâche, console de modération (même navigateur, autre onglet),
// fond gratuit et bouton rapide de l'image modèle.

import { expect, test, type Page } from "@playwright/test";

async function peindre(page: Page, dx = 0): Promise<void> {
  const boite = (await page.locator("#scene").boundingBox())!;
  const cx = boite.x + boite.width / 2 + dx, cy = boite.y + boite.height / 2;
  await page.mouse.move(cx - 80, cy - 40);
  await page.mouse.down();
  for (let i = 0; i <= 24; i++) {
    await page.mouse.move(cx - 80 + i * 7, cy - 40 + (i % 2) * 60, { steps: 3 });
    await page.waitForTimeout(15);
  }
  await page.mouse.up();
}

test("bâche, validation dans la console locale, fond gratuit, modèle masquable", async ({ page, context }, info) => {
  test.skip(info.project.name !== "ordinateur", "testé sur ordinateur");
  test.setTimeout(120_000);
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto("/#@2500,2500,1.000");
  await page.waitForFunction(() => "graffwall" in window);
  await page.evaluate(async () => {
    localStorage.clear();
    const g = (window as any).graffwall;
    await g.serveur.toutEffacer();
    g.brouillon.vider();
    g.brouillon.definirFond(undefined);
    g.majMur();
  });

  // Le nouveau venu peint avec un fond jaune : le fond remplit le rectangle autour du dessin, et l'encre suit la place occupée.
  await page.selectOption("#joueur", "joueur-3");
  await page.click('[data-mode="peindre"]');
  await page.click("#bouton-outils");
  await page.locator("#fond-libre").evaluate((e: HTMLInputElement) => {
    e.value = "#f2c500";
    e.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("#bouton-outils");
  await peindre(page);
  const d = await page.evaluate(() => {
    const b = (window as any).graffwall.brouillon;
    const e = b.empreinte();
    return { fond: b.donnees().fond, cellules: e.cellules.length, xs: new Set(e.cellules.map((c: number) => c % 65536)).size, ys: new Set(e.cellules.map((c: number) => Math.floor(c / 65536))).size };
  });
  expect(d.fond).toBe("#f2c500");
  expect(d.cellules).toBe(d.xs * d.ys); // un rectangle plein
  await page.screenshot({ path: "test-results/fond-brouillon.png" });

  await page.click("#publier");
  await expect(page.locator("#message")).toContainText("sous bâche");
  await expect(page.locator("#carte-texte")).toContainText("Ton graff, en attente de validation");

  // L'admin (« Toi ») ne voit qu'une bâche, et ne peut pas peindre dessus.
  await page.selectOption("#joueur", "joueur-1");
  await expect.poll(() => page.evaluate(() => (window as any).graffwall.serveur.graffs()[0]?.traces.length)).toBe(0);
  await expect(page.locator("#lien-console")).toBeVisible();
  await page.evaluate(() => (window as any).graffwall.majMur());
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/bache.png" });

  // Console locale dans un autre onglet : l'admin puis le modérateur valident.
  const console_ = await context.newPage();
  console_.on("pageerror", (e) => erreurs.push(e.message));
  await console_.goto("/admin/#a_valider");
  await expect(console_.locator("#qui")).toContainText("admin");
  await expect(console_.locator(".valider article")).toHaveCount(1);
  await console_.screenshot({ path: "test-results/console-a-valider.png" });
  await console_.click(".valider .ok");
  await expect(console_.locator(".valider article")).toHaveCount(0);
  await console_.selectOption("#joueur-local", "joueur-2");
  await expect(console_.locator("#qui")).toContainText("modérateur");
  await expect(console_.locator('#onglets [data-vue="parametres"]')).toBeHidden();
  await console_.click('[data-vue="a_valider"]');
  await console_.click(".valider .ok");
  await expect(console_.locator(".valider article")).toHaveCount(0);

  // La bâche tombe dans l'onglet du mur (prévenu par le navigateur), avec le fond.
  await expect.poll(() => page.evaluate(() => (window as any).graffwall.serveur.graffs()[0]?.traces.length), { timeout: 5000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).graffwall.serveur.graffs()[0].fond)).toBe("#f2c500");
  await page.selectOption("#joueur", "joueur-3");
  await page.click("#boite");
  await expect(page.locator("#liste-messages")).toContainText("Ton graff est sur le mur");
  await page.click("#fermer-messages");

  // Paramètres et journal dans la console (admin).
  await console_.selectOption("#joueur-local", "joueur-1");
  await console_.click('[data-vue="parametres"]');
  await console_.selectOption('[data-cle="MODE_VALIDATION"]', "aucun");
  await console_.click("#enregistrer");
  await expect(console_.locator("#etat-parametres")).toContainText("Enregistré");
  await console_.click('[data-vue="journal"]');
  await expect(console_.locator("main")).toContainText("changer_parametres");
  // Seul le réglage touché a changé (pas les durées affichées arrondies).
  await expect(console_.locator("main")).toContainText("MODE_VALIDATION : nouveaux → aucun");
  await expect(console_.locator("main")).not.toContainText("IMMUNITE");

  // Image modèle : le bouton rapide, à côté des modes, la masque et la remontre.
  await page.click('[data-mode="peindre"]');
  await page.click("#bouton-outils");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
  await page.setInputFiles("#modele-fichier", { name: "modele.png", mimeType: "image/png", buffer: png });
  await page.click('[data-mode="peindre"]');
  await expect(page.locator("#modele-bascule")).toBeVisible();
  await expect(page.locator("#modele-bascule")).toHaveText("Masquer le modèle");
  await page.click("#modele-bascule");
  await expect(page.locator("img.modele")).toBeHidden();
  await expect(page.locator("#modele-bascule")).toHaveText("Montrer le modèle");
  await page.click("#modele-bascule");
  await expect(page.locator("img.modele")).toBeVisible();
  await page.click('[data-mode="explorer"]');
  await expect(page.locator("#modele-bascule")).toBeHidden();

  expect(erreurs).toEqual([]);
});
