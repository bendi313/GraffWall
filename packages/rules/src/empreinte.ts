// Empreinte d'un graff : les cases du mur qu'il peut peindre, et la surface
// pulvérisée qui fixe son coût en encre. Calculée à l'identique par le
// client et par le serveur, à partir des seuls tracés.

import type { Graff, Parametres, PochoirPose } from "@graff-wall/shared";
import { MASQUES_POCHOIRS, COTE_MASQUE } from "./masques-pochoirs.js";
import { boiteCoulure, coulureMax, emprise, Peinture, rayonBuse, type Coulure } from "./geometrie.js";

export interface Empreinte {
  /** Cases touchées, en coordonnées du mur, clé = cy × 65 536 + cx, triées. */
  cellules: number[];
  /** Surface pulvérisée en px² (information ; le coût en encre suit le nombre de cases). */
  surfacePx2: number;
}

export function cleCellule(cx: number, cy: number): number {
  return cy * 65_536 + cx;
}

export function celluleDeCle(cle: number): { cx: number; cy: number } {
  return { cx: cle % 65_536, cy: Math.floor(cle / 65_536) };
}

/** Taille du mur, en cases. */
export interface LimitesMur {
  largeur: number;
  hauteur: number;
}

/** Décalages des cases qu'un tampon peut atteindre depuis la case de son centre. */
const noyaux = new Map<string, Int32Array>();
function noyau(portee: number, taille: number): Int32Array {
  const cle = `${portee}:${taille}`;
  let n = noyaux.get(cle);
  if (!n) {
    const k = Math.ceil(portee / taille) + 1;
    const offs: number[] = [];
    for (let dy = -k; dy <= k; dy++) {
      for (let dx = -k; dx <= k; dx++) {
        // Écart minimal entre un point de la case centrale et un point de la case (dx, dy).
        const gx = Math.max(0, Math.abs(dx) - 1) * taille;
        const gy = Math.max(0, Math.abs(dy) - 1) * taille;
        if (Math.hypot(gx, gy) <= portee) offs.push(dx, dy);
      }
    }
    n = Int32Array.from(offs);
    noyaux.set(cle, n);
  }
  return n;
}

/**
 * Calcule l'empreinte d'un graff posé à `origine` (pixels du mur).
 * Les cases hors du mur sont ignorées. Lève une erreur si les points
 * s'étendent sur plus de TAILLE_MAX_GRAFF (à vérifier avant).
 */
export function calculerEmpreinte(
  graff: Graff,
  origine: { x: number; y: number },
  limites: LimitesMur,
  P: Parametres,
): Empreinte {
  const S = P.TAILLE_CELLULE;
  let surface = 0;

  // Boîte des points et marge maximale (portée du jet + coulure).
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, rmax = 1;
  for (const t of graff.traces) {
    rmax = Math.max(rmax, rayonBuse(t.buse));
    for (const p of t.points) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
  }
  if (x0 === Infinity) return { cellules: [], surfacePx2: 0 };
  if (x1 - x0 > P.TAILLE_MAX_GRAFF || y1 - y0 > P.TAILLE_MAX_GRAFF) {
    throw new Error("Graff plus grand que TAILLE_MAX_GRAFF");
  }
  const marge = emprise(rmax) + coulureMax(rmax) + S;
  const gx0 = Math.floor((origine.x + x0 - marge) / S);
  const gy0 = Math.floor((origine.y + y0 - marge) / S);
  const L = Math.ceil((x1 - x0 + 2 * marge) / S) + 2;
  const H = Math.ceil((y1 - y0 + 2 * marge) / S) + 2;

  const total = new Uint8Array(L * H);
  const centres = new Uint8Array(L * H);
  const trace = new Uint8Array(L * H);
  const peinture = new Peinture(graff.graine);
  const listeCentres: number[] = [];

  for (const t of graff.traces) {
    centres.fill(0);
    trace.fill(0);
    listeCentres.length = 0;
    const rayon = rayonBuse(t.buse);

    // Surface pulvérisée : la largeur de la buse sur le chemin parcouru, plus
    // un disque de buse par ENCRE_DUREE_SUR_PLACE de pulvérisation. Avec un
    // pochoir, seule la part du jet qui traverse la découpe est comptée.
    const pts = t.points;
    const disque = Math.PI * rayon * rayon;
    const part = t.pochoir ? partDecoupe(t.pochoir) : () => 1;

    // Cases des centres des tampons, et cases des coulures.
    const marquerCoulure = (c: Coulure) => {
      const b = boiteCoulure(c);
      const cx0 = Math.floor((origine.x + b.x0) / S) - gx0, cx1 = Math.floor((origine.x + b.x1) / S) - gx0;
      const cy0 = Math.floor((origine.y + b.y0) / S) - gy0, cy1 = Math.floor((origine.y + b.y1) / S) - gy0;
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) trace[cy * L + cx] = 1;
    };
    peinture.parcourir(
      pts,
      1,
      t.buse,
      (x, y, _r, depot, chemin) => {
        surface += (t.buse * chemin + (disque * depot) / P.ENCRE_DUREE_SUR_PLACE) * part(x, y);
        const i = (Math.floor((origine.y + y) / S) - gy0) * L + (Math.floor((origine.x + x) / S) - gx0);
        if (!centres[i]) {
          centres[i] = 1;
          listeCentres.push(i);
        }
      },
      marquerCoulure,
    );

    // Chaque case de centre s'étend à toutes les cases que le jet peut atteindre.
    const n = noyau(emprise(rayon), S);
    for (const i of listeCentres) {
      const cx = i % L, cy = (i - cx) / L;
      for (let k = 0; k < n.length; k += 2) trace[(cy + n[k + 1]!) * L + cx + n[k]!] = 1;
    }

    if (t.pochoir) limiterAuPochoir(trace, t.pochoir, origine, gx0, gy0, L, H, S);
    for (let i = 0; i < trace.length; i++) if (trace[i]) total[i] = 1;
  }

  const cellules: number[] = [];
  for (let cy = 0; cy < H; cy++) {
    const my = gy0 + cy;
    if (my < 0 || my >= limites.hauteur) continue;
    for (let cx = 0; cx < L; cx++) {
      const mx = gx0 + cx;
      if (mx < 0 || mx >= limites.largeur || !total[cy * L + cx]) continue;
      cellules.push(cleCellule(mx, my));
    }
  }
  cellules.sort((a, b) => a - b);
  return { cellules: graff.fond ? rectangleDesCellules(cellules) : cellules, surfacePx2: surface };
}

/** Toutes les cases du rectangle qui entoure ces cases (le fond d'un graff), triées. */
export function rectangleDesCellules(cellules: readonly number[]): number[] {
  if (!cellules.length) return [];
  let cx0 = Infinity, cy0 = Infinity, cx1 = -Infinity, cy1 = -Infinity;
  for (const c of cellules) {
    const cx = c % 65_536, cy = Math.floor(c / 65_536);
    if (cx < cx0) cx0 = cx;
    if (cx > cx1) cx1 = cx;
    if (cy < cy0) cy0 = cy;
    if (cy > cy1) cy1 = cy;
  }
  const res: number[] = [];
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) res.push(cleCellule(cx, cy));
  return res;
}

/** Ne garde que les cases qui peuvent toucher le carré du pochoir (la peinture n'en sort pas). */
function limiterAuPochoir(
  masque: Uint8Array,
  pose: PochoirPose,
  origine: { x: number; y: number },
  gx0: number,
  gy0: number,
  L: number,
  H: number,
  S: number,
): void {
  const a = (-pose.angle * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  const demi = pose.taille * 0.51 + (S * Math.SQRT2) / 2 + 1;
  const px = origine.x + pose.x, py = origine.y + pose.y;
  for (let cy = 0; cy < H; cy++) {
    for (let cx = 0; cx < L; cx++) {
      const i = cy * L + cx;
      if (!masque[i]) continue;
      const dx = (gx0 + cx + 0.5) * S - px, dy = (gy0 + cy + 0.5) * S - py;
      const u = dx * cos - dy * sin, v = dx * sin + dy * cos;
      if (Math.abs(u) > demi || Math.abs(v) > demi) masque[i] = 0;
    }
  }
}

const masquesDecodes = new Map<string, Uint8Array>();
function masque(pose: PochoirPose): Uint8Array | undefined {
  const cle = pose.id === "alphabet" ? `alphabet:${(pose.lettre ?? "A").toUpperCase()}` : pose.id;
  let m = masquesDecodes.get(cle);
  if (!m) {
    const b64 = MASQUES_POCHOIRS[cle];
    if (!b64) return undefined;
    const bin = atob(b64);
    m = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) m[i] = bin.charCodeAt(i);
    masquesDecodes.set(cle, m);
  }
  return m;
}

/**
 * Part (0 à 1) de la peinture qui traverse la découpe d'un pochoir, au point
 * (x, y) relatif au graff. Pochoir inconnu : tout est compté.
 */
function partDecoupe(pose: PochoirPose): (x: number, y: number) => number {
  const m = masque(pose);
  if (!m) return () => 1;
  const a = (-pose.angle * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  const echelle = COTE_MASQUE / pose.taille;
  const N = COTE_MASQUE;
  return (x, y) => {
    const dx = x - pose.x, dy = y - pose.y;
    // Position dans la carte, en cases (centre de case à +0,5).
    const u = (dx * cos - dy * sin) * echelle + N / 2 - 0.5;
    const v = (dx * sin + dy * cos) * echelle + N / 2 - 0.5;
    const u0 = Math.floor(u), v0 = Math.floor(v);
    const fu = u - u0, fv = v - v0;
    const val = (i: number, j: number) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : m[j * N + i]!);
    const haut = val(u0, v0) * (1 - fu) + val(u0 + 1, v0) * fu;
    const bas = val(u0, v0 + 1) * (1 - fu) + val(u0 + 1, v0 + 1) * fu;
    return (haut * (1 - fv) + bas * fv) / 255;
  };
}
