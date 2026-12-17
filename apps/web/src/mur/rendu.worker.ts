// Dessine les graffs publiés en arrière-plan, pour ne pas figer l'écran.
// Chaque graff est découpé à ses cases, puis reçoit le relief du mur
// (joints, rivets, lames) par-dessus sa peinture.

import { genererSurface, RenduGraff, type CanvasLike, type Ctx2D, type IdSurface, type Plateforme } from "@graff-wall/engine";
import { pansDansRectangle, PARAMETRES_PAR_DEFAUT as P, type ConfigMur, type Graff } from "@graff-wall/shared";

export interface DemandeRendu {
  type: "rendre";
  cle: string;
  graff: Graff;
  origine: { x: number; y: number };
  cellules: number[];
  /** Échelle de dessin : 1 de près, 0,25 de loin. */
  lod: number;
  /** Graff sous bâche, vu par un autre que son auteur : on dessine la bâche, pas le contenu. */
  bache?: boolean;
}

export interface ReponseRendu {
  cle: string;
  bitmap: ImageBitmap;
  /** Rectangle couvert, en pixels du mur. */
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

const portee = self as unknown as {
  onmessage: (e: MessageEvent<{ type: "init"; mur: ConfigMur } | DemandeRendu>) => void;
  postMessage(message: ReponseRendu, transfert: Transferable[]): void;
};

const plateforme: Plateforme = {
  creerCanvas: (l, h) => new OffscreenCanvas(l, h) as unknown as CanvasLike,
  creerChemin: (d) => new Path2D(d),
};

let mur: ConfigMur | undefined;
const reliefs = new Map<IdSurface, CanvasLike>();

function relief(id: IdSurface): CanvasLike {
  let r = reliefs.get(id);
  if (!r) {
    r = genererSurface(id, plateforme).relief;
    reliefs.set(id, r);
  }
  return r;
}

/** Bâche de chantier : toile bleu-gris à plis, ruban rayé sur le pourtour, « EN ATTENTE ». */
function dessinerBache(ctx: Ctx2D, x: number, y: number, l: number, h: number): void {
  ctx.fillStyle = "#4b5d6b";
  ctx.fillRect(x, y, l, h);
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 6;
  for (let i = -h; i < l; i += 28) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h, y);
    ctx.stroke();
  }
  const ruban = Math.max(8, Math.min(24, Math.min(l, h) / 10));
  ctx.save();
  ctx.lineWidth = ruban;
  ctx.strokeStyle = "#f2c500";
  ctx.strokeRect(x + ruban / 2, y + ruban / 2, l - ruban, h - ruban);
  ctx.setLineDash([ruban, ruban]);
  ctx.strokeStyle = "#1a1a1a";
  ctx.strokeRect(x + ruban / 2, y + ruban / 2, l - ruban, h - ruban);
  ctx.restore();
  const taille = Math.min(48, l / 8);
  if (taille >= 8) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = `800 ${Math.round(taille)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EN ATTENTE", x + l / 2, y + h / 2);
  }
}

function rendre(d: DemandeRendu): void {
  const S = P.TAILLE_CELLULE;
  let cx0 = Infinity, cy0 = Infinity, cx1 = -Infinity, cy1 = -Infinity;
  for (const c of d.cellules) {
    const cx = c % 65_536, cy = Math.floor(c / 65_536);
    if (cx < cx0) cx0 = cx;
    if (cx > cx1) cx1 = cx;
    if (cy < cy0) cy0 = cy;
    if (cy > cy1) cy1 = cy;
  }
  const x = cx0 * S, y = cy0 * S;
  const largeur = (cx1 - cx0 + 1) * S, hauteur = (cy1 - cy0 + 1) * S;
  const canvas = new OffscreenCanvas(Math.max(1, Math.ceil(largeur * d.lod)), Math.max(1, Math.ceil(hauteur * d.lod)));
  const ctx = canvas.getContext("2d") as unknown as Ctx2D;
  ctx.scale(d.lod, d.lod);
  ctx.translate(-x, -y);

  const cases = new Path2D();
  for (const c of d.cellules) cases.rect((c % 65_536) * S, Math.floor(c / 65_536) * S, S, S);
  ctx.save();
  ctx.clip(cases);
  if (d.bache) dessinerBache(ctx, x, y, largeur, hauteur);
  else {
    if (d.graff.fond) {
      ctx.fillStyle = d.graff.fond;
      ctx.fillRect(x, y, largeur, hauteur);
    }
    ctx.save();
    ctx.translate(d.origine.x, d.origine.y);
    RenduGraff.dessiner(ctx, d.graff, plateforme);
    ctx.restore();
  }
  if (mur) {
    ctx.globalCompositeOperation = "source-atop";
    for (const p of pansDansRectangle(mur, x, y, largeur, hauteur)) {
      ctx.fillStyle = ctx.createPattern(relief(p.pan.surface) as unknown as CanvasImageSource, "repeat")!;
      ctx.fillRect(p.x, p.y, p.largeur, p.hauteur);
    }
  }
  ctx.restore();
  const bitmap = canvas.transferToImageBitmap();
  portee.postMessage({ cle: d.cle, bitmap, x, y, largeur, hauteur }, [bitmap]);
}

portee.onmessage = (e) => {
  if (e.data.type === "init") mur = e.data.mur;
  else rendre(e.data);
};
