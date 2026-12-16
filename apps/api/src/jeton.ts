// Jeton d'un joueur : son identifiant, signé par le serveur (HMAC-SHA256).
// Personne ne peut fabriquer le jeton d'un autre sans connaître SECRET_JETON.

const encodeur = new TextEncoder();

async function cle(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encodeur.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function base64url(octets: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(octets))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function depuisBase64url(texte: string): Uint8Array {
  const s = atob(texte.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

export async function signerJeton(joueurId: string, secret: string): Promise<string> {
  return `${joueurId}.${base64url(await crypto.subtle.sign("HMAC", await cle(secret), encodeur.encode(joueurId)))}`;
}

/** Renvoie l'identifiant du joueur si le jeton est authentique. */
export async function verifierJeton(jeton: string | undefined, secret: string): Promise<string | undefined> {
  if (!jeton) return undefined;
  const i = jeton.lastIndexOf(".");
  if (i <= 0) return undefined;
  const id = jeton.slice(0, i);
  try {
    const ok = await crypto.subtle.verify("HMAC", await cle(secret), depuisBase64url(jeton.slice(i + 1)), encodeur.encode(id));
    return ok ? id : undefined;
  } catch {
    return undefined;
  }
}
