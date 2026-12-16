// Les 10 pochoirs du MVP, créés pour le projet (aucune source externe).
// Chaque pochoir est une forme dans un carré de 100 × 100 : l'intérieur de la
// forme est la découpe, là où la peinture passe.

import { mulberry32 } from "@graff-wall/shared";

export type RegleRemplissage = "nonzero" | "evenodd";

export interface DefinitionPochoir {
  id: string;
  nom: string;
  regle: RegleRemplissage;
  /** Chemin SVG de la découpe. `lettre` ne sert qu'à l'alphabet. */
  chemin(lettre?: string): string;
}

const f = (n: number) => String(Math.round(n * 100) / 100);

function polygone(points: [number, number][]): string {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join(" ") + " Z";
}

function cercle(cx: number, cy: number, r: number): string {
  return `M${f(cx - r)} ${f(cy)} A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)} A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)} Z`;
}

function rectangleArrondi(x: number, y: number, l: number, h: number, r: number): string {
  return (
    `M${f(x + r)} ${f(y)} H${f(x + l - r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + l)} ${f(y + r)} ` +
    `V${f(y + h - r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + l - r)} ${f(y + h)} ` +
    `H${f(x + r)} A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)} ` +
    `V${f(y + r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)} Z`
  );
}

function etoile(): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 48 : 19;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([50 + r * Math.cos(a), 54 + r * Math.sin(a)]);
  }
  return polygone(pts);
}

function eclaboussure(): string {
  const alea = mulberry32(2026);
  const pics = new Set<number>();
  while (pics.size < 9) pics.add(Math.floor(alea() * 48));
  const pts: [number, number][] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = pics.has(i) ? 32 + alea() * 12 : 20 + alea() * 6;
    pts.push([50 + r * Math.cos(a), 50 + r * Math.sin(a)]);
  }
  let d = polygone(pts);
  for (let i = 0; i < 14; i++) {
    const a = alea() * Math.PI * 2;
    const dist = 34 + alea() * 12;
    d += " " + cercle(50 + dist * Math.cos(a), 50 + dist * Math.sin(a), 1.5 + alea() * 3);
  }
  return d;
}

// Alphabet pochoir en 5 × 7 : chaque rangée est une barre séparée de la
// suivante par un petit pont, comme sur un vrai pochoir découpé.
const GLYPHES: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
};

export const LETTRES_ALPHABET: readonly string[] = Object.keys(GLYPHES);

function lettre(car = "A"): string {
  const glyphe = GLYPHES[car.toUpperCase()] ?? GLYPHES.A!;
  const cellule = 100 / 7;
  const ox = (100 - 5 * cellule) / 2;
  const morceaux: string[] = [];
  glyphe.forEach((rangee, r) => {
    let c = 0;
    while (c < 5) {
      if (rangee[c] !== "#") { c++; continue; }
      let fin = c;
      while (fin < 5 && rangee[fin] === "#") fin++;
      morceaux.push(rectangleArrondi(ox + c * cellule + 0.6, r * cellule + 1.1, (fin - c) * cellule - 1.2, cellule - 2.2, 2));
      c = fin;
    }
  });
  return morceaux.join(" ");
}

const CATALOGUE: DefinitionPochoir[] = [
  { id: "etoile", nom: "Étoile", regle: "nonzero", chemin: etoile },
  {
    id: "coeur", nom: "Cœur", regle: "nonzero",
    chemin: () => "M50 88 C22 68 4 50 9 30 C14 11 39 8 50 28 C61 8 86 11 91 30 C96 50 78 68 50 88 Z",
  },
  {
    id: "couronne", nom: "Couronne", regle: "nonzero",
    chemin: () =>
      polygone([[8, 80], [8, 38], [29, 58], [50, 24], [71, 58], [92, 38], [92, 80]]) +
      " " + rectangleArrondi(8, 84, 84, 9, 2) +
      " " + cercle(8, 31, 6) + " " + cercle(50, 16, 7) + " " + cercle(92, 31, 6),
  },
  {
    id: "fleche", nom: "Flèche", regle: "nonzero",
    chemin: () => polygone([[4, 39], [56, 39], [56, 16], [96, 50], [56, 84], [56, 61], [4, 61]]),
  },
  {
    id: "cadenas", nom: "Cadenas", regle: "evenodd",
    chemin: () =>
      "M26 46 L26 34 A24 24 0 0 1 74 34 L74 46 L65 46 L65 34 A15 15 0 0 0 35 34 L35 46 Z " +
      rectangleArrondi(16, 46, 68, 50, 7) +
      " M45.5 67.36 A7 7 0 1 1 54.5 67.36 L57 84 L43 84 Z",
  },
  {
    id: "eclair", nom: "Éclair", regle: "nonzero",
    chemin: () => polygone([[60, 2], [16, 56], [45, 56], [34, 98], [84, 38], [54, 38], [68, 2]]),
  },
  { id: "cercle", nom: "Cercle", regle: "nonzero", chemin: () => cercle(50, 50, 46) },
  { id: "carre", nom: "Carré", regle: "nonzero", chemin: () => "M6 6 H94 V94 H6 Z" },
  { id: "alphabet", nom: "Alphabet", regle: "nonzero", chemin: lettre },
  { id: "eclaboussure", nom: "Éclaboussure", regle: "nonzero", chemin: eclaboussure },
];

export const POCHOIRS: readonly DefinitionPochoir[] = CATALOGUE;

export function trouverPochoir(id: string): DefinitionPochoir | undefined {
  return CATALOGUE.find((p) => p.id === id);
}
