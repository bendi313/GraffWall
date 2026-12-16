// Ce que la page attend d'un serveur de mur. Deux réalisations :
// ServeurDistant (le vrai, sur Cloudflare) et ServeurLocal (dans le navigateur,
// pour essayer sans connexion, avec joueurs d'essai et horloge avançable).

import type { EtatJoueur, Resultat } from "@graff-wall/serveur";
import { estImmunise, estEfface } from "@graff-wall/rules";
import type { DemandePublication, GraffPublie, MajGraff, Parametres } from "@graff-wall/shared";

export type { EtatJoueur, Resultat };

export interface ServeurMur {
  readonly enLigne: boolean;
  readonly P: Parametres;
  readonly limites: { largeur: number; hauteur: number };
  /** Le joueur de cette page. */
  readonly joueurId: string;
  maintenant(): number;
  /** Graffs visibles maintenant, du plus ancien au plus récent. */
  graffs(): GraffPublie[];
  /** Cases protégées pour le joueur de cette page. */
  cellulesVerrouillees(): Set<number>;
  etat(): Promise<EtatJoueur>;
  publier(d: DemandePublication): Promise<Resultat<{ graff: GraffPublie }>>;
  voter(graffId: string, sens: "like" | "dislike"): Promise<Resultat<{ maj: MajGraff }>>;
  /** Appelé quand le mur change sans que la page n'ait rien demandé (direct). */
  surChangement: () => void;
}

/** Calcul partagé par les deux serveurs, à partir des graffs connus de la page. */
export function verrousPour(graffs: readonly GraffPublie[], joueurId: string, maintenant: number, P: Parametres): Set<number> {
  const res = new Set<number>();
  for (const g of graffs) {
    if (g.auteurId !== joueurId && estImmunise(g.immunityEnd, maintenant) && !estEfface(g, maintenant, P)) for (const c of g.cellules) res.add(c);
  }
  return res;
}
