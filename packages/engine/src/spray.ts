// Rendu du spray. Tout l'aléatoire vient de la graine du graff et du numéro
// du tracé : les mêmes tracés donnent le même dessin partout.
//
// Le dépôt de peinture suit le temps, pas la distance : rester immobile
// accumule la peinture, aller vite l'étale finement. Quand une petite case
// reçoit trop de peinture, une coulure part vers le bas.

import { gauss, melangerGraines, mulberry32, type Aleatoire } from "@graff-wall/shared";
import { GEOMETRIE, Peinture, type Coulure } from "@graff-wall/rules";
import { hexVersRgb } from "./couleurs.js";
import { trouverPochoir } from "./pochoirs.js";
import { contexte, type CanvasLike, type Ctx2D, type Graff, type Plateforme, type PochoirPose, type Trace } from "./types.js";

/** Réglages de l'aspect du spray (la géométrie, elle, est dans @graff-wall/rules). */
export const RENDU = {
  /** Opacité du halo doux par ms de pulvérisation à pleine pression. */
  HALO_PAR_MS: 0.03,
  HALO_MAX: 0.35,
  /** Rayon du halo, en rayons de buse. */
  HALO_RAYON: 1.2,
  /** Gouttelettes par ms à pleine pression, pour une buse de 10 px de rayon. */
  GOUTTES_PAR_MS: 7,
  GOUTTES_MAX_PAR_TAMPON: 900,
};

/** Dessine des graffs complets et prépare le dessin progressif d'un tracé. */
export class RenduGraff {
  /** @internal */
  readonly peinture: Peinture;
  private readonly halos = new Map<string, CanvasLike>();
  private readonly chemins = new Map<string, Path2D>();
  private nbTraces = 0;

  constructor(
    private readonly graine: number,
    private readonly plateforme: Plateforme,
  ) {
    this.peinture = new Peinture(graine);
  }

  /** Dessine un graff entier, à l'échelle voulue (1 par défaut, 4 ou 8 pour les tirages). */
  static dessiner(ctx: Ctx2D, graff: Graff, plateforme: Plateforme, echelle = 1): void {
    const rendu = new RenduGraff(graff.graine, plateforme);
    ctx.save();
    ctx.scale(echelle, echelle);
    for (const trace of graff.traces) rendu.commencer(trace).peindre(ctx);
    ctx.restore();
  }

  /** Prépare le tracé suivant du graff. Les tracés doivent venir dans l'ordre. */
  commencer(trace: Trace): PeintreTrace {
    const index = this.nbTraces++;
    return new PeintreTrace(this, trace, mulberry32(melangerGraines(this.graine, index)));
  }

  /** @internal */
  halo(couleur: string): CanvasLike {
    let c = this.halos.get(couleur);
    if (!c) {
      c = this.plateforme.creerCanvas(64, 64);
      const ctx = contexte(c);
      const [r, g, b] = hexVersRgb(couleur);
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
      grad.addColorStop(0.35, `rgba(${r},${g},${b},0.6)`);
      grad.addColorStop(0.7, `rgba(${r},${g},${b},0.15)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      this.halos.set(couleur, c);
    }
    return c;
  }

  /** @internal */
  chemin(pose: PochoirPose): { chemin: Path2D; regle: CanvasFillRule } | undefined {
    const def = trouverPochoir(pose.id);
    if (!def) return undefined;
    const cle = `${pose.id}:${pose.lettre ?? ""}`;
    let chemin = this.chemins.get(cle);
    if (!chemin) {
      chemin = this.plateforme.creerChemin(def.chemin(pose.lettre));
      this.chemins.set(cle, chemin);
    }
    return { chemin, regle: def.regle };
  }
}

/** Peint un tracé, en une fois ou au fur et à mesure qu'il s'allonge. */
export class PeintreTrace {
  private suivant = 1;
  private readonly rgb: [number, number, number];

  constructor(
    private readonly rendu: RenduGraff,
    readonly trace: Trace,
    private readonly alea: Aleatoire,
  ) {
    this.rgb = hexVersRgb(trace.couleur);
  }

  /** Peint les points ajoutés depuis le dernier appel. */
  peindre(ctx: Ctx2D): void {
    const pts = this.trace.points;
    if (this.suivant >= pts.length) return;
    ctx.save();
    if (this.trace.pochoir) this.decouper(ctx, this.trace.pochoir);
    this.rendu.peinture.parcourir(
      pts,
      this.suivant,
      this.trace.buse,
      (x, y, rayon, depot) => this.tampon(ctx, x, y, rayon, depot),
      (c) => this.coulure(ctx, c),
    );
    this.suivant = pts.length;
    ctx.restore();
  }

  private decouper(ctx: Ctx2D, pose: PochoirPose): void {
    const forme = this.rendu.chemin(pose);
    if (!forme) return;
    const m = ctx.getTransform();
    ctx.translate(pose.x, pose.y);
    ctx.rotate((pose.angle * Math.PI) / 180);
    ctx.scale(pose.taille / 100, pose.taille / 100);
    ctx.translate(-50, -50);
    ctx.clip(forme.chemin, forme.regle);
    ctx.setTransform(m);
  }

  private tampon(ctx: Ctx2D, x: number, y: number, rayon: number, depot: number): void {
    const alea = this.alea;
    const [r, g, b] = this.rgb;

    // Halo doux : le voile de peinture fine autour du jet.
    ctx.globalAlpha = Math.min(RENDU.HALO_MAX, depot * RENDU.HALO_PAR_MS);
    const rh = rayon * RENDU.HALO_RAYON;
    ctx.drawImage(this.rendu.halo(this.trace.couleur) as unknown as CanvasImageSource, x - rh, y - rh, rh * 2, rh * 2);

    // Gouttelettes : plus nombreuses au centre, de taille et d'opacité variables.
    const attendu = depot * RENDU.GOUTTES_PAR_MS * Math.pow(rayon / 10, 1.3);
    let n = Math.floor(attendu);
    if (alea() < attendu - n) n++;
    n = Math.min(n, RENDU.GOUTTES_MAX_PAR_TAMPON);
    if (n > 0) {
      const taille = 0.45 + rayon * 0.02;
      const lots: number[][] = [[], [], []];
      for (let i = 0; i < n; i++) {
        const angle = alea() * Math.PI * 2;
        // Toujours à moins de GOUTTE_DISTANCE_MAX rayons, plus dense au centre.
        const dist = rayon * GEOMETRIE.GOUTTE_DISTANCE_MAX * (1 - Math.exp(-0.47 * Math.abs(gauss(alea))));
        const rg = taille * (0.5 + alea() * alea() * 2.2);
        lots[Math.floor(alea() * 3)]!.push(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, rg);
      }
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const opacites = [0.35, 0.65, 0.95];
      lots.forEach((lot, j) => {
        if (!lot.length) return;
        ctx.globalAlpha = opacites[j]!;
        ctx.beginPath();
        for (let i = 0; i < lot.length; i += 3) {
          const gx = lot[i]!, gy = lot[i + 1]!, gr = lot[i + 2]!;
          ctx.moveTo(gx + gr, gy);
          ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        }
        ctx.fill();
      });
    }
  }

  private coulure(ctx: Ctx2D, c: Coulure): void {
    const [r, g, b] = this.rgb;
    const { x0, y0, x1, y1, largeur } = c;
    const derive = x1 - x0;
    const longueur = y1 - y0;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.moveTo(x0 - largeur / 2, y0);
    ctx.quadraticCurveTo(x0 - largeur * 0.4 + derive * 0.3, y0 + longueur * 0.6, x1 - largeur * 0.3, y1);
    ctx.lineTo(x1 + largeur * 0.3, y1);
    ctx.quadraticCurveTo(x0 + largeur * 0.4 + derive * 0.3, y0 + longueur * 0.6, x0 + largeur / 2, y0);
    ctx.closePath();
    ctx.moveTo(x1 + largeur * 0.55, y1);
    ctx.arc(x1, y1, largeur * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}
