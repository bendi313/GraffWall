// Jauge d'encre : limite la taille des graffs, se recharge avec le temps.

import type { Parametres } from "@graff-wall/shared";

export interface EtatEncre {
  /** Encre au moment `majLe`, en unités. */
  encre: number;
  majLe: number;
}

/** encre_actuelle = min(ENCRE_MAX, encre + ENCRE_MAX × (now − encre_maj_le) / RECHARGE_ENCRE). */
export function encreActuelle(e: EtatEncre, maintenant: number, P: Parametres): number {
  const ecoule = Math.max(0, maintenant - e.majLe);
  return Math.min(P.ENCRE_MAX, e.encre + (P.ENCRE_MAX * ecoule) / P.RECHARGE_ENCRE);
}

/** Coût en unités d'encre d'une surface du mur, jamais plus qu'un réservoir plein. */
export function coutEncre(surfacePx2: number, P: Parametres): number {
  return Math.min(P.ENCRE_MAX, surfacePx2 / P.PX2_PAR_UNITE_ENCRE);
}

/** Coût d'un graff : la place qu'il occupe (ses cases), quel que soit le nombre de couches. */
export function coutGraff(nbCellules: number, P: Parametres): number {
  return coutEncre(nbCellules * P.TAILLE_CELLULE * P.TAILLE_CELLULE, P);
}

export type ResultatDebit = { ok: true; etat: EtatEncre } | { ok: false; disponible: number; cout: number };

/** Débite l'encre d'une publication, ou refuse si elle ne suffit pas. */
export function debiterEncre(e: EtatEncre, cout: number, maintenant: number, P: Parametres): ResultatDebit {
  const disponible = encreActuelle(e, maintenant, P);
  if (cout > disponible) return { ok: false, disponible, cout };
  return { ok: true, etat: { encre: disponible - cout, majLe: maintenant } };
}
