// Géométrie du spray, partagée par le moteur de dessin et par le serveur.
// Le moteur s'en sert pour savoir où pulvériser et où faire couler ; le
// serveur pour calculer, sans rien dessiner, les cases touchées et l'encre.

import { melangerGraines, mulberry32, type Point } from "@graff-wall/shared";

/**
 * Constantes du rendu. Elles ne sont PAS des réglages de jeu : les modifier
 * changerait le dessin de tous les graffs déjà publiés.
 */
export const GEOMETRIE = Object.freeze({
  /** Écart maximal pris en compte entre deux points, en ms. */
  DT_MAX: 40,
  /** Espacement des tampons le long du geste, en fraction du rayon, et minimum en px. */
  PAS_TAMPON: 0.25,
  PAS_MIN: 1.5,
  TAMPONS_MAX_SEGMENT: 200,
  /** Taille des cases d'accumulation pour les coulures, en px. */
  CASE_ACCUMULATION: 6,
  /** Peinture accumulée (ms × pression) dans une case avant une coulure. */
  SEUIL_COULURE: 380,
  /** Distance maximale d'une gouttelette au centre du jet, en rayons de buse. */
  GOUTTE_DISTANCE_MAX: 1.25,
  /** Portée maximale de la peinture : EMPRISE_RAYONS × rayon + EMPRISE_MARGE px. */
  EMPRISE_RAYONS: 1.3,
  EMPRISE_MARGE: 4,
});

export function rayonBuse(buse: number): number {
  return Math.max(buse / 2, 1);
}

/** Distance maximale entre le centre d'un tampon et un pixel qu'il peut peindre. */
export function emprise(rayon: number): number {
  return rayon * GEOMETRIE.EMPRISE_RAYONS + GEOMETRIE.EMPRISE_MARGE;
}

/** Une coulure : un filet de peinture qui descend, terminé par une goutte. */
export interface Coulure {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  largeur: number;
}

/** Longueur maximale possible d'une coulure pour une buse donnée (y compris la goutte). */
export function coulureMax(rayon: number): number {
  return rayon * 3.45 + 82;
}

function creerCoulure(graine: number, numero: number, x: number, y: number, rayon: number): Coulure {
  const alea = mulberry32(melangerGraines(graine, 0x636f756c, numero));
  const largeur = Math.min(6, Math.max(1.4, rayon * 0.09)) * (0.7 + alea() * 0.6);
  const longueur = 12 + rayon * (0.8 + alea() * 2.5) + alea() * 60;
  const x0 = x + (alea() - 0.5) * rayon * 0.6;
  const y0 = y + rayon * 0.15;
  const x1 = x0 + (alea() - 0.5) * largeur * 1.5;
  return { x0, y0, x1, y1: y0 + longueur, largeur };
}

/** Rectangle qui contient toute la peinture d'une coulure (bords lissés compris). */
export function boiteCoulure(c: Coulure): { x0: number; y0: number; x1: number; y1: number } {
  const marge = c.largeur + 2;
  return {
    x0: Math.min(c.x0, c.x1) - marge,
    y0: c.y0 - 2,
    x1: Math.max(c.x0, c.x1) + marge,
    y1: c.y1 + marge,
  };
}

/**
 * Suit la peinture d'un graff, tracé après tracé : où tombent les tampons du
 * jet, combien ils déposent, et quand une case trop chargée coule.
 * Une instance par graff ; les tracés doivent être parcourus dans l'ordre.
 */
export class Peinture {
  private readonly accumulation = new Map<number, number>();
  private nbCoulures = 0;

  constructor(readonly graine: number) {}

  /**
   * Parcourt les segments d'un tracé à partir du point `debut` (au moins 1).
   * Pour chaque tampon, appelle `surTampon` (avec le dépôt et la longueur de
   * chemin qu'il représente), puis `surCoulure` si la peinture
   * accumulée à cet endroit déborde.
   */
  parcourir(
    points: readonly Point[],
    debut: number,
    buse: number,
    surTampon: (x: number, y: number, rayon: number, depot: number, chemin: number) => void,
    surCoulure?: (c: Coulure) => void,
  ): void {
    const rayon = rayonBuse(buse);
    const pas = Math.max(rayon * GEOMETRIE.PAS_TAMPON, GEOMETRIE.PAS_MIN);
    const t = GEOMETRIE.CASE_ACCUMULATION;
    for (let i = Math.max(debut, 1); i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const dt = Math.min(Math.max(b.t - a.t, 0), GEOMETRIE.DT_MAX);
      const depot = (dt * b.p) / 255;
      if (depot <= 0) continue;
      const longueur = Math.hypot(b.x - a.x, b.y - a.y);
      const nb = Math.max(1, Math.min(GEOMETRIE.TAMPONS_MAX_SEGMENT, Math.ceil(longueur / pas)));
      const parTampon = depot / nb;
      const cheminTampon = longueur / nb;
      for (let k = 0; k < nb; k++) {
        const u = (k + 0.5) / nb;
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u;
        surTampon(x, y, rayon, parTampon, cheminTampon);
        const cle = Math.floor(x / t) * 100_003 + Math.floor(y / t);
        const total = (this.accumulation.get(cle) ?? 0) + parTampon;
        if (total >= GEOMETRIE.SEUIL_COULURE) {
          this.accumulation.set(cle, 0);
          const c = creerCoulure(this.graine, this.nbCoulures++, x, y, rayon);
          surCoulure?.(c);
        } else {
          this.accumulation.set(cle, total);
        }
      }
    }
  }
}
