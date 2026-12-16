// Générateur pseudo-aléatoire à graine : les mêmes graines donnent les mêmes
// nombres sur toutes les machines. Le moteur n'utilise jamais Math.random().

export type Aleatoire = () => number;

/** mulberry32 : renvoie des nombres dans [0, 1). */
export function mulberry32(graine: number): Aleatoire {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mélange plusieurs entiers en une graine (variante de MurmurHash3). */
export function melangerGraines(...valeurs: number[]): number {
  let h = 0x9e3779b9;
  for (const v of valeurs) {
    let k = Math.imul(v | 0, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, 0x1b873593);
    h ^= k;
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Tirage gaussien approché (somme de 4 tirages uniformes), centré sur 0, écart-type ≈ 1. */
export function gauss(alea: Aleatoire): number {
  return (alea() + alea() + alea() + alea() - 2) * 1.7320508;
}
