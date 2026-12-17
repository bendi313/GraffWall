// Images et partage d'un graff (ou d'un brouillon) : rendu sur l'appareil,
// avec le moteur, puis menu de partage du téléphone ou téléchargement.
// Aucun coût serveur.

import { dessinerRegion, type GraffAPoser, type IdSurface, type Region, type Surface } from "@graff-wall/engine";
import type { ConfigMur } from "@graff-wall/shared";
import { plateformeNavigateur } from "../commun/plateforme.js";

export type Format = "carre" | "story";
const DIMENSIONS: Record<Format, { l: number; h: number }> = { carre: { l: 1080, h: 1080 }, story: { l: 1080, h: 1920 } };
const BANDEAU = 150;

/** Image PNG d'un graff seul, sur son morceau de mur, avec la signature GraffWall. */
export async function imageDuGraff(
  graff: GraffAPoser,
  boite: Region,
  options: { mur: ConfigMur; surface: (id: IdSurface) => Surface; tailleCellule: number; format: Format; legende: string },
): Promise<Blob> {
  const { l, h } = DIMENSIONS[options.format];
  const zoneH = h - BANDEAU;
  const k = Math.min((0.86 * l) / boite.largeur, (0.86 * zoneH) / boite.hauteur, 3);
  const cx = boite.x + boite.largeur / 2, cy = boite.y + boite.hauteur / 2;
  const region: Region = { x: cx - l / 2 / k, y: cy - zoneH / 2 / k, largeur: l / k, hauteur: zoneH / k };

  const canvas = document.createElement("canvas");
  canvas.width = l;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  dessinerRegion(ctx, {
    mur: options.mur,
    surface: options.surface,
    graffs: [{ ...graff, opacite: 1 }],
    region,
    echelle: k,
    tailleCellule: options.tailleCellule,
    plateforme: plateformeNavigateur,
  });

  // Bandeau de signature.
  ctx.fillStyle = "#111";
  ctx.fillRect(0, zoneH, l, BANDEAU);
  ctx.fillStyle = "#ff4fa3";
  ctx.font = "800 54px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("GraffWall", 48, zoneH + BANDEAU / 2 - 18);
  ctx.fillStyle = "#ddd";
  ctx.font = "500 30px system-ui, sans-serif";
  ctx.fillText(options.legende, 48, zoneH + BANDEAU / 2 + 34);
  ctx.textAlign = "right";
  ctx.fillStyle = "#999";
  ctx.fillText(location.host, l - 48, zoneH + BANDEAU / 2 - 18);

  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("image impossible"))), "image/png"));
}

export function telecharger(blob: Blob, nom: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Menu de partage du téléphone (image + lien) ; sinon, copie du lien. Renvoie ce qui a été fait. */
export async function partager(donnees: { titre: string; texte: string; lien: string; image?: Blob; nomImage?: string }): Promise<"partage" | "copie" | "annule"> {
  const base = { title: donnees.titre, text: donnees.texte, url: donnees.lien };
  try {
    if (donnees.image) {
      const fichier = new File([donnees.image], donnees.nomImage ?? "graffwall.png", { type: "image/png" });
      if (navigator.canShare?.({ ...base, files: [fichier] })) {
        await navigator.share({ ...base, files: [fichier] });
        return "partage";
      }
    }
    if (navigator.share) {
      await navigator.share(base);
      return "partage";
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return "annule";
  }
  await navigator.clipboard.writeText(donnees.lien);
  return "copie";
}
