// Immunité : la protection d'un graff contre le recouvrement.
// Toutes les dates sont en millisecondes (Date.now()).

import type { Parametres } from "@graff-wall/shared";

/** Qui vote : au MVP, tout le monde est visiteur. */
export type Identite = "membre" | "visiteur";

/** Durée gagnée par un like. */
export function gainLike(identite: Identite, P: Parametres): number {
  return identite === "membre" ? P.IMMUNITE_PAR_LIKE_MEMBRE : P.IMMUNITE_PAR_LIKE_VISITEUR;
}

/** Durée perdue par un dislike : la moitié du gain d'un like (RATIO_DISLIKE). */
export function perteDislike(identite: Identite, P: Parametres): number {
  return gainLike(identite, P) * P.RATIO_DISLIKE;
}

/** Fin de l'immunité de départ, comptée depuis l'affichage (publication directe ou validation). */
export function immuniteDeDepart(afficheLe: number, P: Parametres): number {
  return afficheLe + P.IMMUNITE_DEPART;
}

export function estImmunise(immunityEnd: number, maintenant: number): boolean {
  return maintenant < immunityEnd;
}

export function immuniteRestante(immunityEnd: number, maintenant: number): number {
  return Math.max(0, immunityEnd - maintenant);
}

/** Remplissage du halo, de 0 (vide) à 1 (72 h restantes). */
export function remplissageHalo(immunityEnd: number, maintenant: number, P: Parametres): number {
  return Math.min(1, immuniteRestante(immunityEnd, maintenant) / P.IMMUNITE_RESTANTE_MAX);
}

/** État d'un graff qui évolue avec les votes. */
export interface EtatVotes {
  afficheLe: number;
  immunityEnd: number;
  /** Date du dernier like, ou null s'il n'en a reçu aucun. */
  dernierLike: number | null;
  /** Avance de l'usure due aux dislikes reçus hors immunité, en ms. */
  usureAvancee: number;
}

/**
 * Un like : immunity_end = min(max(immunity_end, now) + gain, now + IMMUNITE_RESTANTE_MAX).
 * Il remet aussi l'usure à zéro.
 */
export function appliquerLike(e: EtatVotes, maintenant: number, identite: Identite, P: Parametres): EtatVotes {
  return {
    ...e,
    immunityEnd: Math.min(Math.max(e.immunityEnd, maintenant) + gainLike(identite, P), maintenant + P.IMMUNITE_RESTANTE_MAX),
    dernierLike: maintenant,
    usureAvancee: 0,
  };
}

/**
 * Un dislike : pendant l'immunité, il la raccourcit sans jamais passer sous
 * l'immunité de départ ; après, il avance l'usure de la même durée.
 */
export function appliquerDislike(e: EtatVotes, maintenant: number, identite: Identite, P: Parametres): EtatVotes {
  const perte = perteDislike(identite, P);
  if (estImmunise(e.immunityEnd, maintenant)) {
    return { ...e, immunityEnd: Math.max(e.immunityEnd - perte, immuniteDeDepart(e.afficheLe, P)) };
  }
  return { ...e, usureAvancee: e.usureAvancee + perte };
}
