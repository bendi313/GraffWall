// Mode local : le cœur du serveur tourne dans le navigateur, données dans
// IndexedDB. Sert à essayer sans connexion, avec trois joueurs d'essai (une
// admin, un modérateur, un nouveau venu dont les graffs passent sous bâche)
// et une horloge que l'on peut avancer pour voir l'immunité et l'usure.

import { CoeurMur, STATUTS_EN_MEMOIRE, traiterConsole, type Decision, type Depot, type EnregistrementGraff, type Joueur, type RequeteConsole } from "@graff-wall/serveur";
import { assemblerParametres, type ConfigMur, type DemandePublication, type GraffPublie, type MessageDirect, type MotifGraff, type MotifJoueur, type RaisonContestation, type Role, type Trace } from "@graff-wall/shared";
import { estVisible, parAffichage, verrousPour, type ServeurMur } from "./serveur.js";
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

const depot: Depot = {
  chargerGraffs: async () => (await stockage.tout<EnregistrementGraff>("graffs")).filter((g) => (STATUTS_EN_MEMOIRE as readonly string[]).includes(g.statut)),
  chargerJoueurs: () => stockage.tout<Joueur>("joueurs"),
  lireGraff: (id) => stockage.lire<EnregistrementGraff>("graffs", id),
  ecrireGraff: async (g) => void (await stockage.ecrire("graffs", g.id, g)),
  ecrireTraces: async (id, t) => void (await stockage.ecrire("traces", id, t)),
  lireTraces: (id) => stockage.lire<Trace[]>("traces", id),
  effacerTraces: async (id) => void (await stockage.effacer("traces", id)),
  ecrireJoueur: async (j) => void (await stockage.ecrire("joueurs", j.id, j)),
  ajouterDecision: async (d) => {
    const journal = (await stockage.lire<Decision[]>("divers", "journal")) ?? [];
    journal.push(d);
    await stockage.ecrire("divers", "journal", journal);
  },
  lireDecisions: async (limite, avant) =>
    ((await stockage.lire<Decision[]>("divers", "journal")) ?? []).filter((d) => avant === undefined || d.le < avant).sort((a, b) => b.le - a.le).slice(0, limite),
  lireReglage: (cle) => stockage.lire("divers", `reglage:${cle}`),
  ecrireReglage: async (cle, v) => void (await stockage.ecrire("divers", `reglage:${cle}`, v)),
};

export const JOUEURS_DE_TEST: { id: string; nom: string; role?: Role; valides: number }[] = [
  { id: "joueur-1", nom: "Toi", role: "admin", valides: 3 },
  { id: "joueur-2", nom: "Ton voisin", role: "moderateur", valides: 3 },
  { id: "joueur-3", nom: "Nouveau venu", valides: 0 },
];

/** Prévient les autres onglets en mode local (la console et le mur) qu'il faut relire les données. */
const canal = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("graffwall-local");

export class ServeurLocal implements ServeurMur {
  readonly enLigne = false;
  readonly P = assemblerParametres();
  joueurId = localStorage.getItem("graffwall-joueur") ?? "joueur-1";
  surChangement = () => {};
  private readonly coeur: CoeurMur;
  private cache: GraffPublie[] = [];

  constructor(readonly mur: ConfigMur) {
    this.coeur = new CoeurMur(mur, this.P, depot, horloge.maintenant, (m) => this.recevoir(m));
    this.coeur.adresse = location.origin;
    if (canal) canal.onmessage = () => void this.charger().then(() => this.surChangement());
  }

  get limites() {
    return this.coeur.limites;
  }

  async charger(): Promise<void> {
    await this.coeur.charger();
    for (const t of JOUEURS_DE_TEST) {
      const j = this.coeur.joueur(t.id);
      if (!j) await this.coeur.creerJoueur(t.nom, t.id, { role: t.role, valides: t.valides });
      else if (j.role === undefined && t.role && j.valides === undefined) {
        // Joueurs d'essai créés avant l'étape 6 : on leur donne leur rôle.
        Object.assign(j, { role: t.role, valides: t.valides });
        await depot.ecrireJoueur(j);
      }
    }
    this.cache = await this.coeur.graffsVisibles(this.joueurId);
  }

  private recevoir(m: MessageDirect): void {
    if (m.type === "graff_publie") this.cache = [...this.cache.filter((g) => g.id !== m.graff.id), m.graff];
    else if (m.type === "graff_maj") {
      const g = this.cache.find((x) => x.id === m.maj.id);
      if (g) Object.assign(g, m.maj);
    } else if (m.type === "graff_retire") this.cache = this.cache.filter((g) => g.id !== m.id);
  }

  maintenant(): number {
    return horloge.maintenant();
  }

  graffs(): GraffPublie[] {
    const t = horloge.maintenant();
    // Un graff sous bâche n'apparaît en clair qu'à son auteur (comme en ligne).
    return this.cache
      .filter((g) => estVisible(g, t, this.P))
      .map((g) => (g.statut === "en_attente" && g.auteurId !== this.joueurId ? { ...g, traces: [] } : g))
      .sort(parAffichage);
  }

  cellulesVerrouillees(): Set<number> {
    return verrousPour(this.cache, this.joueurId, horloge.maintenant(), this.P);
  }

  async etat() {
    return (await this.coeur.etat(this.joueurId))!;
  }

  private prevenir<T>(r: T): T {
    canal?.postMessage("maj");
    return r;
  }

  async publier(d: DemandePublication) {
    return this.prevenir(await this.coeur.publier(this.joueurId, d));
  }

  async voter(graffId: string, sens: "like" | "dislike") {
    return this.prevenir(await this.coeur.voter(this.joueurId, graffId, sens));
  }

  async signaler(graffId: string, motif: MotifGraff) {
    return this.prevenir(await this.coeur.signalerGraff(this.joueurId, graffId, motif));
  }

  async signalerJoueur(joueurId: string, motif: MotifJoueur) {
    return this.prevenir(await this.coeur.signalerJoueur(this.joueurId, joueurId, motif));
  }

  async contester(graffId: string, raison: RaisonContestation, message: string) {
    return this.prevenir(await this.coeur.contester(this.joueurId, graffId, raison, message));
  }

  async messages() {
    return this.coeur.lireMessages(this.joueurId);
  }

  async marquerLus() {
    await this.coeur.marquerLus(this.joueurId);
  }

  /** La console locale relit tout avant chaque demande : le mur a pu changer dans l'autre onglet. */
  async console(r: RequeteConsole) {
    await this.charger();
    const res = await traiterConsole(this.coeur, this.joueurId, r);
    if (res.ok && !["moi", "tableau", "file", "cas", "joueur", "joueurs", "moderateurs", "a_valider", "variables", "parametres", "modeles", "journal"].includes(r.action)) {
      this.prevenir(undefined);
      this.cache = await this.coeur.graffsVisibles(this.joueurId);
    }
    return res;
  }

  // ---------- Outils d'essai ----------

  choisirJoueur(id: string): void {
    this.joueurId = id;
    localStorage.setItem("graffwall-joueur", id);
    void this.coeur.graffsVisibles(id).then((g) => {
      this.cache = g;
      this.surChangement();
    });
  }

  async toutEffacer(): Promise<void> {
    for (const m of ["graffs", "joueurs", "traces", "divers"] as const) {
      if (m === "divers") {
        for (const cle of ["journal", "reglage:parametres", "reglage:modeles"]) await stockage.effacer("divers", cle);
      } else await stockage.vider(m);
    }
    horloge.remettre();
    Object.assign(this.P, assemblerParametres());
    await this.charger();
    this.prevenir(undefined);
  }
}
