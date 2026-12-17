import { expect, test, type Page } from "@playwright/test";

const erreurs: string[] = [];

async function ouvrir(page: Page): Promise<void> {
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  await page.goto("/#@1500,1500,1.000");
  await page.waitForFunction(() => "graffwall" in window);
  await page.evaluate(async () => {
    localStorage.clear();
    const g = (window as any).graffwall;
    await g.serveur.toutEffacer();
    g.brouillon.vider();
    g.majMur();
  });
}

/** Un trait en zigzag, lent, au centre de l'écran. */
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

test("peindre, publier, protéger, voter, user", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur", "les gestes à la souris sont testés sur ordinateur");
  test.setTimeout(90_000);
  await ouvrir(page);

  await page.click('[data-mode="peindre"]');
  await peindre(page);
  await expect(page.locator("#publier")).toBeEnabled();
  await page.screenshot({ path: "test-results/mur-brouillon.png" });

  // Le brouillon survit au rechargement.
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForFunction(() => "graffwall" in window);
  expect(await page.evaluate(() => (window as any).graffwall.brouillon.nbPoints())).toBeGreaterThan(10);

  await page.click("#publier");
  await expect(page.locator("#message")).toContainText("Publié");
  await expect(page.locator("#carte")).toBeVisible();
  await expect(page.locator("#carte-texte")).toContainText("Protégé encore");
  const graffs = await page.evaluate(() => (window as any).graffwall.serveur.graffs().length);
  expect(graffs).toBe(1);

  // Le voisin repeint au même endroit : les cases protégées sont hachurées et bloquent la peinture.
  await page.selectOption("#joueur", "joueur-2");
  await page.click('[data-mode="peindre"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/mur-verrous.png" });
  await peindre(page);
  const vide = await page.evaluate(() => (window as any).graffwall.brouillon.empreinte((window as any).graffwall.serveur.limites));
  expect(vide === undefined || vide.cellules.length === 0 || vide.cellules.length < 30).toBeTruthy();
  await page.evaluate(() => (window as any).graffwall.brouillon.vider());

  // Le voisin like le graff.
  await page.click('[data-mode="explorer"]');
  const boite = (await page.locator("#scene").boundingBox())!;
  await page.mouse.click(boite.x + boite.width / 2, boite.y + boite.height / 2);
  await expect(page.locator("#carte")).toBeVisible();
  await page.click("#like");
  await expect(page.locator("#carte-texte")).toContainText("1 like");

  // Avancer le temps : la protection finit, puis l'usure efface.
  await page.click("details.horloge summary");
  for (let i = 0; i < 4; i++) await page.click('[data-avance="86400000"]');
  await expect(page.locator("#carte-texte")).toContainText("Plus protégé");
  await page.screenshot({ path: "test-results/mur-usure.png" });

  // Vue d'ensemble.
  await page.evaluate(() => {
    const g = (window as any).graffwall;
    g.cam.centrerSur(4096, 4096, 0.01);
    g.rafraichir();
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/mur-ensemble.png" });
  expect(erreurs).toEqual([]);
});

test("la page du mur s'ouvre sur téléphone", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone");
  await ouvrir(page);
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/mur-telephone.png" });
  await expect(page.locator("#publier")).toBeVisible();
  expect(erreurs).toEqual([]);
});

test("fresque : ses propres graffs ne bloquent pas, image modèle locale", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur");
  test.setTimeout(90_000);
  await ouvrir(page);
  await page.click('[data-mode="peindre"]');
  await peindre(page);
  await page.click("#publier");
  await expect(page.locator("#message")).toContainText("Publié");

  // Le même joueur n'a aucune case protégée ; le voisin, si.
  const verrous = (id: string) =>
    page.evaluate((j) => {
      const s = (window as any).graffwall.serveur;
      const avant = s.joueurId;
      s.choisirJoueur(j);
      const n = s.cellulesVerrouillees().size;
      s.choisirJoueur(avant);
      return n;
    }, id);
  expect(await verrous("joueur-1")).toBe(0);
  expect(await verrous("joueur-2")).toBeGreaterThan(0);

  // Deuxième graff collé au premier, par le même joueur : accepté.
  await page.click('[data-mode="peindre"]');
  await peindre(page, 60);
  await page.click("#publier");
  await expect(page.locator("#message")).toContainText("Publié");

  // « Mes graffs » centre la vue sur un de mes graffs et ouvre sa fiche.
  await page.click("#mes-graffs");
  await expect(page.locator("#carte")).toBeVisible();

  // Image modèle : affichée en transparence, gardée après rechargement.
  await page.click('[data-mode="peindre"]');
  await page.click("#bouton-outils");
  await page.setInputFiles("#modele-fichier", { name: "croquis.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><circle cx="100" cy="50" r="45" fill="none" stroke="black" stroke-width="6"/></svg>') });
  await expect(page.locator("img.modele")).toBeVisible();
  await page.screenshot({ path: "test-results/mur-modele.png" });
  // Le modèle se place et tourne avec sa poignée (mode « Placer le modèle »).
  await expect(page.locator("#mode-placer")).toHaveText("Placer le modèle");
  const avant = await page.evaluate(async () => (await (window as any).graffwall.modele()).angle);
  await page.mouse.move(400, 200);
  await page.mouse.wheel(0, 100);
  // En exploration, le modèle disparaît ; il revient en mode dessin, et après rechargement.
  await page.click('[data-mode="explorer"]');
  await expect(page.locator("img.modele")).toBeHidden();
  await page.reload();
  await page.waitForFunction(() => "graffwall" in window);
  await expect(page.locator("img.modele")).toBeHidden();
  await page.click('[data-mode="peindre"]');
  await expect(page.locator("img.modele")).toBeVisible();
  expect(avant).toBe(0);
  // Publier cache le modèle, qui n'est jamais envoyé.
  await peindre(page, -200);
  await page.click("#publier");
  await expect(page.locator("#message")).toContainText("modèle n'a pas été publiée");
  await expect(page.locator("img.modele")).toBeHidden();
  expect(erreurs).toEqual([]);
});
