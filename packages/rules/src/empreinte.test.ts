import { assemblerParametres, type Graff, type Point } from "@graff-wall/shared";
import { describe, expect, it } from "vitest";
import { calculerEmpreinte, celluleDeCle, rectangleDesCellules } from "./empreinte.js";
import { coutGraff } from "./encre.js";

const P = assemblerParametres();
const MUR = { largeur: 512, hauteur: 512 };

/** Trait horizontal à vitesse constante : un point toutes les 16 ms. */
function trait(x0: number, x1: number, y: number, dureeMs: number, buse: number): Graff {
  const points: Point[] = [];
  const n = Math.round(dureeMs / 16);
  for (let i = 0; i <= n; i++) points.push({ x: Math.round(x0 + ((x1 - x0) * i) / n), y, t: i * 16, p: 255 });
  return { graine: 1, traces: [{ couleur: "#000000", buse, points }] };
}

describe("coût en encre", () => {
  it("la largeur de la buse sur le chemin, plus un disque par seconde de pulvérisation", () => {
    // 500 px avec une buse de 20 en 1 s (62 segments de 16 ms) : 20 × 500 + π × 10² × 0,992 ≈ 10 312 px², soit 10,3 unités.
    const e = calculerEmpreinte(trait(100, 600, 300, 992, 20), { x: 0, y: 0 }, MUR, P);
    expect(e.surfacePx2).toBeCloseTo(10_000 + Math.PI * 100 * 0.992, 0);
  });

  it("rester immobile 2 s avec une buse de 40 coûte deux disques", () => {
    const points: Point[] = Array.from({ length: 126 }, (_, i) => ({ x: 300, y: 300, t: i * 16, p: 255 }));
    const e = calculerEmpreinte({ graine: 1, traces: [{ couleur: "#000000", buse: 40, points }] }, { x: 0, y: 0 }, MUR, P);
    expect(e.surfacePx2).toBeCloseTo(2 * Math.PI * 400, 0);
  });
});

describe("cases touchées", () => {
  it("un trait couvre les cases autour de son chemin, décalées par l'origine", () => {
    const e = calculerEmpreinte(trait(100, 600, 300, 1000, 20), { x: 1600, y: 0 }, MUR, P);
    const cases = e.cellules.map(celluleDeCle);
    expect(cases.some((c) => c.cx === Math.floor(1950 / 16) && c.cy === Math.floor(300 / 16))).toBe(true);
    expect(Math.min(...cases.map((c) => c.cx))).toBeGreaterThanOrEqual(Math.floor((1600 + 100 - 40) / 16));
    expect(Math.max(...cases.map((c) => c.cy))).toBeLessThan(Math.ceil((300 + 40) / 16));
  });

  it("un pochoir limite les cases à son carré", () => {
    const g = trait(0, 1000, 300, 2000, 60);
    g.traces[0]!.pochoir = { id: "carre", x: 500, y: 300, taille: 160, angle: 0 };
    const cases = calculerEmpreinte(g, { x: 0, y: 0 }, MUR, P).cellules.map(celluleDeCle);
    expect(Math.min(...cases.map((c) => c.cx))).toBeGreaterThanOrEqual(Math.floor((500 - 82 - 12) / 16));
    expect(Math.max(...cases.map((c) => c.cx))).toBeLessThanOrEqual(Math.ceil((500 + 82 + 12) / 16));
  });

  it("ignore ce qui sort du mur", () => {
    const e = calculerEmpreinte(trait(0, 200, 10, 500, 60), { x: 0, y: 0 }, MUR, P);
    expect(e.cellules.every((k) => celluleDeCle(k).cy >= 0)).toBe(true);
  });

  it("refuse un graff plus grand que 1 024 px", () => {
    expect(() => calculerEmpreinte(trait(0, 1100, 10, 500, 20), { x: 0, y: 0 }, MUR, P)).toThrow();
  });

  it("calcule vite un graff de 20 000 points (vérification du serveur)", () => {
    for (const buse of [4, 24, 96]) {
      const traces = [];
      for (let k = 0; k < 20; k++) {
        const points: Point[] = [];
        for (let i = 0; i < 1000; i++) {
          const u = i / 1000;
          points.push({ x: Math.round(100 + u * 800), y: Math.round(500 + Math.sin(u * 30 + k) * 300), t: i * 16, p: 200 });
        }
        traces.push({ couleur: "#000000", buse, points });
      }
      const g: Graff = { graine: 1, traces };
      calculerEmpreinte(g, { x: 0, y: 0 }, MUR, P); // échauffement
      const t0 = performance.now();
      const e = calculerEmpreinte(g, { x: 0, y: 0 }, MUR, P);
      const ms = performance.now() - t0;
      console.log(`20 000 points, buse ${buse} : ${ms.toFixed(1)} ms, ${e.cellules.length} cases`);
      expect(ms).toBeLessThan(200);
    }
  });
});

describe("encre et pochoirs", () => {
  it("seule la peinture qui traverse la découpe est comptée", () => {
    const libre = trait(0, 1000, 300, 2000, 40);
    const avecCarre = trait(0, 1000, 300, 2000, 40);
    // Un carré de 200 px (découpe de 176 px) traversé par un trait de 1 000 px : environ 17,6 % du coût.
    avecCarre.traces[0]!.pochoir = { id: "carre", x: 500, y: 300, taille: 200, angle: 30 };
    const c1 = calculerEmpreinte(libre, { x: 0, y: 0 }, MUR, P).surfacePx2;
    const c2 = calculerEmpreinte(avecCarre, { x: 0, y: 0 }, MUR, P).surfacePx2;
    const attendu = 176 / Math.cos(Math.PI / 6) / 1000; // trait horizontal dans un carré tourné de 30°
    expect(c2 / c1).toBeGreaterThan(attendu * 0.9);
    expect(c2 / c1).toBeLessThan(attendu * 1.1);
  });

  it("un trait qui passe à côté de la découpe ne coûte rien", () => {
    const g = trait(0, 1000, 300, 2000, 20);
    g.traces[0]!.pochoir = { id: "etoile", x: 500, y: 600, taille: 200, angle: 0 };
    expect(calculerEmpreinte(g, { x: 0, y: 0 }, MUR, P).surfacePx2).toBe(0);
  });
});

describe("fond gratuit", () => {
  it("un graff avec fond occupe tout le rectangle de cases autour de son dessin", () => {
    const deux: Graff = {
      graine: 1,
      traces: [
        { couleur: "#000000", buse: 10, points: [{ x: 50, y: 50, t: 0, p: 200 }, { x: 52, y: 50, t: 16, p: 200 }] },
        { couleur: "#000000", buse: 10, points: [{ x: 300, y: 200, t: 0, p: 200 }, { x: 302, y: 200, t: 16, p: 200 }] },
      ],
    };
    const sans = calculerEmpreinte(deux, { x: 0, y: 0 }, { largeur: 4096, hauteur: 4096 }, P).cellules;
    const avec = calculerEmpreinte({ ...deux, fond: "#123456" }, { x: 0, y: 0 }, { largeur: 4096, hauteur: 4096 }, P).cellules;
    expect(avec).toEqual(rectangleDesCellules(sans));
    expect(avec.length).toBeGreaterThan(sans.length * 3);
    const xs = sans.map((c) => celluleDeCle(c).cx), ys = sans.map((c) => celluleDeCle(c).cy);
    expect(avec.length).toBe((Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1));
  });

  it("repasser au même endroit ne coûte rien de plus : le coût suit les cases", () => {
    const une = trait(100, 400, 300, 1000, 20);
    const trois: Graff = { graine: 1, traces: [...une.traces, ...une.traces, ...une.traces] };
    const a = calculerEmpreinte(une, { x: 0, y: 0 }, MUR, P), b = calculerEmpreinte(trois, { x: 0, y: 0 }, MUR, P);
    expect(coutGraff(b.cellules.length, P)).toBe(coutGraff(a.cellules.length, P));
    expect(b.surfacePx2).toBeGreaterThan(a.surfacePx2 * 2);
  });

  it("le plus grand graff possible, avec fond, tient dans un réservoir plein", () => {
    const coin = (x: number, y: number) => ({ couleur: "#000000", buse: P.BUSE_MAX, points: [{ x, y, t: 0, p: 255 }, { x, y, t: 3000, p: 255 }] });
    const g: Graff = { graine: 7, fond: "#000000", traces: [coin(0, 0), coin(P.TAILLE_MAX_GRAFF, P.TAILLE_MAX_GRAFF)] };
    const e = calculerEmpreinte(g, { x: 2000, y: 2000 }, { largeur: 1024, hauteur: 1024 }, P);
    expect(coutGraff(e.cellules.length, P)).toBeLessThanOrEqual(P.ENCRE_MAX);
    expect(e.cellules.length * 256).toBeLessThanOrEqual(P.ENCRE_MAX * P.PX2_PAR_UNITE_ENCRE * 1.15);
  });
});
