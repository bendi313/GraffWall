// Types du moteur. Les données d'un graff sont dans @graff-wall/shared.
export type { Graff, Point, PochoirPose, Trace } from "@graff-wall/shared";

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
