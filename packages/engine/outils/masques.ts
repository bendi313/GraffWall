// Cartes de découpe des pochoirs (32 × 32, couverture de 0 à 255), pour que
// le serveur sache, sans dessiner, quelle part du jet traverse le pochoir.
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { LETTRES_ALPHABET, POCHOIRS } from "../src/pochoirs.js";

export const COTE_MASQUE = 32;

export function calculerMasques(): Record<string, string> {
  const res: Record<string, string> = {};
  for (const p of POCHOIRS) {
    const variantes = p.id === "alphabet" ? LETTRES_ALPHABET : [undefined];
    for (const l of variantes) {
      const c = createCanvas(COTE_MASQUE, COTE_MASQUE);
      const ctx = c.getContext("2d");
      ctx.scale(COTE_MASQUE / 100, COTE_MASQUE / 100);
      ctx.fill(new Path2D(p.chemin(l)), p.regle);
      const data = ctx.getImageData(0, 0, COTE_MASQUE, COTE_MASQUE).data;
      const octets = new Uint8Array(COTE_MASQUE * COTE_MASQUE);
      for (let i = 0; i < octets.length; i++) octets[i] = data[i * 4 + 3]!;
      res[l ? `${p.id}:${l}` : p.id] = Buffer.from(octets).toString("base64");
    }
  }
  return res;
}

export function fichierMasques(): string {
  const m = calculerMasques();
  const lignes = Object.entries(m).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  return [
    "// Fichier généré par packages/engine/outils/generer-masques.ts : ne pas modifier à la main.",
    "// Découpe de chaque pochoir sur 32 × 32 cases (couverture 0 à 255), en base64.",
    `export const COTE_MASQUE = ${COTE_MASQUE};`,
    "export const MASQUES_POCHOIRS: Readonly<Record<string, string>> = {",
    ...lignes,
    "};",
    "",
  ].join("\n");
}
