// Gestes synthétiques pour les tests et les aperçus : un point toutes les 16 ms.
import type { Point, PochoirPose, Trace } from "../src/types.js";

export function geste(
  chemin: (u: number) => [number, number],
  dureeMs: number,
  options: { couleur: string; buse: number; pression?: number; pochoir?: PochoirPose; arretFinalMs?: number },
): Trace {
  const points: Point[] = [];
  const pression = Math.round((options.pression ?? 1) * 255);
  for (let t = 0; t <= dureeMs; t += 16) {
    const [x, y] = chemin(t / dureeMs);
    points.push({ x: Math.round(x), y: Math.round(y), t, p: pression });
  }
  const dernier = points[points.length - 1]!;
  for (let t = 16; t <= (options.arretFinalMs ?? 0); t += 16) {
    points.push({ ...dernier, t: dernier.t + t });
  }
  return { couleur: options.couleur, buse: options.buse, points, pochoir: options.pochoir };
}

/** Balayage en zigzag d'un carré, pour remplir un pochoir. */
export function zigzag(cx: number, cy: number, taille: number, passes: number): (u: number) => [number, number] {
  return (u) => {
    const v = u * passes;
    const passe = Math.floor(v);
    const f = v - passe;
    const x = cx - taille / 2 + (passe % 2 === 0 ? f : 1 - f) * taille;
    const y = cy - taille / 2 + (passe + 0.5) * (taille / passes);
    return [x, y];
  };
}
