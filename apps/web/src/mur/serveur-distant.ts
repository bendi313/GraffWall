// Le vrai serveur, sur Cloudflare : actions par HTTP (/api/...), nouvelles du
// mur en direct par WebSocket. La page ne décide de rien : elle affiche ce que
// le serveur a accepté.

import {
  compacterTraces,
  deplierTraces,
  MUR_PRINCIPAL,
  type DemandePublication,
  type FicheGraff,
  type GraffPublie,
  type MajGraff,
  type MessageDirect,
  type MessageJoueur,
  type MotifGraff,
  type MotifJoueur,
  type Parametres,
  type RaisonContestation,
  type TraceCompacte,
} from "@graff-wall/shared";
import type { RequeteConsole } from "@graff-wall/serveur";
import { estVisible, parAffichage, verrousPour, type EtatJoueur, type Resultat, type ServeurMur } from "./serveur.js";

type GraffRecu = FicheGraff & { traces: TraceCompacte[] };
const deplier = (g: GraffRecu): GraffPublie => ({ ...g, traces: deplierTraces(g.traces) });

async function appeler<T>(chemin: string, options?: { methode?: string; corps?: unknown }): Promise<{ statut: number; donnees: T; date: number | undefined }> {
  const r = await fetch(chemin, {
    method: options?.methode ?? "GET",
    headers: options?.corps === undefined ? {} : { "content-type": "application/json" },
    body: options?.corps === undefined ? undefined : JSON.stringify(options.corps),
    credentials: "same-origin",
  });
  const date = r.headers.get("date");
  const donnees = (await r.json().catch(() => ({ ok: false, motif: `Erreur du serveur (${r.status}).` }))) as T;
  return { statut: r.status, donnees, date: date ? Date.parse(date) : undefined };
}

/** Le serveur en ligne répond-il ? (Sinon la page passe en mode local.) */
export async function serveurEnLigne(): Promise<{ surInvitation: boolean } | undefined> {
  try {
    const r = await fetch("/api/sante", { signal: AbortSignal.timeout(4000) });
    const d = r.ok ? ((await r.json()) as { graffwall?: boolean; surInvitation?: boolean }) : undefined;
    return d?.graffwall ? { surInvitation: Boolean(d.surInvitation) } : undefined;
  } catch {
    return undefined;
  }
}

/** Ouvre une session : pseudo, et code d'invitation pendant l'alpha. Renvoie un motif d'erreur, ou rien si c'est bon. */
export async function ouvrirSession(nom: string, code: string): Promise<string | undefined> {
  const r = await appeler<{ ok: boolean; motif?: string }>("/api/session", { methode: "POST", corps: { nom, code } });
  return r.donnees.ok ? undefined : (r.donnees.motif ?? "Erreur inconnue.");
}

export class ServeurDistant implements ServeurMur {
  readonly enLigne = true;
  surChangement = () => {};
  /** Écart entre l'horloge du serveur et celle de l'appareil. */
  private ecart = 0;
  private cache = new Map<string, GraffPublie>();
  private direct: WebSocket | undefined;

  private constructor(
    readonly P: Parametres,
    readonly joueurId: string,
    readonly nom: string,
    private readonly largeurMur: number,
    private readonly hauteurMur: number,
  ) {}

  /** Se connecte. Renvoie undefined s'il faut d'abord ouvrir une session. */
  static async connecter(largeurMur: number, hauteurMur: number): Promise<ServeurDistant | undefined> {
    const r = await appeler<EtatJoueur & { parametres: Parametres }>("/api/me");
    if (r.statut === 401) return undefined;
    if (r.statut !== 200) throw new Error((r.donnees as unknown as { motif?: string }).motif ?? "Serveur indisponible.");
    const s = new ServeurDistant(r.donnees.parametres, r.donnees.id, r.donnees.nom, largeurMur, hauteurMur);
    if (r.date) s.ecart = r.date - Date.now();
    await s.recharger();
    s.ouvrirDirect();
    return s;
  }

  get limites() {
    return { largeur: this.largeurMur / this.P.TAILLE_CELLULE, hauteur: this.hauteurMur / this.P.TAILLE_CELLULE };
  }

  private async recharger(): Promise<void> {
    const r = await appeler<{ graffs: GraffRecu[] }>(`/api/murs/${MUR_PRINCIPAL}/graffs`);
    if (r.statut !== 200) return;
    this.cache = new Map(r.donnees.graffs.map((g) => [g.id, deplier(g)]));
  }

  private ouvrirDirect(): void {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/murs/${MUR_PRINCIPAL}/direct`);
    this.direct = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as MessageDirect;
      if (m.type === "graff_publie") {
        // Un graff validé remplace sa bâche : l'affichage le redessine (son statut change).
        const g = deplier(m.graff as unknown as GraffRecu);
        this.cache.set(g.id, g);
      } else if (m.type === "graff_maj") {
        const g = this.cache.get(m.maj.id);
        if (g) Object.assign(g, m.maj);
      } else if (m.type === "graff_retire") this.cache.delete(m.id);
      this.surChangement();
    };
    ws.onclose = () => {
      if (this.direct !== ws) return;
      // Connexion perdue (réseau, mise en veille) : on se reconnecte et on relit tout le mur.
      setTimeout(() => {
        void this.recharger().then(() => this.surChangement());
        this.ouvrirDirect();
      }, 3000);
    };
  }

  /** Le direct est-il ouvert ? (pour les tests) */
  get connecte(): boolean {
    return this.direct?.readyState === WebSocket.OPEN;
  }

  maintenant(): number {
    return Date.now() + this.ecart;
  }

  graffs(): GraffPublie[] {
    const t = this.maintenant();
    return [...this.cache.values()].filter((g) => estVisible(g, t, this.P)).sort(parAffichage);
  }

  cellulesVerrouillees(): Set<number> {
    return verrousPour([...this.cache.values()], this.joueurId, this.maintenant(), this.P);
  }

  /** Aperçus des zones disponibles (vue de loin), calculés par le robot de rendu. */
  async apercus(): Promise<{ zone: string; majLe: number; graffs: string[] }[]> {
    const r = await appeler<{ zones: { zone: string; majLe: number; graffs: string[] }[] }>("/api/apercus");
    return r.statut === 200 ? r.donnees.zones : [];
  }

  async etat(): Promise<EtatJoueur> {
    const e = (await appeler<EtatJoueur & { parametres?: Parametres }>("/api/me")).donnees;
    // Les réglages changés dans la console arrivent ici, sans recharger la page.
    if (e.parametres) Object.assign(this.P, e.parametres);
    return e;
  }

  async publier(d: DemandePublication): Promise<Resultat<{ graff: GraffPublie }>> {
    const r = await appeler<Resultat<{ graff: GraffRecu }>>(`/api/murs/${MUR_PRINCIPAL}/graffs`, {
      methode: "POST",
      corps: { origine: d.origine, graine: d.graine, cellules: d.cellules, traces: compacterTraces(d.traces), ...(d.fond ? { fond: d.fond } : {}) },
    });
    if (!r.donnees.ok) return r.donnees;
    const g = deplier(r.donnees.graff);
    this.cache.set(g.id, g);
    return { ok: true, graff: g };
  }

  async voter(graffId: string, sens: "like" | "dislike") {
    const r = await appeler<Resultat<{ maj: MajGraff }>>(`/api/graffs/${graffId}/vote`, { methode: "POST", corps: { sens } });
    if (r.donnees.ok) {
      const g = this.cache.get(graffId);
      if (g) Object.assign(g, r.donnees.maj);
    }
    return r.donnees;
  }

  async signaler(graffId: string, motif: MotifGraff) {
    return (await appeler<Resultat<{ masque: boolean }>>(`/api/graffs/${graffId}/report`, { methode: "POST", corps: { motif } })).donnees;
  }

  async signalerJoueur(joueurId: string, motif: MotifJoueur) {
    return (await appeler<Resultat<object>>(`/api/joueurs/${joueurId}/report`, { methode: "POST", corps: { motif } })).donnees;
  }

  async contester(graffId: string, raison: RaisonContestation, message: string) {
    return (await appeler<Resultat<object>>(`/api/graffs/${graffId}/contestation`, { methode: "POST", corps: { raison, message } })).donnees;
  }

  async messages(): Promise<MessageJoueur[]> {
    const r = await appeler<{ messages?: MessageJoueur[] }>("/api/messages");
    return r.donnees.messages ?? [];
  }

  async marquerLus(): Promise<void> {
    await appeler("/api/messages/lus", { methode: "POST", corps: {} });
  }

  console(r: RequeteConsole) {
    return consoleEnLigne(r);
  }
}

/** Demande à la console en ligne (le rôle est vérifié par le serveur). */
export async function consoleEnLigne(r: RequeteConsole): Promise<Resultat<Record<string, unknown>>> {
  return (await appeler<Resultat<Record<string, unknown>>>("/api/console", { methode: "POST", corps: r })).donnees;
}

/** Devenir admin avec le code CODE_ADMIN. */
export async function devenirAdmin(code: string): Promise<Resultat<object>> {
  return (await appeler<Resultat<object>>("/api/console/admin", { methode: "POST", corps: { code } })).donnees;
}
