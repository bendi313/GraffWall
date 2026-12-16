// Plateforme du moteur dans Node, pour les tests et les scripts de rendu.
import { createCanvas, Path2D } from "@napi-rs/canvas";
import type { Plateforme } from "../src/types.js";

export const plateformeNode = {
  creerCanvas: (l: number, h: number) => createCanvas(l, h),
  creerChemin: (d: string) => new Path2D(d),
} as unknown as Plateforme;
