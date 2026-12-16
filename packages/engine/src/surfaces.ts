// Surfaces du mur, générées par programme (aucune image externe).
// Chaque surface donne deux carrés de 512 px qui se répètent sans couture :
// - `fond` : la couleur du mur, dessinée sous la peinture ;
// - `relief` : ombres, joints et reflets, dessinés par-dessus la peinture,
//   pour que la peinture épouse la matière du mur.

import { mulberry32, type Aleatoire } from "@graff-wall/shared";
import { contexte, type CanvasLike, type Plateforme } from "./types.js";

export const TAILLE_TEXTURE = 512;

export type IdSurface = "beton" | "brique" | "metal" | "rideau";

export const SURFACES: readonly { id: IdSurface; nom: string }[] = [
  { id: "beton", nom: "Béton brut" },
  { id: "brique", nom: "Brique" },
  { id: "metal", nom: "Plaques de métal" },
  { id: "rideau", nom: "Rideau de fer" },
];

export interface Surface {
  fond: CanvasLike;
  relief: CanvasLike;
}

const T = TAILLE_TEXTURE;
const lisse = (t: number) => t * t * (3 - 2 * t);

/** Bruit de valeur périodique (il se raccorde sur les bords), de -1 à 1. */
function bruit(alea: Aleatoire, periodeX: number, periodeY = periodeX): (x: number, y: number) => number {
  const grille = new Float32Array(periodeX * periodeY);
  for (let i = 0; i < grille.length; i++) grille[i] = alea() * 2 - 1;
  const sx = periodeX / T, sy = periodeY / T;
  return (x, y) => {
    const gx = x * sx, gy = y * sy;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const tx = lisse(gx - x0), ty = lisse(gy - y0);
    const i0 = x0 % periodeX, i1 = (x0 + 1) % periodeX;
    const j0 = (y0 % periodeY) * periodeX, j1 = ((y0 + 1) % periodeY) * periodeX;
    const v00 = grille[j0 + i0]!, v10 = grille[j0 + i1]!, v01 = grille[j1 + i0]!, v11 = grille[j1 + i1]!;
    const a = v00 + (v10 - v00) * tx;
    const b = v01 + (v11 - v01) * tx;
    return a + (b - a) * ty;
  };
}

/** Somme de plusieurs bruits, du plus large au plus fin. */
function fractal(alea: Aleatoire, periodes: number[]): (x: number, y: number) => number {
  const couches = periodes.map((p) => bruit(alea, p));
  const poids = couches.map((_, i) => 1 / 2 ** i);
  const total = poids.reduce((a, b) => a + b, 0);
  const n = couches.length;
  return (x, y) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += couches[i]!(x, y) * poids[i]!;
    return s / total;
  };
}

type Pixel = (x: number, y: number) => [number, number, number, number];

function remplir(plateforme: Plateforme, pixel: Pixel): CanvasLike {
  const canvas = plateforme.creerCanvas(T, T);
  const ctx = contexte(canvas);
  const img = ctx.createImageData(T, T);
  const d = img.data;
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const [r, g, b, a] = pixel(x, y);
      const i = (y * T + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Relief : une valeur de -1 (ombre) à 1 (lumière) devient du noir ou du blanc transparent. */
function lumiere(v: number, forceOmbre = 160, forceLumiere = 110): [number, number, number, number] {
  return v >= 0 ? [255, 255, 255, Math.min(255, v * forceLumiere)] : [0, 0, 0, Math.min(255, -v * forceOmbre)];
}

const borne = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

function beton(plateforme: Plateforme): Surface {
  const alea = mulberry32(101);
  const matiere = fractal(alea, [8, 16, 32, 64, 128]);
  const taches = fractal(alea, [4, 8, 16]);
  const grain = fractal(alea, [128, 256]);
  const pores = new Uint8Array(T * T);
  for (let i = 0; i < 350; i++) {
    const px = Math.floor(alea() * T), py = Math.floor(alea() * T), r = alea() < 0.8 ? 1 : 2;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r) pores[((py + dy + T) % T) * T + ((px + dx + T) % T)] = 1;
    }
  }
  const bruitFin = mulberry32(102);
  const fond = remplir(plateforme, (x, y) => {
    let v = 140 + matiere(x, y) * 16 + (bruitFin() - 0.5) * 6;
    const t = taches(x, y);
    if (t > 0.25) v -= (t - 0.25) * 70;
    return [borne(v), borne(v - 2), borne(v - 7), 255];
  });
  const relief = remplir(plateforme, (x, y) => {
    if (pores[y * T + x]) return [0, 0, 0, 110];
    return lumiere(grain(x, y) * 0.3 + matiere(x, y) * 0.15, 100, 50);
  });
  return { fond, relief };
}

function brique(plateforme: Plateforme): Surface {
  const alea = mulberry32(201);
  const L = 128, H = 64, J = 8; // brique 120 × 56 + joint de 8
  const teintes: [number, number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const s = (alea() - 0.5) * 34;
    teintes.push([148 + s + alea() * 20, 60 + s * 0.5 + alea() * 12, 44 + s * 0.4 + alea() * 8]);
  }
  const matiere = fractal(alea, [16, 32, 64, 128]);
  const grain = fractal(alea, [128, 256]);
  const bruitFin = mulberry32(202);
  const lieu = (x: number, y: number) => {
    const rangee = Math.floor(y / H);
    const decale = (x + (rangee % 2) * (L / 2)) % T;
    const col = Math.floor(decale / L);
    return { rangee, col, bx: decale % L, by: y % H, joint: decale % L < J || y % H < J };
  };
  const fond = remplir(plateforme, (x, y) => {
    const l = lieu(x, y);
    const n = matiere(x, y) * 16 + (bruitFin() - 0.5) * 10;
    if (l.joint) return [borne(172 + n), borne(166 + n), borne(154 + n), 255];
    const [r, g, b] = teintes[(l.rangee * 4 + l.col) % 64]!;
    return [borne(r + n), borne(g + n * 0.6), borne(b + n * 0.5), 255];
  });
  const relief = remplir(plateforme, (x, y) => {
    const l = lieu(x, y);
    if (l.joint) {
      // Le joint est en retrait : plus sombre, et dans l'ombre de la brique au-dessus.
      const ombre = l.by < J && l.by < 4 ? -0.9 : l.bx < J && l.bx < 3 ? -0.75 : -0.45;
      return lumiere(ombre + grain(x, y) * 0.3);
    }
    if (l.by < J + 2) return lumiere(0.45 + grain(x, y) * 0.3);
    if (l.by > H - 3) return lumiere(-0.5);
    if (l.bx < J + 2) return lumiere(0.3);
    return lumiere(grain(x, y) * 0.45 + matiere(x, y) * 0.2, 120, 70);
  });
  return { fond, relief };
}

function metal(plateforme: Plateforme): Surface {
  const alea = mulberry32(301);
  const P = 256; // plaques de 256 px
  const brosse = bruit(alea, 8, 256);
  const brosse2 = bruit(alea, 4, 128);
  const rouille = fractal(alea, [4, 8, 16, 32]);
  const reflet = fractal(alea, [2, 4]);
  const bruitFin = mulberry32(302);
  const rivets: [number, number][] = [];
  for (let px = 0; px < T; px += P) for (let py = 0; py < T; py += P) {
    for (let k = 16; k < P; k += 32) {
      rivets.push([px + k, py + 10], [px + 10, py + k]);
    }
  }
  const rivet = (x: number, y: number) => {
    for (const [rx, ry] of rivets) {
      const dx = ((x - rx + T + T / 2) % T) - T / 2, dy = ((y - ry + T + T / 2) % T) - T / 2;
      if (dx * dx + dy * dy <= 20) return { dx, dy };
    }
    return undefined;
  };
  const fond = remplir(plateforme, (x, y) => {
    let v = 122 + brosse(x, y) * 10 + brosse2(x, y) * 8 + (bruitFin() - 0.5) * 6;
    let rgb: [number, number, number] = [v, v + 4, v + 8];
    const ro = rouille(x, y);
    const bord = Math.min(x % P, y % P) < 18 ? 0.15 : 0;
    if (ro + bord > 0.32) {
      const f = Math.min(1, (ro + bord - 0.32) * 3);
      rgb = [rgb[0] * (1 - f) + (128 + ro * 40) * f, rgb[1] * (1 - f) + 66 * f, rgb[2] * (1 - f) + 34 * f];
    }
    return [borne(rgb[0]), borne(rgb[1]), borne(rgb[2]), 255];
  });
  const relief = remplir(plateforme, (x, y) => {
    const sx = x % P, sy = y % P;
    if (sx < 2 || sy < 2) return [0, 0, 0, 170];
    if (sx < 3 || sy < 3) return [255, 255, 255, 70];
    const r = rivet(x, y);
    if (r) return lumiere(-(r.dx + r.dy) / 6, 170, 150);
    return lumiere(reflet(x, y) * 0.5 + brosse(x, y) * 0.25, 90, 90);
  });
  return { fond, relief };
}

function rideau(plateforme: Plateforme): Surface {
  const alea = mulberry32(401);
  const LAME = 32;
  const salete = fractal(alea, [8, 16, 32]);
  const coulees = bruit(alea, 64, 4);
  const grain = fractal(alea, [128, 256]);
  const bruitFin = mulberry32(402);
  const fond = remplir(plateforme, (x, y) => {
    const v = 150 + salete(x, y) * 16 + (bruitFin() - 0.5) * 6 - Math.max(0, coulees(x, y)) * 18;
    return [borne(v), borne(v + 2), borne(v), 255];
  });
  const relief = remplir(plateforme, (x, y) => {
    const ly = y % LAME;
    if (ly < 2) return [0, 0, 0, 190];
    const profil = Math.sin(((ly - 2) / (LAME - 2)) * Math.PI * 2);
    return lumiere(profil * 0.75 + grain(x, y) * 0.15, 140, 90);
  });
  return { fond, relief };
}

const GENERATEURS: Record<IdSurface, (p: Plateforme) => Surface> = { beton, brique, metal, rideau };

/** Génère une surface (environ 0,1 s : à garder en cache). */
export function genererSurface(id: IdSurface, plateforme: Plateforme): Surface {
  return GENERATEURS[id](plateforme);
}
