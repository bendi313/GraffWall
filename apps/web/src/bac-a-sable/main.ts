// Bac à sable du moteur : peindre au spray et aux pochoirs sur une surface,
// sans mur, sans serveur. Sert à régler le rendu et le style visuel.

import {
  contexte,
  genererSurface,
  LETTRES_ALPHABET,
  PALETTE,
  POCHOIRS,
  RenduGraff,
  SURFACES,
  trouverPochoir,
  type CanvasLike,
  type IdSurface,
  type PeintreTrace,
  type Plateforme,
  type PochoirPose,
  type Surface,
  type Trace,
} from "@graff-wall/engine";
import { PARAMETRES_PAR_DEFAUT as P } from "@graff-wall/shared";

const plateforme: Plateforme = {
  creerCanvas: (l, h) => {
    const c = document.createElement("canvas");
    c.width = l;
    c.height = h;
    return c;
  },
  creerChemin: (d) => new Path2D(d),
};

const TAILLE = P.TAILLE_MAX_GRAFF;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- État ----------

const graine = crypto.getRandomValues(new Uint32Array(1))[0]!;
let traces: Trace[] = [];
let annules: Trace[] = [];
let rendu = new RenduGraff(graine, plateforme);
let mode: "peindre" | "placer" = "peindre";
let buse = 24;
let couleur = PALETTE[7]!;
let pochoir: PochoirPose | undefined;
let lettre = "A";
let idSurface: IdSurface = "brique";
const surfaces = new Map<IdSurface, Surface>();

// ---------- Canvas ----------

const mur = $<HTMLCanvasElement>("mur");
const ctxMur = mur.getContext("2d")!;
const calquePochoir = $<HTMLCanvasElement>("calque-pochoir");
const ctxPochoir = calquePochoir.getContext("2d")!;
const calque = plateforme.creerCanvas(TAILLE, TAILLE) as HTMLCanvasElement;
const ctxCalque = calque.getContext("2d", { willReadFrequently: true })!;
mur.width = mur.height = calquePochoir.width = calquePochoir.height = TAILLE;

function surface(): Surface {
  let s = surfaces.get(idSurface);
  if (!s) {
    s = genererSurface(idSurface, plateforme);
    surfaces.set(idSurface, s);
  }
  return s;
}

function motif(c: CanvasLike): CanvasPattern {
  return ctxMur.createPattern(c as HTMLCanvasElement, "repeat")!;
}

/** Composition : surface, peinture, puis relief de la surface par-dessus. */
function composer(cible = ctxMur): void {
  const s = surface();
  cible.globalAlpha = 1;
  cible.fillStyle = motif(s.fond);
  cible.fillRect(0, 0, TAILLE, TAILLE);
  cible.drawImage(calque, 0, 0);
  cible.fillStyle = motif(s.relief);
  cible.fillRect(0, 0, TAILLE, TAILLE);
}

/** Redessine toute la peinture à partir des tracés (après annuler ou rétablir). */
function redessinerTout(): number {
  const t0 = performance.now();
  rendu = new RenduGraff(graine, plateforme);
  ctxCalque.clearRect(0, 0, TAILLE, TAILLE);
  for (const t of traces) rendu.commencer(t).peindre(ctxCalque);
  composer();
  return performance.now() - t0;
}

function dessinerPochoir(): void {
  ctxPochoir.clearRect(0, 0, TAILLE, TAILLE);
  if (!pochoir) return;
  const def = trouverPochoir(pochoir.id);
  if (!def) return;
  const chemin = new Path2D(def.chemin(pochoir.lettre));
  ctxPochoir.save();
  ctxPochoir.translate(pochoir.x, pochoir.y);
  ctxPochoir.rotate((pochoir.angle * Math.PI) / 180);
  ctxPochoir.scale(pochoir.taille / 100, pochoir.taille / 100);
  ctxPochoir.translate(-50, -50);
  // Le carton du pochoir, avec la découpe.
  ctxPochoir.fillStyle = mode === "placer" ? "rgba(205,170,120,0.7)" : "rgba(205,170,120,0.35)";
  ctxPochoir.fillRect(-8, -8, 116, 116);
  ctxPochoir.globalCompositeOperation = "destination-out";
  ctxPochoir.fill(chemin, def.regle);
  ctxPochoir.globalCompositeOperation = "source-over";
  ctxPochoir.lineWidth = 100 / pochoir.taille;
  ctxPochoir.strokeStyle = "rgba(255,255,255,0.6)";
  ctxPochoir.strokeRect(-8, -8, 116, 116);
  ctxPochoir.restore();
  if (mode === "placer") {
    // Poignée du coin : la tirer agrandit, rapetisse et tourne le pochoir.
    const { x, y } = coinPochoir(pochoir);
    const r = RAYON_POIGNEE * echelleEcran();
    ctxPochoir.fillStyle = "#ff4fa3";
    ctxPochoir.strokeStyle = "#111";
    ctxPochoir.lineWidth = 2 * echelleEcran();
    ctxPochoir.beginPath();
    ctxPochoir.arc(x, y, r, 0, Math.PI * 2);
    ctxPochoir.fill();
    ctxPochoir.stroke();
    ctxPochoir.beginPath();
    ctxPochoir.arc(x, y, r * 0.5, -Math.PI * 0.1, Math.PI * 1.3);
    ctxPochoir.stroke();
  }
}

/** Rayon de la poignée, en pixels d'écran. */
const RAYON_POIGNEE = 16;
/** Distance du centre au coin du carton, en fraction de la taille du pochoir (carton de -8 à 108 sur 100). */
const DIAGONALE_COIN = 0.58 * Math.SQRT2;

/** Pixels du mur par pixel d'écran (le mur est affiché réduit). */
function echelleEcran(): number {
  return TAILLE / mur.getBoundingClientRect().width;
}

function coinPochoir(p: PochoirPose): { x: number; y: number } {
  const a = ((p.angle - 45) * Math.PI) / 180;
  const d = p.taille * DIAGONALE_COIN;
  return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
}

const borneTaille = (t: number) => Math.max(40, Math.min(TAILLE, Math.round(t)));
const borneAngle = (a: number) => Math.round((((a % 360) + 540) % 360) - 180);

// ---------- Saisie du geste ----------

interface GesteEnCours {
  trace: Trace;
  peintre: PeintreTrace;
  debut: number;
  dernier: { x: number; y: number; t: number };
  pressionLissee: number;
  pointeur: number;
  aBouge: boolean;
}

let enCours: GesteEnCours | undefined;

/** Manipulation du pochoir : un doigt le déplace ou tire la poignée, deux doigts le pincent et le tournent. */
const doigts = new Map<number, { x: number; y: number }>();
let manip:
  | { type: "deplacer"; dx: number; dy: number }
  | { type: "poignee" }
  | { type: "pince"; dist0: number; angle0: number; taille0: number; angleP0: number; cx0: number; cy0: number; px0: number; py0: number }
  | undefined;

function commencerManip(): void {
  if (!pochoir) return;
  const pts = [...doigts.values()];
  if (pts.length >= 2) {
    const [a, b] = pts as [{ x: number; y: number }, { x: number; y: number }];
    manip = {
      type: "pince",
      dist0: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      angle0: Math.atan2(b.y - a.y, b.x - a.x),
      taille0: pochoir.taille,
      angleP0: pochoir.angle,
      cx0: (a.x + b.x) / 2,
      cy0: (a.y + b.y) / 2,
      px0: pochoir.x,
      py0: pochoir.y,
    };
  } else if (pts.length === 1) {
    const p = pts[0]!;
    const coin = coinPochoir(pochoir);
    const proche = Math.hypot(p.x - coin.x, p.y - coin.y) <= RAYON_POIGNEE * 1.8 * echelleEcran();
    manip = proche ? { type: "poignee" } : { type: "deplacer", dx: pochoir.x - p.x, dy: pochoir.y - p.y };
  } else {
    manip = undefined;
  }
}

function appliquerManip(): void {
  if (!pochoir || !manip) return;
  const pts = [...doigts.values()];
  if (manip.type === "deplacer" && pts[0]) {
    pochoir.x = Math.round(pts[0].x + manip.dx);
    pochoir.y = Math.round(pts[0].y + manip.dy);
  } else if (manip.type === "poignee" && pts[0]) {
    const vx = pts[0].x - pochoir.x, vy = pts[0].y - pochoir.y;
    pochoir.taille = borneTaille(Math.hypot(vx, vy) / DIAGONALE_COIN);
    pochoir.angle = borneAngle((Math.atan2(vy, vx) * 180) / Math.PI + 45);
  } else if (manip.type === "pince" && pts.length >= 2) {
    const [a, b] = pts as [{ x: number; y: number }, { x: number; y: number }];
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    pochoir.taille = borneTaille((manip.taille0 * dist) / manip.dist0);
    pochoir.angle = borneAngle(manip.angleP0 + ((angle - manip.angle0) * 180) / Math.PI);
    pochoir.x = Math.round(manip.px0 + (a.x + b.x) / 2 - manip.cx0);
    pochoir.y = Math.round(manip.py0 + (a.y + b.y) / 2 - manip.cy0);
  }
  majCurseursPochoir();
  dessinerPochoir();
}

function positionLibre(e: PointerEvent): { x: number; y: number } {
  const r = mur.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * TAILLE, y: ((e.clientY - r.top) / r.height) * TAILLE };
}

function position(e: PointerEvent): { x: number; y: number } {
  const r = mur.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * TAILLE;
  const y = ((e.clientY - r.top) / r.height) * TAILLE;
  return { x: Math.max(0, Math.min(TAILLE, Math.round(x))), y: Math.max(0, Math.min(TAILLE, Math.round(y))) };
}

/**
 * Pression de 0 à 255 : celle du stylet s'il y en a une, sinon déduite de la
 * vitesse (un geste lent dépose plus) et de la durée d'appui (montée en
 * pression au début du geste).
 */
function pression(e: PointerEvent, g: GesteEnCours, x: number, y: number, t: number): number {
  let base: number;
  if (e.pointerType === "pen" && e.pressure > 0) {
    base = e.pressure;
  } else {
    const dt = Math.max(1, t - g.dernier.t);
    const vitesse = Math.hypot(x - g.dernier.x, y - g.dernier.y) / dt;
    base = Math.max(0.35, Math.min(1, 1 - vitesse / 2.5));
  }
  g.pressionLissee = g.pressionLissee * 0.7 + base * 0.3;
  const montee = Math.min(1, 0.55 + t / 250);
  return Math.round(Math.max(0, Math.min(1, g.pressionLissee * montee)) * 255);
}

function ajouterPoint(e: PointerEvent, g: GesteEnCours): void {
  const { x, y } = position(e);
  const t = Math.round(performance.now() - g.debut);
  if (t <= g.dernier.t && x === g.dernier.x && y === g.dernier.y) return;
  if (g.trace.points.length >= P.POINTS_MAX_GRAFF) return;
  g.trace.points.push({ x, y, t, p: pression(e, g, x, y, t) });
  g.dernier = { x, y, t };
  g.aBouge = true;
}

let dernierEvenement: PointerEvent | undefined;

mur.addEventListener("pointerdown", (e) => {
  if (mode === "placer") {
    if (!pochoir) return;
    mur.setPointerCapture(e.pointerId);
    doigts.set(e.pointerId, positionLibre(e));
    commencerManip();
    return;
  }
  if (e.button !== 0 || enCours) return;
  mur.setPointerCapture(e.pointerId);
  const { x, y } = position(e);
  const trace: Trace = { couleur, buse, points: [{ x, y, t: 0, p: 140 }], pochoir: pochoir ? { ...pochoir } : undefined };
  enCours = {
    trace,
    peintre: rendu.commencer(trace),
    debut: performance.now(),
    dernier: { x, y, t: 0 },
    pressionLissee: 0.6,
    pointeur: e.pointerId,
    aBouge: false,
  };
  dernierEvenement = e;
  annules = [];
});

mur.addEventListener("pointermove", (e) => {
  if (doigts.has(e.pointerId)) {
    doigts.set(e.pointerId, positionLibre(e));
    appliquerManip();
    return;
  }
  if (!enCours || e.pointerId !== enCours.pointeur) return;
  const evenements = e.getCoalescedEvents?.() ?? [e];
  for (const ev of evenements.length ? evenements : [e]) ajouterPoint(ev, enCours);
  dernierEvenement = e;
});

function finir(e: PointerEvent): void {
  if (doigts.delete(e.pointerId)) {
    commencerManip();
    return;
  }
  if (!enCours || e.pointerId !== enCours.pointeur) return;
  ajouterPoint(e, enCours);
  enCours.peintre.peindre(ctxCalque);
  if (enCours.trace.points.length > 1) traces.push(enCours.trace);
  else redessinerTout();
  enCours = undefined;
  composer();
  majInfo();
}
mur.addEventListener("pointerup", finir);
mur.addEventListener("pointercancel", finir);
mur.addEventListener("contextmenu", (e) => e.preventDefault());

// Molette en mode placement : taille, ou rotation avec Maj.
mur.addEventListener(
  "wheel",
  (e) => {
    if (mode !== "placer" || !pochoir) return;
    e.preventDefault();
    if (e.shiftKey) pochoir.angle = borneAngle(pochoir.angle + Math.sign(e.deltaY) * 5);
    else pochoir.taille = borneTaille(pochoir.taille * (e.deltaY > 0 ? 0.93 : 1.07));
    majCurseursPochoir();
    dessinerPochoir();
  },
  { passive: false },
);

// Boucle d'affichage : tant que le doigt reste appuyé sans bouger, on ajoute
// des points sur place, pour que la peinture s'accumule et coule.
function boucle(): void {
  if (enCours) {
    if (!enCours.aBouge && dernierEvenement) ajouterPoint(dernierEvenement, enCours);
    enCours.aBouge = false;
    enCours.peintre.peindre(ctxCalque);
    composer();
  }
  requestAnimationFrame(boucle);
}

// ---------- Panneau ----------

function choisir(conteneur: HTMLElement, bouton: HTMLElement): void {
  conteneur.querySelectorAll("button").forEach((b) => b.classList.toggle("actif", b === bouton));
}

function majInfo(texte?: string): void {
  const points = traces.reduce((s, t) => s + t.points.length, 0);
  $("info").textContent = texte ?? `${traces.length} tracé(s), ${points} point(s) sur ${P.POINTS_MAX_GRAFF} au maximum.`;
}

// Modes
$("modes").querySelectorAll<HTMLButtonElement>("button").forEach((b) =>
  b.addEventListener("click", () => {
    mode = b.dataset.mode as typeof mode;
    choisir($("modes"), b);
    mur.style.cursor = mode === "placer" ? "move" : "crosshair";
    dessinerPochoir();
  }),
);
mur.style.cursor = "crosshair";

// Buse
const curseurBuse = $<HTMLInputElement>("buse");
curseurBuse.min = String(P.BUSE_MIN);
curseurBuse.max = String(P.BUSE_MAX);
function regleBuse(v: number): void {
  buse = v;
  curseurBuse.value = String(v);
  $("valeur-buse").textContent = `${v} px`;
}
curseurBuse.addEventListener("input", () => regleBuse(Number(curseurBuse.value)));
$("prereglages").querySelectorAll<HTMLButtonElement>("button").forEach((b) =>
  b.addEventListener("click", () => regleBuse(Number(b.dataset.buse))),
);
regleBuse(buse);

// Couleurs
const palette = $("palette");
for (const c of PALETTE) {
  const b = document.createElement("button");
  b.style.background = c;
  b.title = c;
  if (c === couleur) b.classList.add("actif");
  b.addEventListener("click", () => {
    couleur = c;
    choisir(palette, b);
  });
  palette.append(b);
}
const couleurLibre = $<HTMLInputElement>("couleur-libre");
couleurLibre.value = couleur;
couleurLibre.addEventListener("input", () => {
  couleur = couleurLibre.value;
  choisir(palette, couleurLibre);
});

// Pochoirs
const listePochoirs = $("pochoirs");
const curseurTaille = $<HTMLInputElement>("taille-pochoir");
const curseurAngle = $<HTMLInputElement>("angle-pochoir");
curseurTaille.min = "40";
curseurTaille.max = String(TAILLE);
curseurTaille.value = "320";

function majCurseursPochoir(): void {
  if (pochoir) {
    curseurTaille.value = String(pochoir.taille);
    curseurAngle.value = String(pochoir.angle);
  }
  $("valeur-taille").textContent = `${curseurTaille.value} px`;
  $("valeur-angle").textContent = `${curseurAngle.value}°`;
}

function icone(id: string | undefined): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const def = id ? trouverPochoir(id) : undefined;
  if (def) {
    ctx.scale(0.64, 0.64);
    ctx.fillStyle = "#eee";
    ctx.fill(new Path2D(def.chemin(id === "alphabet" ? "A" : undefined)), def.regle);
  } else {
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(32, 32, 22, 0, Math.PI * 2);
    ctx.moveTo(16, 48);
    ctx.lineTo(48, 16);
    ctx.stroke();
  }
  return c;
}

function boutonPochoir(id: string | undefined, nom: string): void {
  const b = document.createElement("button");
  b.append(icone(id), nom);
  if (!id) b.classList.add("actif");
  b.addEventListener("click", () => {
    choisir(listePochoirs, b);
    $("choix-lettre").hidden = id !== "alphabet";
    if (!id) {
      pochoir = undefined;
    } else {
      pochoir = {
        id,
        lettre: id === "alphabet" ? lettre : undefined,
        x: pochoir?.x ?? TAILLE / 2,
        y: pochoir?.y ?? TAILLE / 2,
        taille: Number(curseurTaille.value),
        angle: Number(curseurAngle.value),
      };
      // On passe en placement pour poser le pochoir où l'on veut.
      $<HTMLButtonElement>("modes").querySelector<HTMLButtonElement>('[data-mode="placer"]')!.click();
    }
    dessinerPochoir();
  });
  listePochoirs.append(b);
}
boutonPochoir(undefined, "Aucun");
for (const p of POCHOIRS) boutonPochoir(p.id, p.nom);

const choixLettre = $<HTMLSelectElement>("lettre");
for (const l of LETTRES_ALPHABET) choixLettre.add(new Option(l, l));
choixLettre.addEventListener("change", () => {
  lettre = choixLettre.value;
  if (pochoir?.id === "alphabet") pochoir.lettre = lettre;
  dessinerPochoir();
});

curseurTaille.addEventListener("input", () => {
  if (pochoir) pochoir.taille = Number(curseurTaille.value);
  majCurseursPochoir();
  dessinerPochoir();
});
curseurAngle.addEventListener("input", () => {
  if (pochoir) pochoir.angle = Number(curseurAngle.value);
  majCurseursPochoir();
  dessinerPochoir();
});
majCurseursPochoir();

// Surfaces
const listeSurfaces = $("surfaces");
for (const s of SURFACES) {
  const b = document.createElement("button");
  b.textContent = s.nom;
  if (s.id === idSurface) b.classList.add("actif");
  b.addEventListener("click", () => {
    idSurface = s.id;
    choisir(listeSurfaces, b);
    composer();
  });
  listeSurfaces.append(b);
}

// Actions
function annuler(): void {
  const t = traces.pop();
  if (!t) return;
  annules.push(t);
  redessinerTout();
  majInfo();
}
function retablir(): void {
  const t = annules.pop();
  if (!t) return;
  traces.push(t);
  redessinerTout();
  majInfo();
}
$("annuler").addEventListener("click", annuler);
$("retablir").addEventListener("click", retablir);
$("effacer").addEventListener("click", () => {
  if (!traces.length || !confirm("Effacer tout le dessin ?")) return;
  traces = [];
  annules = [];
  redessinerTout();
  majInfo();
});
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); annuler(); }
  if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); retablir(); }
});

// Vérifie que redessiner le graff à partir de ses seuls tracés donne
// exactement la même image que celle peinte en direct.
$("verifier").addEventListener("click", () => {
  const t0 = performance.now();
  const copie = plateforme.creerCanvas(TAILLE, TAILLE);
  const ctx = contexte(copie);
  RenduGraff.dessiner(ctx, { graine, traces }, plateforme);
  const duree = Math.round(performance.now() - t0);
  const a = ctxCalque.getImageData(0, 0, TAILLE, TAILLE).data;
  const b = ctx.getImageData(0, 0, TAILLE, TAILLE).data;
  let differents = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) differents++;
  }
  majInfo(
    differents === 0
      ? `✔ Identique : redessiné à partir des tracés en ${duree} ms, aucun pixel différent.`
      : `✘ ${differents} pixel(s) différent(s) sur ${TAILLE * TAILLE}.`,
  );
});

$("telecharger").addEventListener("click", () => {
  const lien = document.createElement("a");
  lien.download = "graff.png";
  lien.href = mur.toDataURL("image/png");
  lien.click();
});

// Accès pour les tests automatiques : les tracés et la graine du brouillon.
(window as unknown as { bacASable: unknown }).bacASable = { graff: () => ({ graine, traces }), pochoir: () => pochoir };

// ---------- Démarrage ----------

composer();
majInfo();
requestAnimationFrame(boucle);
