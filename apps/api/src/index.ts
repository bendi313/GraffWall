// Worker d'entrée. Les fichiers du site (apps/web/dist) sont servis directement
// par Cloudflare, sans passer ici. Ce code ne reçoit que /api/... : il vérifie
// le jeton du joueur, puis transmet au Durable Object du mur.

import { nettoyerNom } from "@graff-wall/serveur";
import { MUR_PRINCIPAL } from "@graff-wall/shared";
import { signerJeton, verifierJeton } from "./jeton.js";
import type { Mur } from "./mur.js";

export { Mur } from "./mur.js";

interface Env {
  MUR: DurableObjectNamespace<Mur>;
  SECRET_JETON?: string;
  CODE_ALPHA?: string;
}

const COOKIE = "gw_jeton";
const TAILLE_MAX_REQUETE = 2_000_000;

function json(donnees: unknown, statut = 200, entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(donnees), { status: statut, headers: { "content-type": "application/json; charset=utf-8", ...entetes } });
}

function lireCookie(requete: Request, nom: string): string | undefined {
  for (const morceau of (requete.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = morceau.trim().split("=");
    if (k === nom) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export default {
  async fetch(requete: Request, env: Env): Promise<Response> {
    const url = new URL(requete.url);
    const chemin = url.pathname;
    if (!chemin.startsWith("/api/")) return new Response("Page introuvable", { status: 404 });
    if (!env.SECRET_JETON) return json({ ok: false, motif: "Serveur pas encore configuré (SECRET_JETON manquant)." }, 500);
    if (Number(requete.headers.get("content-length") ?? 0) > TAILLE_MAX_REQUETE) return json({ ok: false, motif: "Envoi trop gros." }, 413);

    const stub = env.MUR.get(env.MUR.idFromName(MUR_PRINCIPAL));
    const versMur = (methode: string, route: string, joueur: string, corps?: BodyInit | null) =>
      stub.fetch(new Request(`https://mur${route}`, { method: methode, headers: { "x-joueur": joueur, "content-type": "application/json" }, body: corps ?? null }));

    if (chemin === "/api/sante") return json({ graffwall: true, surInvitation: Boolean(env.CODE_ALPHA) });

    if (chemin === "/api/session" && requete.method === "POST") {
      const corps = await requete.json<{ nom?: string; code?: string }>().catch(() => ({}) as { nom?: string; code?: string });
      if (env.CODE_ALPHA && (corps.code ?? "").trim().toLowerCase() !== env.CODE_ALPHA.trim().toLowerCase()) {
        return json({ ok: false, motif: "Code d'invitation incorrect." }, 403);
      }
      const nom = nettoyerNom(corps.nom);
      if (!nom) return json({ ok: false, motif: "Choisis un pseudo de 2 à 20 caractères." }, 400);
      const id = crypto.randomUUID();
      const r = await versMur("POST", "/joueurs", "", JSON.stringify({ id, nom }));
      if (!r.ok) return r;
      const jeton = await signerJeton(id, env.SECRET_JETON);
      const securise = url.protocol === "https:" ? "; Secure" : "";
      return json({ ok: true, id, nom }, 200, {
        "set-cookie": `${COOKIE}=${encodeURIComponent(jeton)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${securise}`,
      });
    }

    const joueur = await verifierJeton(lireCookie(requete, COOKIE), env.SECRET_JETON);
    if (!joueur) return json({ ok: false, motif: "Pas de session : entre ton pseudo." }, 401);

    const murRoute = new RegExp(`^/api/murs/${MUR_PRINCIPAL}/(graffs|direct)$`).exec(chemin);
    if (chemin === "/api/me" && requete.method === "GET") return versMur("GET", "/etat", joueur);
    if (murRoute?.[1] === "graffs" && requete.method === "GET") return versMur("GET", "/graffs", joueur);
    if (murRoute?.[1] === "graffs" && requete.method === "POST") return versMur("POST", "/graffs", joueur, requete.body);
    if (murRoute?.[1] === "direct") return stub.fetch(new Request("https://mur/direct", requete));
    const vote = /^\/api\/graffs\/([\w-]{1,64})\/vote$/.exec(chemin);
    if (vote && requete.method === "POST") return versMur("POST", `/vote/${vote[1]}`, joueur, requete.body);

    return json({ ok: false, motif: "Route inconnue." }, 404);
  },
} satisfies ExportedHandler<Env>;
