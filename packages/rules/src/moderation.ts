// Poids des votes et des signalements, masquage, validation sous bâche.

import type { ModeValidation, Parametres } from "@graff-wall/shared";
import type { Identite } from "./immunite.js";

/** Poids d'un like pour le calcul des bombes et du Hall of Fame. */
export function poidsLike(identite: Identite, P: Parametres): number {
  return identite === "membre" ? P.POIDS_LIKE_MEMBRE : P.POIDS_LIKE_VISITEUR;
}

/** Poids d'un signalement : un membre de plus de 7 jours, un membre récent, ou un visiteur. */
export function poidsSignalement(
  signaleur: { type: Identite; inscritLe?: number },
  maintenant: number,
  P: Parametres,
): number {
  if (signaleur.type === "visiteur") return P.POIDS_SIGNALEMENT_VISITEUR;
  const confirme = signaleur.inscritLe !== undefined && maintenant - signaleur.inscritLe > P.ANCIENNETE_MEMBRE_CONFIRME;
  return confirme ? P.POIDS_SIGNALEMENT_MEMBRE_CONFIRME : P.POIDS_SIGNALEMENT_MEMBRE_RECENT;
}

/** Un graff dont le score de signalement atteint SEUIL_SIGNALEMENT est masqué. */
export function doitMasquer(scoreSignalement: number, P: Parametres): boolean {
  return scoreSignalement + 1e-9 >= P.SEUIL_SIGNALEMENT;
}

/** Limites quotidiennes d'un visiteur (les membres n'en ont pas au MVP). */
export function peutVoter(identite: Identite, votesAujourdhui: number, P: Parametres): boolean {
  return identite === "membre" || votesAujourdhui < P.VOTES_VISITEUR_MAX_JOUR;
}
export function peutSignaler(identite: Identite, signalementsAujourdhui: number, P: Parametres): boolean {
  return identite === "membre" || signalementsAujourdhui < P.SIGNALEMENTS_VISITEUR_MAX_JOUR;
}

/**
 * Le graff passe-t-il sous bâche ? En mode « nouveaux », oui tant que
 * l'auteur (visiteur ou compte) n'a pas NB_GRAFFS_CONFIANCE graffs validés
 * depuis son dernier refus ou masquage.
 */
export function passeSousBache(validesDepuisDernierRefus: number, P: Parametres, mode: ModeValidation = P.MODE_VALIDATION): boolean {
  if (mode === "tous") return true;
  if (mode === "aucun") return false;
  return validesDepuisDernierRefus < P.NB_GRAFFS_CONFIANCE;
}

export type IssueValidation = "valide" | "refuse" | "en_attente" | "expire";

/** Décision des modérateurs sur un graff sous bâche. */
export function issueValidation(
  votes: { ok: number; pasOk: number },
  soumisLe: number,
  maintenant: number,
  P: Parametres,
): IssueValidation {
  if (votes.pasOk >= P.NB_REFUS) return "refuse";
  if (votes.ok >= P.NB_VALIDATIONS) return "valide";
  if (maintenant - soumisLe >= P.DELAI_VALIDATION_MAX) return "expire";
  return "en_attente";
}

/** L'auteur peut contester une fois, dans DELAI_CONTESTATION après la décision. */
export function peutContester(decideLe: number, dejaConteste: boolean, maintenant: number, P: Parametres): boolean {
  return !dejaConteste && maintenant - decideLe <= P.DELAI_CONTESTATION;
}
