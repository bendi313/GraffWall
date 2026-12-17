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
  ASSETS: Fetcher;
  /** Clé du robot de rendu (GitHub Actions) qui dépose les aperçus. */
  CLE_ROBOT?: string;
  SECRET_JETON?: string;
  CODE_ALPHA?: string;
  /** Code qui fait de son joueur un admin de la console (à garder pour l'équipe). */
  CODE_ADMIN?: string;
}

const COOKIE = "gw_jeton";
const TAILLE_MAX_REQUETE = 2_000_000;

function json(donnees: unknown, statut = 200, entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(donnees), { status: statut, headers: { "content-type": "application/json; charset=utf-8", ...entetes } });
}

const echapper = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function dureeTexte(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  return h >= 48 ? `${Math.round(h / 24)} jours` : h >= 1 ? `${h} h` : `${Math.max(1, Math.round(ms / 60_000))} min`;
}

/** Page d'un graff partagé (/g/{id}) : la page du mur, avec l'aperçu pour les réseaux sociaux. */
async function pageGraff(requete: Request, env: Env, id: string, stub: DurableObjectStub<Mur>): Promise<Response> {
  const url = new URL(requete.url);
  const page = await env.ASSETS.fetch(new Request(new URL("/", url), requete));
  const r = await stub.fetch(`https://mur/fiche/${id}`);
  let titre = "GraffWall : le mur de street-art partagé";
  let description = "Ce graff s'est effacé. Viens peindre le tien sur le mur !";
  let image = `${url.origin}/partage.png`;
  if (r.ok) {
    const f = await r.json<{ auteurNom: string; immunityEnd: number; maintenant: number }>();
    titre = `Graff de ${f.auteurNom} sur GraffWall`;
    const reste = f.immunityEnd - f.maintenant;
    description = reste > 0 ? `Protégé encore ${dureeTexte(reste)}. Un like prolonge sa vie sur le mur : soutiens-le !` : "Il n'est plus protégé : un like peut le sauver avant qu'il s'efface !";
    image = `${url.origin}/api/apercus/graffs/${id}`;
  }
  const meta = [
    ["og:title", titre],
    ["og:description", description],
    ["og:image", image],
    ["og:url", url.href],
    ["og:type", "website"],
    ["twitter:card", "summary_large_image"],
  ]
    .map(([k, v]) => `<meta property="${k}" content="${echapper(v!)}">`)
    .join("");
  return new HTMLRewriter()
    .on("head", { element: (e) => void e.append(`${meta}<meta name="description" content="${echapper(description)}">`, { html: true }) })
    .on("title", { element: (e) => void e.setInnerContent(titre) })
    .transform(page);
}

/** Compare deux textes sans laisser deviner, au temps de réponse, combien de caractères sont justes. */
function egaux(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let d = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) d |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return d === 0;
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
    const stub = env.MUR.get(env.MUR.idFromName(MUR_PRINCIPAL));

    // Adresses partageables : /g/{id} (un graff) et /@x,y,zoom (une position). Le reste des fichiers est servi par Cloudflare.
    const graff = /^\/g\/([\w-]{1,64})\/?$/.exec(chemin);
    if (graff) return pageGraff(requete, env, graff[1]!, stub);
    if (/^\/@-?[\d.]+,-?[\d.]+,[\d.]+$/.test(chemin)) return env.ASSETS.fetch(new Request(new URL("/", url), requete));
    if (!chemin.startsWith("/api/")) return new Response("Page introuvable", { status: 404 });

    // Images publiques (aperçus des zones, image d'un graff pour les réseaux sociaux).
    const apercu = /^\/api\/apercus\/(zones|graffs)\/([\w-]{1,64})$/.exec(chemin);
    if (apercu) {
      const r = await stub.fetch(`https://mur/apercu/${apercu[1] === "zones" ? "zone" : "graff"}:${apercu[2]}`);
      if (r.ok || apercu[1] === "zones") return r;
      return Response.redirect(new URL("/partage.png", url).href, 302);
    }
    if (chemin === "/api/apercus") return stub.fetch("https://mur/apercus");

    // Robot de rendu : seulement avec la clé CLE_ROBOT.
    if (chemin.startsWith("/api/robot/")) {
      if (!env.CLE_ROBOT || requete.headers.get("authorization") !== `Bearer ${env.CLE_ROBOT}`) return json({ ok: false, motif: "Clé du robot invalide." }, 403);
      if (chemin === "/api/robot/graffs" && requete.method === "GET") return stub.fetch("https://mur/robot/graffs");
      const depot = /^\/api\/robot\/apercus\/(zones|graffs)\/([\w-]{1,64})$/.exec(chemin);
      if (depot && requete.method === "PUT") {
        return stub.fetch(`https://mur/robot/apercu/${depot[1] === "zones" ? "zone" : "graff"}:${depot[2]}`, {
          method: "PUT",
          headers: { "content-type": requete.headers.get("content-type") ?? "", "x-signature": requete.headers.get("x-signature") ?? "" },
          body: requete.body,
        });
      }
      return json({ ok: false, motif: "Route inconnue." }, 404);
    }

    if (!env.SECRET_JETON) return json({ ok: false, motif: "Serveur pas encore configuré (SECRET_JETON manquant)." }, 500);
    if (Number(requete.headers.get("content-length") ?? 0) > TAILLE_MAX_REQUETE) return json({ ok: false, motif: "Envoi trop gros." }, 413);

    const versMur = (methode: string, route: string, joueur: string, corps?: BodyInit | null) =>
      stub.fetch(new Request(`https://mur${route}`, { method: methode, headers: { "x-joueur": joueur, "x-origine": url.origin, "content-type": "application/json" }, body: corps ?? null }));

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
    if (murRoute?.[1] === "direct") {
      const entetes = new Headers(requete.headers);
      entetes.set("x-joueur", joueur);
      return stub.fetch(new Request("https://mur/direct", { method: "GET", headers: entetes }));
    }
    const actionGraff = /^\/api\/graffs\/([\w-]{1,64})\/(vote|report|contestation)$/.exec(chemin);
    if (actionGraff && requete.method === "POST") {
      const route = { vote: "vote", report: "signaler", contestation: "contester" }[actionGraff[2] as "vote" | "report" | "contestation"];
      return versMur("POST", `/${route}/${actionGraff[1]}`, joueur, requete.body);
    }
    const signalJoueur = /^\/api\/joueurs\/([\w-]{1,64})\/report$/.exec(chemin);
    if (signalJoueur && requete.method === "POST") return versMur("POST", `/signaler-joueur/${signalJoueur[1]}`, joueur, requete.body);
    if (chemin === "/api/messages" && requete.method === "GET") return versMur("GET", "/messages", joueur);
    if (chemin === "/api/messages/lus" && requete.method === "POST") return versMur("POST", "/messages/lus", joueur);

    // Console : le rôle (admin, modérateur) est gardé par le mur ; on y entre comme admin avec le code CODE_ADMIN.
    if (chemin === "/api/console" && requete.method === "POST") return versMur("POST", "/console", joueur, requete.body);
    if (chemin === "/api/console/admin" && requete.method === "POST") {
      const corps = await requete.json<{ code?: string }>().catch(() => ({}) as { code?: string });
      if (!env.CODE_ADMIN || !egaux((corps.code ?? "").trim(), env.CODE_ADMIN.trim())) return json({ ok: false, motif: "Code admin incorrect." }, 403);
      return versMur("POST", "/devenir-admin", joueur);
    }

    return json({ ok: false, motif: "Route inconnue." }, 404);
  },
} satisfies ExportedHandler<Env>;
