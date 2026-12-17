// Ce que le serveur publie et ce qui circule entre la page et le serveur.

import type { Graff, PochoirPose, Point, Trace } from "./graff.js";

/**
 * en_attente : sous bâche, en attente des modérateurs ; actif : sur le mur ;
 * refuse, masque : retiré (contestable) ; efface : usé ; supprime : supprimé par l'admin.
 */
export type StatutGraff = "en_attente" | "actif" | "refuse" | "masque" | "efface" | "supprime";

/** Un graff publié, sans ses tracés (ce que le serveur garde en mémoire). */
export interface FicheGraff {
  id: string;
  wallId: string;
  auteurId: string;
  /** Pseudo de l'auteur au moment de la publication. */
  auteurNom: string;
  /** Position de l'origine des tracés, en pixels du mur. */
  origine: { x: number; y: number };
  graine: number;
  /** Cases peintes (clé cy × 65 536 + cx), triées. */
  cellules: number[];
  publieLe: number;
  afficheLe: number;
  immunityEnd: number;
  dernierLike: number | null;
  usureAvancee: number;
  statut: StatutGraff;
  likes: number;
  dislikes: number;
  /** Couleur de fond gratuite, si l'artiste en a choisi une. */
  fond?: string;
}

/**
 * Un graff publié, avec ses tracés : de quoi le dessiner. Pour un graff sous
 * bâche, seul son auteur reçoit les tracés : les autres reçoivent une liste vide.
 */
export interface GraffPublie extends FicheGraff {
  traces: Trace[];
}

/** Changement de l'état d'un graff après un vote. */
export type MajGraff = Pick<FicheGraff, "id" | "immunityEnd" | "dernierLike" | "usureAvancee" | "likes" | "dislikes">;

/** Ce que la page envoie pour publier : les tracés et les cases qu'elle croit peindre. */
export interface DemandePublication extends Graff {
  origine: { x: number; y: number };
  cellules: number[];
}

/** Messages en direct, du serveur vers les pages (WebSocket). */
export type MessageDirect =
  | { type: "graff_publie"; graff: GraffPublie }
  | { type: "graff_maj"; maj: MajGraff }
  | { type: "graff_retire"; id: string; motif: "efface" | "masque" | "refuse" | "supprime" };

// ---------- Tracés en binaire compact ----------
// Par point : x et y (entiers 16 bits signés, relatifs à l'origine), t (32 bits),
// pression (8 bits) : 9 octets, puis base64. Un graff de 20 000 points pèse
// environ 240 ko en texte au lieu d'environ 600 ko en JSON.

export interface TraceCompacte {
  couleur: string;
  buse: number;
  pochoir?: PochoirPose;
  /** Points en binaire, encodés en base64. */
  points: string;
}

const OCTETS_PAR_POINT = 9;

function versBase64(octets: Uint8Array): string {
  let s = "";
  for (let i = 0; i < octets.length; i += 0x8000) s += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(s);
}

function depuisBase64(texte: string): Uint8Array {
  const s = atob(texte);
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}

export function compacterTraces(traces: readonly Trace[]): TraceCompacte[] {
  return traces.map((t) => {
    const v = new DataView(new ArrayBuffer(t.points.length * OCTETS_PAR_POINT));
    t.points.forEach((p, i) => {
      const o = i * OCTETS_PAR_POINT;
      v.setInt16(o, p.x);
      v.setInt16(o + 2, p.y);
      v.setUint32(o + 4, p.t);
      v.setUint8(o + 8, p.p);
    });
    const c: TraceCompacte = { couleur: t.couleur, buse: t.buse, points: versBase64(new Uint8Array(v.buffer)) };
    if (t.pochoir) c.pochoir = t.pochoir;
    return c;
  });
}

/** Lit des tracés compacts. Lève une erreur si les données sont mal formées. */
export function deplierTraces(compactes: unknown): Trace[] {
  if (!Array.isArray(compactes)) throw new Error("tracés absents");
  return compactes.map((c: TraceCompacte) => {
    if (typeof c?.couleur !== "string" || !/^#[0-9a-f]{6}$/i.test(c.couleur)) throw new Error("couleur invalide");
    if (typeof c.buse !== "number" || typeof c.points !== "string") throw new Error("tracé invalide");
    const octets = depuisBase64(c.points);
    if (octets.length % OCTETS_PAR_POINT) throw new Error("points invalides");
    const v = new DataView(octets.buffer);
    const points: Point[] = [];
    for (let o = 0; o < octets.length; o += OCTETS_PAR_POINT) {
      points.push({ x: v.getInt16(o), y: v.getInt16(o + 2), t: v.getUint32(o + 4), p: v.getUint8(o + 8) });
    }
    const t: Trace = { couleur: c.couleur, buse: c.buse, points };
    if (c.pochoir) {
      const p = c.pochoir;
      if (typeof p.id !== "string" || ![p.x, p.y, p.taille, p.angle].every(Number.isFinite)) throw new Error("pochoir invalide");
      t.pochoir = { id: p.id, x: p.x, y: p.y, taille: p.taille, angle: p.angle, ...(typeof p.lettre === "string" ? { lettre: p.lettre } : {}) };
    }
    return t;
  });
}
