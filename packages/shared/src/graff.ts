// Données d'un graff, telles qu'elles sont stockées et envoyées au serveur.
// Toutes les valeurs sont des entiers : ce que le client dessine est
// exactement ce que le serveur enregistre.

/** Un point d'un tracé. */
export interface Point {
  /** Position en pixels du mur, relative à l'origine du graff. */
  x: number;
  y: number;
  /** Temps en millisecondes depuis le début du tracé (sert au rejeu et à l'accumulation). */
  t: number;
  /** Pression de 0 à 255. */
  p: number;
}

/** Un pochoir posé sur le mur pendant un tracé. */
export interface PochoirPose {
  id: string;
  /** Pour l'alphabet : la lettre ou le chiffre. */
  lettre?: string;
  /** Centre du pochoir, en pixels relatifs à l'origine du graff. */
  x: number;
  y: number;
  /** Côté du carré du pochoir, en pixels. */
  taille: number;
  /** Rotation en degrés. */
  angle: number;
}

/** Un geste continu au spray. */
export interface Trace {
  /** Couleur "#rrggbb". */
  couleur: string;
  /** Diamètre de la buse en pixels. */
  buse: number;
  points: Point[];
  pochoir?: PochoirPose;
}

export interface Graff {
  graine: number;
  traces: Trace[];
}
