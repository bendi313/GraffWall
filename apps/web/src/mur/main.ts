// Le mur : explorer, peindre un brouillon, publier, voter. En ligne, la page
// parle au serveur Cloudflare ; sans lui (développement, essais), elle passe
// en mode local avec joueurs d'essai et horloge avançable.

import { boiteDesCellules, LETTRES_ALPHABET, PALETTE, POCHOIRS, trouverPochoir, type GraffAPoser, type IdSurface, type Region, type Surface } from "@graff-wall/engine";
import { coutGraff, estImmunise, immuniteRestante, opacite, remplissageHalo } from "@graff-wall/rules";
import { MOTIFS_GRAFF, MOTIFS_JOUEUR, RAISONS_CONTESTATION, type ConfigMur, type GraffPublie, type IdSurfaceMur, type MotifGraff, type MotifJoueur, type PochoirPose, type RaisonContestation } from "@graff-wall/shared";
import type { EtatJoueur } from "./serveur.js";
import murJson from "../../../../config/wall.json";
import { Brouillon } from "./brouillon.js";
import { Camera } from "./camera.js";
import { imageDuGraff, partager, telecharger, type Format } from "./partage.js";
import { Scene } from "./scene.js";
import type { ServeurMur } from "./serveur.js";
import { ouvrirSession, ServeurDistant, serveurEnLigne } from "./serveur-distant.js";
import { horloge, JOUEURS_DE_TEST, ServeurLocal } from "./serveur-local.js";
import { stockage } from "./stockage.js";
import { coinPochoir, DIAGONALE_COIN, RAYON_POIGNEE, Surcouche } from "./surcouche.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const mur = murJson as unknown as ConfigMur;

// ---------- Démarrage ----------

/** Demande pseudo (et code d'invitation pendant l'alpha) jusqu'à ce que le serveur accepte. */
function demanderSession(surInvitation: boolean): Promise<void> {
  const boite = $<HTMLDialogElement>("session");
  $("session-code-ligne").hidden = !surInvitation;
  boite.showModal();
  return new Promise((fini) => {
    $<HTMLFormElement>("form-session").addEventListener("submit", async (e) => {
      e.preventDefault();
      const motif = await ouvrirSession($<HTMLInputElement>("session-nom").value, $<HTMLInputElement>("session-code").value);
      $("session-erreur").textContent = motif ?? "";
      if (!motif) {
        boite.close();
        fini();
      }
    });
  });
}

async function choisirServeur(): Promise<ServeurMur> {
  const sante = await serveurEnLigne();
  if (!sante) {
    const local = new ServeurLocal(mur);
    await local.charger();
    return local;
  }
  let distant = await ServeurDistant.connecter(mur.largeur, mur.hauteur);
  if (!distant) {
    await demanderSession(sante.surInvitation);
    distant = await ServeurDistant.connecter(mur.largeur, mur.hauteur);
  }
  if (!distant) throw new Error("La session n'a pas pu s'ouvrir.");
  return distant;
}

const serveur = await choisirServeur();
const local = serveur instanceof ServeurLocal ? serveur : undefined;
const P = serveur.P;
const cam = new Camera(mur.largeur, mur.hauteur);
const conteneur = $("scene");
const scene = new Scene(mur, P);
await scene.demarrer(conteneur);
const reliefs = new Map<IdSurfaceMur, HTMLCanvasElement>([...scene.surfaces].map(([id, s]) => [id, s.relief]));
const brouillon = new Brouillon(mur, P, reliefs, () => majBrouillon());
const surcouche = new Surcouche();
conteneur.append(brouillon.affichage, surcouche.canvas);

type Mode = "explorer" | "peindre" | "placer";
let mode: Mode = "explorer";
let mesVotes = new Set<string>();
let verrous = new Set<number>();
let graffs: GraffPublie[] = [];
const cellulesDe = new Map<string, Set<number>>();
let selection: GraffPublie | undefined;
const outil = { couleur: PALETTE[7]!, buse: 24, pochoir: undefined as PochoirPose | undefined, lettre: "A" };

function redimensionner(): void {
  cam.redimensionner(conteneur.clientWidth, conteneur.clientHeight);
  surcouche.redimensionner(conteneur.clientWidth, conteneur.clientHeight);
  rafraichir();
}
new ResizeObserver(redimensionner).observe(conteneur);

// Position de départ : celle de l'adresse (#@x,y,zoom), sinon tout le mur.
cam.redimensionner(conteneur.clientWidth, conteneur.clientHeight);
// Adresses partageables : /@x,y,zoom (position) et /g/{id} (un graff, traité au démarrage plus bas).
const ancre = /^#@(-?[\d.]+),(-?[\d.]+),([\d.]+)$/.exec(location.hash) ?? /^\/@(-?[\d.]+),(-?[\d.]+),([\d.]+)$/.exec(location.pathname);
const lienGraff = /^\/g\/([\w-]{1,64})$/.exec(location.pathname)?.[1];
if (ancre) cam.centrerSur(Number(ancre[1]), Number(ancre[2]), Number(ancre[3]));
else cam.centrerSur(mur.largeur / 2, mur.hauteur / 2, cam.zoomMin);

// ---------- Affichage ----------

let majAdresse = 0;
function rafraichir(): void {
  scene.appliquerCamera(cam);
  brouillon.positionner(cam);
  placerModele();
  dessinerSurcouche();
  clearTimeout(majAdresse);
  majAdresse = window.setTimeout(() => {
    const c = cam.versMonde(cam.largeurEcran / 2, cam.hauteurEcran / 2);
    history.replaceState(null, "", `/#@${Math.round(c.x)},${Math.round(c.y)},${cam.zoom.toFixed(3)}`);
  }, 400);
}

function dessinerSurcouche(): void {
  surcouche.dessiner(cam, {
    actif: mode !== "explorer",
    verrous,
    tailleCellule: P.TAILLE_CELLULE,
    cadres: brouillon.cadres(),
    pochoir: outil.pochoir,
    placement: mode === "placer" && cible === "pochoir",
    modele: cadreModele(),
  });
}

let signatureVerrous = "";
/** Relit le mur : graffs visibles, opacités, cases protégées. Appelé souvent : l'usure avance avec le temps. */
function majMur(): void {
  const maintenant = serveur.maintenant();
  graffs = serveur.graffs();
  for (const g of graffs) if (!cellulesDe.has(g.id)) cellulesDe.set(g.id, new Set(g.cellules));
  scene.synchroniser(graffs, maintenant, cam);
  verrous = serveur.cellulesVerrouillees();
  const signature = `${serveur.joueurId}:${verrous.size}:${graffs.filter((g) => estImmunise(g.immunityEnd, maintenant)).map((g) => g.id).join(",")}`;
  if (signature !== signatureVerrous && !brouillon.dessine) {
    signatureVerrous = signature;
    brouillon.definirVerrous(verrous);
  }
  if (selection) selection = graffs.find((g) => g.id === selection!.id);
  scene.selectionner(selection, cam);
  dessinerSurcouche();
  majCarte();
  if (local) void majEtat();
  $("horloge-texte").textContent = texteHorloge();
}
setInterval(majMur, 3000);
// En ligne, l'état du joueur (encre, bombes) est relu chaque minute et après chaque action, pas plus : chaque appel compte dans le quota gratuit.
if (!local) setInterval(() => void majEtat(), 60_000);
serveur.surChangement = () => majMur();

function texteHorloge(): string {
  const d = local ? horloge.decalage() : 0;
  const heure = new Date(serveur.maintenant()).toLocaleString("fr-BE", { weekday: "short", hour: "2-digit", minute: "2-digit" });
  return d ? `${heure} (+${Math.round(d / 3_600_000)} h)` : heure;
}

let dernierEtat: EtatJoueur | undefined;
let sanctionMontree = false;
async function majEtat(): Promise<void> {
  const e = await serveur.etat();
  mesVotes = new Set(e.mesVotes);
  dernierEtat = e;
  afficherEtat();
  majCarte();
  // Messages de l'équipe, lien vers la console pour l'équipe et les modérateurs.
  const b = $("boite");
  b.classList.toggle("nouveau", e.messagesNonLus > 0);
  $("boite-nombre").textContent = e.messagesNonLus ? String(e.messagesNonLus) : "";
  $("lien-console").hidden = !e.role;
  if ((e.banni || e.suspenduJusqua) && !sanctionMontree) {
    sanctionMontree = true;
    message(e.banni ? "Ton compte est banni : tu peux regarder le mur, mais plus peindre ni voter." : `Ton compte est suspendu jusqu'au ${new Date(e.suspenduJusqua!).toLocaleString("fr-BE")}. Regarde tes messages.`, 8000);
  }
}

function afficherEtat(): void {
  const e = dernierEtat;
  if (!e) return;
  const cout = estimation();
  $("encre-niveau").style.width = `${(100 * e.encre) / P.ENCRE_MAX}%`;
  const c = $("encre-cout");
  c.style.left = `${(100 * Math.max(0, e.encre - cout)) / P.ENCRE_MAX}%`;
  c.style.width = `${(100 * Math.min(cout, e.encre)) / P.ENCRE_MAX}%`;
  $("encre-texte").textContent = cout ? `${Math.floor(e.encre)} − ${Math.ceil(cout)}` : `${Math.floor(e.encre)} / ${P.ENCRE_MAX}`;
  $("bombes").textContent = `Bombes : ${e.bombes} · Graffs aujourd'hui : ${e.publiesAujourdhui} / ${P.GRAFFS_MUR_MAX_JOUR}`;
}

let coutBrouillon = 0;
function estimation(): number {
  return coutBrouillon;
}

function majBrouillon(): void {
  // L'encre paie la place occupée sur le mur (les cases), pas le nombre de couches.
  const e = brouillon.empreinte();
  coutBrouillon = e ? coutGraff(e.cellules.length, P) : 0;
  $<HTMLButtonElement>("publier").disabled = brouillon.vide;
  dessinerSurcouche();
  afficherEtat();
}

let minuterieMessage = 0;
function message(texte: string, duree = 4000): void {
  const m = $("message");
  m.textContent = texte;
  m.hidden = false;
  clearTimeout(minuterieMessage);
  minuterieMessage = window.setTimeout(() => (m.hidden = true), duree);
}

function echapper(t: string): string {
  return t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function duree(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} h ${String(min % 60).padStart(2, "0")}` : `${Math.round(h / 24)} jours`;
}

function majCarte(): void {
  const carte = $("carte");
  const g = selection;
  if (!g || mode !== "explorer") {
    carte.hidden = true;
    return;
  }
  const maintenant = serveur.maintenant();
  const auteur = echapper(g.auteurNom || "anonyme");
  const { likes, dislikes } = g;
  const reste = immuniteRestante(g.immunityEnd, maintenant);
  const sien = g.auteurId === serveur.joueurId;
  const sousBache = g.statut === "en_attente";
  $("carte-partage").hidden = sousBache;
  $("carte-signaler").hidden = sien || sousBache;
  for (const id of ["like", "dislike"]) $(id).hidden = sousBache;
  if (sousBache) {
    $("carte-texte").innerHTML = sien
      ? `<strong class="attente">Ton graff, en attente de validation</strong><br>Les modérateurs vont le regarder. En attendant, toi seul le vois : les autres voient une bâche, et l'emplacement t'est réservé. Sa protection de ${duree(P.IMMUNITE_DEPART)} démarrera à la validation.`
      : `<strong class="attente">Bâche : graff en attente de validation</strong><br>Un graff de ${auteur} attend l'avis des modérateurs. L'emplacement est réservé.`;
    carte.hidden = false;
    return;
  }
  $("carte-texte").innerHTML =
    `<strong>Graff de ${auteur}</strong>, publié il y a ${duree(maintenant - g.publieLe)}<br>` +
    (reste > 0 ? `Protégé encore ${duree(reste)}` : "Plus protégé : on peut peindre dessus") +
    `<div class="halo"><div style="width:${100 * remplissageHalo(g.immunityEnd, maintenant, P)}%"></div></div>` +
    `Opacité ${Math.round(100 * opacite(g, maintenant, P))} % · ${likes} like(s), ${dislikes} dislike(s)` +
    (arriveeParLien === g.id && g.auteurId !== serveur.joueurId ? `<p class="soutien">Soutiens ce graff : chaque like prolonge sa protection.</p>` : "");
  const aVote = mesVotes.has(g.id);
  for (const id of ["like", "dislike"]) {
    const b = $<HTMLButtonElement>(id);
    b.disabled = aVote || sien;
    b.title = sien ? "On ne vote pas pour ses propres graffs" : aVote ? "Déjà voté" : "";
  }
  carte.hidden = false;
}

// ---------- Gestes ----------

const doigts = new Map<number, { x: number; y: number }>();
let geste: "aucun" | "peinture" | "camera" | "pochoir" = "aucun";
let debutPeinture = 0;
let appui: { x: number; y: number; t: number; bouge: boolean } | undefined;
let espace = false;

function ecran(e: { clientX: number; clientY: number }): { x: number; y: number } {
  const r = conteneur.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

// Pochoir : un doigt le déplace ou tire la poignée, deux doigts le pincent et le tournent.
let manip:
  | { type: "deplacer"; dx: number; dy: number }
  | { type: "poignee" }
  | { type: "pince"; dist0: number; angle0: number; taille0: number; angleP0: number; cx0: number; cy0: number; px0: number; py0: number }
  | undefined;
const borneTaille = (t: number) => Math.max(40, Math.min(P.TAILLE_MAX_GRAFF, Math.round(t)));
const borneAngle = (a: number) => Math.round((((a % 360) + 540) % 360) - 180);

/** Ce que l'on place en mode « Placer » : le pochoir, ou l'image modèle. */
let cible: "pochoir" | "modele" = "pochoir";
interface Cible {
  obj: { x: number; y: number; taille: number; angle: number };
  /** Distance du centre à la poignée, en fraction de la taille. */
  facteur: number;
  /** Angle du centre vers la poignée quand l'objet n'est pas tourné (degrés, vers le haut à droite). */
  decalage: number;
  borne: (t: number) => number;
}
function cibleActive(): Cible | undefined {
  if (cible === "modele" && modele && imageModele.naturalWidth) {
    const r = imageModele.naturalHeight / imageModele.naturalWidth;
    return { obj: modele, facteur: Math.hypot(1, r) / 2, decalage: (Math.atan(r) * 180) / Math.PI, borne: (t) => Math.max(64, Math.min(4096, Math.round(t))) };
  }
  if (cible === "pochoir" && outil.pochoir) return { obj: outil.pochoir, facteur: DIAGONALE_COIN, decalage: 45, borne: borneTaille };
  return undefined;
}
function coinCible(c: Cible): { x: number; y: number } {
  const a = ((c.obj.angle - c.decalage) * Math.PI) / 180, d = c.obj.taille * c.facteur;
  return { x: c.obj.x + Math.cos(a) * d, y: c.obj.y + Math.sin(a) * d };
}

function commencerManip(): void {
  const cb = cibleActive();
  if (!cb) return;
  const p = cb.obj;
  const pts = [...doigts.values()].map((d) => cam.versMonde(d.x, d.y));
  if (pts.length >= 2) {
    const [a, b] = pts as [{ x: number; y: number }, { x: number; y: number }];
    manip = { type: "pince", dist0: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), angle0: Math.atan2(b.y - a.y, b.x - a.x), taille0: p.taille, angleP0: p.angle, cx0: (a.x + b.x) / 2, cy0: (a.y + b.y) / 2, px0: p.x, py0: p.y };
  } else if (pts.length === 1) {
    const w = pts[0]!;
    const coin = coinCible(cb);
    const c = cam.versEcran(coin.x, coin.y);
    const d = [...doigts.values()][0]!;
    manip = Math.hypot(d.x - c.x, d.y - c.y) <= RAYON_POIGNEE * 1.8 ? { type: "poignee" } : { type: "deplacer", dx: p.x - w.x, dy: p.y - w.y };
  } else manip = undefined;
}

function appliquerManip(): void {
  const cb = cibleActive();
  if (!cb || !manip) return;
  const p = cb.obj;
  const pts = [...doigts.values()].map((d) => cam.versMonde(d.x, d.y));
  if (manip.type === "deplacer" && pts[0]) {
    p.x = Math.round(pts[0].x + manip.dx);
    p.y = Math.round(pts[0].y + manip.dy);
  } else if (manip.type === "poignee" && pts[0]) {
    const vx = pts[0].x - p.x, vy = pts[0].y - p.y;
    p.taille = cb.borne(Math.hypot(vx, vy) / cb.facteur);
    p.angle = borneAngle((Math.atan2(vy, vx) * 180) / Math.PI + cb.decalage);
  } else if (manip.type === "pince" && pts.length >= 2) {
    const [a, b] = pts as [{ x: number; y: number }, { x: number; y: number }];
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    p.taille = cb.borne((manip.taille0 * dist) / manip.dist0);
    p.angle = borneAngle(manip.angleP0 + ((Math.atan2(b.y - a.y, b.x - a.x) - manip.angle0) * 180) / Math.PI);
    p.x = Math.round(manip.px0 + (a.x + b.x) / 2 - manip.cx0);
    p.y = Math.round(manip.py0 + (a.y + b.y) / 2 - manip.cy0);
  }
  if (cible === "modele") placerModele();
  dessinerSurcouche();
}

conteneur.addEventListener("pointerdown", (e) => {
  conteneur.setPointerCapture(e.pointerId);
  const pos = ecran(e);
  doigts.set(e.pointerId, pos);
  if (doigts.size === 2) {
    // Deuxième doigt : on arrête de peindre (on oublie le trait s'il vient de commencer).
    if (geste === "peinture") {
      if (performance.now() - debutPeinture < 250) brouillon.abandonner();
      else brouillon.finir();
    }
    appui = undefined;
    if (mode === "placer" && cibleActive()) {
      geste = "pochoir";
      commencerManip();
    } else geste = "camera";
    return;
  }
  if (doigts.size > 2) return;
  appui = { ...pos, t: performance.now(), bouge: false };
  if (mode === "explorer" || espace || e.button === 1 || e.button === 2) {
    geste = "camera";
  } else if (mode === "placer") {
    geste = "pochoir";
    commencerManip();
  } else if (cam.zoom < 1) {
    geste = "camera";
    message("Zoome davantage pour peindre (au moins 1 pixel d'écran par pixel du mur).");
  } else {
    geste = "peinture";
    debutPeinture = performance.now();
    const w = cam.versMonde(pos.x, pos.y);
    brouillon.commencer(w.x, w.y, e, outil);
  }
});

conteneur.addEventListener("pointermove", (e) => {
  const avant = doigts.get(e.pointerId);
  if (!avant) return;
  const pos = ecran(e);
  if (appui && Math.hypot(pos.x - appui.x, pos.y - appui.y) > 6) appui.bouge = true;
  if (geste === "peinture" && doigts.size === 1) {
    const evts = e.getCoalescedEvents?.() ?? [];
    for (const ev of evts.length ? evts : [e]) {
      const s = ecran(ev), w = cam.versMonde(s.x, s.y);
      brouillon.ajouter(w.x, w.y, ev);
    }
    doigts.set(e.pointerId, pos);
    return;
  }
  if (geste === "camera") {
    if (doigts.size === 1) {
      cam.deplacer(pos.x - avant.x, pos.y - avant.y);
    } else if (doigts.size === 2) {
      const autre = [...doigts.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(avant.x - autre.x, avant.y - autre.y), d1 = Math.hypot(pos.x - autre.x, pos.y - autre.y);
      const c0 = { x: (avant.x + autre.x) / 2, y: (avant.y + autre.y) / 2 }, c1 = { x: (pos.x + autre.x) / 2, y: (pos.y + autre.y) / 2 };
      if (d0 > 0) cam.zoomerVers(d1 / d0, c0.x, c0.y);
      cam.deplacer(c1.x - c0.x, c1.y - c0.y);
    }
    doigts.set(e.pointerId, pos);
    rafraichir();
    return;
  }
  doigts.set(e.pointerId, pos);
  if (geste === "pochoir") appliquerManip();
});

function relacher(e: PointerEvent): void {
  if (!doigts.has(e.pointerId)) return;
  doigts.delete(e.pointerId);
  if (geste === "peinture") {
    if (e.type === "pointerup") {
      const s = ecran(e), w = cam.versMonde(s.x, s.y);
      brouillon.ajouter(w.x, w.y, e);
    }
    brouillon.finir();
    if (brouillon.nbPoints() >= P.POINTS_MAX_GRAFF) message("Ce graff a atteint le maximum de détails : publie-le, ou annule un geste pour continuer.", 6000);
  }
  if (geste === "camera" && mode === "explorer" && appui && !appui.bouge && performance.now() - appui.t < 500 && doigts.size === 0) {
    choisirGraff(ecran(e));
  }
  if (doigts.size === 0) {
    if (geste === "pochoir" && cible === "modele") majModele();
    geste = "aucun";
    manip = undefined;
    appui = undefined;
  } else if (geste === "pochoir") commencerManip();
}
conteneur.addEventListener("pointerup", relacher);
conteneur.addEventListener("pointercancel", relacher);
conteneur.addEventListener("contextmenu", (e) => e.preventDefault());

conteneur.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const s = ecran(e);
    const cb = mode === "placer" ? cibleActive() : undefined;
    if (cb) {
      const p = cb.obj;
      if (e.shiftKey) p.angle = borneAngle(p.angle + Math.sign(e.deltaY) * 5);
      else p.taille = cb.borne(p.taille * (e.deltaY > 0 ? 0.93 : 1.07));
      if (cible === "modele") majModele();
      dessinerSurcouche();
      return;
    }
    cam.zoomerVers(Math.exp(-e.deltaY * 0.0015), s.x, s.y);
    rafraichir();
  },
  { passive: false },
);

document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !(e.target instanceof HTMLInputElement)) {
    espace = true;
    e.preventDefault();
  }
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); brouillon.annuler(); }
  if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); brouillon.retablir(); }
});
document.addEventListener("keyup", (e) => {
  if (e.code === "Space") espace = false;
});

function choisirGraff(pos: { x: number; y: number }): void {
  const w = cam.versMonde(pos.x, pos.y);
  const cle = Math.floor(w.y / P.TAILLE_CELLULE) * 65_536 + Math.floor(w.x / P.TAILLE_CELLULE);
  selection = [...graffs].reverse().find((g) => cellulesDe.get(g.id)?.has(cle));
  scene.selectionner(selection, cam);
  majCarte();
}

// Tant que le doigt reste appuyé, le brouillon pulvérise sur place.
function boucle(): void {
  if (brouillon.dessine) {
    brouillon.image((sx, sy) => cam.versMonde(sx, sy), ecran);
    dessinerSurcouche();
  }
  requestAnimationFrame(boucle);
}

// ---------- Barres et outils ----------

function choisirMode(m: Mode): void {
  mode = m;
  $("modes").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.classList.toggle("actif", b.dataset.mode === m));
  if (m !== "explorer") {
    selection = undefined;
    scene.selectionner(undefined, cam);
    if (cam.zoom < 1) {
      const c = cam.versMonde(cam.largeurEcran / 2, cam.hauteurEcran / 2);
      cam.centrerSur(c.x, c.y, 1);
      rafraichir();
    }
  } else $("outils").hidden = true;
  conteneur.style.cursor = m === "peindre" ? "crosshair" : m === "placer" ? "move" : "grab";
  majBoutonPlacer();
  placerModele();
  majCarte();
  dessinerSurcouche();
}
$("modes").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => choisirMode(b.dataset.mode as Mode)));
$("bouton-outils").addEventListener("click", () => {
  if (mode === "explorer") choisirMode("peindre");
  $("outils").hidden = !$("outils").hidden;
});

const choixJoueur = $<HTMLSelectElement>("joueur");
if (local) {
  for (const j of JOUEURS_DE_TEST) choixJoueur.add(new Option(`${j.nom}${j.role === "admin" ? " (admin)" : j.role ? " (modérateur)" : " (sous bâche)"}`, j.id));
  choixJoueur.value = local.joueurId;
} else {
  // En ligne : pas de changement de joueur ni d'horloge, on affiche le pseudo.
  choixJoueur.add(new Option((serveur as ServeurDistant).nom, serveur.joueurId));
  choixJoueur.disabled = true;
  $("outils-essai").hidden = true;
}
choixJoueur.addEventListener("change", () => {
  local?.choisirJoueur(choixJoueur.value);
  void majEtat();
  majMur();
});

// Buse
const curseurBuse = $<HTMLInputElement>("buse");
curseurBuse.min = String(P.BUSE_MIN);
curseurBuse.max = String(P.BUSE_MAX);
function regleBuse(v: number): void {
  outil.buse = v;
  curseurBuse.value = String(v);
  $("valeur-buse").textContent = `${v} px`;
}
curseurBuse.addEventListener("input", () => regleBuse(Number(curseurBuse.value)));
$("prereglages").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => regleBuse(Number(b.dataset.buse))));
regleBuse(outil.buse);

// Couleurs
const palette = $("palette");
const couleurLibre = $<HTMLInputElement>("couleur-libre");
function choisirCouleur(c: string, bouton?: HTMLElement): void {
  outil.couleur = c;
  palette.querySelectorAll("button").forEach((b) => b.classList.toggle("actif", b === bouton));
}
for (const c of PALETTE) {
  const b = document.createElement("button");
  b.style.background = c;
  b.title = c;
  if (c === outil.couleur) b.classList.add("actif");
  b.addEventListener("click", () => choisirCouleur(c, b));
  palette.append(b);
}
couleurLibre.value = outil.couleur;
couleurLibre.addEventListener("input", () => choisirCouleur(couleurLibre.value));

// Pochoirs
const listePochoirs = $("pochoirs");
function icone(id: string | undefined): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 56;
  const ctx = c.getContext("2d")!;
  const def = id ? trouverPochoir(id) : undefined;
  if (def) {
    ctx.scale(0.56, 0.56);
    ctx.fillStyle = "#eee";
    ctx.fill(new Path2D(def.chemin(id === "alphabet" ? "A" : undefined)), def.regle);
  } else {
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(28, 28, 18, 0, Math.PI * 2);
    ctx.moveTo(15, 41);
    ctx.lineTo(41, 15);
    ctx.stroke();
  }
  return c;
}
function boutonPochoir(id: string | undefined, nom: string): void {
  const b = document.createElement("button");
  b.append(icone(id), nom);
  if (!id) b.classList.add("actif");
  b.addEventListener("click", () => {
    listePochoirs.querySelectorAll("button").forEach((x) => x.classList.toggle("actif", x === b));
    $("choix-lettre").hidden = id !== "alphabet";
    if (!id) {
      outil.pochoir = undefined;
      majBoutonPlacer();
      if (mode === "placer" && cible === "pochoir") choisirMode("peindre");
    } else {
      cible = "pochoir";
      const c = cam.versMonde(cam.largeurEcran / 2, cam.hauteurEcran / 2);
      outil.pochoir = {
        id,
        lettre: id === "alphabet" ? outil.lettre : undefined,
        x: Math.round(outil.pochoir?.x ?? c.x),
        y: Math.round(outil.pochoir?.y ?? c.y),
        taille: outil.pochoir?.taille ?? 320,
        angle: outil.pochoir?.angle ?? 0,
      };
      majBoutonPlacer();
      choisirMode("placer");
    }
    dessinerSurcouche();
  });
  listePochoirs.append(b);
}
boutonPochoir(undefined, "Aucun");
for (const p of POCHOIRS) boutonPochoir(p.id, p.nom);
const choixLettre = $<HTMLSelectElement>("lettre");
for (const l of LETTRES_ALPHABET) choixLettre.add(new Option(l, l));
choixLettre.addEventListener("change", () => {
  outil.lettre = choixLettre.value;
  if (outil.pochoir?.id === "alphabet") outil.pochoir.lettre = outil.lettre;
  dessinerSurcouche();
});

// Brouillon
$("annuler").addEventListener("click", () => brouillon.annuler());
$("retablir").addEventListener("click", () => brouillon.retablir());
$("effacer").addEventListener("click", () => {
  if (!brouillon.vide && confirm("Effacer tout le brouillon ?")) brouillon.vider();
});

$("publier").addEventListener("click", async () => {
  const d = brouillon.donnees();
  const e = brouillon.empreinte();
  if (!d || !e) return;
  const bouton = $<HTMLButtonElement>("publier");
  bouton.disabled = true;
  const r = await serveur.publier({ ...d, cellules: e.cellules }).catch(() => ({ ok: false as const, motif: "Pas de connexion au serveur : ton brouillon est gardé, réessaie." }));
  bouton.disabled = brouillon.vide;
  void majEtat();
  if (r.ok) {
    brouillon.vider();
    choisirMode("explorer");
    majMur();
    selection = r.graff;
    scene.selectionner(selection, cam);
    majCarte();
    let texte =
      r.graff.statut === "en_attente"
        ? "Publié sous bâche : les modérateurs vont le valider. En attendant, toi seul le vois ; les autres voient une bâche et l'emplacement t'est réservé."
        : `Publié ! Ton graff est protégé ${duree(P.IMMUNITE_DEPART)}. Chaque like prolonge sa protection.`;
    if (modele?.visible) {
      modele.visible = false;
      majModele();
      texte += " Ton image modèle n'a pas été publiée : elle est cachée (Outils pour la remontrer).";
    }
    message(texte, 6000);
  } else message(r.motif, 7000);
});

// Votes
async function voter(sens: "like" | "dislike"): Promise<void> {
  if (!selection) return;
  const r = await serveur.voter(selection.id, sens).catch(() => ({ ok: false as const, motif: "Pas de connexion au serveur." }));
  if (r.ok) mesVotes.add(selection.id);
  void majEtat();
  if (!r.ok) message(r.motif);
  majMur();
}
$("like").addEventListener("click", () => voter("like"));
$("dislike").addEventListener("click", () => voter("dislike"));
$("fermer-carte").addEventListener("click", () => {
  selection = undefined;
  scene.selectionner(undefined, cam);
  majCarte();
});

// Horloge de test
document.querySelectorAll<HTMLButtonElement>("[data-avance]").forEach((b) =>
  b.addEventListener("click", () => {
    horloge.avancer(Number(b.dataset.avance));
    void majEtat();
    majMur();
  }),
);
$("heure-reelle").addEventListener("click", () => {
  horloge.remettre();
  majMur();
  void majEtat();
});
$("vider-mur").addEventListener("click", async () => {
  if (!confirm("Effacer tous les graffs et remettre les joueurs à zéro ?")) return;
  await local?.toutEffacer();
  void majEtat();
  selection = undefined;
  majMur();
});

// Fond gratuit : une couleur unie qui remplit le rectangle autour du dessin.
function majFond(): void {
  const a = $("fond-apercu");
  a.style.background = brouillon.fond ?? "";
  a.title = brouillon.fond ? `Fond ${brouillon.fond}` : "Pas de fond";
  $("fond-aucun").toggleAttribute("disabled", !brouillon.fond);
}
$("fond-couleur").addEventListener("click", () => {
  brouillon.definirFond(outil.couleur);
  majFond();
  if (brouillon.vide) message("Fond choisi : il apparaîtra dès ton premier trait, et grandira avec ton dessin.");
});
$<HTMLInputElement>("fond-libre").addEventListener("input", (e) => {
  brouillon.definirFond((e.target as HTMLInputElement).value);
  majFond();
});
$("fond-aucun").addEventListener("click", () => {
  brouillon.definirFond(undefined);
  majFond();
});

// ---------- Signaler, messages, contester ----------

let signalement: { type: "graff"; id: string } | { type: "joueur"; id: string; nom: string } | undefined;
function ouvrirSignalement(s: NonNullable<typeof signalement>): void {
  signalement = s;
  const motifs: Record<string, string> = s.type === "graff" ? MOTIFS_GRAFF : MOTIFS_JOUEUR;
  $("signaler-titre").textContent = s.type === "graff" ? "Signaler ce graff" : `Signaler ${s.nom}`;
  $("signaler-aide").textContent =
    s.type === "graff"
      ? "Pour un contenu interdit seulement. Pour dire que tu n'aimes pas, utilise Dislike. Au-delà d'un seuil de signalements, le graff est masqué et l'équipe vérifie."
      : "Pour un comportement contraire aux règles. Ton signalement part à l'équipe, qui décide : rien n'est automatique.";
  $("signaler-motifs").innerHTML = Object.entries(motifs)
    .map(([k, v], i) => `<label><input type="radio" name="motif" value="${k}" ${i === 0 ? "checked" : ""}> ${v}</label>`)
    .join("");
  $("signaler-erreur").textContent = "";
  $<HTMLDialogElement>("dlg-signaler").showModal();
}
$("signaler").addEventListener("click", () => selection && ouvrirSignalement({ type: "graff", id: selection.id }));
$("signaler-auteur").addEventListener("click", () => selection && ouvrirSignalement({ type: "joueur", id: selection.auteurId, nom: selection.auteurNom }));
$("signaler-annuler").addEventListener("click", () => $<HTMLDialogElement>("dlg-signaler").close());
$<HTMLFormElement>("form-signaler").addEventListener("submit", async (e) => {
  e.preventDefault();
  const s = signalement;
  const motif = $<HTMLFormElement>("form-signaler").querySelector<HTMLInputElement>("input[name=motif]:checked")?.value;
  if (!s || !motif) return;
  const r = await (s.type === "graff" ? serveur.signaler(s.id, motif as MotifGraff) : serveur.signalerJoueur(s.id, motif as MotifJoueur)).catch(() => ({ ok: false as const, motif: "Pas de connexion au serveur." }));
  if (!r.ok) {
    $("signaler-erreur").textContent = r.motif;
    return;
  }
  $<HTMLDialogElement>("dlg-signaler").close();
  message("masque" in r && r.masque ? "Merci. Ce graff est masqué en attendant la vérification de l'équipe." : "Merci, ton signalement est enregistré.");
  majMur();
});

const raison = $<HTMLSelectElement>("contester-raison");
for (const [k, v] of Object.entries(RAISONS_CONTESTATION)) raison.add(new Option(v, k));
let graffConteste: string | undefined;
async function ouvrirMessages(): Promise<void> {
  const liste = await serveur.messages().catch(() => []);
  $("form-contester").hidden = true;
  $("liste-messages").innerHTML = liste.length
    ? liste
        .map(
          (m) =>
            `<article class="${m.lu ? "" : "non-lu"}"><time>${new Date(m.le).toLocaleString("fr-BE")}</time><h3>${echapper(m.titre)}</h3><p>${echapper(m.texte)}</p>` +
            (m.contestable ? `<button data-contester="${m.graffId}">Contester</button>` : "") +
            "</article>",
        )
        .join("")
    : "<p>Aucun message pour l'instant.</p>";
  $("liste-messages").querySelectorAll<HTMLButtonElement>("[data-contester]").forEach((b) =>
    b.addEventListener("click", () => {
      graffConteste = b.dataset.contester;
      $("contester-erreur").textContent = "";
      $<HTMLTextAreaElement>("contester-message").value = "";
      $("form-contester").hidden = false;
    }),
  );
  $<HTMLDialogElement>("dlg-messages").showModal();
  if (liste.some((m) => !m.lu)) {
    await serveur.marquerLus().catch(() => undefined);
    void majEtat();
  }
}
$("boite").addEventListener("click", () => void ouvrirMessages());
$("fermer-messages").addEventListener("click", () => $<HTMLDialogElement>("dlg-messages").close());
$("contester-annuler").addEventListener("click", () => ($("form-contester").hidden = true));
$<HTMLFormElement>("form-contester").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!graffConteste) return;
  const r = await serveur.contester(graffConteste, raison.value as RaisonContestation, $<HTMLTextAreaElement>("contester-message").value).catch(() => ({ ok: false as const, motif: "Pas de connexion au serveur." }));
  if (!r.ok) {
    $("contester-erreur").textContent = r.motif;
    return;
  }
  message("Contestation envoyée : l'équipe va regarder ton graff.");
  await ouvrirMessages();
});

// ---------- Image modèle (calque d'aide, jamais publié) ----------

// Le modèle n'est montré qu'en mode dessin, n'est jamais envoyé au serveur, et se cache après chaque publication.
type Modele = { image: Blob; x: number; y: number; taille: number; angle: number; opacite: number; visible: boolean };
let modele: Modele | undefined;
const imageModele = document.createElement("img");
imageModele.className = "modele";
imageModele.alt = "";
imageModele.style.display = "none";
conteneur.insertBefore(imageModele, brouillon.affichage);

function placerModele(): void {
  if (!modele || !modele.visible || !imageModele.naturalWidth || mode === "explorer") {
    imageModele.style.display = "none";
    return;
  }
  const s = cam.versEcran(modele.x, modele.y);
  const h = (modele.taille * imageModele.naturalHeight) / imageModele.naturalWidth;
  imageModele.style.display = "block";
  imageModele.style.width = `${modele.taille}px`;
  imageModele.style.opacity = String(modele.opacite);
  imageModele.style.transform = `translate(${s.x}px, ${s.y}px) scale(${cam.zoom}) rotate(${modele.angle}deg) translate(${-modele.taille / 2}px, ${-h / 2}px)`;
}

/** Cadre du modèle pour la surcouche (pointillés et mention « visible par toi seul »). */
function cadreModele() {
  if (!modele || !modele.visible || !imageModele.naturalWidth || mode === "explorer") return undefined;
  const cb = cible === "modele" && mode === "placer" ? cibleActive() : undefined;
  return {
    x: modele.x,
    y: modele.y,
    largeur: modele.taille,
    hauteur: (modele.taille * imageModele.naturalHeight) / imageModele.naturalWidth,
    angle: modele.angle,
    poignee: cb ? coinCible(cb) : undefined,
  };
}

function majBoutonPlacer(): void {
  const b = $("mode-placer");
  b.hidden = !outil.pochoir && !modele;
  b.textContent = cible === "modele" ? "Placer le modèle" : "Placer le pochoir";
  // Bouton rapide, à côté des modes : masquer ou remontrer le modèle pour voir le rendu sans lui.
  const v = $("modele-bascule");
  v.hidden = !modele || mode === "explorer";
  v.textContent = modele?.visible ? "Masquer le modèle" : "Montrer le modèle";
  v.classList.toggle("actif", Boolean(modele?.visible));
}

function majModele(sauver = true): void {
  $("modele-reglages").hidden = !modele;
  if (modele) {
    $<HTMLInputElement>("modele-opacite").value = String(modele.opacite);
    $<HTMLInputElement>("modele-taille").value = String(modele.taille);
    $("modele-voir").textContent = modele.visible ? "Cacher" : "Montrer";
  }
  majBoutonPlacer();
  placerModele();
  if (sauver) void (modele ? stockage.ecrire("divers", "modele", modele) : stockage.effacer("divers", "modele"));
}

function chargerImageModele(): void {
  if (!modele) return;
  URL.revokeObjectURL(imageModele.src);
  imageModele.src = URL.createObjectURL(modele.image);
  imageModele.onload = () => {
    placerModele();
    dessinerSurcouche();
  };
}

$<HTMLInputElement>("modele-fichier").addEventListener("change", (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  const c = cam.versMonde(cam.largeurEcran / 2, cam.hauteurEcran / 2);
  // Le modèle arrive à 60 % de la largeur visible, pour qu'on voie tout de suite son cadre et sa poignée.
  const taille = Math.round(Math.min(P.TAILLE_MAX_GRAFF, (0.6 * Math.min(cam.largeurEcran, cam.hauteurEcran)) / cam.zoom));
  modele = { image: f, x: Math.round(c.x), y: Math.round(c.y), taille, angle: 0, opacite: 0.4, visible: true };
  chargerImageModele();
  majModele();
  cible = "modele";
  choisirMode("placer");
});
$<HTMLInputElement>("modele-opacite").addEventListener("input", (e) => {
  if (modele) (modele.opacite = Number((e.target as HTMLInputElement).value)), majModele();
});
$<HTMLInputElement>("modele-taille").addEventListener("input", (e) => {
  if (modele) (modele.taille = Number((e.target as HTMLInputElement).value)), majModele();
});
$("modele-ici").addEventListener("click", () => {
  if (!modele) return;
  const c = cam.versMonde(cam.largeurEcran / 2, cam.hauteurEcran / 2);
  modele.x = Math.round(c.x);
  modele.y = Math.round(c.y);
  modele.visible = true;
  majModele();
});
$("modele-placer").addEventListener("click", () => {
  if (!modele) return;
  modele.visible = true;
  cible = "modele";
  majModele();
  choisirMode("placer");
});
function basculerModele(): void {
  if (!modele) return;
  modele.visible = !modele.visible;
  if (!modele.visible && mode === "placer" && cible === "modele") choisirMode("peindre");
  majModele();
  dessinerSurcouche();
}
$("modele-voir").addEventListener("click", basculerModele);
$("modele-bascule").addEventListener("click", basculerModele);
$("modele-retirer").addEventListener("click", () => {
  modele = undefined;
  $<HTMLInputElement>("modele-fichier").value = "";
  majModele();
  if (cible === "modele") {
    cible = "pochoir";
    if (mode === "placer") choisirMode("peindre");
  }
  majBoutonPlacer();
  dessinerSurcouche();
});
modele = await stockage.lire<Modele>("divers", "modele");
if (modele) {
  modele.angle ??= 0;
  chargerImageModele();
}
majModele(false);

// ---------- Navigation ----------

function zoomerCentre(f: number): void {
  cam.zoomerVers(f, cam.largeurEcran / 2, cam.hauteurEcran / 2);
  rafraichir();
}
$("zoom-plus").addEventListener("click", () => zoomerCentre(1.6));
$("zoom-moins").addEventListener("click", () => zoomerCentre(1 / 1.6));
let indexMesGraffs = 0;
function allerAuGraff(g: GraffPublie): void {
  const b = boiteDesCellules(g.cellules, P.TAILLE_CELLULE);
  const zoom = Math.min(2, 0.7 * Math.min(cam.largeurEcran / b.largeur, cam.hauteurEcran / b.hauteur));
  cam.centrerSur(b.x + b.largeur / 2, b.y + b.hauteur / 2, zoom);
  if (mode !== "explorer") choisirMode("explorer");
  selection = g;
  scene.selectionner(g, cam);
  majCarte();
  rafraichir();
}
$("mes-graffs").addEventListener("click", () => {
  const miens = graffs.filter((g) => g.auteurId === serveur.joueurId).sort((a, b) => b.publieLe - a.publieLe);
  if (!miens.length) {
    message("Tu n'as pas encore de graff sur le mur.");
    return;
  }
  allerAuGraff(miens[indexMesGraffs++ % miens.length]!);
});

// ---------- Images et partage ----------

let arriveeParLien: string | undefined;
const surface = (id: IdSurface) => scene.surfaces.get(id) as unknown as Surface;

function imageDe(g: GraffAPoser, boite: Region, format: Format, legende: string): Promise<Blob> {
  return imageDuGraff(g, boite, { mur, surface, tailleCellule: P.TAILLE_CELLULE, format, legende });
}

async function partagerGraff(g: GraffPublie): Promise<void> {
  const lien = `${location.origin}/g/${g.id}`;
  const image = await imageDe(g, boiteDesCellules(g.cellules, P.TAILLE_CELLULE), "carre", `Graff de ${g.auteurNom}`);
  const fait = await partager({ titre: "GraffWall", texte: `Graff de ${g.auteurNom} sur GraffWall : un like prolonge sa vie sur le mur !`, lien, image, nomImage: `graffwall-${g.id.slice(0, 8)}.png` });
  if (fait === "copie") message("Lien du graff copié : colle-le où tu veux.");
}

async function telechargerGraff(g: GraffPublie, format: Format): Promise<void> {
  telecharger(await imageDe(g, boiteDesCellules(g.cellules, P.TAILLE_CELLULE), format, `Graff de ${g.auteurNom}`), `graffwall-${g.id.slice(0, 8)}-${format}.png`);
}

$("partager").addEventListener("click", () => selection && void partagerGraff(selection));
$("image-carre").addEventListener("click", () => selection && void telechargerGraff(selection, "carre"));
$("image-story").addEventListener("click", () => selection && void telechargerGraff(selection, "story"));
$("exporter-brouillon").addEventListener("click", async () => {
  const d = brouillon.donnees();
  const c = brouillon.cadres();
  if (!d || !c) {
    message("Le brouillon est vide.");
    return;
  }
  const r = c.actuel;
  const m = 48; // le spray déborde du tracé
  const cellules = d.fond ? brouillon.empreinte()?.cellules : undefined; // pour dessiner le fond
  telecharger(await imageDe({ ...d, ...(cellules ? { cellules } : {}) }, { x: r.x - m, y: r.y - m, largeur: r.l + 2 * m, hauteur: r.h + 2 * m }, "carre", "Brouillon en cours"), "graffwall-brouillon.png");
});

// ---------- C'est parti ----------
void majEtat();

await brouillon.charger();
majFond();
brouillon.positionner(cam);
majMur();
majBrouillon();
rafraichir();
// Vue de loin : aperçus des zones calculés par le robot de rendu (en ligne seulement), relus toutes les 10 min.
if (serveur instanceof ServeurDistant) {
  const distant = serveur;
  const chargerApercus = async () => scene.definirApercus(await distant.apercus(), (z, v) => `/api/apercus/zones/${z}?v=${v}`, cam);
  void chargerApercus();
  setInterval(() => void chargerApercus(), 10 * 60_000);
}
if (lienGraff) {
  const g = graffs.find((x) => x.id === lienGraff);
  if (g) {
    arriveeParLien = g.id;
    allerAuGraff(g);
  } else message("Ce graff n'est plus sur le mur : il s'est effacé. Il reste plein d'autres graffs à découvrir !", 7000);
}
requestAnimationFrame(boucle);

// Accès pour les tests automatiques.
(window as unknown as { graffwall: unknown }).graffwall = {
  cam,
  serveur,
  brouillon,
  enAttente: () => scene.enAttente(),
  choisirMode,
  rafraichir,
  majMur,
  modele: () => modele,
};
