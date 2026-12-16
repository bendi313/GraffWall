// Données d'un graff, telles qu'elles seront stockées et envoyées au serveur.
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

/** Contexte de dessin : celui du navigateur, ou celui de @napi-rs/canvas dans Node. */
export type Ctx2D = CanvasRenderingContext2D;

export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: "2d"): Ctx2D | null;
}

/** Ce que le moteur demande à son environnement (navigateur ou Node). */
export interface Plateforme {
  creerCanvas(largeur: number, hauteur: number): CanvasLike;
  creerChemin(d: string): Path2D;
}

export function contexte(canvas: CanvasLike): Ctx2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Contexte 2D indisponible");
  return ctx;
}
