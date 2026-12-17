// Modération : motifs, rôles, messages aux joueurs et leurs modèles.
// Partagé par le serveur, la page du mur et la console d'administration.

/** Motifs d'un signalement de graff, et d'un refus par les modérateurs. */
export const MOTIFS_GRAFF = {
  haine: "Haine ou discrimination",
  sexuel: "Contenu sexuel",
  donnees_personnelles: "Données personnelles",
  harcelement: "Harcèlement",
  autre: "Autre",
} as const;
export type MotifGraff = keyof typeof MOTIFS_GRAFF;

/** Motifs d'un signalement de joueur. */
export const MOTIFS_JOUEUR = {
  faux_comptes: "Faux comptes",
  votes: "Manipulation de votes",
  harcelement: "Harcèlement",
  spam: "Spam",
} as const;
export type MotifJoueur = keyof typeof MOTIFS_JOUEUR;

/** Raisons d'une contestation par l'auteur. */
export const RAISONS_CONTESTATION = {
  mal_compris: "Mal compris",
  pas_ce_que_vous_croyez: "Ce n'est pas ce que vous croyez",
  autre: "Autre",
} as const;
export type RaisonContestation = keyof typeof RAISONS_CONTESTATION;

export type Role = "admin" | "moderateur";

/** Un message de l'équipe (ou automatique) dans la boîte d'un joueur. */
export interface MessageJoueur {
  id: string;
  le: number;
  titre: string;
  texte: string;
  /** Graff concerné. */
  graffId?: string;
  lu: boolean;
  /** Calculé à la lecture : l'auteur peut-il encore contester ce graff ? */
  contestable?: boolean;
}

/** Files de travail de la console. */
export const FILES_CONSOLE = {
  contestations: "Contestations",
  mitiges: "Signalements mitigés",
  expirees: "Validations expirées",
  joueurs: "Joueurs signalés",
  masques: "Graffs masqués",
} as const;
export type FileConsole = keyof typeof FILES_CONSOLE;

/** Modèles de message, modifiables dans la console. Variables : {pseudo}, {motif}, {lien_graff}, {date}, {duree_sanction}. */
export const MODELES_PAR_DEFAUT = {
  graff_valide: {
    titre: "Ton graff est sur le mur",
    texte: "Bonne nouvelle {pseudo} : les modérateurs ont validé ton graff. La bâche est tombée, tout le monde le voit, et sa protection de départ commence maintenant. {lien_graff}",
  },
  graff_refuse: {
    titre: "Ton graff n'a pas été accepté",
    texte: "Bonjour {pseudo}, les modérateurs n'ont pas accepté ton graff. Motif : {motif}. Si tu penses que c'est une erreur, tu peux le contester une fois, dans les 7 jours.",
  },
  graff_masque: {
    titre: "Ton graff a été masqué",
    texte: "Bonjour {pseudo}, ton graff a été signalé par plusieurs joueurs et il est masqué en attendant une vérification. Motif principal : {motif}. Tu peux le contester une fois, dans les 7 jours.",
  },
  contestation_recue: {
    titre: "Contestation reçue",
    texte: "Bonjour {pseudo}, nous avons bien reçu ta contestation. Un membre de l'équipe va regarder ton graff et te répondra ici.",
  },
  refus_confirme: {
    titre: "Refus confirmé",
    texte: "Bonjour {pseudo}, après vérification, nous confirmons le retrait de ton graff. Motif : {motif}. Cette décision est définitive.",
  },
  graff_retabli: {
    titre: "Ton graff est rétabli",
    texte: "Bonjour {pseudo}, après vérification, ton graff est rétabli sur le mur, avec une protection de départ neuve. Désolés pour l'attente. {lien_graff}",
  },
  graff_supprime: {
    titre: "Ton graff a été supprimé",
    texte: "Bonjour {pseudo}, ton graff a été supprimé par l'équipe. Motif : {motif}.",
  },
  avertissement: {
    titre: "Avertissement",
    texte: "Bonjour {pseudo}, ceci est un avertissement de l'équipe GraffWall. Motif : {motif}. Merci de respecter les règles du mur.",
  },
  suspension: {
    titre: "Compte suspendu",
    texte: "Bonjour {pseudo}, ton compte est suspendu pour {duree_sanction} (jusqu'au {date}). Motif : {motif}. Pendant ce temps, tu peux regarder le mur mais pas peindre, voter ni signaler.",
  },
  bannissement: {
    titre: "Compte banni",
    texte: "Bonjour {pseudo}, ton compte est banni de GraffWall. Motif : {motif}.",
  },
} as const;
export type CleModele = keyof typeof MODELES_PAR_DEFAUT;
export type Modele = { titre: string; texte: string };

/** Remplace les variables {nom} d'un modèle ; une variable inconnue reste telle quelle. */
export function remplirModele(texte: string, variables: Record<string, string>): string {
  return texte.replace(/\{(\w+)\}/g, (tout, nom: string) => variables[nom] ?? tout);
}
