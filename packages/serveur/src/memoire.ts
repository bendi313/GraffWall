// Dépôt en mémoire : pour les tests.
import type { Trace } from "@graff-wall/shared";
import type { Depot, EnregistrementGraff, Joueur } from "./coeur.js";

export class DepotMemoire implements Depot {
  graffs = new Map<string, EnregistrementGraff>();
  traces = new Map<string, Trace[]>();
  joueurs = new Map<string, Joueur>();
  ecritures = 0;
  async chargerGraffs() {
    return [...this.graffs.values()].filter((g) => g.statut === "actif").map((g) => structuredClone(g));
  }
  async chargerJoueurs() {
    return [...this.joueurs.values()].map((j) => structuredClone(j));
  }
  async ecrireGraff(g: EnregistrementGraff) {
    this.ecritures++;
    this.graffs.set(g.id, structuredClone(g));
  }
  async ecrireTraces(id: string, t: Trace[]) {
    this.ecritures++;
    this.traces.set(id, t);
  }
  async lireTraces(id: string) {
    return this.traces.get(id);
  }
  async ecrireJoueur(j: Joueur) {
    this.ecritures++;
    this.joueurs.set(j.id, structuredClone(j));
  }
}
