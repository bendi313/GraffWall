// Bombes : chaque graff du mur principal coûte une bombe. Le solde se
// calcule toujours à partir du registre des mouvements, jamais d'un compteur.

import type { Parametres } from "@graff-wall/shared";

export type RaisonBombe =
  | "gratuite" // bombe(s) gratuite(s) du jour
  | "likes" // gagnée grâce aux likes reçus
  | "hall_of_fame"
  | "serie" // 7 jours d'activité d'affilée
  | "moderation" // votes de modération alignés
  | "publication" // −1 à chaque graff publié
  | "achat"
  | "abonnement"
  | "correction"; // ajustement par l'admin

/** Raisons qui comptent comme « bombes gagnées » (plafond par jour). */
const GAGNEES: ReadonlySet<RaisonBombe> = new Set(["likes", "hall_of_fame", "serie", "moderation"]);

export interface MouvementBombe {
  quantite: number;
  raison: RaisonBombe;
  /** Graff, achat… */
  reference?: string;
  creeLe: number;
}

export function soldeBombes(mouvements: readonly MouvementBombe[]): number {
  return mouvements.reduce((s, m) => s + m.quantite, 0);
}

const formats = new Map<string, Intl.DateTimeFormat>();
/** Jour civil (AAAA-MM-JJ) dans le fuseau du jeu (Bruxelles). */
export function jourLocal(instant: number, P: Parametres): string {
  let f = formats.get(P.FUSEAU_HORAIRE);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: P.FUSEAU_HORAIRE, year: "numeric", month: "2-digit", day: "2-digit" });
    formats.set(P.FUSEAU_HORAIRE, f);
  }
  return f.format(instant);
}

function duJour(mouvements: readonly MouvementBombe[], maintenant: number, P: Parametres): MouvementBombe[] {
  const jour = jourLocal(maintenant, P);
  return mouvements.filter((m) => jourLocal(m.creeLe, P) === jour);
}

/**
 * Bombes gratuites du jour, calculées à la demande (pas de tâche planifiée) :
 * à la première demande de la journée, on complète le stock dans la limite
 * de BOMBES_GRATUITES_JOUR et de STOCK_BOMBES_MAX. Renvoie le mouvement à
 * enregistrer (éventuellement de 0, pour marquer la journée), ou rien si
 * c'est déjà fait aujourd'hui.
 */
export function attributionDuJour(
  mouvements: readonly MouvementBombe[],
  maintenant: number,
  P: Parametres,
): MouvementBombe | undefined {
  if (duJour(mouvements, maintenant, P).some((m) => m.raison === "gratuite")) return undefined;
  const place = Math.max(0, P.STOCK_BOMBES_MAX - soldeBombes(mouvements));
  return { quantite: Math.min(P.BOMBES_GRATUITES_JOUR, place), raison: "gratuite", creeLe: maintenant };
}

/**
 * Likes reçus par un auteur : tous les BOMBE_PAR_LIKES likes pondérés, une
 * bombe, dans la limite de BOMBES_GAGNEES_MAX_JOUR par jour et du stock.
 * Une tranche de likes qui tombe sur un plafond est consommée sans bombe.
 * Les likes de comptes liés à l'auteur ne doivent pas être passés ici.
 */
export function likesRecus(
  compteur: number,
  poids: number,
  mouvements: readonly MouvementBombe[],
  maintenant: number,
  P: Parametres,
): { compteur: number; nouveaux: MouvementBombe[] } {
  let c = compteur + poids;
  const nouveaux: MouvementBombe[] = [];
  const EPS = 1e-9; // 30 likes à 1/3 doivent bien faire 10
  while (c + EPS >= P.BOMBE_PAR_LIKES) {
    c -= P.BOMBE_PAR_LIKES;
    const tous = [...mouvements, ...nouveaux];
    const gagneesAujourdhui = duJour(tous, maintenant, P)
      .filter((m) => GAGNEES.has(m.raison))
      .reduce((s, m) => s + m.quantite, 0);
    if (gagneesAujourdhui < P.BOMBES_GAGNEES_MAX_JOUR && soldeBombes(tous) < P.STOCK_BOMBES_MAX) {
      nouveaux.push({ quantite: 1, raison: "likes", creeLe: maintenant });
    }
  }
  return { compteur: Math.max(0, c), nouveaux };
}

export type ControlePublication = { ok: true } | { ok: false; motif: "plus_de_bombe" | "plafond_du_jour" };

/**
 * Peut-on publier sur le mur principal ? Il faut une bombe, et pas plus de
 * GRAFFS_MUR_MAX_JOUR graffs dans la journée, quelle que soit l'origine des bombes.
 * Appliquer d'abord l'attribution du jour.
 */
export function controlerPublication(
  mouvements: readonly MouvementBombe[],
  maintenant: number,
  P: Parametres,
): ControlePublication {
  const publies = duJour(mouvements, maintenant, P).filter((m) => m.raison === "publication").length;
  if (publies >= P.GRAFFS_MUR_MAX_JOUR) return { ok: false, motif: "plafond_du_jour" };
  if (soldeBombes(mouvements) < 1) return { ok: false, motif: "plus_de_bombe" };
  return { ok: true };
}

export function mouvementPublication(graffId: string, maintenant: number): MouvementBombe {
  return { quantite: -1, raison: "publication", reference: graffId, creeLe: maintenant };
}
