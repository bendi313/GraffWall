// Ce que la page attend d'un serveur de mur. Deux réalisations :
// ServeurDistant (le vrai, sur Cloudflare) et ServeurLocal (dans le navigateur,
// pour essayer sans connexion, avec joueurs d'essai et horloge avançable).

import type { EtatJoueur, RequeteConsole, Resultat } from "@graff-wall/serveur";
import { estImmunise, estEfface } from "@graff-wall/rules";
import type { DemandePublication, GraffPublie, MajGraff, MessageJoueur, MotifGraff, MotifJoueur, Parametres, RaisonContestation } from "@graff-wall/shared";

export type { EtatJoueur, Resultat };

export interface ServeurMur {
  readonly enLigne: boolean;
  readonly P: Parametres;
  readonly limites: { largeur: number; hauteur: number };
  /** Le joueur de cette page. */
  readonly joueurId: string;
  maintenant(): number;
  /** Graffs visibles maintenant (bâches comprises), du plus ancien au plus récent. */
  graffs(): GraffPublie[];
  /** Cases protégées pour le joueur de cette page. */
  cellulesVerrouillees(): Set<number>;
  etat(): Promise<EtatJoueur>;
  publier(d: DemandePublication): Promise<Resultat<{ graff: GraffPublie }>>;
  voter(graffId: string, sens: "like" | "dislike"): Promise<Resultat<{ maj: MajGraff }>>;
  signaler(graffId: string, motif: MotifGraff): Promise<Resultat<{ masque: boolean }>>;
  signalerJoueur(joueurId: string, motif: MotifJoueur): Promise<Resultat<object>>;
  contester(graffId: string, raison: RaisonContestation, message: string): Promise<Resultat<object>>;
  messages(): Promise<MessageJoueur[]>;
  marquerLus(): Promise<void>;
  /** Demande à la console (réservée à l'équipe et aux modérateurs). */
  console(r: RequeteConsole): Promise<Resultat<Record<string, unknown>>>;
  /** Appelé quand le mur change sans que la page n'ait rien demandé (direct). */
  surChangement: () => void;
}

/** Graff à montrer : sous bâche (toujours), ou affiché et pas encore effacé. */
export function estVisible(g: GraffPublie, maintenant: number, P: Parametres): boolean {
  return g.statut === "en_attente" || (g.statut === "actif" && !estEfface(g, maintenant, P));
}

/** Ordre de dessin : un graff validé ou rétabli se pose par-dessus ceux d'avant. */
export const parAffichage = (a: GraffPublie, b: GraffPublie) => a.afficheLe - b.afficheLe || a.publieLe - b.publieLe;

/** Calcul partagé par les deux serveurs, à partir des graffs connus de la page : bâches et graffs immunisés des autres. */
export function verrousPour(graffs: readonly GraffPublie[], joueurId: string, maintenant: number, P: Parametres): Set<number> {
  const res = new Set<number>();
  for (const g of graffs) {
    if (g.auteurId === joueurId) continue;
    const protege = g.statut === "en_attente" || (g.statut === "actif" && estImmunise(g.immunityEnd, maintenant) && !estEfface(g, maintenant, P));
    if (protege) for (const c of g.cellules) res.add(c);
  }
  return res;
}
