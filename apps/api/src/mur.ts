// Durable Object « Mur » : un exemplaire par mur. Il garde graffs et joueurs
// dans sa base SQLite, applique les règles (cœur partagé avec le mode local)
// et prévient en direct les pages ouvertes (WebSocket en veille quand
// personne ne parle, pour ne pas consommer de calcul).

import { DurableObject } from "cloudflare:workers";
import { CoeurMur, nettoyerNom, type Depot, type EnregistrementGraff, type Joueur } from "@graff-wall/serveur";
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
  }
  async chargerGraffs() {
    return this.sql.exec<{ donnees: string }>(`SELECT donnees FROM graffs WHERE statut = 'actif' ORDER BY publie_le`).toArray().map((r) => JSON.parse(r.donnees) as EnregistrementGraff);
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

export class Mur extends DurableObject {
  private readonly coeur: CoeurMur;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.coeur = new CoeurMur(mur, assemblerParametres(), new DepotSql(ctx.storage.sql), Date.now, (m) => this.diffuser(m));
    void ctx.blockConcurrencyWhile(() => this.coeur.charger());
  }

  private diffuser(m: MessageDirect): void {
    const texte = JSON.stringify(m.type === "graff_publie" ? { ...m, graff: pourEnvoi(m.graff) } : m);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(texte);
      } catch {
        // page partie entre-temps
      }
    }
  }

  async fetch(requete: Request): Promise<Response> {
    const url = new URL(requete.url);
    const joueur = requete.headers.get("x-joueur") ?? "";
    const route = `${requete.method} ${url.pathname}`;

    if (route === "GET /direct") {
      if (requete.headers.get("upgrade") !== "websocket") return new Response("WebSocket attendu", { status: 426 });
      const { 0: client, 1: serveur } = new WebSocketPair();
      this.ctx.acceptWebSocket(serveur);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (route === "POST /joueurs") {
      const { id, nom } = await requete.json<{ id: string; nom: string }>();
      const propre = nettoyerNom(nom);
      if (!propre || typeof id !== "string") return json({ ok: false, motif: "Pseudo invalide." }, 400);
      const j = await this.coeur.creerJoueur(propre, id);
      return json({ ok: true, id: j.id, nom: j.nom });
    }

    if (!this.coeur.joueur(joueur)) return json({ ok: false, motif: "Session inconnue : reconnecte-toi." }, 401);

    if (route === "GET /etat") return json({ ...(await this.coeur.etat(joueur)), parametres: this.coeur.P });

    if (route === "GET /graffs") return json({ graffs: (await this.coeur.graffsActifs()).map(pourEnvoi) });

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
