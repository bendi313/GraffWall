// « Serveur local » de l'étape 3 : il garde les graffs et les joueurs dans le
// navigateur et applique les règles comme le fera le vrai serveur (étape 4),
// qui le remplacera avec la même interface. Il ne fait pas confiance à la
// page : il recalcule lui-même cases, encre et bombes.

import {
  appliquerDislike,
  appliquerLike,
  attributionDuJour,
  calculerEmpreinte,
  controlerPublication,
  coutEncre,
  debiterEncre,
  encreActuelle,
  estEfface,
  estImmunise,
  immuniteDeDepart,
  jourLocal,
  likesRecus,
  mouvementPublication,
  peutVoter,
  poidsLike,
  soldeBombes,
  type EtatEncre,
  type MouvementBombe,
} from "@graff-wall/rules";
import { assemblerParametres, MUR_PRINCIPAL, type ConfigMur, type Graff, type Parametres } from "@graff-wall/shared";
import { stockage } from "./stockage.js";

// ---------- Horloge, que l'on peut avancer pour tester l'usure ----------

let decalage = Number(localStorage.getItem("graffwall-decalage-horloge") ?? 0);
export const horloge = {
  maintenant: () => Date.now() + decalage,
  decalage: () => decalage,
  avancer(ms: number) {
    decalage += ms;
    localStorage.setItem("graffwall-decalage-horloge", String(decalage));
  },
  remettre() {
    decalage = 0;
    localStorage.removeItem("graffwall-decalage-horloge");
  },
};

// ---------- Données ----------

export interface Vote {
  votant: string;
  sens: "like" | "dislike";
  poids: number;
  creeLe: number;
}

export interface GraffPublie {
  id: string;
  wallId: string;
  auteurId: string;
  /** Position de l'origine des tracés, en pixels du mur. */
  origine: { x: number; y: number };
  graine: number;
  traces: Graff["traces"];
  /** Cases peintes (clé cy × 65 536 + cx), triées. */
  cellules: number[];
  publieLe: number;
  afficheLe: number;
  immunityEnd: number;
  dernierLike: number | null;
  usureAvancee: number;
  statut: "actif" | "efface";
  votes: Vote[];
}

export interface Joueur {
  id: string;
  nom: string;
  encre: EtatEncre;
  bombes: MouvementBombe[];
  /** Likes pondérés reçus en attente d'une bombe. */
  compteurLikes: number;
  votesParJour: Record<string, number>;
}

export interface Etat {
  joueur: Joueur;
  encre: number;
  bombes: number;
  publiesAujourdhui: number;
}

export type ResultatPublication = { ok: true; graff: GraffPublie } | { ok: false; motif: string };

const JOUEURS_DE_TEST = [
  { id: "joueur-1", nom: "Toi" },
  { id: "joueur-2", nom: "Ton voisin" },
];

export class ServeurLocal {
  readonly P: Parametres = assemblerParametres();
  private graffs: GraffPublie[] = [];
  private joueurs = new Map<string, Joueur>();

  constructor(readonly mur: ConfigMur) {}

  get limites() {
    return { largeur: this.mur.largeur / this.P.TAILLE_CELLULE, hauteur: this.mur.hauteur / this.P.TAILLE_CELLULE };
  }

  async charger(): Promise<void> {
    this.graffs = (await stockage.tout<GraffPublie>("graffs")).sort((a, b) => a.publieLe - b.publieLe);
    for (const j of await stockage.tout<Joueur>("joueurs")) this.joueurs.set(j.id, j);
    for (const t of JOUEURS_DE_TEST) {
      if (!this.joueurs.has(t.id)) {
        const j: Joueur = { ...t, encre: { encre: this.P.ENCRE_MAX, majLe: Date.now() }, bombes: [], compteurLikes: 0, votesParJour: {} };
        this.joueurs.set(j.id, j);
        await stockage.ecrire("joueurs", j.id, j);
      }
    }
  }

  joueursDeTest(): { id: string; nom: string }[] {
    return JOUEURS_DE_TEST;
  }

  /** Graffs encore visibles à l'instant donné, du plus ancien au plus récent. */
  graffsActifs(maintenant = horloge.maintenant()): GraffPublie[] {
    return this.graffs.filter((g) => g.statut === "actif" && !estEfface(g, maintenant, this.P));
  }

  /** Cases verrouillées : celles des graffs encore immunisés. */
  /** Cases protégées pour ce joueur : ses propres graffs ne le bloquent pas (fresques, raccords). */
  cellulesVerrouillees(maintenant = horloge.maintenant(), pourJoueur?: string): Set<number> {
    const res = new Set<number>();
    for (const g of this.graffsActifs(maintenant)) {
      if (g.auteurId !== pourJoueur && estImmunise(g.immunityEnd, maintenant)) for (const c of g.cellules) res.add(c);
    }
    return res;
  }

  /** Équivalent de GET /api/me : encre, bombes (avec l'attribution du jour). */
  async etat(joueurId: string): Promise<Etat> {
    const j = this.joueurs.get(joueurId)!;
    const maintenant = horloge.maintenant();
    const attribution = attributionDuJour(j.bombes, maintenant, this.P);
    if (attribution) {
      j.bombes.push(attribution);
      await stockage.ecrire("joueurs", j.id, j);
    }
    const jour = jourLocal(maintenant, this.P);
    return {
      joueur: j,
      encre: encreActuelle(j.encre, maintenant, this.P),
      bombes: soldeBombes(j.bombes),
      publiesAujourdhui: j.bombes.filter((m) => m.raison === "publication" && jourLocal(m.creeLe, this.P) === jour).length,
    };
  }

  /**
   * Équivalent de POST /api/zones/{id}/graffs. `cellulesAttendues` : les cases
   * que la page croit peindre (empreinte moins les cases protégées qu'elle
   * connaît). Si la protection a changé entre-temps, la publication est
   * refusée et le brouillon reste chez l'auteur.
   */
  async publier(auteurId: string, brouillon: Graff & { origine: { x: number; y: number } }, cellulesAttendues: number[]): Promise<ResultatPublication> {
    const P = this.P;
    const maintenant = horloge.maintenant();
    const j = this.joueurs.get(auteurId);
    if (!j) return { ok: false, motif: "Joueur inconnu." };

    const nbPoints = brouillon.traces.reduce((s, t) => s + t.points.length, 0);
    if (nbPoints > P.POINTS_MAX_GRAFF) return { ok: false, motif: "Trop de points dans ce graff." };
    if (brouillon.traces.some((t) => t.buse < P.BUSE_MIN || t.buse > P.BUSE_MAX)) return { ok: false, motif: "Buse hors limites." };

    let empreinte;
    try {
      empreinte = calculerEmpreinte(brouillon, brouillon.origine, this.limites, P);
    } catch {
      return { ok: false, motif: `Graff trop grand : ${P.TAILLE_MAX_GRAFF} px de côté au maximum.` };
    }
    const verrou = this.cellulesVerrouillees(maintenant, auteurId);
    const cellules = empreinte.cellules.filter((c) => !verrou.has(c));
    if (cellules.length === 0) return { ok: false, motif: "Rien à publier : aucune peinture sur une partie libre du mur." };
    if (cellules.length !== cellulesAttendues.length || cellules.some((c, i) => c !== cellulesAttendues[i])) {
      return { ok: false, motif: "Une partie de la zone vient d'être protégée par un autre graff. Ton brouillon est gardé : vérifie les zones hachurées et republie." };
    }

    await this.etat(auteurId); // bombe(s) gratuite(s) du jour
    const controle = controlerPublication(j.bombes, maintenant, P);
    if (!controle.ok) {
      return {
        ok: false,
        motif: controle.motif === "plafond_du_jour" ? `Déjà ${P.GRAFFS_MUR_MAX_JOUR} graffs aujourd'hui sur ce mur : reviens demain.` : "Plus de bombe : la prochaine arrive à minuit.",
      };
    }
    const cout = coutEncre(empreinte.surfacePx2, P);
    const debit = debiterEncre(j.encre, cout, maintenant, P);
    if (!debit.ok) return { ok: false, motif: `Pas assez d'encre : ce graff coûte ${Math.ceil(cout)}, il t'en reste ${Math.floor(debit.disponible)}.` };

    const graff: GraffPublie = {
      id: crypto.randomUUID(),
      wallId: MUR_PRINCIPAL,
      auteurId,
      origine: brouillon.origine,
      graine: brouillon.graine,
      traces: brouillon.traces,
      cellules,
      publieLe: maintenant,
      afficheLe: maintenant,
      immunityEnd: immuniteDeDepart(maintenant, P),
      dernierLike: null,
      usureAvancee: 0,
      statut: "actif",
      votes: [],
    };
    j.encre = debit.etat;
    j.bombes.push(mouvementPublication(graff.id, maintenant));
    this.graffs.push(graff);
    await stockage.ecrire("graffs", graff.id, graff);
    await stockage.ecrire("joueurs", j.id, j);
    return { ok: true, graff };
  }

  /** Équivalent de POST /api/graffs/{id}/vote. Au MVP, tout le monde vote comme visiteur. */
  async voter(votantId: string, graffId: string, sens: "like" | "dislike"): Promise<{ ok: true; graff: GraffPublie } | { ok: false; motif: string }> {
    const P = this.P;
    const maintenant = horloge.maintenant();
    const g = this.graffs.find((x) => x.id === graffId);
    const votant = this.joueurs.get(votantId);
    if (!g || !votant || g.statut !== "actif") return { ok: false, motif: "Graff introuvable." };
    if (g.auteurId === votantId) return { ok: false, motif: "On ne vote pas pour ses propres graffs." };
    if (g.votes.some((v) => v.votant === votantId)) return { ok: false, motif: "Tu as déjà voté pour ce graff." };
    const jour = jourLocal(maintenant, P);
    if (!peutVoter("visiteur", votant.votesParJour[jour] ?? 0, P)) return { ok: false, motif: `Limite de ${P.VOTES_VISITEUR_MAX_JOUR} votes par jour atteinte.` };

    const poids = poidsLike("visiteur", P);
    const etat = sens === "like" ? appliquerLike(g, maintenant, "visiteur", P) : appliquerDislike(g, maintenant, "visiteur", P);
    Object.assign(g, etat);
    g.votes.push({ votant: votantId, sens, poids, creeLe: maintenant });
    votant.votesParJour = { [jour]: (votant.votesParJour[jour] ?? 0) + 1 };

    if (sens === "like") {
      const auteur = this.joueurs.get(g.auteurId);
      if (auteur) {
        const r = likesRecus(auteur.compteurLikes, poids, auteur.bombes, maintenant, P);
        auteur.compteurLikes = r.compteur;
        auteur.bombes.push(...r.nouveaux);
        await stockage.ecrire("joueurs", auteur.id, auteur);
      }
    }
    await stockage.ecrire("graffs", g.id, g);
    await stockage.ecrire("joueurs", votant.id, votant);
    return { ok: true, graff: g };
  }

  /** Remet le mur à zéro (outil de test). */
  async toutEffacer(): Promise<void> {
    await stockage.vider("graffs");
    await stockage.vider("joueurs");
    this.graffs = [];
    this.joueurs.clear();
    horloge.remettre();
    await this.charger();
  }
}
