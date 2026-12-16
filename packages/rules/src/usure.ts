// Usure : un graff sans like s'estompe puis disparaît.

import type { Parametres } from "@graff-wall/shared";
import type { EtatVotes } from "./immunite.js";

/** debut_usure = max(immunity_end, dernier_like + DELAI_AVANT_USURE) − usure_avancee. */
export function debutUsure(e: EtatVotes, P: Parametres): number {
  const dernierLike = e.dernierLike ?? e.afficheLe;
  return Math.max(e.immunityEnd, dernierLike + P.DELAI_AVANT_USURE) - e.usureAvancee;
}

/** Opacité de 1 (intact) à 0 (effacé), linéaire sur DUREE_USURE. */
export function opacite(e: EtatVotes, maintenant: number, P: Parametres): number {
  const o = 1 - (maintenant - debutUsure(e, P)) / P.DUREE_USURE;
  return Math.max(0, Math.min(1, o));
}

/** Moment où le graff atteint 0 % et passe au statut « efface ». */
export function finUsure(e: EtatVotes, P: Parametres): number {
  return debutUsure(e, P) + P.DUREE_USURE;
}

export function estEfface(e: EtatVotes, maintenant: number, P: Parametres): boolean {
  return maintenant >= finUsure(e, P);
}
