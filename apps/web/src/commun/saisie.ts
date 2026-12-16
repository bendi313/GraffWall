// Saisie du geste : pression déduite du stylet, ou de la vitesse et de la
// durée d'appui quand on peint au doigt ou à la souris.

export interface EtatGeste {
  dernier: { x: number; y: number; t: number };
  pressionLissee: number;
}

/**
 * Pression de 0 à 255 : celle du stylet s'il y en a une, sinon déduite de la
 * vitesse (un geste lent dépose plus) et de la durée d'appui (montée en
 * pression au début du geste). `x`, `y` en pixels du mur, `t` en ms depuis le début du tracé.
 */
export function calculerPression(e: { pointerType: string; pressure: number }, g: EtatGeste, x: number, y: number, t: number): number {
  let base: number;
  if (e.pointerType === "pen" && e.pressure > 0) {
    base = e.pressure;
  } else {
    const dt = Math.max(1, t - g.dernier.t);
    const vitesse = Math.hypot(x - g.dernier.x, y - g.dernier.y) / dt;
    base = Math.max(0.35, Math.min(1, 1 - vitesse / 2.5));
  }
  g.pressionLissee = g.pressionLissee * 0.7 + base * 0.3;
  const montee = Math.min(1, 0.55 + t / 250);
  return Math.round(Math.max(0, Math.min(1, g.pressionLissee * montee)) * 255);
}
