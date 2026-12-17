// Durable Object « Mur » : un exemplaire par mur. Il garde graffs et joueurs
// dans sa base SQLite, applique les règles (cœur partagé avec le mode local)
// et prévient en direct les pages ouvertes (WebSocket en veille quand
// personne ne parle, pour ne pas consommer de calcul).

import { DurableObject } from "cloudflare:workers";
import { CoeurMur, nettoyerNom, STATUTS_EN_MEMOIRE, traiterConsole, type Decision, type Depot, type EnregistrementGraff, type Joueur, type RequeteConsole } from "@graff-wall/serveur";
import {
  assemblerParametres,
  compacterTraces,
  deplierTraces,
  type ConfigMur,
  type GraffPublie,
  type MessageDirect,
  type Trace,
} from "@graff-wall/shared";
import murJson from "../../../config/wall.json";

const mur = murJson as unknown as ConfigMur;

function json(donnees: unknown, statut = 200): Response {
  return new Response(JSON.stringify(donnees), { status: statut, headers: { "content-type": "application/json; charset=utf-8" } });
}

/** Ce qui part sur le réseau : les tracés en binaire compact. */
function pourEnvoi(g: GraffPublie) {
  return { ...g, traces: compacterTraces(g.traces) };
}

class DepotSql implements Depot {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS graffs (id TEXT PRIMARY KEY, wall_id TEXT NOT NULL, statut TEXT NOT NULL, publie_le INTEGER NOT NULL, donnees TEXT NOT NULL)`);
    sql.exec(`CREATE INDEX IF NOT EXISTS graffs_statut ON graffs (wall_id, statut)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS traces (id TEXT PRIMARY KEY, donnees TEXT NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS joueurs (id TEXT PRIMARY KEY, donnees TEXT NOT NULL)`);
    // Images calculées par GitHub Actions : aperçus des zones (dézoom) et image de chaque graff (partage).
    // Journal des décisions de l'équipe (rien ne s'efface) et réglages modifiés depuis la console.
    sql.exec(`CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, le INTEGER NOT NULL, donnees TEXT NOT NULL)`);
    sql.exec(`CREATE INDEX IF NOT EXISTS decisions_le ON decisions (le)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, donnees TEXT NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS apercus (cle TEXT PRIMARY KEY, type TEXT NOT NULL, mime TEXT NOT NULL, signature TEXT NOT NULL, maj_le INTEGER NOT NULL, donnees BLOB NOT NULL)`);
  }
  async chargerGraffs() {
    const statuts = STATUTS_EN_MEMOIRE.map((s) => `'${s}'`).join(", ");
    return this.sql.exec<{ donnees: string }>(`SELECT donnees FROM graffs WHERE statut IN (${statuts}) ORDER BY publie_le`).toArray().map((r) => JSON.parse(r.donnees) as EnregistrementGraff);
  }
  async lireGraff(id: string) {
    const r = this.sql.exec<{ donnees: string }>(`SELECT donnees FROM graffs WHERE id = ?`, id).toArray()[0];
    return r ? (JSON.parse(r.donnees) as EnregistrementGraff) : undefined;
  }
  async effacerTraces(id: string) {
    this.sql.exec(`DELETE FROM traces WHERE id = ?`, id);
  }
  async ajouterDecision(d: Decision) {
    this.sql.exec(`INSERT INTO decisions (id, le, donnees) VALUES (?, ?, ?)`, d.id, d.le, JSON.stringify(d));
  }
  async lireDecisions(limite: number, avant?: number) {
    return this.sql
      .exec<{ donnees: string }>(`SELECT donnees FROM decisions WHERE le < ? ORDER BY le DESC LIMIT ?`, avant ?? Number.MAX_SAFE_INTEGER, limite)
      .toArray()
      .map((r) => JSON.parse(r.donnees) as Decision);
  }
  async lireReglage<T>(cle: string) {
    const r = this.sql.exec<{ donnees: string }>(`SELECT donnees FROM reglages WHERE cle = ?`, cle).toArray()[0];
    return r ? (JSON.parse(r.donnees) as T) : undefined;
  }
  async ecrireReglage(cle: string, valeur: unknown) {
    this.sql.exec(`INSERT OR REPLACE INTO reglages (cle, donnees) VALUES (?, ?)`, cle, JSON.stringify(valeur));
  }
  async chargerJoueurs() {
    return this.sql.exec<{ donnees: string }>(`SELECT donnees FROM joueurs`).toArray().map((r) => JSON.parse(r.donnees) as Joueur);
  }
  async ecrireGraff(g: EnregistrementGraff) {
    this.sql.exec(`INSERT OR REPLACE INTO graffs (id, wall_id, statut, publie_le, donnees) VALUES (?, ?, ?, ?, ?)`, g.id, g.wallId, g.statut, g.publieLe, JSON.stringify(g));
  }
  async ecrireTraces(id: string, traces: Trace[]) {
    this.sql.exec(`INSERT OR REPLACE INTO traces (id, donnees) VALUES (?, ?)`, id, JSON.stringify(compacterTraces(traces)));
  }
  async lireTraces(id: string) {
    const r = this.sql.exec<{ donnees: string }>(`SELECT donnees FROM traces WHERE id = ?`, id).toArray()[0];
    return r ? deplierTraces(JSON.parse(r.donnees)) : undefined;
  }
  async ecrireJoueur(j: Joueur) {
    this.sql.exec(`INSERT OR REPLACE INTO joueurs (id, donnees) VALUES (?, ?)`, j.id, JSON.stringify(j));
  }
}

const TAILLE_MAX_APERCU = 1_500_000;
const MIMES = ["image/jpeg", "image/png", "image/webp"];

export class Mur extends DurableObject {
  private readonly coeur: CoeurMur;
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.coeur = new CoeurMur(mur, assemblerParametres(), new DepotSql(ctx.storage.sql), Date.now, (m) => this.diffuser(m));
    void ctx.blockConcurrencyWhile(() => this.coeur.charger());
  }

  /** Envoie un message à toutes les pages ouvertes ; un graff sous bâche n'est envoyé en clair qu'à son auteur. */
  private diffuser(m: MessageDirect): void {
    const envoyer = (ws: WebSocket, texte: string) => {
      try {
        ws.send(texte);
      } catch {
        // page partie entre-temps
      }
    };
    if (m.type === "graff_publie" && m.graff.statut === "en_attente") {
      const clair = JSON.stringify({ ...m, graff: pourEnvoi(m.graff) });
      const bache = JSON.stringify({ ...m, graff: { ...m.graff, traces: [] } });
      for (const ws of this.ctx.getWebSockets()) envoyer(ws, this.ctx.getTags(ws).includes(m.graff.auteurId) ? clair : bache);
      return;
    }
    const texte = JSON.stringify(m.type === "graff_publie" ? { ...m, graff: pourEnvoi(m.graff) } : m);
    for (const ws of this.ctx.getWebSockets()) envoyer(ws, texte);
  }

  async fetch(requete: Request): Promise<Response> {
    const url = new URL(requete.url);
    const joueur = requete.headers.get("x-joueur") ?? "";
    const route = `${requete.method} ${url.pathname}`;
    this.coeur.adresse ||= requete.headers.get("x-origine") ?? "";

    if (route === "GET /direct") {
      if (requete.headers.get("upgrade") !== "websocket") return new Response("WebSocket attendu", { status: 426 });
      const { 0: client, 1: serveur } = new WebSocketPair();
      // L'étiquette (le joueur) sert à n'envoyer un graff sous bâche en clair qu'à son auteur.
      this.ctx.acceptWebSocket(serveur, joueur ? [joueur] : []);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (route === "POST /joueurs") {
      const { id, nom } = await requete.json<{ id: string; nom: string }>();
      const propre = nettoyerNom(nom);
      if (!propre || typeof id !== "string") return json({ ok: false, motif: "Pseudo invalide." }, 400);
      const j = await this.coeur.creerJoueur(propre, id);
      return json({ ok: true, id: j.id, nom: j.nom });
    }

    // ---------- Routes publiques (aperçus pour les réseaux sociaux) ----------
    const fiche = /^GET \/fiche\/([\w-]{1,64})$/.exec(route);
    if (fiche) {
      const f = this.coeur.fichesVisibles().find((g) => g.id === fiche[1] && g.statut === "actif");
      return f ? json({ auteurNom: f.auteurNom, immunityEnd: f.immunityEnd, likes: f.likes, maintenant: Date.now() }) : json({ ok: false }, 404);
    }
    const image = /^GET \/apercu\/((?:zone|graff):[\w-]{1,64})$/.exec(route);
    if (image) {
      const r = this.sql.exec<{ mime: string; donnees: ArrayBuffer }>(`SELECT mime, donnees FROM apercus WHERE cle = ?`, image[1]!).toArray()[0];
      return r ? new Response(r.donnees, { headers: { "content-type": r.mime, "cache-control": "public, max-age=600" } }) : new Response(null, { status: 404 });
    }
    if (route === "GET /apercus") {
      const zones = this.sql.exec<{ cle: string; maj_le: number; signature: string }>(`SELECT cle, maj_le, signature FROM apercus WHERE type = 'zone'`).toArray();
      return json({ zones: zones.map((z) => ({ zone: z.cle.slice(5), majLe: z.maj_le, graffs: z.signature ? z.signature.split(",").map((x) => x.split("@")[0]) : [] })) });
    }

    // ---------- Robot de rendu (GitHub Actions), authentifié par le Worker ----------
    if (route === "GET /robot/graffs") {
      const signatures = Object.fromEntries(this.sql.exec<{ cle: string; signature: string }>(`SELECT cle, signature FROM apercus`).toArray().map((r) => [r.cle, r.signature]));
      return json({ maintenant: Date.now(), parametres: this.coeur.P, graffs: (await this.coeur.graffsAffiches()).map(pourEnvoi), signatures });
    }
    const depot = /^PUT \/robot\/apercu\/((zone|graff):[\w-]{1,64})$/.exec(route);
    if (depot) {
      const mime = requete.headers.get("content-type") ?? "";
      const donnees = await requete.arrayBuffer();
      if (!MIMES.includes(mime) || donnees.byteLength === 0 || donnees.byteLength > TAILLE_MAX_APERCU) return json({ ok: false, motif: "Image refusée." }, 400);
      this.sql.exec(
        `INSERT OR REPLACE INTO apercus (cle, type, mime, signature, maj_le, donnees) VALUES (?, ?, ?, ?, ?, ?)`,
        depot[1]!, depot[2]!, mime, (requete.headers.get("x-signature") ?? "").slice(0, 200_000), Date.now(), donnees,
      );
      return json({ ok: true });
    }

    if (!this.coeur.joueur(joueur)) return json({ ok: false, motif: "Session inconnue : reconnecte-toi." }, 401);

    if (route === "GET /etat") return json({ ...(await this.coeur.etat(joueur)), parametres: this.coeur.P });

    if (route === "GET /graffs") return json({ graffs: (await this.coeur.graffsVisibles(joueur)).map(pourEnvoi) });

    if (route === "POST /graffs") {
      const corps = await requete.json<Record<string, unknown>>().catch(() => undefined);
      let traces: Trace[];
      try {
        traces = deplierTraces(corps?.traces);
      } catch {
        return json({ ok: false, motif: "Graff mal formé." }, 400);
      }
      const r = await this.coeur.publier(joueur, { ...(corps as object), traces } as never);
      return r.ok ? json({ ok: true, graff: pourEnvoi(r.graff) }) : json(r, 409);
    }

    const vote = /^POST \/vote\/([\w-]{1,64})$/.exec(route);
    if (vote) {
      const corps = await requete.json<{ sens?: string }>().catch(() => ({}) as { sens?: string });
      const r = await this.coeur.voter(joueur, vote[1]!, corps.sens as "like" | "dislike");
      return json(r, r.ok ? 200 : 409);
    }

    // ---------- Modération côté joueurs ----------
    const corps = async () => (await requete.json<Record<string, unknown>>().catch(() => ({}))) as Record<string, unknown>;
    const reponse = (r: { ok: boolean }) => json(r, r.ok ? 200 : 409);

    const signal = /^POST \/signaler\/([\w-]{1,64})$/.exec(route);
    if (signal) return reponse(await this.coeur.signalerGraff(joueur, signal[1]!, (await corps()).motif as never));
    const signalJoueur = /^POST \/signaler-joueur\/([\w-]{1,64})$/.exec(route);
    if (signalJoueur) return reponse(await this.coeur.signalerJoueur(joueur, signalJoueur[1]!, (await corps()).motif as never));
    const contestation = /^POST \/contester\/([\w-]{1,64})$/.exec(route);
    if (contestation) {
      const c = await corps();
      return reponse(await this.coeur.contester(joueur, contestation[1]!, c.raison as never, String(c.message ?? "")));
    }
    if (route === "GET /messages") return json({ ok: true, messages: this.coeur.lireMessages(joueur) });
    if (route === "POST /messages/lus") {
      await this.coeur.marquerLus(joueur);
      return json({ ok: true });
    }

    // ---------- Console (le rôle est vérifié par le cœur) ----------
    if (route === "POST /console") {
      const c = await corps();
      if (typeof c.action !== "string") return json({ ok: false, motif: "Action manquante." }, 400);
      return reponse(await traiterConsole(this.coeur, joueur, c as RequeteConsole));
    }
    // Le Worker a déjà vérifié le code CODE_ADMIN.
    if (route === "POST /devenir-admin") return reponse(await this.coeur.devenirAdmin(joueur));

    return json({ ok: false, motif: "Route inconnue." }, 404);
  }

  async webSocketMessage(): Promise<void> {
    // Les pages n'envoient rien : likes et publications passent par l'API HTTP.
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, "fin");
    } catch {
      // déjà fermée
    }
  }
}
