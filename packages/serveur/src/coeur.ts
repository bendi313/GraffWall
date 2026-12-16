// Cœur du serveur d'un mur : il applique les règles du jeu et ne fait jamais
// confiance à la page. Il recalcule lui-même les cases, l'encre et les bombes.
// Le même code tourne dans le Durable Object de Cloudflare (le vrai serveur)
// et dans le navigateur (mode local, pour essayer sans connexion).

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
  MASQUES_POCHOIRS,
  mouvementPublication,
  peutVoter,
  poidsLike,
  soldeBombes,
  type EtatEncre,
  type MouvementBombe,
} from "@graff-wall/rules";
import type { ConfigMur, DemandePublication, FicheGraff, GraffPublie, MajGraff, MessageDirect, Parametres, Trace } from "@graff-wall/shared";

export interface Vote {
  votant: string;
  sens: "like" | "dislike";
  poids: number;
  creeLe: number;
}

/** Ce qui est enregistré pour un graff (sans ses tracés, rangés à part). */
export interface EnregistrementGraff extends FicheGraff {
  votes: Vote[];
}

export interface Joueur {
  id: string;
  nom: string;
  creeLe: number;
  encre: EtatEncre;
  bombes: MouvementBombe[];
  /** Likes pondérés reçus en attente d'une bombe. */
  compteurLikes: number;
  votesParJour: Record<string, number>;
}

/** Où le cœur range ses données : SQLite dans Cloudflare, IndexedDB dans le navigateur, mémoire dans les tests. */
export interface Depot {
  /** Graffs au statut « actif ». */
  chargerGraffs(): Promise<EnregistrementGraff[]>;
  chargerJoueurs(): Promise<Joueur[]>;
  ecrireGraff(g: EnregistrementGraff): Promise<void>;
  ecrireTraces(id: string, traces: Trace[]): Promise<void>;
  lireTraces(id: string): Promise<Trace[] | undefined>;
  ecrireJoueur(j: Joueur): Promise<void>;
}

export interface EtatJoueur {
  id: string;
  nom: string;
  encre: number;
  bombes: number;
  publiesAujourdhui: number;
  /** Graffs encore visibles pour lesquels ce joueur a déjà voté. */
  mesVotes: string[];
}

export type Resultat<T> = ({ ok: true } & T) | { ok: false; motif: string };

const NOM_MIN = 2, NOM_MAX = 20;

export function nettoyerNom(nom: unknown): string | undefined {
  if (typeof nom !== "string") return undefined;
  const n = nom.replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim();
  return n.length >= NOM_MIN && n.length <= NOM_MAX ? n : undefined;
}

function fiche(g: EnregistrementGraff): FicheGraff {
  const { votes: _votes, ...f } = g;
  return f;
}

function maj(g: EnregistrementGraff): MajGraff {
  return { id: g.id, immunityEnd: g.immunityEnd, dernierLike: g.dernierLike, usureAvancee: g.usureAvancee, likes: g.likes, dislikes: g.dislikes };
}

export class CoeurMur {
  private graffs: EnregistrementGraff[] = [];
  private joueurs = new Map<string, Joueur>();

  constructor(
    readonly mur: ConfigMur,
    readonly P: Parametres,
    private readonly depot: Depot,
    private readonly maintenant: () => number = Date.now,
    /** Appelé à chaque changement visible par les autres pages (pour le direct). */
    private readonly diffuser: (m: MessageDirect) => void = () => {},
  ) {}

  get limites() {
    return { largeur: this.mur.largeur / this.P.TAILLE_CELLULE, hauteur: this.mur.hauteur / this.P.TAILLE_CELLULE };
  }

  async charger(): Promise<void> {
    this.graffs = (await this.depot.chargerGraffs()).sort((a, b) => a.publieLe - b.publieLe);
    this.joueurs.clear();
    for (const j of await this.depot.chargerJoueurs()) this.joueurs.set(j.id, j);
  }

  joueur(id: string): Joueur | undefined {
    return this.joueurs.get(id);
  }

  async creerJoueur(nom: string, id: string = crypto.randomUUID()): Promise<Joueur> {
    const j: Joueur = { id, nom, creeLe: this.maintenant(), encre: { encre: this.P.ENCRE_MAX, majLe: this.maintenant() }, bombes: [], compteurLikes: 0, votesParJour: {} };
    this.joueurs.set(id, j);
    await this.depot.ecrireJoueur(j);
    return j;
  }

  /** Graffs encore visibles, du plus ancien au plus récent. Range au passage ceux qui sont effacés. */
  fichesActives(): FicheGraff[] {
    const t = this.maintenant();
    const effaces = this.graffs.filter((g) => estEfface(g, t, this.P));
    if (effaces.length) {
      this.graffs = this.graffs.filter((g) => !effaces.includes(g));
      for (const g of effaces) {
        g.statut = "efface";
        void this.depot.ecrireGraff(g);
      }
    }
    return this.graffs.map(fiche);
  }

  async graffsActifs(): Promise<GraffPublie[]> {
    const res: GraffPublie[] = [];
    for (const f of this.fichesActives()) {
      const traces = await this.depot.lireTraces(f.id);
      if (traces) res.push({ ...f, traces });
    }
    return res;
  }

  /** Cases protégées pour ce joueur : les graffs immunisés des autres (les siens ne le bloquent pas). */
  cellulesVerrouillees(pourJoueur?: string): Set<number> {
    const t = this.maintenant();
    const res = new Set<number>();
    for (const g of this.graffs) {
      if (g.auteurId !== pourJoueur && estImmunise(g.immunityEnd, t) && !estEfface(g, t, this.P)) for (const c of g.cellules) res.add(c);
    }
    return res;
  }

  /** GET /api/me : encre, bombes (avec l'attribution du jour), votes déjà donnés. */
  async etat(joueurId: string): Promise<EtatJoueur | undefined> {
    const j = this.joueurs.get(joueurId);
    if (!j) return undefined;
    const t = this.maintenant();
    const attribution = attributionDuJour(j.bombes, t, this.P);
    if (attribution) {
      j.bombes.push(attribution);
      await this.depot.ecrireJoueur(j);
    }
    const jour = jourLocal(t, this.P);
    return {
      id: j.id,
      nom: j.nom,
      encre: encreActuelle(j.encre, t, this.P),
      bombes: soldeBombes(j.bombes),
      publiesAujourdhui: j.bombes.filter((m) => m.raison === "publication" && jourLocal(m.creeLe, this.P) === jour).length,
      mesVotes: this.graffs.filter((g) => g.votes.some((v) => v.votant === joueurId)).map((g) => g.id),
    };
  }

  /**
   * POST /api/murs/{id}/graffs. `demande.cellules` : les cases que la page croit
   * peindre (empreinte moins les cases protégées qu'elle connaît). Si la
   * protection a changé entre-temps, la publication est refusée et le
   * brouillon reste chez l'auteur.
   */
  async publier(auteurId: string, demande: DemandePublication): Promise<Resultat<{ graff: GraffPublie }>> {
    const P = this.P;
    const t = this.maintenant();
    const j = this.joueurs.get(auteurId);
    if (!j) return { ok: false, motif: "Joueur inconnu." };

    const { origine, graine, traces, cellules: attendues } = demande;
    if (!origine || !Number.isInteger(origine.x) || !Number.isInteger(origine.y) || !Number.isInteger(graine) || !Array.isArray(attendues)) {
      return { ok: false, motif: "Graff mal formé." };
    }
    if (!Array.isArray(traces) || traces.length === 0) return { ok: false, motif: "Graff vide." };
    const nbPoints = traces.reduce((s, tr) => s + tr.points.length, 0);
    if (nbPoints > P.POINTS_MAX_GRAFF) return { ok: false, motif: "Trop de points dans ce graff." };
    for (const tr of traces) {
      if (!(tr.buse >= P.BUSE_MIN && tr.buse <= P.BUSE_MAX)) return { ok: false, motif: "Buse hors limites." };
      if (tr.pochoir) {
        const cle = tr.pochoir.id === "alphabet" ? `alphabet:${(tr.pochoir.lettre ?? "A").toUpperCase()}` : tr.pochoir.id;
        if (!MASQUES_POCHOIRS[cle]) return { ok: false, motif: "Pochoir inconnu." };
        if (!(tr.pochoir.taille > 0 && tr.pochoir.taille <= P.TAILLE_MAX_GRAFF)) return { ok: false, motif: "Pochoir trop grand." };
      }
    }

    let empreinte;
    try {
      empreinte = calculerEmpreinte({ graine, traces }, origine, this.limites, P);
    } catch {
      return { ok: false, motif: `Graff trop grand : ${P.TAILLE_MAX_GRAFF} px de côté au maximum.` };
    }
    const verrou = this.cellulesVerrouillees(auteurId);
    const cellules = empreinte.cellules.filter((c) => !verrou.has(c));
    if (cellules.length === 0) return { ok: false, motif: "Rien à publier : aucune peinture sur une partie libre du mur." };
    if (cellules.length !== attendues.length || cellules.some((c, i) => c !== attendues[i])) {
      return { ok: false, motif: "Une partie de la zone vient d'être protégée par un autre graff. Ton brouillon est gardé : vérifie les zones hachurées et republie." };
    }

    await this.etat(auteurId); // bombe(s) gratuite(s) du jour
    const controle = controlerPublication(j.bombes, t, P);
    if (!controle.ok) {
      return {
        ok: false,
        motif: controle.motif === "plafond_du_jour" ? `Déjà ${P.GRAFFS_MUR_MAX_JOUR} graffs aujourd'hui sur ce mur : reviens demain.` : "Plus de bombe : la prochaine arrive à minuit.",
      };
    }
    const cout = coutEncre(empreinte.surfacePx2, P);
    const debit = debiterEncre(j.encre, cout, t, P);
    if (!debit.ok) return { ok: false, motif: `Pas assez d'encre : ce graff coûte ${Math.ceil(cout)}, il t'en reste ${Math.floor(debit.disponible)}.` };

    const g: EnregistrementGraff = {
      id: crypto.randomUUID(),
      wallId: this.mur.id,
      auteurId,
      auteurNom: j.nom,
      origine: { x: origine.x, y: origine.y },
      graine,
      cellules,
      publieLe: t,
      afficheLe: t,
      immunityEnd: immuniteDeDepart(t, P),
      dernierLike: null,
      usureAvancee: 0,
      statut: "actif",
      likes: 0,
      dislikes: 0,
      votes: [],
    };
    j.encre = debit.etat;
    j.bombes.push(mouvementPublication(g.id, t));
    this.graffs.push(g);
    await this.depot.ecrireTraces(g.id, traces);
    await this.depot.ecrireGraff(g);
    await this.depot.ecrireJoueur(j);
    const graff: GraffPublie = { ...fiche(g), traces };
    this.diffuser({ type: "graff_publie", graff });
    return { ok: true, graff };
  }

  /** POST /api/graffs/{id}/vote. Au MVP, tout le monde vote comme visiteur. */
  async voter(votantId: string, graffId: string, sens: "like" | "dislike"): Promise<Resultat<{ maj: MajGraff }>> {
    const P = this.P;
    const t = this.maintenant();
    const g = this.graffs.find((x) => x.id === graffId);
    const votant = this.joueurs.get(votantId);
    if (!g || !votant || estEfface(g, t, P)) return { ok: false, motif: "Graff introuvable." };
    if (sens !== "like" && sens !== "dislike") return { ok: false, motif: "Vote invalide." };
    if (g.auteurId === votantId) return { ok: false, motif: "On ne vote pas pour ses propres graffs." };
    if (g.votes.some((v) => v.votant === votantId)) return { ok: false, motif: "Tu as déjà voté pour ce graff." };
    const jour = jourLocal(t, P);
    if (!peutVoter("visiteur", votant.votesParJour[jour] ?? 0, P)) return { ok: false, motif: `Limite de ${P.VOTES_VISITEUR_MAX_JOUR} votes par jour atteinte.` };

    const poids = poidsLike("visiteur", P);
    const etat = sens === "like" ? appliquerLike(g, t, "visiteur", P) : appliquerDislike(g, t, "visiteur", P);
    Object.assign(g, etat);
    g.votes.push({ votant: votantId, sens, poids, creeLe: t });
    if (sens === "like") g.likes++;
    else g.dislikes++;
    votant.votesParJour = { [jour]: (votant.votesParJour[jour] ?? 0) + 1 };

    if (sens === "like") {
      const auteur = this.joueurs.get(g.auteurId);
      if (auteur) {
        const r = likesRecus(auteur.compteurLikes, poids, auteur.bombes, t, P);
        auteur.compteurLikes = r.compteur;
        auteur.bombes.push(...r.nouveaux);
        await this.depot.ecrireJoueur(auteur);
      }
    }
    await this.depot.ecrireGraff(g);
    await this.depot.ecrireJoueur(votant);
    this.diffuser({ type: "graff_maj", maj: maj(g) });
    return { ok: true, maj: maj(g) };
  }
}
