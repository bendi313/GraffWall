// Surcouche du mode dessin, dessinée à l'échelle de l'écran : cases
// protégées hachurées, cadre du brouillon et limite de taille, pochoir posé.

import { trouverPochoir } from "@graff-wall/engine";
import type { PochoirPose } from "@graff-wall/shared";
import type { Camera } from "./camera.js";

/** Rayon de la poignée du pochoir, en pixels d'écran. */
export const RAYON_POIGNEE = 16;
/** Distance du centre au coin du carton, en fraction de la taille (carton de -8 à 108 sur 100). */
export const DIAGONALE_COIN = 0.58 * Math.SQRT2;

export function coinPochoir(p: PochoirPose): { x: number; y: number } {
  const a = ((p.angle - 45) * Math.PI) / 180;
  const d = p.taille * DIAGONALE_COIN;
  return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
}

interface Rect {
  x: number;
  y: number;
  l: number;
  h: number;
}

export class Surcouche {
  readonly canvas = document.createElement("canvas");
  private readonly ctx = this.canvas.getContext("2d")!;
  private hachures: CanvasPattern | undefined;

  constructor() {
    this.canvas.className = "surcouche";
  }

  redimensionner(largeur: number, hauteur: number): void {
    const dpr = Math.min(2, devicePixelRatio);
    this.canvas.width = Math.round(largeur * dpr);
    this.canvas.height = Math.round(hauteur * dpr);
    this.canvas.style.width = `${largeur}px`;
    this.canvas.style.height = `${hauteur}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private motifHachures(): CanvasPattern {
    if (!this.hachures) {
      const c = document.createElement("canvas");
      c.width = c.height = 12;
      const g = c.getContext("2d")!;
      g.fillStyle = "rgba(0,0,0,0.25)";
      g.fillRect(0, 0, 12, 12);
      g.strokeStyle = "rgba(255,255,255,0.55)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-3, 15);
      g.lineTo(15, -3);
      g.moveTo(-3, 3);
      g.lineTo(3, -3);
      g.moveTo(9, 15);
      g.lineTo(15, 9);
      g.stroke();
      this.hachures = this.ctx.createPattern(c, "repeat")!;
    }
    return this.hachures;
  }

  dessiner(
    cam: Camera,
    options: {
      actif: boolean;
      verrous: Set<number>;
      tailleCellule: number;
      cadres?: { actuel: Rect; maximal: Rect };
      pochoir?: PochoirPose;
      placement: boolean;
      /** Image modèle (centre, taille et angle en pixels du mur), avec sa poignée en mode placement. */
      modele?: { x: number; y: number; largeur: number; hauteur: number; angle: number; poignee?: { x: number; y: number } };
    },
  ): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, cam.largeurEcran, cam.hauteurEcran);
    if (!options.actif) return;
    const S = options.tailleCellule;

    // Cases protégées visibles.
    const v = cam.visible();
    const cx0 = Math.floor(v.x / S), cy0 = Math.floor(v.y / S);
    const cx1 = Math.ceil((v.x + v.largeur) / S), cy1 = Math.ceil((v.y + v.hauteur) / S);
    const cote = S * cam.zoom;
    ctx.fillStyle = this.motifHachures();
    ctx.beginPath();
    for (const c of options.verrous) {
      const cx = c % 65_536, cy = Math.floor(c / 65_536);
      if (cx < cx0 || cx > cx1 || cy < cy0 || cy > cy1) continue;
      const s = cam.versEcran(cx * S, cy * S);
      ctx.rect(Math.floor(s.x), Math.floor(s.y), Math.ceil(cote), Math.ceil(cote));
    }
    ctx.fill();

    // Cadre du brouillon (trait plein) et taille maximale (pointillés).
    if (options.cadres) {
      const { actuel, maximal } = options.cadres;
      const trace = (r: Rect, style: string, tirets: number[]) => {
        const a = cam.versEcran(r.x, r.y);
        ctx.setLineDash(tirets);
        ctx.strokeStyle = style;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(a.x, a.y, r.l * cam.zoom, r.h * cam.zoom);
      };
      trace(maximal, "rgba(255,255,255,0.45)", [6, 6]);
      trace(actuel, "rgba(255,79,163,0.8)", []);
      ctx.setLineDash([]);
    }

    // Pochoir : carton avec sa découpe, et poignée en mode placement.
    const p = options.pochoir;
    const def = p && trouverPochoir(p.id);
    if (p && def) {
      const s = cam.versEcran(p.x, p.y);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate((p.angle * Math.PI) / 180);
      const k = (p.taille * cam.zoom) / 100;
      ctx.scale(k, k);
      ctx.translate(-50, -50);
      ctx.fillStyle = options.placement ? "rgba(205,170,120,0.7)" : "rgba(205,170,120,0.35)";
      ctx.fillRect(-8, -8, 116, 116);
      ctx.globalCompositeOperation = "destination-out";
      ctx.fill(new Path2D(def.chemin(p.lettre)), def.regle);
      ctx.globalCompositeOperation = "source-over";
      ctx.lineWidth = 1 / k;
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.strokeRect(-8, -8, 116, 116);
      ctx.restore();
      if (options.placement) {
        const c = cam.versEcran(coinPochoir(p).x, coinPochoir(p).y);
        ctx.fillStyle = "#ff4fa3";
        ctx.strokeStyle = "#111";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, RAYON_POIGNEE, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c.x, c.y, RAYON_POIGNEE * 0.5, -Math.PI * 0.1, Math.PI * 1.3);
        ctx.stroke();
      }
    }

    // Image modèle : cadre pointillé et mention, pour qu'on ne la confonde pas avec de la peinture.
    const m = options.modele;
    if (m) {
      const s = cam.versEcran(m.x, m.y);
      const l = m.largeur * cam.zoom, h = m.hauteur * cam.zoom;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate((m.angle * Math.PI) / 180);
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = "rgba(120,200,255,0.9)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-l / 2, -h / 2, l, h);
      ctx.setLineDash([]);
      ctx.font = "600 12px system-ui, sans-serif";
      const texte = "Modèle : visible par toi seul, jamais publié";
      const tl = ctx.measureText(texte).width + 12;
      ctx.fillStyle = "rgba(20,40,60,0.85)";
      ctx.fillRect(-l / 2, -h / 2 - 22, tl, 20);
      ctx.fillStyle = "#bfe6ff";
      ctx.fillText(texte, -l / 2 + 6, -h / 2 - 8);
      ctx.restore();
      if (m.poignee) {
        const c = cam.versEcran(m.poignee.x, m.poignee.y);
        ctx.fillStyle = "#4fb8ff";
        ctx.strokeStyle = "#111";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, RAYON_POIGNEE, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}
