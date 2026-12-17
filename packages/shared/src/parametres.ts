// Paramètres du jeu : valeurs de lancement du cahier des charges.
// Ce ne sont que des valeurs par défaut : le serveur les lit dans la table
// `parametres` (D1), d'abord pour le mur concerné, puis en global, et ne
// retombe sur ces valeurs que si rien n'est réglé. Aucune autre partie du
// code ne doit écrire une durée, un seuil ou une taille en dur.

export type ModeValidation = "nouveaux" | "tous" | "aucun";

const MINUTE = 60_000;
const HEURE = 60 * MINUTE;
const JOUR = 24 * HEURE;

const defauts = {
  // Immunité (durées en millisecondes)
  IMMUNITE_DEPART: 6 * HEURE, // 2 h au cahier initial, porté à 6 h le 16/12/2026
  IMMUNITE_PAR_LIKE_MEMBRE: 30 * MINUTE,
  IMMUNITE_PAR_LIKE_VISITEUR: 10 * MINUTE,
  IMMUNITE_RESTANTE_MAX: 72 * HEURE,
  RATIO_DISLIKE: 0.5,

  // Usure
  DELAI_AVANT_USURE: 24 * HEURE,
  DUREE_USURE: 72 * HEURE,
  SEUIL_APLATISSEMENT: 0.8,

  // Encre (1 unité = PX2_PAR_UNITE_ENCRE px² de mur occupés par le graff)
  ENCRE_MAX: 100,
  /**
   * Depuis le 17 décembre 2026, un graff coûte la place qu'il occupe sur le mur
   * (ses cases), et non plus la peinture pulvérisée : repasser au même endroit
   * ne coûte rien. 100 unités = 1,64 Mpx², soit un graff de taille maximale
   * avec la portée du jet et les coulures ; et jamais plus qu'un réservoir plein.
   */
  PX2_PAR_UNITE_ENCRE: 16_384,
  RECHARGE_ENCRE: 60 * MINUTE,
  /** Rester immobile pendant cette durée, à pleine pression, coûte un disque de la buse. */
  ENCRE_DUREE_SUR_PLACE: 1000,

  // Graffs et mur (tailles en pixels du mur)
  TAILLE_MAX_GRAFF: 1024,
  POINTS_MAX_GRAFF: 20_000,
  TAILLE_CELLULE: 16,
  TAILLE_ZONE: 2048,
  BUSE_MIN: 4,
  BUSE_MAX: 96,

  // Bombes
  BOMBES_GRATUITES_JOUR: 3, // 3 pendant les premières semaines, puis 1
  STOCK_BOMBES_MAX: 3,
  BOMBE_PAR_LIKES: 10,
  BOMBES_GAGNEES_MAX_JOUR: 2,
  GRAFFS_MUR_MAX_JOUR: 3,
  FUSEAU_HORAIRE: "Europe/Brussels",

  // Votes et signalements
  POIDS_LIKE_MEMBRE: 1,
  POIDS_LIKE_VISITEUR: 1 / 3,
  POIDS_SIGNALEMENT_MEMBRE_CONFIRME: 1,
  POIDS_SIGNALEMENT_MEMBRE_RECENT: 0.5,
  POIDS_SIGNALEMENT_VISITEUR: 0.25,
  ANCIENNETE_MEMBRE_CONFIRME: 7 * JOUR,
  SEUIL_SIGNALEMENT: 5,
  /** Score à partir duquel un graff signalé, resté visible, part dans la file « Signalements mitigés »… */
  SEUIL_SIGNALEMENT_MITIGE: 2,
  /** … s'il y reste depuis cette durée. */
  DELAI_SIGNALEMENT_MITIGE: 24 * HEURE,
  VOTES_VISITEUR_MAX_JOUR: 30,
  SIGNALEMENTS_VISITEUR_MAX_JOUR: 5,
  SEUIL_HALL_OF_FAME: 50,

  // Validation sous bâche et contestation
  MODE_VALIDATION: "nouveaux" as ModeValidation,
  NB_GRAFFS_CONFIANCE: 3,
  NB_VALIDATIONS: 2,
  NB_REFUS: 2,
  DELAI_VALIDATION_MAX: 12 * HEURE,
  DELAI_CONTESTATION: 7 * JOUR,
  MESSAGE_CONTESTATION_MAX: 300,
  DESAVEUX_MAX: 3,
  PERIODE_DESAVEUX: 30 * JOUR,

  // Fil de découverte
  VUES_CIBLE_FIL: 20,
  AGE_MAX_NOUVEAU_FIL: 24 * HEURE,
  SEUIL_A_SAUVER: 1 * HEURE,
};

export type Parametres = typeof defauts;

export const PARAMETRES_PAR_DEFAUT: Readonly<Parametres> = Object.freeze(defauts);

/**
 * Assemble les paramètres d'un mur : valeurs par défaut, puis réglages
 * globaux, puis réglages propres au mur (le plus précis l'emporte).
 */
export function assemblerParametres(
  globaux: Partial<Parametres> = {},
  duMur: Partial<Parametres> = {},
): Parametres {
  return { ...PARAMETRES_PAR_DEFAUT, ...globaux, ...duMur };
}
