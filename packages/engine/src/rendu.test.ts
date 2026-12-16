import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { geste, zigzag } from "../outils/gestes.js";
import { plateformeNode } from "../outils/plateforme-node.js";
import { genererSurface, LETTRES_ALPHABET, mulberry32, POCHOIRS, RenduGraff, SURFACES, type Ctx2D, type Graff } from "./index.js";

const TAILLE = 400;

function rendre(graff: Graff): Uint8ClampedArray {
  const c = createCanvas(TAILLE, TAILLE);
  const ctx = c.getContext("2d") as unknown as Ctx2D;
  RenduGraff.dessiner(ctx, graff, plateformeNode);
  return ctx.getImageData(0, 0, TAILLE, TAILLE).data;
}

const GRAFF: Graff = {
  graine: 7,
  traces: [
    geste((u) => [30 + u * 340, 100 + Math.sin(u * 8) * 40], 900, { couleur: "#ff4fa3", buse: 30 }),
    geste(() => [200, 200], 0, { couleur: "#e8261b", buse: 40, arretFinalMs: 1500 }),
    geste(zigzag(200, 300, 120, 5), 800, { couleur: "#111111", buse: 40, pochoir: { id: "etoile", x: 200, y: 300, taille: 120, angle: 15 } }),
  ],
};

describe("générateur pseudo-aléatoire", () => {
  it("donne la même suite pour la même graine", () => {
    const a = mulberry32(123), b = mulberry32(123);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });
});

describe("rendu du spray", () => {
  it("dessine exactement la même image deux fois", () => {
    expect(Buffer.from(rendre(GRAFF)).equals(Buffer.from(rendre(GRAFF)))).toBe(true);
  });

  it("change avec la graine", () => {
    const autre = { ...GRAFF, graine: 8 };
    expect(Buffer.from(rendre(GRAFF)).equals(Buffer.from(rendre(autre)))).toBe(false);
  });

  it("dessiner au fur et à mesure donne la même image que tout dessiner d'un coup", () => {
    const c = createCanvas(TAILLE, TAILLE);
    const ctx = c.getContext("2d") as unknown as Ctx2D;
    const rendu = new RenduGraff(GRAFF.graine, plateformeNode);
    for (const trace of GRAFF.traces) {
      const enCours = { ...trace, points: [] as typeof trace.points };
      const peintre = rendu.commencer(enCours);
      for (const p of trace.points) {
        enCours.points.push(p);
        if (enCours.points.length % 3 === 0) peintre.peindre(ctx);
      }
      peintre.peindre(ctx);
    }
    const progressif = ctx.getImageData(0, 0, TAILLE, TAILLE).data;
    expect(Buffer.from(progressif).equals(Buffer.from(rendre(GRAFF)))).toBe(true);
  });

  it("produit une coulure quand on reste immobile", () => {
    const img = rendre({ graine: 1, traces: [geste(() => [200, 100], 0, { couleur: "#000000", buse: 40, arretFinalMs: 2000 })] });
    // Sous le jet (rayon 20 px), au moins un pixel peint plus bas que 40 px.
    let peintSous = false;
    for (let y = 165; y < TAILLE && !peintSous; y++) for (let x = 150; x < 250; x++) if (img[(y * TAILLE + x) * 4 + 3]! > 0) peintSous = true;
    expect(peintSous).toBe(true);
  });
});

describe("pochoirs", () => {
  it("la peinture ne déborde jamais d'un pochoir carré, coulures comprises", () => {
    const pose = { id: "carre", x: 200, y: 200, taille: 100, angle: 0 };
    const img = rendre({
      graine: 3,
      traces: [
        geste(zigzag(200, 200, 160, 8), 1500, { couleur: "#00a6ff", buse: 60, pochoir: pose }),
        geste(() => [200, 240], 0, { couleur: "#e8261b", buse: 60, pochoir: pose, arretFinalMs: 2500 }),
      ],
    });
    // Le carré de découpe va de 6 à 94 % de 100 px, centré : de 156 à 244 px.
    let deborde = 0, dedans = 0;
    for (let y = 0; y < TAILLE; y++) for (let x = 0; x < TAILLE; x++) {
      const a = img[(y * TAILLE + x) * 4 + 3]!;
      const interieur = x >= 155 && x <= 245 && y >= 155 && y <= 245;
      if (!interieur && a > 0) deborde++;
      if (interieur && a > 0) dedans++;
    }
    expect(deborde).toBe(0);
    expect(dedans).toBeGreaterThan(5000);
  });

  it("les 10 pochoirs et toutes les lettres ont une découpe", () => {
    expect(POCHOIRS).toHaveLength(10);
    const formes = POCHOIRS.flatMap((p) => (p.id === "alphabet" ? LETTRES_ALPHABET.map((l) => ({ p, l })) : [{ p, l: undefined }]));
    for (const { p, l } of formes) {
      const c = createCanvas(100, 100);
      const ctx = c.getContext("2d");
      ctx.fill(plateformeNode.creerChemin(p.chemin(l)) as never, p.regle);
      const data = ctx.getImageData(0, 0, 100, 100).data;
      let plein = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) plein++;
      expect(plein, `${p.id} ${l ?? ""}`).toBeGreaterThan(400);
    }
  });
});

describe("surfaces", () => {
  it("les 4 surfaces du MVP se génèrent en 512 px", () => {
    expect(SURFACES.map((s) => s.id)).toEqual(["beton", "brique", "metal", "rideau"]);
    for (const s of SURFACES) {
      const surface = genererSurface(s.id, plateformeNode);
      expect(surface.fond.width).toBe(512);
      expect(surface.relief.height).toBe(512);
    }
  });
});

describe("cartes de découpe des pochoirs", () => {
  it("le fichier des règles est à jour avec les formes des pochoirs", async () => {
    const { fichierMasques } = await import("../outils/masques.js");
    const { readFileSync } = await import("node:fs");
    const actuel = readFileSync(new URL("../../rules/src/masques-pochoirs.ts", import.meta.url), "utf8");
    expect(actuel.replace(/\r\n/g, "\n"), "relancer : npx tsx outils/generer-masques.ts").toBe(fichierMasques());
  });
});
