// Dépôt en mémoire : pour les tests.
import type { Trace } from "@graff-wall/shared";
import { STATUTS_EN_MEMOIRE, type Decision, type Depot, type EnregistrementGraff, type Joueur } from "./coeur.js";

export class DepotMemoire implements Depot {
  graffs = new Map<string, EnregistrementGraff>();
  traces = new Map<string, Trace[]>();
  joueurs = new Map<string, Joueur>();
  decisions: Decision[] = [];
  reglages = new Map<string, unknown>();
  ecritures = 0;
  async chargerGraffs() {
    return [...this.graffs.values()].filter((g) => (STATUTS_EN_MEMOIRE as readonly string[]).includes(g.statut)).map((g) => structuredClone(g));
  }
  async chargerJoueurs() {
    return [...this.joueurs.values()].map((j) => structuredClone(j));
  }
  async lireGraff(id: string) {
    const g = this.graffs.get(id);
    return g && structuredClone(g);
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
  async effacerTraces(id: string) {
    this.traces.delete(id);
  }
  async ecrireJoueur(j: Joueur) {
    this.ecritures++;
    this.joueurs.set(j.id, structuredClone(j));
  }
  async ajouterDecision(d: Decision) {
    this.decisions.push(structuredClone(d));
  }
  async lireDecisions(limite: number, avant?: number) {
    return this.decisions.filter((d) => avant === undefined || d.le < avant).sort((a, b) => b.le - a.le).slice(0, limite);
  }
  async lireReglage<T>(cle: string) {
    return structuredClone(this.reglages.get(cle)) as T | undefined;
  }
  async ecrireReglage(cle: string, valeur: unknown) {
    this.reglages.set(cle, structuredClone(valeur));
  }
}
