// Cœur du serveur d'un mur : il applique les règles du jeu et ne fait jamais
// confiance à la page. Il recalcule lui-même les cases, l'encre et les bombes.
// Le même code tourne dans le Durable Object de Cloudflare (le vrai serveur)
// et dans le navigateur (mode local, pour essayer sans connexion).
// La modération (bâche, signalements, contestation, décisions de l'équipe)
// est ici aussi ; les vues de la console sont dans console.ts.

import {
  appliquerDislike,
  appliquerLike,
  attributionDuJour,
  calculerEmpreinte,
  controlerPublication,
  coutGraff,
  debiterEncre,
  doitMasquer,
  encreActuelle,
  estEfface,
  estImmunise,
  immuniteDeDepart,
  issueValidation,
  jourLocal,
  likesRecus,
  MASQUES_POCHOIRS,
  mouvementPublication,
  passeSousBache,
  peutContester,
  peutSignaler,
  peutVoter,
  poidsLike,
  poidsSignalement,
  soldeBombes,
  type EtatEncre,
  type MouvementBombe,
} from "@graff-wall/rules";
import {
  estCouleur,
  MODELES_PAR_DEFAUT,
  MOTIFS_GRAFF,
  MOTIFS_JOUEUR,
  PARAMETRES_PAR_DEFAUT,
  RAISONS_CONTESTATION,
  remplirModele,
  type CleModele,
  type ConfigMur,
  type DemandePublication,
  type FicheGraff,
  type GraffPublie,
  type MajGraff,
  type MessageDirect,
  type MessageJoueur,
  type Modele,
  type MotifGraff,
  type MotifJoueur,
  type Parametres,
  type RaisonContestation,
  type Role,
  type Trace,
} from "@graff-wall/shared";

const JOUR = 86_400_000;

export interface Vote {
  votant: string;
  sens: "like" | "dislike";
  poids: number;
  creeLe: number;
}

/** Ce que les modérateurs, les signaleurs et l'équipe ont dit d'un graff. */
export interface ModerationGraff {
  votes: { par: string; ok: boolean; motif?: MotifGraff; le: number }[];
  signalements: { par: string; motif: MotifGraff; poids: number; le: number }[];
  /** Score de signalement actuel (remis à zéro si l'admin garde le graff). */
  score: number;
  /** Depuis quand le score est non nul. */
  scoreDepuis?: number;
  /** Dernière décision qui a retiré le graff (refus, masquage). */
  decision?: { le: number; par: "moderateurs" | "signalements" | "admin"; motif: MotifGraff; finale?: boolean };
  contestation?: { le: number; raison: RaisonContestation; message: string; issue?: "retabli" | "confirme"; decideLe?: number };
}

/** Ce qui est enregistré pour un graff (sans ses tracés, rangés à part). */
export interface EnregistrementGraff extends FicheGraff {
  votes: Vote[];
  moderation?: ModerationGraff;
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
  role?: Role;
  /** Graffs validés depuis le dernier refus ou masquage (sortie de la bâche à NB_GRAFFS_CONFIANCE). */
  valides?: number;
  suspenduJusqua?: number;
  banni?: boolean;
  /** Droit de vote retiré par l'admin : ses votes ne comptent plus (poids 0). */
  voteRetire?: boolean;
  /** Ses signalements ne comptent plus (poids 0). */
  signalementsAnnules?: boolean;
  signalementsParJour?: Record<string, number>;
  messages?: MessageJoueur[];
  /** Dates où l'admin a désavoué ce modérateur (graff refusé puis rétabli). */
  desaveux?: number[];
  signalementsRecus?: { par: string; motif: MotifJoueur; le: number }[];
  /** Signalements reçus avant cette date : déjà examinés par l'admin. */
  signalementsTraitesLe?: number;
}

/** Une décision de l'équipe, gardée pour toujours dans le journal. */
export interface Decision {
  id: string;
  le: number;
  acteurId: string;
  acteurNom: string;
  cible: { type: "graff" | "joueur" | "parametres" | "modele"; id: string; nom?: string };
  action: string;
  motif?: string;
  message?: Modele;
  details?: string;
}

/** Où le cœur range ses données : SQLite dans Cloudflare, IndexedDB dans le navigateur, mémoire dans les tests. */
export interface Depot {
  /** Graffs encore utiles en mémoire : en_attente, actif, refuse, masque. */
  chargerGraffs(): Promise<EnregistrementGraff[]>;
  chargerJoueurs(): Promise<Joueur[]>;
  /** N'importe quel graff, même effacé ou supprimé. */
  lireGraff(id: string): Promise<EnregistrementGraff | undefined>;
  ecrireGraff(g: EnregistrementGraff): Promise<void>;
  ecrireTraces(id: string, traces: Trace[]): Promise<void>;
  lireTraces(id: string): Promise<Trace[] | undefined>;
  effacerTraces(id: string): Promise<void>;
  ecrireJoueur(j: Joueur): Promise<void>;
  ajouterDecision(d: Decision): Promise<void>;
  /** Décisions les plus récentes d'abord. */
  lireDecisions(limite: number, avant?: number): Promise<Decision[]>;
  lireReglage<T>(cle: string): Promise<T | undefined>;
  ecrireReglage(cle: string, valeur: unknown): Promise<void>;
}

export const STATUTS_EN_MEMOIRE = ["en_attente", "actif", "refuse", "masque"] as const;

export interface EtatJoueur {
  id: string;
  nom: string;
  encre: number;
  bombes: number;
  publiesAujourdhui: number;
  /** Graffs encore visibles pour lesquels ce joueur a déjà voté. */
  mesVotes: string[];
  role?: Role;
  /** Le prochain graff de ce joueur passera-t-il sous bâche ? */
  sousBache: boolean;
  messagesNonLus: number;
  suspenduJusqua?: number;
  banni?: boolean;
}

export type Resultat<T> = ({ ok: true } & T) | { ok: false; motif: string };

const NOM_MIN = 2, NOM_MAX = 20;
const MESSAGES_MAX = 100;

export function nettoyerNom(nom: unknown): string | undefined {
  if (typeof nom !== "string") return undefined;
  const n = nom.replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim();
  return n.length >= NOM_MIN && n.length <= NOM_MAX ? n : undefined;
}

/** Ce que les pages voient d'un graff : ni les votes, ni la modération. */
export function fiche(g: EnregistrementGraff): FicheGraff {
  const { votes: _votes, moderation: _moderation, ...f } = g;
  return f;
}

function maj(g: EnregistrementGraff): MajGraff {
  return { id: g.id, immunityEnd: g.immunityEnd, dernierLike: g.dernierLike, usureAvancee: g.usureAvancee, likes: g.likes, dislikes: g.dislikes };
}

function moderationDe(g: EnregistrementGraff): ModerationGraff {
  g.moderation ??= { votes: [], signalements: [], score: 0 };
  return g.moderation;
}

/** Motif le plus cité (en cas d'égalité, le premier cité). */
function motifMajoritaire(motifs: MotifGraff[]): MotifGraff {
  const n = new Map<MotifGraff, number>();
  for (const m of motifs) n.set(m, (n.get(m) ?? 0) + 1);
  let meilleur: MotifGraff = motifs[0] ?? "autre";
  for (const [m, c] of n) if (c > (n.get(meilleur) ?? 0)) meilleur = m;
  return meilleur;
}

const parAffichage = (a: FicheGraff, b: FicheGraff) => a.afficheLe - b.afficheLe || a.publieLe - b.publieLe;

/** Paramètres que l'on ne peut pas changer sur un mur déjà peint (les cases et les zones en dépendent). */
export const PARAMETRES_FIGES: readonly (keyof Parametres)[] = ["TAILLE_CELLULE", "TAILLE_ZONE"];

export class CoeurMur {
  private graffs: EnregistrementGraff[] = [];
  private joueurs = new Map<string, Joueur>();
  private modeles: Record<string, Modele> = { ...MODELES_PAR_DEFAUT };
  /** Adresse publique du site, pour les liens dans les messages. */
  adresse = "";

  constructor(
    readonly mur: ConfigMur,
    /** Modifié sur place quand l'admin change un réglage. */
    readonly P: Parametres,
    private readonly depot: Depot,
    private readonly maintenant: () => number = Date.now,
    /** Appelé à chaque changement visible par les autres pages (pour le direct). */
    private readonly diffuser: (m: MessageDirect) => void = () => {},
  ) {}

  /** Heure du serveur (avançable en mode local). */
  heure(): number {
    return this.maintenant();
  }

  get limites() {
    return { largeur: this.mur.largeur / this.P.TAILLE_CELLULE, hauteur: this.mur.hauteur / this.P.TAILLE_CELLULE };
  }

  async charger(): Promise<void> {
    // Tout est lu d'abord, puis remplacé d'un coup : une demande qui arrive pendant la lecture voit l'ancien état, jamais un état vide.
    const reglages = await this.depot.lireReglage<Partial<Parametres>>("parametres");
    const modeles = (await this.depot.lireReglage<Record<string, Modele>>("modeles")) ?? {};
    const graffs = (await this.depot.chargerGraffs()).sort(parAffichage);
    const joueurs = new Map((await this.depot.chargerJoueurs()).map((j) => [j.id, j] as const));
    if (reglages) Object.assign(this.P, reglages);
    this.modeles = { ...MODELES_PAR_DEFAUT, ...modeles };
    this.graffs = graffs;
    this.joueurs = joueurs;
  }

  // ---------- Accès (aussi pour la console) ----------

  joueur(id: string): Joueur | undefined {
    return this.joueurs.get(id);
  }

  tousLesJoueurs(): Joueur[] {
    return [...this.joueurs.values()];
  }

  /** Graffs gardés en mémoire (sous bâche, actifs, refusés, masqués). */
  tousLesGraffs(): EnregistrementGraff[] {
    this.rangerEffaces();
    return this.graffs;
  }

  async graff(id: string): Promise<EnregistrementGraff | undefined> {
    return this.graffs.find((g) => g.id === id) ?? (await this.depot.lireGraff(id));
  }

  lireTraces(id: string): Promise<Trace[] | undefined> {
    return this.depot.lireTraces(id);
  }

  modelesActuels(): Record<string, Modele> {
    return { ...this.modeles };
  }

  journal(limite: number, avant?: number): Promise<Decision[]> {
    return this.depot.lireDecisions(limite, avant);
  }

  async creerJoueur(nom: string, id: string = crypto.randomUUID(), options: { role?: Role; valides?: number } = {}): Promise<Joueur> {
    const j: Joueur = {
      id,
      nom,
      creeLe: this.maintenant(),
      encre: { encre: this.P.ENCRE_MAX, majLe: this.maintenant() },
      bombes: [],
      compteurLikes: 0,
      votesParJour: {},
      valides: options.valides ?? 0,
      ...(options.role ? { role: options.role } : {}),
    };
    this.joueurs.set(id, j);
    await this.depot.ecrireJoueur(j);
    return j;
  }

  /** Les graffs usés jusqu'au bout passent au statut « efface » et quittent la mémoire. */
  private rangerEffaces(): void {
    const t = this.maintenant();
    const effaces = this.graffs.filter((g) => g.statut === "actif" && estEfface(g, t, this.P));
    if (!effaces.length) return;
    this.graffs = this.graffs.filter((g) => !effaces.includes(g));
    for (const g of effaces) {
      g.statut = "efface";
      void this.depot.ecrireGraff(g);
    }
  }

  /** Graffs sur le mur (sous bâche ou affichés), du plus ancien au plus récent. */
  fichesVisibles(): FicheGraff[] {
    this.rangerEffaces();
    return this.graffs.filter((g) => g.statut === "actif" || g.statut === "en_attente").map(fiche);
  }

  /**
   * Graffs sur le mur avec leurs tracés, tels que `pourJoueur` doit les voir :
   * un graff sous bâche n'est montré en clair qu'à son auteur.
   */
  async graffsVisibles(pourJoueur: string | null): Promise<GraffPublie[]> {
    const res: GraffPublie[] = [];
    for (const f of this.fichesVisibles()) {
      if (f.statut === "en_attente" && f.auteurId !== pourJoueur) {
        res.push({ ...f, traces: [] });
        continue;
      }
      const traces = await this.depot.lireTraces(f.id);
      if (traces) res.push({ ...f, traces });
    }
    return res;
  }

  /** Graffs affichés pour tous (sans les bâches) : pour les aperçus et le partage. */
  async graffsAffiches(): Promise<GraffPublie[]> {
    return (await this.graffsVisibles(null)).filter((g) => g.statut === "actif");
  }

  /** Cases protégées pour ce joueur : bâches et graffs immunisés des autres (les siens ne le bloquent pas). */
  cellulesVerrouillees(pourJoueur?: string): Set<number> {
    const t = this.maintenant();
    const res = new Set<number>();
    for (const g of this.graffs) {
      if (g.auteurId === pourJoueur) continue;
      const protege = g.statut === "en_attente" || (g.statut === "actif" && estImmunise(g.immunityEnd, t) && !estEfface(g, t, this.P));
      if (protege) for (const c of g.cellules) res.add(c);
    }
    return res;
  }

  /** Raison pour laquelle ce joueur ne peut pas agir (banni, suspendu), ou rien. */
  private interdit(j: Joueur): string | undefined {
    if (j.banni) return "Ton compte est banni.";
    if (j.suspenduJusqua && j.suspenduJusqua > this.maintenant()) {
      return `Ton compte est suspendu jusqu'au ${new Date(j.suspenduJusqua).toLocaleString("fr-BE", { dateStyle: "long", timeStyle: "short", timeZone: this.P.FUSEAU_HORAIRE })}.`;
    }
    return undefined;
  }

  /** GET /api/me : encre, bombes (avec l'attribution du jour), votes déjà donnés, messages. */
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
      ...(j.role ? { role: j.role } : {}),
      sousBache: passeSousBache(j.valides ?? 0, this.P),
      messagesNonLus: (j.messages ?? []).filter((m) => !m.lu).length,
      ...(j.suspenduJusqua && j.suspenduJusqua > t ? { suspenduJusqua: j.suspenduJusqua } : {}),
      ...(j.banni ? { banni: true } : {}),
    };
  }

  // ---------- Publier et voter ----------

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
    const interdit = this.interdit(j);
    if (interdit) return { ok: false, motif: interdit };

    const { origine, graine, traces, cellules: attendues, fond } = demande;
    if (!origine || !Number.isInteger(origine.x) || !Number.isInteger(origine.y) || !Number.isInteger(graine) || !Array.isArray(attendues)) {
      return { ok: false, motif: "Graff mal formé." };
    }
    if (fond !== undefined && !estCouleur(fond)) return { ok: false, motif: "Couleur de fond invalide." };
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
      empreinte = calculerEmpreinte({ graine, traces, fond }, origine, this.limites, P);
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
    // L'encre paie la place occupée sur le mur : repasser au même endroit ne coûte rien.
    const cout = coutGraff(cellules.length, P);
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
      // Sous bâche, l'immunité de départ ne démarre qu'à la validation (recalculée à ce moment-là).
      immunityEnd: immuniteDeDepart(t, P),
      dernierLike: null,
      usureAvancee: 0,
      statut: passeSousBache(j.valides ?? 0, P) ? "en_attente" : "actif",
      likes: 0,
      dislikes: 0,
      ...(fond ? { fond: fond.toLowerCase() } : {}),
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
    if (!g || !votant || g.statut !== "actif" || estEfface(g, t, P)) return { ok: false, motif: "Graff introuvable." };
    const interdit = this.interdit(votant);
    if (interdit) return { ok: false, motif: interdit };
    if (sens !== "like" && sens !== "dislike") return { ok: false, motif: "Vote invalide." };
    if (g.auteurId === votantId) return { ok: false, motif: "On ne vote pas pour ses propres graffs." };
    if (g.votes.some((v) => v.votant === votantId)) return { ok: false, motif: "Tu as déjà voté pour ce graff." };
    const jour = jourLocal(t, P);
    if (!peutVoter("visiteur", votant.votesParJour[jour] ?? 0, P)) return { ok: false, motif: `Limite de ${P.VOTES_VISITEUR_MAX_JOUR} votes par jour atteinte.` };
    votant.votesParJour = { [jour]: (votant.votesParJour[jour] ?? 0) + 1 };

    // Droit de vote retiré par l'admin : le vote est noté (on ne revote pas) mais ne compte pas.
    if (votant.voteRetire) {
      g.votes.push({ votant: votantId, sens, poids: 0, creeLe: t });
      await this.depot.ecrireGraff(g);
      await this.depot.ecrireJoueur(votant);
      return { ok: true, maj: maj(g) };
    }

    const poids = poidsLike("visiteur", P);
    const etat = sens === "like" ? appliquerLike(g, t, "visiteur", P) : appliquerDislike(g, t, "visiteur", P);
    Object.assign(g, etat);
    g.votes.push({ votant: votantId, sens, poids, creeLe: t });
    if (sens === "like") g.likes++;
    else g.dislikes++;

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

  // ---------- Signalements et contestation (joueurs) ----------

  private compterSignalement(j: Joueur): string | undefined {
    const jour = jourLocal(this.maintenant(), this.P);
    const n = j.signalementsParJour?.[jour] ?? 0;
    if (!peutSignaler("visiteur", n, this.P)) return `Limite de ${this.P.SIGNALEMENTS_VISITEUR_MAX_JOUR} signalements par jour atteinte.`;
    j.signalementsParJour = { [jour]: n + 1 };
    return undefined;
  }

  /** POST /api/graffs/{id}/report. Au seuil, le graff est masqué en attendant l'admin. */
  async signalerGraff(joueurId: string, graffId: string, motif: MotifGraff): Promise<Resultat<{ masque: boolean }>> {
    const t = this.maintenant();
    const j = this.joueurs.get(joueurId);
    const g = this.graffs.find((x) => x.id === graffId);
    if (!j || !g || g.statut !== "actif") return { ok: false, motif: "Graff introuvable." };
    const interdit = this.interdit(j);
    if (interdit) return { ok: false, motif: interdit };
    if (!(motif in MOTIFS_GRAFF)) return { ok: false, motif: "Motif inconnu." };
    if (g.auteurId === joueurId) return { ok: false, motif: "On ne signale pas ses propres graffs." };
    const m = moderationDe(g);
    if (m.signalements.some((s) => s.par === joueurId)) return { ok: false, motif: "Tu as déjà signalé ce graff." };
    const limite = this.compterSignalement(j);
    if (limite) return { ok: false, motif: limite };

    const poids = j.signalementsAnnules ? 0 : poidsSignalement({ type: "visiteur" }, t, this.P);
    m.signalements.push({ par: joueurId, motif, poids, le: t });
    m.score += poids;
    if (m.score > 0) m.scoreDepuis ??= t;
    let masque = false;
    if (doitMasquer(m.score, this.P)) {
      masque = true;
      await this.retirer(g, "masque", "signalements", motifMajoritaire(m.signalements.filter((s) => s.poids > 0).map((s) => s.motif)));
    }
    await this.depot.ecrireGraff(g);
    await this.depot.ecrireJoueur(j);
    return { ok: true, masque };
  }

  /** Signaler un joueur : part dans la file « Joueurs signalés », sans sanction automatique. */
  async signalerJoueur(joueurId: string, cibleId: string, motif: MotifJoueur): Promise<Resultat<object>> {
    const j = this.joueurs.get(joueurId);
    const cible = this.joueurs.get(cibleId);
    if (!j || !cible) return { ok: false, motif: "Joueur introuvable." };
    const interdit = this.interdit(j);
    if (interdit) return { ok: false, motif: interdit };
    if (cibleId === joueurId) return { ok: false, motif: "On ne se signale pas soi-même." };
    if (!(motif in MOTIFS_JOUEUR)) return { ok: false, motif: "Motif inconnu." };
    const traites = cible.signalementsTraitesLe ?? 0;
    if ((cible.signalementsRecus ?? []).some((s) => s.par === joueurId && s.le > traites)) return { ok: false, motif: "Tu as déjà signalé ce joueur." };
    const limite = this.compterSignalement(j);
    if (limite) return { ok: false, motif: limite };
    (cible.signalementsRecus ??= []).push({ par: joueurId, motif, le: this.maintenant() });
    await this.depot.ecrireJoueur(cible);
    await this.depot.ecrireJoueur(j);
    return { ok: true };
  }

  /** POST /api/graffs/{id}/contestation : une fois par graff, dans le délai. */
  async contester(joueurId: string, graffId: string, raison: RaisonContestation, message: string): Promise<Resultat<object>> {
    const t = this.maintenant();
    const g = this.graffs.find((x) => x.id === graffId);
    const j = this.joueurs.get(joueurId);
    if (!g || !j || g.auteurId !== joueurId) return { ok: false, motif: "Graff introuvable." };
    const m = g.moderation;
    if ((g.statut !== "refuse" && g.statut !== "masque") || !m?.decision || m.decision.finale) return { ok: false, motif: "Ce graff ne peut pas être contesté." };
    if (!peutContester(m.decision.le, Boolean(m.contestation), t, this.P)) {
      return { ok: false, motif: m.contestation ? "Tu as déjà contesté ce graff." : "Le délai pour contester est passé." };
    }
    if (!(raison in RAISONS_CONTESTATION)) return { ok: false, motif: "Raison inconnue." };
    const texte = typeof message === "string" ? message.replace(/[\p{C}<>]/gu, " ").trim() : "";
    if (texte.length > this.P.MESSAGE_CONTESTATION_MAX) return { ok: false, motif: `Message trop long : ${this.P.MESSAGE_CONTESTATION_MAX} caractères au maximum.` };
    m.contestation = { le: t, raison, message: texte };
    await this.depot.ecrireGraff(g);
    await this.envoyerModele(j, "contestation_recue", { graff: g });
    return { ok: true };
  }

  // ---------- Messages ----------

  lireMessages(joueurId: string): MessageJoueur[] {
    const j = this.joueurs.get(joueurId);
    if (!j) return [];
    const t = this.maintenant();
    return [...(j.messages ?? [])].reverse().map((m) => {
      const g = m.graffId ? this.graffs.find((x) => x.id === m.graffId) : undefined;
      const d = g?.moderation?.decision;
      const contestable = Boolean(g && g.auteurId === joueurId && (g.statut === "refuse" || g.statut === "masque") && d && !d.finale && peutContester(d.le, Boolean(g.moderation?.contestation), t, this.P));
      return { ...m, contestable };
    });
  }

  async marquerLus(joueurId: string): Promise<void> {
    const j = this.joueurs.get(joueurId);
    if (!j?.messages?.some((m) => !m.lu)) return;
    for (const m of j.messages) m.lu = true;
    await this.depot.ecrireJoueur(j);
  }

  private async envoyerMessage(j: Joueur, message: Modele, graffId?: string): Promise<void> {
    const liste = (j.messages ??= []);
    liste.push({ id: crypto.randomUUID(), le: this.maintenant(), titre: message.titre.slice(0, 120), texte: message.texte.slice(0, 2000), lu: false, ...(graffId ? { graffId } : {}) });
    if (liste.length > MESSAGES_MAX) liste.splice(0, liste.length - MESSAGES_MAX);
    await this.depot.ecrireJoueur(j);
  }

  /** Variables d'un modèle de message pour ce joueur (et ce graff). */
  variables(j: Joueur, extra: { graff?: FicheGraff; motif?: string; jusqua?: number; jours?: number } = {}): Record<string, string> {
    const v: Record<string, string> = { pseudo: j.nom, date: new Date(extra.jusqua ?? this.maintenant()).toLocaleString("fr-BE", { dateStyle: "long", timeStyle: "short", timeZone: this.P.FUSEAU_HORAIRE }) };
    if (extra.graff) v.lien_graff = `${this.adresse}/g/${extra.graff.id}`;
    if (extra.motif) v.motif = MOTIFS_GRAFF[extra.motif as MotifGraff] ?? extra.motif;
    if (extra.jours) v.duree_sanction = extra.jours === 1 ? "1 jour" : `${extra.jours} jours`;
    return v;
  }

  private async envoyerModele(j: Joueur, cle: CleModele, extra: { graff?: FicheGraff; motif?: string } = {}): Promise<void> {
    const m = this.modeles[cle] ?? MODELES_PAR_DEFAUT[cle];
    const v = this.variables(j, extra);
    await this.envoyerMessage(j, { titre: remplirModele(m.titre, v), texte: remplirModele(m.texte, v) }, extra.graff?.id);
  }

  // ---------- Bâche : vote des modérateurs ----------

  estModerateur(j: Joueur | undefined): boolean {
    return Boolean(j && !j.banni && (j.role === "moderateur" || j.role === "admin"));
  }

  /** POST /api/graffs/{id}/moderation : « OK pour le mur » ou « Pas OK » avec un motif. */
  async moderer(modId: string, graffId: string, ok: boolean, motif?: MotifGraff): Promise<Resultat<{ issue: string }>> {
    const t = this.maintenant();
    const mod = this.joueurs.get(modId);
    if (!this.estModerateur(mod)) return { ok: false, motif: "Réservé aux modérateurs." };
    const g = this.graffs.find((x) => x.id === graffId);
    if (!g || g.statut !== "en_attente") return { ok: false, motif: "Ce graff n'attend plus de validation." };
    if (g.auteurId === modId) return { ok: false, motif: "Un modérateur ne valide jamais ses propres graffs." };
    const m = moderationDe(g);
    if (m.votes.some((v) => v.par === modId)) return { ok: false, motif: "Tu as déjà donné ton avis sur ce graff." };
    if (!ok && !(motif && motif in MOTIFS_GRAFF)) return { ok: false, motif: "Choisis un motif de refus." };
    m.votes.push({ par: modId, ok: Boolean(ok), ...(ok ? {} : { motif }), le: t });
    const issue = issueValidation({ ok: m.votes.filter((v) => v.ok).length, pasOk: m.votes.filter((v) => !v.ok).length }, g.publieLe, t, this.P);
    if (issue === "valide") await this.valider(g);
    else if (issue === "refuse") await this.retirer(g, "refuse", "moderateurs", motifMajoritaire(m.votes.filter((v) => !v.ok).map((v) => v.motif!)));
    await this.depot.ecrireGraff(g);
    return { ok: true, issue };
  }

  /** La bâche tombe : le graff s'affiche pour tous et son immunité de départ démarre. */
  private async valider(g: EnregistrementGraff, avecMessage = true): Promise<void> {
    const t = this.maintenant();
    Object.assign(g, { statut: "actif", afficheLe: t, immunityEnd: immuniteDeDepart(t, this.P), dernierLike: null, usureAvancee: 0 });
    this.graffs.sort(parAffichage);
    const auteur = this.joueurs.get(g.auteurId);
    if (auteur) {
      auteur.valides = (auteur.valides ?? 0) + 1;
      if (avecMessage) await this.envoyerModele(auteur, "graff_valide", { graff: g });
      else await this.depot.ecrireJoueur(auteur);
    }
    await this.depot.ecrireGraff(g);
    const traces = await this.depot.lireTraces(g.id);
    if (traces) this.diffuser({ type: "graff_publie", graff: { ...fiche(g), traces } });
  }

  /** Retire un graff du mur (refus ou masquage) : l'auteur retourne sous bâche et reçoit le motif. */
  private async retirer(g: EnregistrementGraff, statut: "refuse" | "masque", par: "moderateurs" | "signalements" | "admin", motif: MotifGraff, message: Modele | null | undefined = undefined): Promise<void> {
    const m = moderationDe(g);
    g.statut = statut;
    m.decision = { le: this.maintenant(), par, motif };
    delete m.contestation;
    const auteur = this.joueurs.get(g.auteurId);
    if (auteur) {
      auteur.valides = 0;
      if (message === undefined) await this.envoyerModele(auteur, statut === "masque" ? "graff_masque" : "graff_refuse", { graff: g, motif });
      else if (message) await this.envoyerMessage(auteur, message, g.id);
      else await this.depot.ecrireJoueur(auteur);
    }
    await this.depot.ecrireGraff(g);
    this.diffuser({ type: "graff_retire", id: g.id, motif: statut });
  }

  // ---------- Décisions de l'équipe (console) ----------

  private async noter(acteur: Joueur, d: Omit<Decision, "id" | "le" | "acteurId" | "acteurNom">): Promise<void> {
    await this.depot.ajouterDecision({ id: crypto.randomUUID(), le: this.maintenant(), acteurId: acteur.id, acteurNom: acteur.nom, ...d });
  }

  /** Le joueur devient admin (code CODE_ADMIN vérifié par le Worker, ou joueur d'essai en local). */
  async devenirAdmin(joueurId: string): Promise<Resultat<object>> {
    const j = this.joueurs.get(joueurId);
    if (!j) return { ok: false, motif: "Joueur inconnu." };
    j.role = "admin";
    await this.depot.ecrireJoueur(j);
    await this.noter(j, { cible: { type: "joueur", id: j.id, nom: j.nom }, action: "devenir_admin" });
    return { ok: true };
  }

  static readonly ACTIONS_GRAFF = ["valider", "refuser", "masquer", "retablir", "confirmer", "supprimer", "garder"] as const;

  /** Action de l'admin sur un graff, avec le message (déjà rédigé) à son auteur. */
  async agirGraff(
    acteurId: string,
    graffId: string,
    action: (typeof CoeurMur.ACTIONS_GRAFF)[number],
    options: { motif?: MotifGraff; message?: Modele | null } = {},
  ): Promise<Resultat<object>> {
    const acteur = this.joueurs.get(acteurId);
    if (acteur?.role !== "admin" || acteur.banni) return { ok: false, motif: "Réservé aux admins." };
    const g = this.graffs.find((x) => x.id === graffId) ?? (await this.depot.lireGraff(graffId));
    if (!g) return { ok: false, motif: "Graff introuvable." };
    const motif = options.motif && options.motif in MOTIFS_GRAFF ? options.motif : undefined;
    const message = options.message && options.message.texte.trim() ? options.message : null;
    const auteur = this.joueurs.get(g.auteurId);
    const m = moderationDe(g);
    const t = this.maintenant();
    const mauvais = { ok: false as const, motif: `Action impossible sur un graff au statut « ${g.statut} ».` };

    switch (action) {
      case "valider":
        if (g.statut !== "en_attente") return mauvais;
        await this.valider(g, false);
        break;
      case "refuser":
      case "masquer":
        if (g.statut !== "en_attente" && g.statut !== "actif") return mauvais;
        if (!motif) return { ok: false, motif: "Choisis un motif." };
        await this.retirer(g, action === "refuser" ? "refuse" : "masque", "admin", motif, message);
        break;
      case "retablir": {
        if (g.statut !== "refuse" && g.statut !== "masque") return mauvais;
        if (m.contestation && !m.contestation.issue) Object.assign(m.contestation, { issue: "retabli", decideLe: t });
        // Les modérateurs qui l'avaient refusé sont désavoués ; au-delà de DESAVEUX_MAX en PERIODE_DESAVEUX, ils perdent leur rôle.
        if (m.decision?.par === "moderateurs") {
          for (const v of m.votes.filter((x) => !x.ok)) {
            const mod = this.joueurs.get(v.par);
            if (!mod) continue;
            mod.desaveux = [...(mod.desaveux ?? []).filter((d) => t - d < this.P.PERIODE_DESAVEUX), t];
            if (mod.role === "moderateur" && mod.desaveux.length >= this.P.DESAVEUX_MAX) {
              delete mod.role;
              await this.noter(acteur, { cible: { type: "joueur", id: mod.id, nom: mod.nom }, action: "retirer_moderateur", details: `${mod.desaveux.length} désaveux en ${Math.round(this.P.PERIODE_DESAVEUX / JOUR)} jours` });
            }
            await this.depot.ecrireJoueur(mod);
          }
        }
        delete m.decision;
        m.score = 0;
        delete m.scoreDepuis;
        Object.assign(g, { statut: "actif", afficheLe: t, immunityEnd: immuniteDeDepart(t, this.P), dernierLike: null, usureAvancee: 0 });
        if (!this.graffs.includes(g)) this.graffs.push(g);
        this.graffs.sort(parAffichage);
        const traces = await this.depot.lireTraces(g.id);
        if (traces) this.diffuser({ type: "graff_publie", graff: { ...fiche(g), traces } });
        break;
      }
      case "confirmer":
        if (g.statut !== "refuse" && g.statut !== "masque") return mauvais;
        g.statut = "refuse";
        if (m.decision) m.decision.finale = true;
        if (m.contestation && !m.contestation.issue) Object.assign(m.contestation, { issue: "confirme", decideLe: t });
        break;
      case "supprimer": {
        const visible = g.statut === "actif" || g.statut === "en_attente";
        g.statut = "supprime";
        if (m.decision) m.decision.finale = true;
        if (m.contestation && !m.contestation.issue) Object.assign(m.contestation, { issue: "confirme", decideLe: t });
        this.graffs = this.graffs.filter((x) => x.id !== g.id);
        await this.depot.effacerTraces(g.id);
        if (visible) this.diffuser({ type: "graff_retire", id: g.id, motif: "supprime" });
        break;
      }
      case "garder":
        if (g.statut !== "actif") return mauvais;
        m.score = 0;
        delete m.scoreDepuis;
        break;
      default:
        return { ok: false, motif: "Action inconnue." };
    }
    await this.depot.ecrireGraff(g);
    // Refuser et masquer ont déjà envoyé leur message (dans retirer).
    if (auteur && message && action !== "refuser" && action !== "masquer") await this.envoyerMessage(auteur, message, g.id);
    await this.noter(acteur, { cible: { type: "graff", id: g.id, nom: `Graff de ${g.auteurNom}` }, action, ...(motif ? { motif } : {}), ...(message ? { message } : {}) });
    return { ok: true };
  }

  static readonly ACTIONS_JOUEUR = [
    "avertir",
    "retirer_vote",
    "rendre_vote",
    "suspendre",
    "lever_suspension",
    "bannir",
    "debannir",
    "nommer_moderateur",
    "retirer_moderateur",
    "annuler_signalements",
    "retablir_signalements",
    "classer",
  ] as const;

  /** Action de l'admin sur un joueur, avec le message (déjà rédigé) qui lui est envoyé. */
  async agirJoueur(
    acteurId: string,
    joueurId: string,
    action: (typeof CoeurMur.ACTIONS_JOUEUR)[number],
    options: { jours?: number; motif?: string; message?: Modele | null } = {},
  ): Promise<Resultat<object>> {
    const acteur = this.joueurs.get(acteurId);
    if (acteur?.role !== "admin" || acteur.banni) return { ok: false, motif: "Réservé aux admins." };
    const j = this.joueurs.get(joueurId);
    if (!j) return { ok: false, motif: "Joueur introuvable." };
    if (j.id === acteur.id && ["bannir", "suspendre", "retirer_moderateur"].includes(action)) return { ok: false, motif: "Pas sur toi-même." };
    const message = options.message && options.message.texte.trim() ? options.message : null;
    const t = this.maintenant();
    let details: string | undefined;

    switch (action) {
      case "avertir":
        if (!message) return { ok: false, motif: "Un avertissement a besoin d'un message." };
        break;
      case "retirer_vote":
        j.voteRetire = true;
        break;
      case "rendre_vote":
        delete j.voteRetire;
        break;
      case "suspendre": {
        const jours = Math.round(Number(options.jours));
        if (!(jours >= 1 && jours <= 365)) return { ok: false, motif: "Durée de suspension invalide (1 à 365 jours)." };
        j.suspenduJusqua = t + jours * JOUR;
        details = `${jours} jour(s)`;
        break;
      }
      case "lever_suspension":
        delete j.suspenduJusqua;
        break;
      case "bannir":
        if (j.role === "admin") return { ok: false, motif: "On ne bannit pas un admin." };
        j.banni = true;
        if (j.role) delete j.role;
        break;
      case "debannir":
        delete j.banni;
        break;
      case "nommer_moderateur":
        if (j.banni) return { ok: false, motif: "Ce joueur est banni." };
        if (j.role !== "admin") j.role = "moderateur";
        break;
      case "retirer_moderateur":
        if (j.role !== "moderateur") return { ok: false, motif: "Ce joueur n'est pas modérateur." };
        delete j.role;
        break;
      case "annuler_signalements": {
        // Ses signalements ne comptent plus, même ceux déjà faits (les graffs masqués restent à juger par l'admin).
        j.signalementsAnnules = true;
        for (const g of this.graffs) {
          const m = g.moderation;
          if (!m?.signalements.some((s) => s.par === j.id && s.poids > 0)) continue;
          for (const s of m.signalements) if (s.par === j.id) s.poids = 0;
          m.score = m.signalements.reduce((a, s) => a + s.poids, 0);
          if (m.score === 0) delete m.scoreDepuis;
          await this.depot.ecrireGraff(g);
        }
        break;
      }
      case "retablir_signalements":
        delete j.signalementsAnnules;
        break;
      case "classer":
        j.signalementsTraitesLe = t;
        break;
      default:
        return { ok: false, motif: "Action inconnue." };
    }
    if (message) await this.envoyerMessage(j, message);
    else await this.depot.ecrireJoueur(j);
    await this.noter(acteur, { cible: { type: "joueur", id: j.id, nom: j.nom }, action, ...(options.motif ? { motif: String(options.motif).slice(0, 200) } : {}), ...(message ? { message } : {}), ...(details ? { details } : {}) });
    return { ok: true };
  }

  /** Change des paramètres du jeu, sans redéployer. Chaque changement est noté au journal. */
  async changerParametres(acteurId: string, valeurs: Record<string, unknown>): Promise<Resultat<{ parametres: Parametres }>> {
    const acteur = this.joueurs.get(acteurId);
    if (acteur?.role !== "admin" || acteur.banni) return { ok: false, motif: "Réservé aux admins." };
    const propres: Partial<Record<keyof Parametres, unknown>> = {};
    const changes: string[] = [];
    for (const [cle, valeur] of Object.entries(valeurs ?? {})) {
      if (!(cle in PARAMETRES_PAR_DEFAUT)) return { ok: false, motif: `Paramètre inconnu : ${cle}.` };
      const k = cle as keyof Parametres;
      if (PARAMETRES_FIGES.includes(k)) return { ok: false, motif: `${cle} ne peut pas changer sur un mur déjà peint.` };
      const defaut = PARAMETRES_PAR_DEFAUT[k];
      if (typeof defaut === "number") {
        if (typeof valeur !== "number" || !Number.isFinite(valeur) || valeur < 0) return { ok: false, motif: `${cle} : un nombre positif est attendu.` };
      } else if (k === "MODE_VALIDATION") {
        if (!["nouveaux", "tous", "aucun"].includes(valeur as string)) return { ok: false, motif: "MODE_VALIDATION : nouveaux, tous ou aucun." };
      } else if (k === "FUSEAU_HORAIRE") {
        try {
          new Intl.DateTimeFormat("fr", { timeZone: String(valeur) });
        } catch {
          return { ok: false, motif: "Fuseau horaire inconnu." };
        }
      }
      if (this.P[k] !== valeur) {
        changes.push(`${cle} : ${String(this.P[k])} → ${String(valeur)}`);
        propres[k] = valeur;
      }
    }
    if (!changes.length) return { ok: true, parametres: this.P };
    const stockes = { ...((await this.depot.lireReglage<Partial<Parametres>>("parametres")) ?? {}), ...propres };
    await this.depot.ecrireReglage("parametres", stockes);
    Object.assign(this.P, propres);
    await this.noter(acteur, { cible: { type: "parametres", id: "parametres" }, action: "changer_parametres", details: changes.join(" ; ") });
    return { ok: true, parametres: this.P };
  }

  async changerModele(acteurId: string, cle: string, modele: Modele): Promise<Resultat<object>> {
    const acteur = this.joueurs.get(acteurId);
    if (acteur?.role !== "admin" || acteur.banni) return { ok: false, motif: "Réservé aux admins." };
    if (!(cle in MODELES_PAR_DEFAUT)) return { ok: false, motif: "Modèle inconnu." };
    const titre = String(modele?.titre ?? "").trim().slice(0, 120), texte = String(modele?.texte ?? "").trim().slice(0, 2000);
    if (!titre || !texte) return { ok: false, motif: "Titre et texte obligatoires." };
    this.modeles[cle] = { titre, texte };
    const stockes = { ...((await this.depot.lireReglage<Record<string, Modele>>("modeles")) ?? {}), [cle]: { titre, texte } };
    await this.depot.ecrireReglage("modeles", stockes);
    await this.noter(acteur, { cible: { type: "modele", id: cle }, action: "changer_modele", details: titre });
    return { ok: true };
  }
}
