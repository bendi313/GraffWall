// Le brouillon : le graff en cours, visible seulement par son auteur, gardé
// dans le navigateur. Il est dessiné en direct dans une toile posée sur le
// mur, découpée hors des cases protégées, avec le relief du mur par-dessus.

import { RenduGraff, type PeintreTrace } from "@graff-wall/engine";
import { calculerEmpreinte, coulureMax, emprise, type Empreinte, type LimitesMur } from "@graff-wall/rules";
import { pansDansRectangle, type ConfigMur, type IdSurfaceMur, type Parametres, type PochoirPose, type Trace } from "@graff-wall/shared";
import { plateformeNavigateur } from "../commun/plateforme.js";
import { calculerPression, type EtatGeste } from "../commun/saisie.js";
import type { Camera } from "./camera.js";
import { stockage } from "./stockage.js";

export interface DonneesBrouillon {
  origine: { x: number; y: number };
  graine: number;
  traces: Trace[];
  /** Couleur de fond gratuite. */
  fond?: string;
}

interface Rect {
  x: number;
  y: number;
  l: number;
  h: number;
}

function nouvelleGraine(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

export class Brouillon {
  origine: { x: number; y: number } | undefined;
  graine = nouvelleGraine();
  traces: Trace[] = [];
  annules: Trace[] = [];
  /** Couleur de fond (gratuite) : remplit le rectangle autour du dessin. */
  fond: string | undefined;
  /** Change à chaque modification des tracés ou du fond (pour ne recalculer l'empreinte qu'au besoin). */
  private version = 0;
  private cacheEmpreinte: { version: number; e: Empreinte } | undefined;
  /** Cases protégées connues (le pinceau n'y prend pas). */
  private verrous = new Set<number>();
  private decoupe: Path2D | undefined;

  readonly affichage = document.createElement("canvas");
  private camera: Camera | undefined;
  private readonly ctxAffichage = this.affichage.getContext("2d")!;
  private peinture = document.createElement("canvas");
  private ctxPeinture = this.peinture.getContext("2d")!;
  private region: Rect = { x: 0, y: 0, l: 1, h: 1 };
  private rendu: RenduGraff;
  private motifs = new Map<IdSurfaceMur, CanvasPattern>();
  private sale: Rect | undefined;
  private readonly marge: number;

  private enCours:
    | { trace: Trace; peintre: PeintreTrace; debut: number; etat: EtatGeste; dernierEvenement: PointerEvent; aBouge: boolean }
    | undefined;

  constructor(
    private readonly mur: ConfigMur,
    private readonly P: Parametres,
    private readonly reliefs: Map<IdSurfaceMur, HTMLCanvasElement>,
    private readonly aChaqueChangement: () => void,
  ) {
    this.rendu = new RenduGraff(this.graine, plateformeNavigateur);
    const r = P.BUSE_MAX / 2;
    this.marge = Math.ceil(emprise(r) + coulureMax(r) + P.TAILLE_CELLULE);
    this.affichage.className = "brouillon";
  }

  get vide(): boolean {
    return this.traces.length === 0 && !this.enCours;
  }

  get dessine(): boolean {
    return !!this.enCours;
  }

  donnees(): DonneesBrouillon | undefined {
    return this.origine ? { origine: this.origine, graine: this.graine, traces: this.traces, ...(this.fond ? { fond: this.fond } : {}) } : undefined;
  }

  /** Choisit (ou retire) la couleur de fond. */
  definirFond(couleur: string | undefined): void {
    this.fond = couleur;
    this.redessiner();
    void this.sauver();
  }

  nbPoints(): number {
    return this.traces.reduce((s, t) => s + t.points.length, 0) + (this.enCours?.trace.points.length ?? 0);
  }

  /** Boîte des points (relative à l'origine), tracé en cours compris. */
  bornes(): { minX: number; maxX: number; minY: number; maxY: number } | undefined {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const toutes = this.enCours ? [...this.traces, this.enCours.trace] : this.traces;
    for (const t of toutes) for (const p of t.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return minX === Infinity ? undefined : { minX, maxX, minY, maxY };
  }

  // ---------- Peindre ----------

  commencer(wx: number, wy: number, e: PointerEvent, outil: { couleur: string; buse: number; pochoir?: PochoirPose }): void {
    if (this.nbPoints() >= this.P.POINTS_MAX_GRAFF) return;
    if (!this.origine) {
      this.origine = { x: Math.round(wx), y: Math.round(wy) };
      this.allouer();
    }
    const o = this.origine;
    const { x, y } = this.limiter(wx - o.x, wy - o.y);
    const trace: Trace = {
      couleur: outil.couleur,
      buse: outil.buse,
      points: [{ x, y, t: 0, p: 140 }],
      pochoir: outil.pochoir ? { ...outil.pochoir, x: Math.round(outil.pochoir.x - o.x), y: Math.round(outil.pochoir.y - o.y) } : undefined,
    };
    this.annules = [];
    this.enCours = {
      trace,
      peintre: this.rendu.commencer(trace),
      debut: performance.now(),
      etat: { dernier: { x, y, t: 0 }, pressionLissee: 0.6 },
      dernierEvenement: e,
      aBouge: false,
    };
    this.verifierRegion(x, y);
  }

  ajouter(wx: number, wy: number, e: PointerEvent): void {
    const g = this.enCours;
    if (!g || !this.origine) return;
    if (this.nbPoints() >= this.P.POINTS_MAX_GRAFF) return;
    const { x, y } = this.limiter(Math.round(wx - this.origine.x), Math.round(wy - this.origine.y));
    const t = Math.round(performance.now() - g.debut);
    const d = g.etat.dernier;
    // Points trop rapprochés (souris très rapides, mille positions par seconde) : inutiles au dessin, on les ignore.
    if (Math.hypot(x - d.x, y - d.y) < 2 && t - d.t < 16) return;
    const p = calculerPression(e, g.etat, x, y, t);
    g.trace.points.push({ x, y, t, p });
    g.etat.dernier = { x, y, t };
    g.dernierEvenement = e;
    g.aBouge = true;
    this.salir(x, y);
    this.verifierRegion(x, y);
  }

  /** À chaque image : si le doigt reste immobile, on pulvérise sur place ; puis on peint. */
  image(versMonde: (sx: number, sy: number) => { x: number; y: number }, ecran: (e: PointerEvent) => { x: number; y: number }): void {
    const g = this.enCours;
    if (!g) return;
    if (!g.aBouge) {
      const s = ecran(g.dernierEvenement);
      const w = versMonde(s.x, s.y);
      this.ajouter(w.x, w.y, g.dernierEvenement);
    }
    g.aBouge = false;
    this.peindreEnCours();
    this.composer();
  }

  finir(): void {
    const g = this.enCours;
    if (!g) return;
    this.peindreEnCours();
    this.enCours = undefined;
    if (g.trace.points.length > 1) this.traces.push(g.trace);
    this.redessiner();
    void this.sauver();
  }

  /** Abandonne le tracé en cours (deuxième doigt posé juste après le premier). */
  abandonner(): void {
    if (!this.enCours) return;
    this.enCours = undefined;
    this.redessiner();
  }

  annuler(): void {
    const t = this.traces.pop();
    if (!t) return;
    this.annules.push(t);
    this.redessiner();
    void this.sauver();
  }

  retablir(): void {
    const t = this.annules.pop();
    if (!t) return;
    this.traces.push(t);
    this.redessiner();
    void this.sauver();
  }

  vider(): void {
    this.enCours = undefined;
    this.traces = [];
    this.annules = [];
    this.origine = undefined;
    if (this.camera) this.positionner(this.camera);
    this.graine = nouvelleGraine();
    this.redessiner();
    void this.sauver();
  }

  // ---------- Cases protégées et empreinte ----------

  definirVerrous(verrous: Set<number>): void {
    this.verrous = verrous;
    this.decoupe = undefined;
    this.redessiner();
  }

  /** Empreinte complète (avant de retirer les cases protégées), recalculée seulement si le brouillon a changé. */
  private empreinteBrute(): Empreinte | undefined {
    const d = this.donnees();
    if (!d || !d.traces.length) return undefined;
    if (this.cacheEmpreinte?.version !== this.version) {
      this.cacheEmpreinte = { version: this.version, e: calculerEmpreinte(d, d.origine, this.limites, this.P) };
    }
    return this.cacheEmpreinte.e;
  }

  /** Cases que le brouillon peindrait (moins les cases protégées), et sa surface pulvérisée. */
  empreinte(): { cellules: number[]; surfacePx2: number } | undefined {
    const e = this.empreinteBrute();
    return e && { cellules: e.cellules.filter((c) => !this.verrous.has(c)), surfacePx2: e.surfacePx2 };
  }

  private get limites(): LimitesMur {
    return { largeur: this.mur.largeur / this.P.TAILLE_CELLULE, hauteur: this.mur.hauteur / this.P.TAILLE_CELLULE };
  }

  // ---------- Toiles ----------

  /** Garde chaque point dans un carré de TAILLE_MAX_GRAFF px de côté. */
  private limiter(x: number, y: number): { x: number; y: number } {
    const b = this.bornes();
    const T = this.P.TAILLE_MAX_GRAFF;
    if (!b) return { x: Math.round(x), y: Math.round(y) };
    return {
      x: Math.round(Math.max(b.maxX - T, Math.min(b.minX + T, x))),
      y: Math.round(Math.max(b.maxY - T, Math.min(b.minY + T, y))),
    };
  }

  /** Zone que la toile doit couvrir : les points possibles, plus la portée du jet et des coulures. */
  private regionVoulue(): Rect {
    const o = this.origine ?? { x: 0, y: 0 };
    const b = this.bornes() ?? { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    const T = this.P.TAILLE_MAX_GRAFF, ext = 512;
    const x0 = Math.max(b.minX - ext, b.maxX - T), x1 = Math.min(b.maxX + ext, b.minX + T);
    const y0 = Math.max(b.minY - ext, b.maxY - T), y1 = Math.min(b.maxY + ext, b.minY + T);
    return {
      x: Math.floor(o.x + x0 - this.marge),
      y: Math.floor(o.y + y0 - this.marge),
      l: Math.ceil(x1 - x0 + 2 * this.marge),
      h: Math.ceil(y1 - y0 + 2 * this.marge),
    };
  }

  private allouer(): void {
    this.region = this.regionVoulue();
    this.peinture = document.createElement("canvas");
    this.peinture.width = this.affichage.width = this.region.l;
    this.peinture.height = this.affichage.height = this.region.h;
    this.ctxPeinture = this.peinture.getContext("2d")!;
    this.motifs.clear();
    this.decoupe = undefined;
    if (this.camera) this.positionner(this.camera);
  }

  /** Si le geste approche du bord de la toile, on l'agrandit et on redessine tout. */
  private verifierRegion(x: number, y: number): void {
    if (!this.origine) return;
    const wx = this.origine.x + x, wy = this.origine.y + y, r = this.region, m = this.marge;
    if (wx < r.x + m || wy < r.y + m || wx > r.x + r.l - m || wy > r.y + r.h - m) {
      this.allouer();
      this.redessiner();
    }
  }

  private salir(x: number, y: number): void {
    const o = this.origine!, m = this.marge;
    const rx = o.x + x - m, ry = o.y + y - m;
    const s = this.sale;
    if (!s) this.sale = { x: rx, y: ry, l: 2 * m, h: 2 * m };
    else {
      const x0 = Math.min(s.x, rx), y0 = Math.min(s.y, ry);
      const x1 = Math.max(s.x + s.l, rx + 2 * m), y1 = Math.max(s.y + s.h, ry + 2 * m);
      this.sale = { x: x0, y: y0, l: x1 - x0, h: y1 - y0 };
    }
  }

  /** Découpe : le mur, moins les cases protégées. */
  private chemin(): Path2D {
    if (!this.decoupe) {
      const S = this.P.TAILLE_CELLULE, r = this.region;
      const p = new Path2D();
      p.rect(Math.max(0, r.x), Math.max(0, r.y), Math.min(this.mur.largeur, r.x + r.l) - Math.max(0, r.x), Math.min(this.mur.hauteur, r.y + r.h) - Math.max(0, r.y));
      const cx0 = Math.floor(r.x / S), cy0 = Math.floor(r.y / S), cx1 = Math.ceil((r.x + r.l) / S), cy1 = Math.ceil((r.y + r.h) / S);
      for (const c of this.verrous) {
        const cx = c % 65_536, cy = Math.floor(c / 65_536);
        if (cx >= cx0 && cx <= cx1 && cy >= cy0 && cy <= cy1 && cx * S >= 0 && cy * S >= 0) p.rect(cx * S, cy * S, S, S);
      }
      this.decoupe = p;
    }
    return this.decoupe;
  }

  private peindreAvec(action: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = this.ctxPeinture, r = this.region, o = this.origine;
    if (!o) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, -r.x, -r.y);
    ctx.clip(this.chemin(), "evenodd");
    ctx.translate(o.x, o.y);
    action(ctx);
    ctx.restore();
  }

  private peindreEnCours(): void {
    const g = this.enCours;
    if (g) this.peindreAvec((ctx) => g.peintre.peindre(ctx));
  }

  /** Redessine tout le brouillon à partir de ses tracés. */
  redessiner(): void {
    this.version++;
    this.rendu = new RenduGraff(this.graine, plateformeNavigateur);
    this.ctxPeinture.clearRect(0, 0, this.peinture.width, this.peinture.height);
    const fond = this.fond ? this.empreinteBrute() : undefined;
    this.peindreAvec((ctx) => {
      if (fond?.cellules.length && this.origine) {
        // Le fond remplit le rectangle des cases du dessin (les cases protégées restent découpées).
        const S = this.P.TAILLE_CELLULE, b = fond.cellules;
        const c0 = b[0]!, c1 = b[b.length - 1]!;
        const x0 = (c0 % 65_536) * S, y0 = Math.floor(c0 / 65_536) * S, x1 = (c1 % 65_536) * S + S, y1 = Math.floor(c1 / 65_536) * S + S;
        ctx.fillStyle = this.fond!;
        ctx.fillRect(x0 - this.origine.x, y0 - this.origine.y, x1 - x0, y1 - y0);
      }
      for (const t of this.traces) this.rendu.commencer(t).peindre(ctx);
    });
    const g = this.enCours;
    if (g) {
      g.peintre = this.rendu.commencer(g.trace);
      this.peindreEnCours();
    }
    this.sale = this.region;
    this.composer();
    this.aChaqueChangement();
  }

  /** Copie la peinture vers la toile affichée et pose le relief du mur par-dessus la peinture. */
  private composer(): void {
    const s = this.sale;
    if (!s) return;
    this.sale = undefined;
    const r = this.region;
    const x = Math.max(r.x, Math.floor(s.x)), y = Math.max(r.y, Math.floor(s.y));
    const l = Math.min(r.x + r.l, Math.ceil(s.x + s.l)) - x, h = Math.min(r.y + r.h, Math.ceil(s.y + s.h)) - y;
    if (l <= 0 || h <= 0) return;
    const ctx = this.ctxAffichage;
    ctx.clearRect(x - r.x, y - r.y, l, h);
    ctx.drawImage(this.peinture, x - r.x, y - r.y, l, h, x - r.x, y - r.y, l, h);
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.translate(-r.x, -r.y);
    for (const p of pansDansRectangle(this.mur, x, y, l, h)) {
      let motif = this.motifs.get(p.pan.surface);
      if (!motif) {
        motif = ctx.createPattern(this.reliefs.get(p.pan.surface)!, "repeat")!;
        this.motifs.set(p.pan.surface, motif);
      }
      ctx.fillStyle = motif;
      ctx.fillRect(p.x, p.y, p.largeur, p.hauteur);
    }
    ctx.restore();
  }

  /** Place la toile affichée sur le mur, selon la caméra. */
  positionner(cam: Camera): void {
    this.camera = cam;
    const r = this.region;
    const s = cam.versEcran(r.x, r.y);
    this.affichage.style.width = `${r.l}px`;
    this.affichage.style.height = `${r.h}px`;
    this.affichage.style.transform = `translate(${s.x}px, ${s.y}px) scale(${cam.zoom})`;
    this.affichage.style.display = this.origine ? "block" : "none";
  }

  /** Cadre du brouillon et cadre maximal, en pixels du mur (pour la surcouche). */
  cadres(): { actuel: Rect; maximal: Rect } | undefined {
    const b = this.bornes();
    if (!b || !this.origine) return undefined;
    const o = this.origine, T = this.P.TAILLE_MAX_GRAFF;
    return {
      actuel: { x: o.x + b.minX, y: o.y + b.minY, l: b.maxX - b.minX, h: b.maxY - b.minY },
      maximal: { x: o.x + b.maxX - T, y: o.y + b.maxY - T, l: 2 * T - (b.maxX - b.minX), h: 2 * T - (b.maxY - b.minY) },
    };
  }

  // ---------- Sauvegarde ----------

  async sauver(): Promise<void> {
    await stockage.ecrire("divers", "brouillon", this.donnees() ?? null);
  }

  async charger(): Promise<void> {
    const d = await stockage.lire<DonneesBrouillon | null>("divers", "brouillon");
    if (!d) return;
    this.origine = d.origine;
    this.graine = d.graine;
    this.traces = d.traces;
    this.fond = d.fond;
    this.allouer();
    this.redessiner();
  }
}
