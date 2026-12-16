// Graff de démonstration : tracés libres, coulure, pochoirs et alphabet.
import type { Graff } from "../src/types.js";
import { geste, zigzag } from "./gestes.js";

export const GRAFF_DEMO: Graff = {
  graine: 42,
  traces: [
    geste((u) => [60 + u * 900, 160 + Math.sin(u * 9) * 70], 1400, { couleur: "#ff4fa3", buse: 40 }),
    geste((u) => [60 + u * 900, 300 + Math.sin(u * 6) * 40], 600, { couleur: "#00a6ff", buse: 24 }),
    geste((u) => [80 + u * 300, 420], 2200, { couleur: "#ffe600", buse: 14, pression: 0.6 }),
    geste(() => [520, 430], 0, { couleur: "#e8261b", buse: 56, arretFinalMs: 1600 }),
    geste(zigzag(220, 720, 300, 9), 3000, { couleur: "#111111", buse: 48, pochoir: { id: "coeur", x: 220, y: 720, taille: 300, angle: -12 } }),
    geste(zigzag(560, 720, 260, 6), 1600, { couleur: "#ffb000", buse: 64, pochoir: { id: "etoile", x: 560, y: 720, taille: 260, angle: 0 } }),
    geste(zigzag(560, 660, 200, 3), 700, { couleur: "#e8261b", buse: 64, pochoir: { id: "etoile", x: 560, y: 720, taille: 260, angle: 0 } }),
    ...["G", "R", "A", "F"].map((l, i) =>
      geste(zigzag(780 + (i % 2) * 140, 620 + Math.floor(i / 2) * 170, 150, 5), 1200, {
        couleur: "#7b2cbf", buse: 36, pochoir: { id: "alphabet", lettre: l, x: 780 + (i % 2) * 140, y: 620 + Math.floor(i / 2) * 170, taille: 150, angle: 0 },
      }),
    ),
  ],
};
