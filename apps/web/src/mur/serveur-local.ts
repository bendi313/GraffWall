// Mode local : le cœur du serveur tourne dans le navigateur, données dans
// IndexedDB. Sert à essayer sans connexion, avec deux joueurs d'essai et une
// horloge que l'on peut avancer pour voir l'immunité et l'usure.

import { estEfface } from "@graff-wall/rules";
import { CoeurMur, type Depot, type EnregistrementGraff, type Joueur } from "@graff-wall/serveur";
import { assemblerParametres, type ConfigMur, type DemandePublication, type GraffPublie, type MessageDirect, type Trace } from "@graff-wall/shared";
import { verrousPour, type ServeurMur } from "./serveur.js";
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
  chargerGraffs: async () => (await stockage.tout<EnregistrementGraff>("graffs")).filter((g) => g.statut === "actif"),
  chargerJoueurs: () => stockage.tout<Joueur>("joueurs"),
  ecrireGraff: async (g) => void (await stockage.ecrire("graffs", g.id, g)),
  ecrireTraces: async (id, t) => void (await stockage.ecrire("traces", id, t)),
  lireTraces: (id) => stockage.lire<Trace[]>("traces", id),
  ecrireJoueur: async (j) => void (await stockage.ecrire("joueurs", j.id, j)),
};

export const JOUEURS_DE_TEST = [
  { id: "joueur-1", nom: "Toi" },
  { id: "joueur-2", nom: "Ton voisin" },
];

export class ServeurLocal implements ServeurMur {
  readonly enLigne = false;
  readonly P = assemblerParametres();
  joueurId = localStorage.getItem("graffwall-joueur") ?? "joueur-1";
  surChangement = () => {};
  private readonly coeur: CoeurMur;
  private cache: GraffPublie[] = [];

  constructor(readonly mur: ConfigMur) {
    this.coeur = new CoeurMur(mur, this.P, depot, horloge.maintenant, (m) => this.recevoir(m));
  }

  get limites() {
    return this.coeur.limites;
  }

  async charger(): Promise<void> {
    await this.coeur.charger();
    for (const t of JOUEURS_DE_TEST) if (!this.coeur.joueur(t.id)) await this.coeur.creerJoueur(t.nom, t.id);
    this.cache = await this.coeur.graffsActifs();
  }

  private recevoir(m: MessageDirect): void {
    if (m.type === "graff_publie") this.cache.push(m.graff);
    else if (m.type === "graff_maj") {
      const g = this.cache.find((x) => x.id === m.maj.id);
      if (g) Object.assign(g, m.maj);
    }
  }

  maintenant(): number {
    return horloge.maintenant();
  }

  graffs(): GraffPublie[] {
    const t = horloge.maintenant();
    return this.cache.filter((g) => !estEfface(g, t, this.P));
  }

  cellulesVerrouillees(): Set<number> {
    return verrousPour(this.cache, this.joueurId, horloge.maintenant(), this.P);
  }

  async etat() {
    return (await this.coeur.etat(this.joueurId))!;
  }

  publier(d: DemandePublication) {
    return this.coeur.publier(this.joueurId, d);
  }

  voter(graffId: string, sens: "like" | "dislike") {
    return this.coeur.voter(this.joueurId, graffId, sens);
  }

  // ---------- Outils d'essai ----------

  choisirJoueur(id: string): void {
    this.joueurId = id;
    localStorage.setItem("graffwall-joueur", id);
  }

  async toutEffacer(): Promise<void> {
    for (const m of ["graffs", "joueurs", "traces"] as const) await stockage.vider(m);
    horloge.remettre();
    await this.charger();
  }
}
