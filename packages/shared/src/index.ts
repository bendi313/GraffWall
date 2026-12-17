// Types, paramètres et outils partagés par le client et le serveur.
export * from "./parametres.js";
export * from "./graff.js";
export * from "./prng.js";
export * from "./mur.js";
export * from "./publication.js";

/** Identifiant du mur principal. Chaque donnée porte son wall_id (socle prévu pour les murs suivants). */
export const MUR_PRINCIPAL = "main";
export * from "./moderation.js";
