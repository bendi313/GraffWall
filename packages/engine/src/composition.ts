// Dessine un morceau du mur tel qu'on le voit : surfaces, puis chaque graff
// découpé à ses cases avec le relief du mur (joints, rivets) par-dessus sa
// peinture. Sert aux images partagées (navigateur) et aux aperçus des zones
// calculés par GitHub Actions (Node) : le même rendu des deux côtés.

import { pansDansRectangle, type ConfigMur, type Graff } from "@graff-wall/shared";
import { RenduGraff } from "./spray.js";
import { genererSurface, type IdSurface, type Surface } from "./surfaces.js";
import { contexte, type CanvasLike, type Ctx2D, type Plateforme } from "./types.js";

export interface GraffAPoser extends Graff {
  origine: { x: number; y: number };
  /** Cases du graff publié (la peinture y est découpée). Absent pour un brouillon. */
  cellules?: readonly number[];
  /** Opacité due à l'usure, de 0 à 1. */
  opacite?: number;
}

export interface Region {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

/** Garde les surfaces déjà générées (une génération prend environ 0,1 s). */
export function surfacesEnCache(plateforme: Plateforme): (id: IdSurface) => Surface {
  const cache = new Map<IdSurface, Surface>();
  return (id) => {
    let s = cache.get(id);
    if (!s) {
      s = genererSurface(id, plateforme);
      cache.set(id, s);
    }
    return s;
  };
}

/** Rectangle couvert par des cases, en pixels du mur. */
export function boiteDesCellules(cellules: readonly number[], tailleCellule: number): Region {
  let cx0 = Infinity, cy0 = Infinity, cx1 = -Infinity, cy1 = -Infinity;
  for (const c of cellules) {
    const cx = c % 65_536, cy = Math.floor(c / 65_536);
    if (cx < cx0) cx0 = cx;
    if (cx > cx1) cx1 = cx;
    if (cy < cy0) cy0 = cy;
    if (cy > cy1) cy1 = cy;
  }
  return { x: cx0 * tailleCellule, y: cy0 * tailleCellule, largeur: (cx1 - cx0 + 1) * tailleCellule, hauteur: (cy1 - cy0 + 1) * tailleCellule };
}

function remplir(ctx: Ctx2D, mur: ConfigMur, r: Region, motif: (id: IdSurface) => CanvasLike): void {
  for (const p of pansDansRectangle(mur, r.x, r.y, r.largeur, r.hauteur)) {
    ctx.fillStyle = ctx.createPattern(motif(p.pan.surface) as unknown as CanvasImageSource, "repeat")!;
    ctx.fillRect(p.x, p.y, p.largeur, p.hauteur);
  }
}

/**
 * Dessine la région `r` du mur dans `ctx`, à l'échelle `echelle` (pixels de
 * l'image par pixel du mur). `ctx` doit faire au moins r × echelle. Les graffs
 * sont dessinés dans l'ordre donné (du plus ancien au plus récent).
 */
export function dessinerRegion(
  ctx: Ctx2D,
  options: {
    mur: ConfigMur;
    surface: (id: IdSurface) => Surface;
    graffs: readonly GraffAPoser[];
    region: Region;
    echelle: number;
    tailleCellule: number;
    plateforme: Plateforme;
  },
): void {
  const { mur, surface, region: r, echelle: k, tailleCellule: S, plateforme } = options;
  const L = Math.ceil(r.largeur * k), H = Math.ceil(r.hauteur * k);
  ctx.save();
  ctx.setTransform(k, 0, 0, k, -r.x * k, -r.y * k);
  remplir(ctx, mur, r, (id) => surface(id).fond);
  ctx.restore();

  const calque = plateforme.creerCanvas(L, H);
  const c = contexte(calque);
  for (const g of options.graffs) {
    if ((g.opacite ?? 1) <= 0) continue;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, L, H);
    c.setTransform(k, 0, 0, k, -r.x * k, -r.y * k);
    c.save();
    if (g.cellules) {
      const cases = plateforme.creerChemin("");
      for (const cle of g.cellules) cases.rect((cle % 65_536) * S, Math.floor(cle / 65_536) * S, S, S);
      c.clip(cases);
    }
    if (g.fond && g.cellules?.length) {
      // Fond gratuit : tout le rectangle des cases, sous la peinture.
      const b = boiteDesCellules(g.cellules, S);
      c.fillStyle = g.fond;
      c.fillRect(b.x, b.y, b.largeur, b.hauteur);
    }
    c.save();
    c.translate(g.origine.x, g.origine.y);
    RenduGraff.dessiner(c, g, plateforme);
    c.restore();
    c.globalCompositeOperation = "source-atop";
    remplir(c, mur, r, (id) => surface(id).relief);
    c.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = g.opacite ?? 1;
    ctx.drawImage(calque as unknown as CanvasImageSource, 0, 0);
    ctx.restore();
  }
}
