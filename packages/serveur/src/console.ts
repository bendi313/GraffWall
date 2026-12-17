// Console d'administration : ce que voient l'équipe et les modérateurs
// (files de travail, fiches, journal) et l'aiguillage de leurs demandes.
// Une seule entrée, `traiterConsole`, utilisée par le Durable Object comme
// par le mode local.

import { issueValidation } from "@graff-wall/rules";
import { FILES_CONSOLE, MOTIFS_GRAFF, MOTIFS_JOUEUR, PARAMETRES_PAR_DEFAUT, RAISONS_CONTESTATION, type FileConsole, type GraffPublie, type Modele, type MotifGraff, type Parametres, type Role } from "@graff-wall/shared";
import { CoeurMur, fiche, PARAMETRES_FIGES, type Decision, type EnregistrementGraff, type Joueur, type ModerationGraff, type Resultat } from "./coeur.js";

export interface ResumeCas {
  file: FileConsole;
  graffId?: string;
  joueurId?: string;
  titre: string;
  detail: string;
  /** Début de l'attente. */
  depuis: number;
  /** 0 (léger) à 3 (grave), pour trier par gravité. */
  gravite: number;
}

export interface FicheJoueurConsole {
  id: string;
  nom: string;
  creeLe: number;
  role?: Role;
  banni: boolean;
  suspenduJusqua?: number;
  voteRetire: boolean;
  signalementsAnnules: boolean;
  graffs: { total: number; enAttente: number; actifs: number; refuses: number; masques: number };
  valides: number;
  signalementsRecus: { par: string; parNom: string; motif: string; le: number; traite: boolean }[];
  /** Pour un modérateur : part de ses votes qui suivent la décision finale. */
  accordModeration?: { votes: number; taux: number };
  /** Pour un signaleur : part de ses signalements sur des graffs finalement retirés. */
  accordSignalements?: { signalements: number; taux: number };
  desaveux: number;
  sanctions: Decision[];
  comptesLies: string;
}

export interface CasConsole {
  graff: GraffPublie & { moderation: ModerationGraff };
  auteur: FicheJoueurConsole | undefined;
  historique: { le: number; texte: string }[];
  signaleurs: { id: string; nom: string; motif: string; poids: number; le: number; accord?: number }[];
  moderateurs: { id: string; nom: string; ok: boolean; motif?: string; le: number; accord?: number }[];
  decisions: Decision[];
}

const JOUR = 86_400_000;
const gravite: Record<string, number> = { haine: 3, sexuel: 3, donnees_personnelles: 3, harcelement: 2, autre: 1, faux_comptes: 1, votes: 1, spam: 1 };
const texteMotif = (m: string | undefined) => (m ? (MOTIFS_GRAFF as Record<string, string>)[m] ?? (MOTIFS_JOUEUR as Record<string, string>)[m] ?? m : "");

/** Le graff a-t-il fini retiré (refusé, masqué, supprimé) ? undefined s'il n'y a pas encore de verdict. */
function verdictRetire(g: EnregistrementGraff): boolean | undefined {
  if (g.statut === "en_attente") return undefined;
  if (g.statut === "refuse" || g.statut === "masque" || g.statut === "supprime") return true;
  return false;
}

export class VuesConsole {
  constructor(private readonly coeur: CoeurMur) {}

  private get P(): Parametres {
    return this.coeur.P;
  }

  private nom(id: string): string {
    return this.coeur.joueur(id)?.nom ?? "inconnu";
  }

  // ---------- Files de travail ----------

  cas(): ResumeCas[] {
    const t = this.coeur.heure();
    const res: ResumeCas[] = [];
    for (const g of this.coeur.tousLesGraffs()) {
      const m = g.moderation;
      const titre = `Graff de ${g.auteurNom}`;
      if (m?.contestation && !m.contestation.issue) {
        res.push({ file: "contestations", graffId: g.id, titre, detail: `${RAISONS_CONTESTATION[m.contestation.raison]} · décision : ${texteMotif(m.decision?.motif)}`, depuis: m.contestation.le, gravite: gravite[m.decision?.motif ?? "autre"] ?? 1 });
      }
      if (g.statut === "masque" && !m?.decision?.finale && !m?.contestation) {
        res.push({ file: "masques", graffId: g.id, titre, detail: `Score ${m?.score.toFixed(2)} · ${texteMotif(m?.decision?.motif)}`, depuis: m?.decision?.le ?? g.publieLe, gravite: gravite[m?.decision?.motif ?? "autre"] ?? 1 });
      }
      if (g.statut === "en_attente") {
        const votes = m?.votes ?? [];
        const issue = issueValidation({ ok: votes.filter((v) => v.ok).length, pasOk: votes.filter((v) => !v.ok).length }, g.publieLe, t, this.P);
        if (issue === "expire") res.push({ file: "expirees", graffId: g.id, titre, detail: `${votes.filter((v) => v.ok).length} OK, ${votes.filter((v) => !v.ok).length} pas OK`, depuis: g.publieLe + this.P.DELAI_VALIDATION_MAX, gravite: 1 });
      }
      if (g.statut === "actif" && m && m.score + 1e-9 >= this.P.SEUIL_SIGNALEMENT_MITIGE && m.scoreDepuis !== undefined && t - m.scoreDepuis >= this.P.DELAI_SIGNALEMENT_MITIGE) {
        const motifs = m.signalements.filter((s) => s.poids > 0).map((s) => s.motif);
        res.push({ file: "mitiges", graffId: g.id, titre, detail: `Score ${m.score.toFixed(2)} sur ${this.P.SEUIL_SIGNALEMENT} · ${[...new Set(motifs)].map(texteMotif).join(", ")}`, depuis: m.scoreDepuis, gravite: Math.max(1, ...motifs.map((x) => gravite[x] ?? 1)) });
      }
    }
    for (const j of this.coeur.tousLesJoueurs()) {
      const recus = (j.signalementsRecus ?? []).filter((s) => s.le > (j.signalementsTraitesLe ?? 0));
      if (!recus.length) continue;
      res.push({
        file: "joueurs",
        joueurId: j.id,
        titre: j.nom,
        detail: `${recus.length} signalement(s) : ${[...new Set(recus.map((s) => texteMotif(s.motif)))].join(", ")}`,
        depuis: Math.min(...recus.map((s) => s.le)),
        gravite: Math.max(...recus.map((s) => gravite[s.motif] ?? 1)),
      });
    }
    return res;
  }

  tableau() {
    const tous = this.cas();
    const files = (Object.keys(FILES_CONSOLE) as FileConsole[]).map((cle) => {
      const c = tous.filter((x) => x.file === cle);
      return { cle, nom: FILES_CONSOLE[cle], nombre: c.length, plusAncien: c.length ? Math.min(...c.map((x) => x.depuis)) : undefined };
    });
    return { files, aValider: this.coeur.tousLesGraffs().filter((g) => g.statut === "en_attente").length };
  }

  file(cle: FileConsole, tri: "anciennete" | "gravite" = "anciennete"): ResumeCas[] {
    const c = this.cas().filter((x) => x.file === cle);
    return c.sort((a, b) => (tri === "gravite" ? b.gravite - a.gravite : 0) || a.depuis - b.depuis);
  }

  // ---------- Fiches ----------

  private accordModeration(id: string): { votes: number; taux: number } | undefined {
    let n = 0, d = 0;
    for (const g of this.coeur.tousLesGraffs()) {
      const v = g.moderation?.votes.find((x) => x.par === id);
      const verdict = verdictRetire(g);
      if (!v || verdict === undefined) continue;
      d++;
      if (v.ok !== verdict) n++;
    }
    return d ? { votes: d, taux: n / d } : undefined;
  }

  private accordSignalements(id: string): { signalements: number; taux: number } | undefined {
    let n = 0, d = 0;
    for (const g of this.coeur.tousLesGraffs()) {
      const s = g.moderation?.signalements.find((x) => x.par === id);
      if (!s) continue;
      d++;
      if (verdictRetire(g)) n++;
    }
    return d ? { signalements: d, taux: n / d } : undefined;
  }

  async ficheJoueur(id: string): Promise<FicheJoueurConsole | undefined> {
    const j = this.coeur.joueur(id);
    if (!j) return undefined;
    const siens = this.coeur.tousLesGraffs().filter((g) => g.auteurId === id);
    const journal = await this.coeur.journal(500);
    return {
      id: j.id,
      nom: j.nom,
      creeLe: j.creeLe,
      ...(j.role ? { role: j.role } : {}),
      banni: Boolean(j.banni),
      ...(j.suspenduJusqua && j.suspenduJusqua > this.coeur.heure() ? { suspenduJusqua: j.suspenduJusqua } : {}),
      voteRetire: Boolean(j.voteRetire),
      signalementsAnnules: Boolean(j.signalementsAnnules),
      graffs: {
        total: j.bombes.filter((b) => b.raison === "publication").length,
        enAttente: siens.filter((g) => g.statut === "en_attente").length,
        actifs: siens.filter((g) => g.statut === "actif").length,
        refuses: siens.filter((g) => g.statut === "refuse").length,
        masques: siens.filter((g) => g.statut === "masque").length,
      },
      valides: j.valides ?? 0,
      signalementsRecus: (j.signalementsRecus ?? []).map((s) => ({ ...s, parNom: this.nom(s.par), motif: texteMotif(s.motif), traite: s.le <= (j.signalementsTraitesLe ?? 0) })),
      ...(() => {
        const a = this.accordModeration(id), s = this.accordSignalements(id);
        return { ...(a ? { accordModeration: a } : {}), ...(s ? { accordSignalements: s } : {}) };
      })(),
      desaveux: (j.desaveux ?? []).filter((d) => this.coeur.heure() - d < this.P.PERIODE_DESAVEUX).length,
      sanctions: journal.filter((d) => d.cible.type === "joueur" && d.cible.id === id),
      comptesLies: "Pas encore de données : ce signal arrivera avec les comptes membres (même connexion, votes toujours ensemble).",
    };
  }

  async ficheCas(graffId: string): Promise<CasConsole | undefined> {
    const g = await this.coeur.graff(graffId);
    if (!g) return undefined;
    const m: ModerationGraff = g.moderation ?? { votes: [], signalements: [], score: 0 };
    const traces = (await this.coeur.lireTraces(g.id)) ?? [];
    const decisions = (await this.coeur.journal(500)).filter((d) => d.cible.type === "graff" && d.cible.id === g.id);
    const h: { le: number; texte: string }[] = [{ le: g.publieLe, texte: `Publié par ${g.auteurNom}` }];
    if (g.afficheLe !== g.publieLe) h.push({ le: g.afficheLe, texte: "Affiché sur le mur (validé ou rétabli)" });
    for (const v of m.votes) h.push({ le: v.le, texte: `${this.nom(v.par)} (modérateur) : ${v.ok ? "OK pour le mur" : `pas OK, ${texteMotif(v.motif)}`}` });
    for (const s of m.signalements) h.push({ le: s.le, texte: `Signalé par ${this.nom(s.par)} : ${texteMotif(s.motif)} (poids ${s.poids.toFixed(2)})` });
    if (m.decision) h.push({ le: m.decision.le, texte: `${m.decision.par === "signalements" ? "Masqué par les signalements" : m.decision.par === "moderateurs" ? "Refusé par les modérateurs" : "Retiré par l'admin"} : ${texteMotif(m.decision.motif)}${m.decision.finale ? " (définitif)" : ""}` });
    if (m.contestation) h.push({ le: m.contestation.le, texte: `Contesté : ${RAISONS_CONTESTATION[m.contestation.raison]}${m.contestation.message ? ` — « ${m.contestation.message} »` : ""}${m.contestation.issue ? ` → ${m.contestation.issue === "retabli" ? "rétabli" : "refus confirmé"}` : ""}` });
    for (const d of decisions) h.push({ le: d.le, texte: `${d.acteurNom} (admin) : ${d.action}${d.motif ? `, ${texteMotif(d.motif)}` : ""}` });
    h.sort((a, b) => a.le - b.le);
    return {
      graff: { ...fiche(g), traces, moderation: m },
      auteur: await this.ficheJoueur(g.auteurId),
      historique: h,
      signaleurs: m.signalements.map((s) => ({ id: s.par, nom: this.nom(s.par), motif: texteMotif(s.motif), poids: s.poids, le: s.le, accord: this.accordSignalements(s.par)?.taux })),
      moderateurs: m.votes.map((v) => ({ id: v.par, nom: this.nom(v.par), ok: v.ok, ...(v.motif ? { motif: texteMotif(v.motif) } : {}), le: v.le, accord: this.accordModeration(v.par)?.taux })),
      decisions,
    };
  }

  /** Graffs sous bâche que ce modérateur peut juger (pas les siens, pas ceux déjà jugés), les plus anciens d'abord. */
  async aValider(modId: string): Promise<GraffPublie[]> {
    const res: GraffPublie[] = [];
    for (const g of this.coeur.tousLesGraffs()) {
      if (g.statut !== "en_attente" || g.auteurId === modId || g.moderation?.votes.some((v) => v.par === modId)) continue;
      const traces = await this.coeur.lireTraces(g.id);
      if (traces) res.push({ ...fiche(g), traces });
    }
    return res.sort((a, b) => a.publieLe - b.publieLe);
  }

  joueurs(recherche = "") {
    const r = recherche.trim().toLowerCase();
    return this.coeur
      .tousLesJoueurs()
      .filter((j) => !r || j.nom.toLowerCase().includes(r) || j.id === r)
      .sort((a, b) => b.creeLe - a.creeLe)
      .slice(0, 200)
      .map((j) => ({ id: j.id, nom: j.nom, creeLe: j.creeLe, role: j.role, banni: Boolean(j.banni), suspendu: Boolean(j.suspenduJusqua && j.suspenduJusqua > this.coeur.heure()) }));
  }

  moderateurs() {
    return this.coeur
      .tousLesJoueurs()
      .filter((j) => j.role)
      .map((j) => ({ id: j.id, nom: j.nom, role: j.role!, accord: this.accordModeration(j.id), desaveux: (j.desaveux ?? []).filter((d) => this.coeur.heure() - d < this.P.PERIODE_DESAVEUX).length }));
  }
}

/** Une demande de la console, telle qu'elle arrive du réseau (rien n'est supposé juste). */
export type RequeteConsole = { action: string } & Record<string, unknown>;

/** Actions ouvertes aux modérateurs (les autres sont réservées aux admins). */
const POUR_MODERATEURS = new Set(["tableau", "a_valider", "moderer", "file", "cas", "moi"]);

export async function traiterConsole(coeur: CoeurMur, acteurId: string, r: RequeteConsole): Promise<Resultat<Record<string, unknown>>> {
  const acteur: Joueur | undefined = coeur.joueur(acteurId);
  if (!acteur || !coeur.estModerateur(acteur)) return { ok: false, motif: "Console réservée à l'équipe et aux modérateurs." };
  const admin = acteur.role === "admin";
  if (!admin && !POUR_MODERATEURS.has(r.action)) return { ok: false, motif: "Action réservée aux admins." };
  const vues = new VuesConsole(coeur);
  const texte = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
  const message = (v: unknown): Modele | null => {
    const m = v as Partial<Modele> | null | undefined;
    return m && typeof m.texte === "string" ? { titre: texte(m.titre, 120) || "Message de l'équipe GraffWall", texte: texte(m.texte, 2000) } : null;
  };

  switch (r.action) {
    case "moi":
      return { ok: true, id: acteur.id, nom: acteur.nom, role: acteur.role, parametres: coeur.P };
    case "tableau":
      return { ok: true, ...vues.tableau() };
    case "file": {
      const cle = r.file as FileConsole;
      if (!(cle in FILES_CONSOLE)) return { ok: false, motif: "File inconnue." };
      return { ok: true, cas: vues.file(cle, r.tri === "gravite" ? "gravite" : "anciennete") };
    }
    case "cas": {
      const c = await vues.ficheCas(texte(r.graffId, 64));
      return c ? { ok: true, cas: c } : { ok: false, motif: "Graff introuvable." };
    }
    case "joueur": {
      const f = await vues.ficheJoueur(texte(r.joueurId, 64));
      return f ? { ok: true, joueur: f } : { ok: false, motif: "Joueur introuvable." };
    }
    case "joueurs":
      return { ok: true, joueurs: vues.joueurs(texte(r.recherche, 40)) };
    case "moderateurs":
      return { ok: true, moderateurs: vues.moderateurs() };
    case "a_valider":
      return { ok: true, graffs: await vues.aValider(acteur.id) };
    case "moderer":
      return coeur.moderer(acteur.id, texte(r.graffId, 64), r.ok === true, r.motif as MotifGraff);
    case "agir_graff":
      return coeur.agirGraff(acteur.id, texte(r.graffId, 64), r.quoi as never, { motif: r.motif as MotifGraff, message: message(r.message) });
    case "agir_joueur":
      return coeur.agirJoueur(acteur.id, texte(r.joueurId, 64), r.quoi as never, { jours: Number(r.jours), motif: texte(r.motif), message: message(r.message) });
    case "variables": {
      const j = coeur.joueur(texte(r.joueurId, 64));
      if (!j) return { ok: false, motif: "Joueur introuvable." };
      const g = r.graffId ? await coeur.graff(texte(r.graffId, 64)) : undefined;
      const jours = Number(r.jours) || undefined;
      return { ok: true, variables: coeur.variables(j, { graff: g, motif: texte(r.motif), jours, jusqua: jours ? coeur.heure() + jours * JOUR : undefined }) };
    }
    case "parametres":
      return { ok: true, parametres: coeur.P, defauts: PARAMETRES_PAR_DEFAUT, figes: PARAMETRES_FIGES };
    case "changer_parametres":
      return coeur.changerParametres(acteur.id, (r.valeurs ?? {}) as Record<string, unknown>);
    case "modeles":
      return { ok: true, modeles: coeur.modelesActuels() };
    case "changer_modele":
      return coeur.changerModele(acteur.id, texte(r.cle, 40), message(r.modele) ?? { titre: "", texte: "" });
    case "journal":
      return { ok: true, decisions: await coeur.journal(Math.min(200, Number(r.limite) || 100), typeof r.avant === "number" ? r.avant : undefined) };
    default:
      return { ok: false, motif: "Action inconnue." };
  }
}
