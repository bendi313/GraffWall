// Configuration d'un mur : taille, zones nommées, et découpage des surfaces
// en rectangles (config/wall.json pour le mur principal).

export type IdSurfaceMur = "beton" | "brique" | "metal" | "rideau";

export interface ZoneMur {
  id: string;
  nom: string;
  /** Coin haut-gauche, en pixels du mur. */
  x: number;
  y: number;
}

export interface PanDeMur {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
  surface: IdSurfaceMur;
}

export interface ConfigMur {
  id: string;
  largeur: number;
  hauteur: number;
  tailleZone: number;
  zones: ZoneMur[];
  surfaces: PanDeMur[];
}

/** Pans de mur qui croisent un rectangle (en pixels du mur), avec leur intersection. */
export function pansDansRectangle(
  mur: ConfigMur,
  x: number,
  y: number,
  largeur: number,
  hauteur: number,
): { pan: PanDeMur; x: number; y: number; largeur: number; hauteur: number }[] {
  const res = [];
  for (const pan of mur.surfaces) {
    const x0 = Math.max(x, pan.x), y0 = Math.max(y, pan.y);
    const x1 = Math.min(x + largeur, pan.x + pan.largeur), y1 = Math.min(y + hauteur, pan.y + pan.hauteur);
    if (x1 > x0 && y1 > y0) res.push({ pan, x: x0, y: y0, largeur: x1 - x0, hauteur: y1 - y0 });
  }
  return res;
}

export function zoneEn(mur: ConfigMur, x: number, y: number): ZoneMur | undefined {
  return mur.zones.find((z) => x >= z.x && y >= z.y && x < z.x + mur.tailleZone && y < z.y + mur.tailleZone);
}
