// Affichage du mur avec PixiJS : surfaces, graffs publiés, noms des zones.
// Chaque graff a deux images : une légère pour la vue de loin, une nette
// pour la vue de près, dessinées en arrière-plan par le worker.

import { genererSurface, type IdSurface } from "@graff-wall/engine";
import { opacite } from "@graff-wall/rules";
import type { ConfigMur, Parametres } from "@graff-wall/shared";
import { Application, CanvasSource, Container, Graphics, ImageSource, Sprite, Text, Texture, TilingSprite } from "pixi.js";
import { plateformeNavigateur } from "../commun/plateforme.js";
import type { Camera } from "./camera.js";
import type { DemandeRendu, ReponseRendu } from "./rendu.worker.js";
import type { GraffPublie } from "@graff-wall/shared";

/** Échelles d'image d'un graff : de loin (1/4) et de près (1). */
const LOD_LOIN = 0.25;
const LOD_PRES = 1;
/** Zoom à partir duquel on charge les images nettes. */
const ZOOM_PRES = 0.4;
/** Images nettes gardées au maximum. */
const NETTES_MAX = 40;

interface GraffAffiche {
  graff: GraffPublie;
  sprite: Sprite;
  loin?: Texture;
  pres?: Texture;
  demande: Set<number>;
  dernierUsage: number;
  /** Rectangle des cases du graff, en pixels du mur. */
  boite: { x0: number; y0: number; x1: number; y1: number };
  /** Déjà dessiné dans l'aperçu de chaque zone qu'il touche : inutile de le dessiner de loin. */
  couvert: boolean;
  /** Ce qui, s'il change, oblige à redessiner (bâche qui tombe). */
  version: string;
}

const versionDe = (g: GraffPublie) => `${g.statut}:${g.traces.length}`;

/** Aperçu d'une zone calculé par le robot de rendu (GitHub Actions), pour la vue de loin. */
export interface ApercuZone {
  zone: string;
  majLe: number;
  /** Graffs déjà dessinés dans cet aperçu. */
  graffs: string[];
}

export class Scene {
  readonly app = new Application();
  private readonly monde = new Container();
  private readonly coucheGraffs = new Container();
  private readonly coucheApercus = new Container();
  private apercus = new Map<string, { majLe: number; graffs: Set<string>; sprite: Sprite }>();
  private loin = true;
  private readonly etiquettes = new Container();
  private readonly cadre = new Graphics();
  private readonly affiches = new Map<string, GraffAffiche>();
  private readonly worker = new Worker(new URL("./rendu.worker.ts", import.meta.url), { type: "module" });
  private file: DemandeRendu[] = [];
  private enCours = 0;
  private selection: GraffPublie | undefined;
  /** Surfaces générées (fond + relief), aussi utilisées pour le brouillon. */
  readonly surfaces = new Map<IdSurface, { fond: HTMLCanvasElement; relief: HTMLCanvasElement }>();

  constructor(
    private readonly mur: ConfigMur,
    private readonly P: Parametres,
  ) {}

  async demarrer(conteneur: HTMLElement): Promise<void> {
    await this.app.init({ resizeTo: conteneur, background: "#0d0d0d", antialias: false, autoDensity: true, resolution: Math.min(2, devicePixelRatio) });
    conteneur.prepend(this.app.canvas);
    this.app.stage.addChild(this.monde);

    // Surfaces : fond et relief fusionnés en une texture de 512 px qui se répète.
    const coucheSurfaces = new Container();
    const textures = new Map<IdSurface, Texture>();
    for (const pan of this.mur.surfaces) {
      let tex = textures.get(pan.surface);
      if (!tex) {
        const s = genererSurface(pan.surface, plateformeNavigateur);
        const fond = s.fond as HTMLCanvasElement, relief = s.relief as HTMLCanvasElement;
        this.surfaces.set(pan.surface, { fond, relief });
        const c = document.createElement("canvas");
        c.width = fond.width;
        c.height = fond.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(fond, 0, 0);
        ctx.drawImage(relief, 0, 0);
        tex = new Texture({ source: new CanvasSource({ resource: c, autoGenerateMipmaps: true }) });
        textures.set(pan.surface, tex);
      }
      const t = new TilingSprite({ texture: tex, width: pan.largeur, height: pan.hauteur });
      t.position.set(pan.x, pan.y);
      t.tilePosition.set(-pan.x, -pan.y); // motif aligné sur le mur entier
      coucheSurfaces.addChild(t);
    }

    for (const z of this.mur.zones) {
      const t = new Text({ text: z.nom, style: { fill: "#ffffff", fontSize: 20, fontWeight: "700", align: "center", wordWrap: true, wordWrapWidth: 120, stroke: { color: "#000000", width: 4 } } });
      t.anchor.set(0.5);
      t.position.set(z.x + this.mur.tailleZone / 2, z.y + this.mur.tailleZone / 2);
      this.etiquettes.addChild(t);
    }
    const bords = new Graphics();
    for (const z of this.mur.zones) bords.rect(z.x, z.y, this.mur.tailleZone, this.mur.tailleZone);
    bords.stroke({ width: 6, color: 0x000000, alpha: 0.35 });

    this.monde.addChild(coucheSurfaces, this.coucheApercus, this.coucheGraffs, bords, this.cadre, this.etiquettes);

    this.worker.postMessage({ type: "init", mur: this.mur });
    this.worker.onmessage = (e: MessageEvent<ReponseRendu>) => this.recevoir(e.data);
  }

  appliquerCamera(cam: Camera): void {
    this.monde.scale.set(cam.zoom);
    this.monde.position.set(-cam.x * cam.zoom, -cam.y * cam.zoom);
    const loin = cam.zoom < 0.3;
    this.etiquettes.visible = loin;
    this.loin = cam.zoom < ZOOM_PRES;
    this.coucheApercus.visible = this.loin;
    for (const a of this.affiches.values()) a.sprite.visible = Boolean(a.pres || a.loin) && !(this.loin && a.couvert && !a.pres);
    for (const t of this.etiquettes.children) t.scale.set(1 / cam.zoom);
    this.dessinerCadre(cam);
    this.planifierImages(cam);
  }

  /** Met la scène d'accord avec la liste des graffs visibles et leur opacité. */
  synchroniser(graffs: GraffPublie[], maintenant: number, cam: Camera): void {
    const vus = new Set<string>();
    graffs.forEach((g, rang) => {
      vus.add(g.id);
      let a = this.affiches.get(g.id);
      if (!a) {
        a = { graff: g, sprite: new Sprite(), demande: new Set(), dernierUsage: 0, boite: this.boite(g), couvert: false, version: versionDe(g) };
        a.couvert = this.estCouvert(a);
        a.sprite.visible = false;
        this.affiches.set(g.id, a);
        this.coucheGraffs.addChild(a.sprite);
      }
      if (a.version !== versionDe(g)) {
        // Bâche tombée (ou graff rétabli) : on oublie les anciennes images.
        a.version = versionDe(g);
        a.loin?.destroy(true);
        a.pres?.destroy(true);
        a.loin = a.pres = undefined;
        a.demande.clear();
        a.sprite.visible = false;
        a.couvert = false;
      }
      a.graff = g;
      a.sprite.alpha = g.statut === "en_attente" ? 1 : opacite(g, maintenant, this.P);
      a.sprite.zIndex = rang;
    });
    for (const [id, a] of this.affiches) {
      if (!vus.has(id)) {
        a.sprite.destroy();
        a.loin?.destroy(true);
        a.pres?.destroy(true);
        this.affiches.delete(id);
      }
    }
    this.coucheGraffs.sortableChildren = true;
    if (this.selection && !vus.has(this.selection.id)) this.selection = undefined;
    this.appliquerCamera(cam);
  }

  selectionner(g: GraffPublie | undefined, cam: Camera): void {
    this.selection = g;
    this.dessinerCadre(cam);
  }

  private dessinerCadre(cam: Camera): void {
    this.cadre.clear();
    const g = this.selection;
    if (!g) return;
    const b = this.boite(g);
    this.cadre.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0).stroke({ width: 3 / cam.zoom, color: 0xff4fa3 });
  }

  /** Demande au worker les images manquantes, les plus utiles d'abord. */
  private planifierImages(cam: Camera): void {
    const v = cam.visible();
    const marge = 512;
    const pres = cam.zoom >= ZOOM_PRES;
    const maintenant = performance.now();
    const demandes: DemandeRendu[] = [];
    for (const a of this.affiches.values()) {
      const b = a.boite;
      const visible = b.x1 > v.x - marge && b.x0 < v.x + v.largeur + marge && b.y1 > v.y - marge && b.y0 < v.y + v.hauteur + marge;
      if (visible) a.dernierUsage = maintenant;
      if (pres && visible && !a.pres && !a.demande.has(LOD_PRES)) demandes.push(this.demande(a, LOD_PRES));
      if (!a.loin && !a.demande.has(LOD_LOIN) && !a.couvert) demandes.push(this.demande(a, LOD_LOIN));
    }
    // Les images nettes d'abord, puis celles de loin.
    demandes.sort((a, b) => b.lod - a.lod);
    this.file = [...demandes, ...this.file.filter((d) => !demandes.some((n) => n.cle === d.cle))];
    this.liberer();
    this.envoyer();
  }

  private boite(g: GraffPublie) {
    const S = this.P.TAILLE_CELLULE;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of g.cellules) {
      const x = (c % 65_536) * S, y = Math.floor(c / 65_536) * S;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x + S > x1) x1 = x + S;
      if (y + S > y1) y1 = y + S;
    }
    return { x0, y0, x1, y1 };
  }

  private demande(a: GraffAffiche, lod: number): DemandeRendu {
    a.demande.add(lod);
    const g = a.graff;
    return {
      type: "rendre",
      cle: `${g.id}@${lod}@${a.version}`,
      graff: { graine: g.graine, traces: g.traces, ...(g.fond ? { fond: g.fond } : {}) },
      origine: g.origine,
      cellules: g.cellules,
      lod,
      bache: g.statut === "en_attente" && g.traces.length === 0,
    };
  }

  private envoyer(): void {
    while (this.enCours < 2 && this.file.length) {
      this.worker.postMessage(this.file.shift()!);
      this.enCours++;
    }
  }

  private recevoir(r: ReponseRendu): void {
    this.enCours--;
    this.envoyer();
    const [id, lodTexte, version] = r.cle.split("@") as [string, string, string];
    const lod = Number(lodTexte);
    const a = this.affiches.get(id);
    if (!a || a.version !== version) {
      r.bitmap.close();
      return;
    }
    a.demande.delete(lod);
    const tex = new Texture({ source: new ImageSource({ resource: r.bitmap }) });
    if (lod === LOD_PRES) {
      a.pres?.destroy(true);
      a.pres = tex;
    } else {
      a.loin?.destroy(true);
      a.loin = tex;
    }
    this.poser(a, a.pres ?? a.loin!);
    a.sprite.visible = !(this.loin && a.couvert && !a.pres);
  }

  /** Zones (identifiants) touchées par un graff. */
  private zonesDe(a: GraffAffiche): string[] {
    const T = this.mur.tailleZone;
    return this.mur.zones.filter((z) => a.boite.x0 < z.x + T && a.boite.x1 > z.x && a.boite.y0 < z.y + T && a.boite.y1 > z.y).map((z) => z.id);
  }

  private estCouvert(a: GraffAffiche): boolean {
    const zones = this.zonesDe(a);
    return zones.length > 0 && zones.every((z) => this.apercus.get(z)?.graffs.has(a.graff.id));
  }

  /** Reçoit la liste des aperçus de zones disponibles et charge ceux qui ont changé. */
  async definirApercus(liste: ApercuZone[], url: (zone: string, majLe: number) => string, cam: Camera): Promise<void> {
    for (const ap of liste) {
      const z = this.mur.zones.find((x) => x.id === ap.zone);
      const actuel = this.apercus.get(ap.zone);
      if (!z || actuel?.majLe === ap.majLe) continue;
      try {
        const bitmap = await createImageBitmap(await (await fetch(url(ap.zone, ap.majLe))).blob());
        const sprite = new Sprite(new Texture({ source: new ImageSource({ resource: bitmap }) }));
        sprite.position.set(z.x, z.y);
        sprite.width = sprite.height = this.mur.tailleZone;
        if (actuel) actuel.sprite.destroy({ texture: true, textureSource: true });
        this.coucheApercus.addChild(sprite);
        this.apercus.set(ap.zone, { majLe: ap.majLe, graffs: new Set(ap.graffs), sprite });
      } catch {
        // aperçu indisponible : les graffs de la zone restent dessinés un par un
      }
    }
    for (const a of this.affiches.values()) a.couvert = this.estCouvert(a);
    this.appliquerCamera(cam);
  }

  /** Libère les images nettes les moins récemment vues au-delà de NETTES_MAX. */
  private liberer(): void {
    const nettes = [...this.affiches.values()].filter((a) => a.pres).sort((a, b) => b.dernierUsage - a.dernierUsage);
    for (const a of nettes.slice(NETTES_MAX)) {
      if (a.loin) {
        this.poser(a, a.loin);
        a.pres!.destroy(true);
        a.pres = undefined;
      }
    }
  }

  /** Pose une image sur le sprite, à la place et à la taille du graff sur le mur. */
  private poser(a: GraffAffiche, t: Texture): void {
    a.sprite.texture = t;
    a.sprite.position.set(a.boite.x0, a.boite.y0);
    a.sprite.width = a.boite.x1 - a.boite.x0;
    a.sprite.height = a.boite.y1 - a.boite.y0;
  }

  /** Nombre d'images en attente (pour les tests). */
  enAttente(): number {
    return this.file.length + this.enCours;
  }
}
