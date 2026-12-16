import { expect, test, type Page } from "@playwright/test";

/** Glisse le long d'une suite de points (coordonnées en fraction du mur). */
async function glisser(page: Page, points: [number, number][], pauseFinaleMs = 0, pas = 4): Promise<void> {
  const boite = (await page.locator("#mur").boundingBox())!;
  const vers = ([u, v]: [number, number]) => [boite.x + u * boite.width, boite.y + v * boite.height] as const;
  await page.mouse.move(...vers(points[0]!));
  await page.mouse.down();
  for (const p of points.slice(1)) {
    for (let i = 1; i <= pas; i++) {
      const [x0, y0] = vers(points[points.indexOf(p) - 1]!);
      const [x1, y1] = vers(p);
      await page.mouse.move(x0 + ((x1 - x0) * i) / pas, y0 + ((y1 - y0) * i) / pas);
      await page.waitForTimeout(16);
    }
  }
  if (pauseFinaleMs) await page.waitForTimeout(pauseFinaleMs);
  await page.mouse.up();
}

test("peindre, poser un pochoir, annuler et vérifier le rendu", async ({ page }, info) => {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto("/bac-a-sable/");

  // Un trait libre ondulé, terminé par un arrêt pour faire couler la peinture.
  const vague = Array.from({ length: 30 }, (_, i) => [0.08 + i * 0.028, 0.2 + Math.sin(i / 4) * 0.06] as [number, number]);
  await glisser(page, vague, 1200);
  await expect(page.locator("#info")).toContainText("1 tracé");

  // Pochoir étoile au centre, rempli en zigzag.
  await page.getByRole("button", { name: "Étoile" }).click();

  // La poignée du coin agrandit et tourne le pochoir.
  type Pose = { x: number; y: number; taille: number; angle: number };
  const lirePochoir = () => page.evaluate(() => (window as unknown as { bacASable: { pochoir(): Pose } }).bacASable.pochoir());
  const avant = await lirePochoir();
  const boite = (await page.locator("#mur").boundingBox())!;
  const k = boite.width / 1024;
  const a = ((avant.angle - 45) * Math.PI) / 180, d = avant.taille * 0.58 * Math.SQRT2;
  const coin = { x: boite.x + (avant.x + Math.cos(a) * d) * k, y: boite.y + (avant.y + Math.sin(a) * d) * k };
  await page.mouse.move(coin.x, coin.y);
  await page.mouse.down();
  await page.mouse.move(coin.x + 60 * k, coin.y + 40 * k, { steps: 5 });
  await page.mouse.up();
  const apres = await lirePochoir();
  expect(apres.taille).toBeGreaterThan(avant.taille);
  expect(apres.angle).not.toBe(avant.angle);
  expect([apres.x, apres.y]).toEqual([avant.x, avant.y]);
  await page.getByRole("button", { name: "Peindre" }).click();
  await page.locator('.palette button[title="#ffffff"]').click();
  const zigzag: [number, number][] = [];
  for (let k = 0; k < 8; k++) zigzag.push([k % 2 ? 0.68 : 0.32, 0.36 + k * 0.04], [k % 2 ? 0.32 : 0.68, 0.38 + k * 0.04]);
  await glisser(page, zigzag, 0, 14);
  await expect(page.locator("#info")).toContainText("2 tracé");

  await page.locator("#annuler").click();
  await expect(page.locator("#info")).toContainText("1 tracé");
  await page.locator("#retablir").click();
  await expect(page.locator("#info")).toContainText("2 tracé");

  await page.locator("#verifier").click();
  await expect(page.locator("#info")).toContainText("Identique");

  const graff = await page.evaluate(() => (window as unknown as { bacASable: { graff(): unknown } }).bacASable.graff());
  await import("node:fs").then((fs) => fs.writeFileSync(info.outputPath("graff.json"), JSON.stringify(graff)));
  await page.locator("#mur").screenshot({ path: info.outputPath("mur.png") });
  expect(erreurs).toEqual([]);
});
