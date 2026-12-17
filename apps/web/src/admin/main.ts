// Console d'administration : files de travail, fiches, décisions avec message,
// paramètres, modèles de message, journal. Les modérateurs n'y voient que
// l'accueil, « À valider » et la lecture des cas. Le serveur revérifie le rôle
// à chaque demande : cette page ne fait qu'afficher.

import { boiteDesCellules, dessinerRegion, surfacesEnCache } from "@graff-wall/engine";
import type { CasConsole, Decision, FicheJoueurConsole, RequeteConsole, ResumeCas } from "@graff-wall/serveur";
import {
  FILES_CONSOLE,
  MODELES_PAR_DEFAUT,
  MOTIFS_GRAFF,
  RAISONS_CONTESTATION,
  remplirModele,
  type CleModele,
  type ConfigMur,
  type FileConsole,
  type GraffPublie,
  type Modele,
  type Parametres,
  type Role,
} from "@graff-wall/shared";
import murJson from "../../../../config/wall.json";
import { plateformeNavigateur } from "../commun/plateforme.js";
import { consoleEnLigne, devenirAdmin, serveurEnLigne } from "../mur/serveur-distant.js";
import { JOUEURS_DE_TEST, ServeurLocal } from "../mur/serveur-local.js";

const mur = murJson as unknown as ConfigMur;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const contenu = $("contenu");
const surface = surfacesEnCache(plateformeNavigateur);

type Reponse = { ok: true } & Record<string, unknown>;

// ---------- Accès au serveur (en ligne, ou local pour essayer) ----------

let local: ServeurLocal | undefined;
async function appel<T = Reponse>(r: RequeteConsole): Promise<T> {
  const res = local ? await local.console(r) : await consoleEnLigne(r);
  if (!res.ok) throw new Error(res.motif);
  return res as T;
}

const echapper = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const date = (t: number | undefined) => (t ? new Date(t).toLocaleString("fr-BE", { dateStyle: "short", timeStyle: "short" }) : "");
function age(depuis: number): string {
  const m = Math.max(0, Math.round((Date.now() - depuis) / 60_000));
  return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h` : `${Math.round(m / 1440)} j`;
}
const pourcent = (x: number | undefined) => (x === undefined ? "—" : `${Math.round(100 * x)} %`);

let moi: { id: string; nom: string; role: Role; parametres: Parametres };
const estAdmin = () => moi.role === "admin";

function erreur(e: unknown): void {
  contenu.insertAdjacentHTML("afterbegin", `<p class="erreur">${echapper((e as Error).message ?? e)}</p>`);
}

// ---------- Dessin d'un graff ----------

function dessinerGraff(g: GraffPublie, largeur = 520): HTMLCanvasElement {
  const S = moi.parametres.TAILLE_CELLULE;
  const b = boiteDesCellules(g.cellules, S);
  const marge = 32;
  const region = { x: b.x - marge, y: b.y - marge, largeur: b.largeur + 2 * marge, hauteur: b.hauteur + 2 * marge };
  const k = Math.min(2, largeur / region.largeur);
  const c = document.createElement("canvas");
  c.className = "graff";
  c.width = Math.ceil(region.largeur * k);
  c.height = Math.ceil(region.hauteur * k);
  dessinerRegion(c.getContext("2d")!, { mur, surface, graffs: [{ ...g, opacite: 1 }], region, echelle: k, tailleCellule: S, plateforme: plateformeNavigateur });
  return c;
}

function lienMur(g: GraffPublie): string {
  const b = boiteDesCellules(g.cellules, moi.parametres.TAILLE_CELLULE);
  return g.statut === "actif" ? `/g/${g.id}` : `/@${Math.round(b.x + b.largeur / 2)},${Math.round(b.y + b.hauteur / 2)},1.000`;
}

// ---------- Panneau de décision : motif, message pré-rempli et modifiable ----------

interface Decider {
  titre: string;
  modele?: CleModele;
  motif?: boolean;
  jours?: boolean;
  /** Le message est-il obligatoire ? */
  messageObligatoire?: boolean;
  joueurId: string;
  graffId?: string;
  envoyer: (o: { motif?: string; jours?: number; message: Modele | null }) => Promise<void>;
}

async function panneauDecision(ou: HTMLElement, d: Decider): Promise<void> {
  ou.querySelector(".panneau")?.remove();
  const p = document.createElement("div");
  p.className = "panneau";
  p.innerHTML = `<h3>${echapper(d.titre)}</h3>
    ${d.motif ? `<label>Motif <select class="motif">${Object.entries(MOTIFS_GRAFF).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>` : ""}
    ${d.jours ? `<label>Durée <select class="jours"><option value="1">1 jour</option><option value="7" selected>7 jours</option><option value="30">30 jours</option></select></label>` : ""}
    <label><span><input type="checkbox" class="avec-message" ${d.modele || d.messageObligatoire ? "checked" : ""}> Envoyer un message au joueur</span></label>
    <div class="message">
      <label>Titre <input class="titre"></label>
      <label>Texte <textarea class="texte" rows="5"></textarea></label>
      <div class="groupe"><button type="button" class="vierge">Page blanche</button><button type="button" class="remodele" ${d.modele ? "" : "hidden"}>Revenir au modèle</button></div>
    </div>
    <p class="erreur"></p>
    <div class="groupe"><button class="principal confirmer">Confirmer</button><button class="annuler">Annuler</button></div>`;
  ou.append(p);
  const q = <T extends HTMLElement>(s: string) => p.querySelector(s) as T;
  const remplir = async () => {
    if (!d.modele) return;
    const motif = q<HTMLSelectElement>(".motif")?.value;
    const jours = q<HTMLSelectElement>(".jours")?.value;
    const { variables } = await appel<{ variables: Record<string, string> }>({ action: "variables", joueurId: d.joueurId, graffId: d.graffId, motif, jours: Number(jours) || undefined });
    const { modeles } = await appel<{ modeles: Record<string, Modele> }>({ action: "modeles" });
    const m = modeles[d.modele] ?? MODELES_PAR_DEFAUT[d.modele];
    q<HTMLInputElement>(".titre").value = remplirModele(m.titre, variables);
    q<HTMLTextAreaElement>(".texte").value = remplirModele(m.texte, variables);
  };
  const majVisibilite = () => (q<HTMLElement>(".message").hidden = !q<HTMLInputElement>(".avec-message").checked);
  q(".avec-message").addEventListener("change", majVisibilite);
  q(".motif")?.addEventListener("change", () => void remplir());
  q(".jours")?.addEventListener("change", () => void remplir());
  q(".vierge").addEventListener("click", () => {
    q<HTMLInputElement>(".titre").value = "Message de l'équipe GraffWall";
    q<HTMLTextAreaElement>(".texte").value = "";
  });
  q(".remodele").addEventListener("click", () => void remplir());
  q(".annuler").addEventListener("click", () => p.remove());
  q(".confirmer").addEventListener("click", async () => {
    const avec = q<HTMLInputElement>(".avec-message").checked;
    const message = avec ? { titre: q<HTMLInputElement>(".titre").value, texte: q<HTMLTextAreaElement>(".texte").value } : null;
    if (d.messageObligatoire && !message?.texte.trim()) {
      q(".erreur").textContent = "Cette décision a besoin d'un message.";
      return;
    }
    try {
      await d.envoyer({ motif: q<HTMLSelectElement>(".motif")?.value, jours: Number(q<HTMLSelectElement>(".jours")?.value) || undefined, message });
    } catch (e) {
      q(".erreur").textContent = (e as Error).message;
    }
  });
  majVisibilite();
  await remplir().catch(() => undefined);
  p.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ---------- Vues ----------

async function vueAccueil(): Promise<void> {
  const t = await appel<{ files: { cle: FileConsole; nom: string; nombre: number; plusAncien?: number }[]; aValider: number }>({ action: "tableau" });
  contenu.innerHTML = `<h1>Accueil</h1><div class="cartes">
    <div class="carte ${t.aValider ? "" : "vide"}" data-aller="a_valider"><div class="nombre">${t.aValider}</div>À valider (sous bâche)</div>
    ${t.files
      .map((f) => `<div class="carte ${f.nombre ? "" : "vide"}" data-file="${f.cle}"><div class="nombre">${f.nombre}</div>${echapper(f.nom)}<br><span class="gris">${f.plusAncien ? `plus ancien : ${age(f.plusAncien)}` : "rien en attente"}</span></div>`)
      .join("")}</div>
    <p class="gris">Les files se remplissent toutes seules : contestations des auteurs, graffs masqués par les signalements, bâches sans décision après ${Math.round(moi.parametres.DELAI_VALIDATION_MAX / 3_600_000)} h, signalements mitigés, joueurs signalés.</p>`;
  contenu.querySelectorAll<HTMLElement>("[data-file]").forEach((c) => c.addEventListener("click", () => aller(`file:${c.dataset.file}`)));
  contenu.querySelector<HTMLElement>("[data-aller]")?.addEventListener("click", () => aller("a_valider"));
}

async function vueAValider(): Promise<void> {
  const { graffs } = await appel<{ graffs: GraffPublie[] }>({ action: "a_valider" });
  contenu.innerHTML = `<h1>À valider</h1><p class="gris">Graffs sous bâche. ${moi.parametres.NB_VALIDATIONS} avis « OK » font tomber la bâche ; ${moi.parametres.NB_REFUS} « Pas OK » le refusent. Tu ne vois pas les tiens.</p>
    ${graffs.length ? "" : "<p>Rien à valider pour l'instant.</p>"}<div class="valider"></div>`;
  const grille = contenu.querySelector(".valider")!;
  for (const g of graffs) {
    const a = document.createElement("article");
    a.append(dessinerGraff(g, 400));
    a.insertAdjacentHTML(
      "beforeend",
      `<p><strong>${echapper(g.auteurNom)}</strong> <span class="gris">il y a ${age(g.publieLe)}</span></p>
      <div class="groupe"><button class="principal ok">OK pour le mur</button>
      <select class="motif">${Object.entries(MOTIFS_GRAFF).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
      <button class="danger pasok">Pas OK</button></div><p class="erreur"></p>`,
    );
    const voter = async (ok: boolean) => {
      try {
        await appel({ action: "moderer", graffId: g.id, ok, motif: a.querySelector<HTMLSelectElement>(".motif")!.value });
        a.remove();
      } catch (e) {
        a.querySelector(".erreur")!.textContent = (e as Error).message;
      }
    };
    a.querySelector(".ok")!.addEventListener("click", () => void voter(true));
    a.querySelector(".pasok")!.addEventListener("click", () => void voter(false));
    grille.append(a);
  }
}

async function vueFile(cle: FileConsole, tri: "anciennete" | "gravite" = "anciennete"): Promise<void> {
  const { cas } = await appel<{ cas: ResumeCas[] }>({ action: "file", file: cle, tri });
  contenu.innerHTML = `<h1>${echapper(FILES_CONSOLE[cle])}</h1>
    <div class="groupe">Trier : <button data-tri="anciennete" class="${tri === "anciennete" ? "actif" : ""}">par ancienneté</button><button data-tri="gravite" class="${tri === "gravite" ? "actif" : ""}">par gravité</button></div>
    <div class="liste">${cas.length ? cas.map((c, i) => `<div class="ligne grave${c.gravite}" data-i="${i}"><div><strong>${echapper(c.titre)}</strong><div class="detail">${echapper(c.detail)}</div></div><time>depuis ${age(c.depuis)}</time></div>`).join("") : "<p>File vide.</p>"}</div>`;
  contenu.querySelectorAll<HTMLButtonElement>("[data-tri]").forEach((b) => b.addEventListener("click", () => void vueFile(cle, b.dataset.tri as "anciennete" | "gravite")));
  contenu.querySelectorAll<HTMLElement>("[data-i]").forEach((l) =>
    l.addEventListener("click", () => {
      const c = cas[Number(l.dataset.i)]!;
      aller(c.graffId ? `cas:${c.graffId}` : `joueur:${c.joueurId}`);
    }),
  );
}

const STATUTS: Record<string, string> = { en_attente: "sous bâche", actif: "sur le mur", refuse: "refusé", masque: "masqué", efface: "effacé (usure)", supprime: "supprimé" };

/** Actions possibles sur un graff selon son statut, avec le modèle de message qui va avec. */
const ACTIONS_GRAFF: { quoi: string; nom: string; statuts: string[]; modele?: CleModele; motif?: boolean; classe?: string }[] = [
  { quoi: "valider", nom: "Valider (faire tomber la bâche)", statuts: ["en_attente"], modele: "graff_valide" },
  { quoi: "retablir", nom: "Rétablir", statuts: ["refuse", "masque"], modele: "graff_retabli" },
  { quoi: "confirmer", nom: "Confirmer le refus", statuts: ["refuse", "masque"], modele: "refus_confirme" },
  { quoi: "garder", nom: "Garder (remettre les signalements à zéro)", statuts: ["actif"] },
  { quoi: "refuser", nom: "Refuser", statuts: ["en_attente"], modele: "graff_refuse", motif: true, classe: "danger" },
  { quoi: "masquer", nom: "Masquer", statuts: ["actif"], modele: "graff_masque", motif: true, classe: "danger" },
  { quoi: "supprimer", nom: "Supprimer définitivement", statuts: ["en_attente", "actif", "refuse", "masque"], modele: "graff_supprime", motif: true, classe: "danger" },
];

async function vueCas(graffId: string): Promise<void> {
  const { cas } = await appel<{ cas: CasConsole }>({ action: "cas", graffId });
  const g = cas.graff, a = cas.auteur;
  contenu.innerHTML = `<h1>Graff de ${echapper(g.auteurNom)} <span class="statut">${STATUTS[g.statut] ?? g.statut}</span></h1>
    <div class="fiche"><div class="image"></div><div>
      <p><a href="${lienMur(g)}" target="_blank">Ouvrir à sa place sur le mur</a></p>
      <p class="gris">Publié le ${date(g.publieLe)} · ${g.likes} like(s), ${g.dislikes} dislike(s) · score de signalement ${g.moderation.score.toFixed(2)} sur ${moi.parametres.SEUIL_SIGNALEMENT}</p>
      ${g.moderation.contestation ? `<div class="panneau"><strong>Contestation</strong> (${date(g.moderation.contestation.le)}) : ${echapper(RAISONS_CONTESTATION[g.moderation.contestation.raison] ?? g.moderation.contestation.raison)}<br>« ${echapper(g.moderation.contestation.message || "sans message")} »</div>` : ""}
      <h2>Historique</h2><ul class="historique">${cas.historique.map((h) => `<li><span class="gris">${date(h.le)}</span> ${echapper(h.texte)}</li>`).join("")}</ul>
      ${a ? `<h2>Auteur</h2><p><a href="#" data-joueur="${a.id}">${echapper(a.nom)}</a> · inscrit il y a ${age(a.creeLe)} · ${a.graffs.total} graff(s), ${a.graffs.refuses} refusé(s), ${a.graffs.masques} masqué(s) · ${a.sanctions.length} décision(s) passée(s)${a.banni ? " · <strong>banni</strong>" : ""}</p><p class="gris">${echapper(a.comptesLies)}</p>` : ""}
      ${cas.moderateurs.length ? `<h2>Modérateurs</h2><table><tr><th>Qui</th><th>Avis</th><th>Accord avec les décisions finales</th></tr>${cas.moderateurs.map((m) => `<tr><td>${echapper(m.nom)}</td><td>${m.ok ? "OK" : `Pas OK : ${echapper(m.motif)}`}</td><td>${pourcent(m.accord)}</td></tr>`).join("")}</table>` : ""}
      ${cas.signaleurs.length ? `<h2>Signaleurs</h2><table><tr><th>Qui</th><th>Motif</th><th>Poids</th><th>Signalements suivis d'un retrait</th></tr>${cas.signaleurs.map((s) => `<tr><td><a href="#" data-joueur="${s.id}">${echapper(s.nom)}</a></td><td>${echapper(s.motif)}</td><td>${s.poids.toFixed(2)}</td><td>${pourcent(s.accord)}</td></tr>`).join("")}</table>` : ""}
      <div class="actions admin-seul"><h2>Décision</h2><div class="groupe"></div></div>
    </div></div>`;
  contenu.querySelector(".image")!.append(g.traces.length ? dessinerGraff(g) : Object.assign(document.createElement("p"), { textContent: "Tracés supprimés." }));
  contenu.querySelectorAll<HTMLElement>("[data-joueur]").forEach((l) => l.addEventListener("click", (e) => (e.preventDefault(), aller(`joueur:${l.dataset.joueur}`))));
  const zone = contenu.querySelector<HTMLElement>(".actions")!;
  zone.hidden = !estAdmin();
  const boutons = zone.querySelector(".groupe")!;
  for (const ac of ACTIONS_GRAFF.filter((x) => x.statuts.includes(g.statut))) {
    const b = document.createElement("button");
    b.textContent = ac.nom;
    if (ac.classe) b.className = ac.classe;
    b.addEventListener("click", () =>
      void panneauDecision(zone, {
        titre: ac.nom,
        modele: ac.modele,
        motif: ac.motif,
        joueurId: g.auteurId,
        graffId: g.id,
        envoyer: async (o) => {
          await appel({ action: "agir_graff", graffId: g.id, quoi: ac.quoi, motif: o.motif, message: o.message });
          await vueCas(g.id);
          contenu.insertAdjacentHTML("afterbegin", `<p class="ok">Fait : ${echapper(ac.nom)}.</p>`);
        },
      }),
    );
    boutons.append(b);
  }
  if (!boutons.children.length) boutons.textContent = "Aucune action possible sur ce graff.";
}

const ACTIONS_JOUEUR: { quoi: string; nom: string; quand: (j: FicheJoueurConsole) => boolean; modele?: CleModele; jours?: boolean; messageObligatoire?: boolean; classe?: string }[] = [
  { quoi: "avertir", nom: "Avertir", quand: () => true, modele: "avertissement", messageObligatoire: true },
  { quoi: "classer", nom: "Classer les signalements reçus", quand: (j) => j.signalementsRecus.some((s) => !s.traite) },
  { quoi: "nommer_moderateur", nom: "Nommer modérateur", quand: (j) => !j.role && !j.banni },
  { quoi: "retirer_moderateur", nom: "Retirer le rôle de modérateur", quand: (j) => j.role === "moderateur" },
  { quoi: "retirer_vote", nom: "Retirer le droit de vote", quand: (j) => !j.voteRetire, classe: "danger" },
  { quoi: "rendre_vote", nom: "Rendre le droit de vote", quand: (j) => j.voteRetire },
  { quoi: "annuler_signalements", nom: "Annuler le poids de ses signalements", quand: (j) => !j.signalementsAnnules, classe: "danger" },
  { quoi: "retablir_signalements", nom: "Rendre du poids à ses signalements", quand: (j) => j.signalementsAnnules },
  { quoi: "suspendre", nom: "Suspendre", quand: (j) => !j.suspenduJusqua && !j.banni, modele: "suspension", jours: true, classe: "danger" },
  { quoi: "lever_suspension", nom: "Lever la suspension", quand: (j) => Boolean(j.suspenduJusqua) },
  { quoi: "bannir", nom: "Bannir", quand: (j) => !j.banni && j.role !== "admin", modele: "bannissement", classe: "danger" },
  { quoi: "debannir", nom: "Lever le bannissement", quand: (j) => j.banni },
];

async function vueJoueur(id: string): Promise<void> {
  const { joueur: j } = await appel<{ joueur: FicheJoueurConsole }>({ action: "joueur", joueurId: id });
  contenu.innerHTML = `<h1>${echapper(j.nom)} ${j.role ? `<span class="statut">${j.role}</span>` : ""} ${j.banni ? '<span class="statut">banni</span>' : ""} ${j.suspenduJusqua ? `<span class="statut">suspendu jusqu'au ${date(j.suspenduJusqua)}</span>` : ""}</h1>
    <p>Inscrit il y a ${age(j.creeLe)} · ${j.graffs.total} graff(s) publiés : ${j.graffs.actifs} sur le mur, ${j.graffs.enAttente} sous bâche, ${j.graffs.refuses} refusé(s), ${j.graffs.masques} masqué(s) · ${j.valides} validé(s) depuis le dernier refus</p>
    <p>${j.voteRetire ? "<strong>Droit de vote retiré.</strong> " : ""}${j.signalementsAnnules ? "<strong>Signalements sans poids.</strong> " : ""}
      Modération : ${j.accordModeration ? `${j.accordModeration.votes} avis, ${pourcent(j.accordModeration.taux)} d'accord` : "aucun avis"} · désaveux récents : ${j.desaveux} ·
      Signalements faits : ${j.accordSignalements ? `${j.accordSignalements.signalements}, ${pourcent(j.accordSignalements.taux)} suivis d'un retrait` : "aucun"}</p>
    <p class="gris">Comptes possiblement liés : ${echapper(j.comptesLies)}</p>
    <h2>Signalements reçus</h2>${j.signalementsRecus.length ? `<table><tr><th>Date</th><th>Par</th><th>Motif</th><th></th></tr>${j.signalementsRecus.map((s) => `<tr><td>${date(s.le)}</td><td>${echapper(s.parNom)}</td><td>${echapper(s.motif)}</td><td>${s.traite ? "classé" : "<strong>à traiter</strong>"}</td></tr>`).join("")}</table>` : "<p>Aucun.</p>"}
    <h2>Décisions passées</h2>${j.sanctions.length ? `<ul>${j.sanctions.map((d) => `<li><span class="gris">${date(d.le)}</span> ${echapper(d.acteurNom)} : ${echapper(d.action)}${d.details ? ` (${echapper(d.details)})` : ""}</li>`).join("")}</ul>` : "<p>Aucune.</p>"}
    <div class="actions"><h2>Actions</h2><div class="groupe"></div></div>`;
  const zone = contenu.querySelector<HTMLElement>(".actions")!;
  const boutons = zone.querySelector(".groupe")!;
  for (const ac of ACTIONS_JOUEUR.filter((x) => x.quand(j))) {
    const b = document.createElement("button");
    b.textContent = ac.nom;
    if (ac.classe) b.className = ac.classe;
    b.addEventListener("click", () =>
      void panneauDecision(zone, {
        titre: ac.nom,
        modele: ac.modele,
        jours: ac.jours,
        messageObligatoire: ac.messageObligatoire,
        joueurId: j.id,
        envoyer: async (o) => {
          await appel({ action: "agir_joueur", joueurId: j.id, quoi: ac.quoi, jours: o.jours, message: o.message });
          await vueJoueur(j.id);
          contenu.insertAdjacentHTML("afterbegin", `<p class="ok">Fait : ${echapper(ac.nom)}.</p>`);
        },
      }),
    );
    boutons.append(b);
  }
}

async function vueJoueurs(recherche = ""): Promise<void> {
  const { joueurs } = await appel<{ joueurs: { id: string; nom: string; creeLe: number; role?: string; banni: boolean; suspendu: boolean }[] }>({ action: "joueurs", recherche });
  contenu.innerHTML = `<h1>Joueurs</h1><p><input id="recherche" placeholder="Chercher un pseudo" value="${echapper(recherche)}"> <button id="chercher">Chercher</button></p>
    <div class="liste">${joueurs.map((j) => `<div class="ligne" data-joueur="${j.id}"><strong>${echapper(j.nom)}</strong><span class="gris">${j.role ?? ""} ${j.banni ? "banni" : ""} ${j.suspendu ? "suspendu" : ""}</span><time>inscrit il y a ${age(j.creeLe)}</time></div>`).join("")}</div>`;
  $("chercher").addEventListener("click", () => void vueJoueurs($<HTMLInputElement>("recherche").value));
  $("recherche").addEventListener("keydown", (e) => e.key === "Enter" && void vueJoueurs($<HTMLInputElement>("recherche").value));
  contenu.querySelectorAll<HTMLElement>("[data-joueur]").forEach((l) => l.addEventListener("click", () => aller(`joueur:${l.dataset.joueur}`)));
}

async function vueModerateurs(): Promise<void> {
  const { moderateurs } = await appel<{ moderateurs: { id: string; nom: string; role: string; accord?: { votes: number; taux: number }; desaveux: number }[] }>({ action: "moderateurs" });
  contenu.innerHTML = `<h1>Modérateurs</h1><p class="gris">Pour nommer quelqu'un, ouvre sa fiche dans « Joueurs ». Après ${moi.parametres.DESAVEUX_MAX} désaveux en ${Math.round(moi.parametres.PERIODE_DESAVEUX / 86_400_000)} jours (graff refusé puis rétabli par l'admin), un modérateur perd son rôle.</p>
    <table><tr><th>Qui</th><th>Rôle</th><th>Avis donnés</th><th>Accord</th><th>Désaveux récents</th></tr>${moderateurs.map((m) => `<tr data-joueur="${m.id}"><td><a href="#">${echapper(m.nom)}</a></td><td>${m.role}</td><td>${m.accord?.votes ?? 0}</td><td>${pourcent(m.accord?.taux)}</td><td>${m.desaveux}</td></tr>`).join("")}</table>`;
  contenu.querySelectorAll<HTMLElement>("[data-joueur]").forEach((l) => l.addEventListener("click", (e) => (e.preventDefault(), aller(`joueur:${l.dataset.joueur}`))));
}

/** Paramètres qui sont des durées : affichés et saisis en heures. */
const DUREES = /^(IMMUNITE_DEPART|IMMUNITE_PAR_|IMMUNITE_RESTANTE|DELAI_|DUREE_|RECHARGE_|PERIODE_|ANCIENNETE_|AGE_MAX|SEUIL_A_SAUVER|ENCRE_DUREE)/;
const HEURE = 3_600_000;

async function vueParametres(): Promise<void> {
  const r = await appel<{ parametres: Parametres; defauts: Parametres; figes: string[] }>({ action: "parametres" });
  const decisions = (await appel<{ decisions: Decision[] }>({ action: "journal", limite: 200 })).decisions.filter((d) => d.action === "changer_parametres");
  const champ = (cle: keyof Parametres) => {
    const v = r.parametres[cle], fige = r.figes.includes(cle);
    if (cle === "MODE_VALIDATION") return `<select data-cle="${cle}">${["nouveaux", "tous", "aucun"].map((m) => `<option ${m === v ? "selected" : ""}>${m}</option>`).join("")}</select>`;
    if (typeof v === "string") return `<input data-cle="${cle}" value="${echapper(v)}">`;
    const enHeures = DUREES.test(cle) && cle !== "ENCRE_DUREE_SUR_PLACE";
    const affiche = enHeures ? +(v / HEURE).toFixed(4) : v;
    return `<input type="number" step="any" min="0" data-cle="${cle}" data-heures="${enHeures ? 1 : 0}" data-initial="${affiche}" value="${affiche}" ${fige ? "disabled" : ""}> ${enHeures ? "h" : ""}`;
  };
  const defaut = (cle: keyof Parametres) => {
    const v = r.defauts[cle];
    return typeof v === "number" && DUREES.test(cle) && cle !== "ENCRE_DUREE_SUR_PLACE" ? `${+(v / HEURE).toFixed(4)} h` : String(v);
  };
  contenu.innerHTML = `<h1>Paramètres du jeu</h1>
    <p class="gris">Changés tout de suite, sans redéployer. MODE_VALIDATION : <b>nouveaux</b> (les nouveaux joueurs passent sous bâche), <b>tous</b> (tout le monde, en cas d'attaque), <b>aucun</b> (personne : pratique pour l'alpha entre proches). Chaque changement est noté au journal.</p>
    <p><button class="principal" id="enregistrer">Enregistrer les changements</button> <span id="etat-parametres"></span></p>
    <table><tr><th>Paramètre</th><th>Valeur</th><th>Au lancement</th></tr>${(Object.keys(r.parametres) as (keyof Parametres)[]).map((k) => `<tr><td>${k}${r.figes.includes(k) ? " <span class='gris'>(figé)</span>" : ""}</td><td>${champ(k)}</td><td class="gris">${defaut(k)}</td></tr>`).join("")}</table>
    <h2>Historique des changements</h2>${decisions.length ? `<ul>${decisions.map((d) => `<li><span class="gris">${date(d.le)}</span> ${echapper(d.acteurNom)} : ${echapper(d.details)}</li>`).join("")}</ul>` : "<p>Aucun changement.</p>"}`;
  $("enregistrer").addEventListener("click", async () => {
    const valeurs: Record<string, unknown> = {};
    contenu.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-cle]").forEach((c) => {
      if (c.disabled) return;
      const cle = c.dataset.cle as keyof Parametres;
      const ancien = r.parametres[cle];
      // Seuls les champs touchés partent : une durée affichée arrondie (10 min = 0,1667 h) ne doit pas changer en douce.
      if (typeof ancien === "number") {
        if (c.value === c.dataset.initial) return;
        valeurs[cle] = Math.round(Number(c.value) * (c.dataset.heures === "1" ? HEURE : 1) * 1000) / 1000;
      } else if (c.value !== ancien) valeurs[cle] = c.value;
    });
    try {
      if (!Object.keys(valeurs).length) {
        $("etat-parametres").textContent = "Rien n'a changé.";
        return;
      }
      await appel({ action: "changer_parametres", valeurs });
      await vueParametres();
      $("etat-parametres").innerHTML = `<span class="ok">Enregistré : ${echapper(Object.keys(valeurs).join(", "))}.</span>`;
    } catch (e) {
      $("etat-parametres").innerHTML = `<span class="erreur">${echapper((e as Error).message)}</span>`;
    }
  });
}

async function vueModeles(): Promise<void> {
  const { modeles } = await appel<{ modeles: Record<string, Modele> }>({ action: "modeles" });
  contenu.innerHTML = `<h1>Modèles de message</h1><p class="gris">Variables remplies toutes seules : {pseudo}, {motif}, {lien_graff}, {date}, {duree_sanction}. Dans chaque décision, le texte reste modifiable avant l'envoi.</p>
    ${Object.entries(modeles).map(([cle, m]) => `<div class="panneau" data-modele="${cle}"><h3>${cle}</h3><label>Titre <input class="titre" value="${echapper(m.titre)}"></label><label>Texte <textarea class="texte" rows="4">${echapper(m.texte)}</textarea></label><button class="principal">Enregistrer</button> <span class="etat"></span></div>`).join("")}`;
  contenu.querySelectorAll<HTMLElement>("[data-modele]").forEach((p) =>
    p.querySelector("button")!.addEventListener("click", async () => {
      try {
        await appel({ action: "changer_modele", cle: p.dataset.modele, modele: { titre: p.querySelector<HTMLInputElement>(".titre")!.value, texte: p.querySelector<HTMLTextAreaElement>(".texte")!.value } });
        p.querySelector(".etat")!.innerHTML = '<span class="ok">Enregistré.</span>';
      } catch (e) {
        p.querySelector(".etat")!.innerHTML = `<span class="erreur">${echapper((e as Error).message)}</span>`;
      }
    }),
  );
}

async function vueJournal(avant?: number): Promise<void> {
  const { decisions } = await appel<{ decisions: Decision[] }>({ action: "journal", limite: 100, avant });
  contenu.innerHTML = `<h1>Journal</h1><p class="gris">Chaque décision est gardée pour toujours : elle sert de preuve en cas de litige.</p>
    <table><tr><th>Date</th><th>Qui</th><th>Action</th><th>Sur</th><th>Motif, détails</th><th>Message envoyé</th></tr>
    ${decisions.map((d) => `<tr><td>${date(d.le)}</td><td>${echapper(d.acteurNom)}</td><td>${echapper(d.action)}</td><td>${d.cible.type === "graff" ? `<a href="#" data-cas="${d.cible.id}">${echapper(d.cible.nom ?? d.cible.id)}</a>` : d.cible.type === "joueur" ? `<a href="#" data-joueur="${d.cible.id}">${echapper(d.cible.nom ?? d.cible.id)}</a>` : echapper(d.cible.type)}</td><td>${echapper([d.motif && (MOTIFS_GRAFF as Record<string, string>)[d.motif], d.details].filter(Boolean).join(" · "))}</td><td>${d.message ? `<strong>${echapper(d.message.titre)}</strong><br>${echapper(d.message.texte)}` : ""}</td></tr>`).join("")}</table>
    ${decisions.length === 100 ? '<p><button id="plus">Plus ancien</button></p>' : ""}`;
  contenu.querySelectorAll<HTMLElement>("[data-cas]").forEach((l) => l.addEventListener("click", (e) => (e.preventDefault(), aller(`cas:${l.dataset.cas}`))));
  contenu.querySelectorAll<HTMLElement>("[data-joueur]").forEach((l) => l.addEventListener("click", (e) => (e.preventDefault(), aller(`joueur:${l.dataset.joueur}`))));
  document.getElementById("plus")?.addEventListener("click", () => void vueJournal(decisions.at(-1)!.le));
}

// ---------- Navigation (dans l'adresse, pour pouvoir revenir en arrière) ----------

function aller(vue: string): void {
  if (location.hash.slice(1) === vue) void afficher();
  else location.hash = vue;
}

async function afficher(): Promise<void> {
  const [vue, arg] = (location.hash.slice(1) || "accueil").split(":") as [string, string | undefined];
  document.querySelectorAll<HTMLButtonElement>("#onglets button").forEach((b) => b.classList.toggle("actif", b.dataset.vue === vue));
  contenu.innerHTML = "<p>Chargement…</p>";
  try {
    if (vue === "a_valider") await vueAValider();
    else if (vue === "file" && arg && arg in FILES_CONSOLE) await vueFile(arg as FileConsole);
    else if (vue === "cas" && arg) await vueCas(arg);
    else if (vue === "joueur" && arg && estAdmin()) await vueJoueur(arg);
    else if (vue === "joueurs" && estAdmin()) await vueJoueurs();
    else if (vue === "moderateurs" && estAdmin()) await vueModerateurs();
    else if (vue === "parametres" && estAdmin()) await vueParametres();
    else if (vue === "modeles" && estAdmin()) await vueModeles();
    else if (vue === "journal" && estAdmin()) await vueJournal();
    else await vueAccueil();
  } catch (e) {
    contenu.innerHTML = "";
    erreur(e);
  }
}

// ---------- Entrée ----------

async function entrer(): Promise<void> {
  try {
    moi = await appel({ action: "moi" });
  } catch (e) {
    const motif = (e as Error).message;
    if (local) {
      contenu.innerHTML = `<p>Ce joueur d'essai n'est ni admin ni modérateur. Choisis « Toi (admin) » ou « Ton voisin (modérateur) » en haut.</p>`;
      return;
    }
    if (/session/i.test(motif)) {
      contenu.innerHTML = `<p>Ouvre d'abord <a href="/">le mur</a> et entre ton pseudo, puis reviens ici.</p>`;
      return;
    }
    // Pas encore de rôle : on peut entrer comme admin avec le code CODE_ADMIN.
    contenu.innerHTML = `<h1>Accès réservé</h1><p>La console est réservée à l'équipe et aux modérateurs. Si tu as le code admin, entre-le : ton joueur deviendra admin.</p>
      <form id="form-admin"><input id="code-admin" type="password" autocomplete="off" placeholder="Code admin"> <button class="principal">Entrer</button></form><p class="erreur" id="erreur-admin"></p>`;
    $("form-admin").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const r = await devenirAdmin($<HTMLInputElement>("code-admin").value);
      if (r.ok) void entrer();
      else $("erreur-admin").textContent = r.motif;
    });
    return;
  }
  $("qui").textContent = `${moi.nom} · ${moi.role === "admin" ? "admin" : "modérateur"}`;
  $("onglets").hidden = false;
  document.querySelectorAll<HTMLElement>("#onglets .admin").forEach((b) => (b.hidden = !estAdmin()));
  await afficher();
}

document.querySelectorAll<HTMLButtonElement>("#onglets button").forEach((b) => b.addEventListener("click", () => aller(b.dataset.vue!)));
window.addEventListener("hashchange", () => void afficher());

if (await serveurEnLigne()) await entrer();
else {
  // Mode local : même console, sur les données du mur local (navigateur), avec les joueurs d'essai.
  local = new ServeurLocal(mur);
  await local.charger();
  const choix = $<HTMLSelectElement>("joueur-local");
  for (const j of JOUEURS_DE_TEST) choix.add(new Option(`${j.nom}${j.role === "admin" ? " (admin)" : j.role ? " (modérateur)" : ""}`, j.id));
  choix.value = JOUEURS_DE_TEST.find((j) => j.role === "admin")!.id;
  local.joueurId = choix.value;
  $("choix-local").hidden = false;
  choix.addEventListener("change", () => {
    local!.joueurId = choix.value;
    $("onglets").hidden = true;
    void entrer();
  });
  await entrer();
}

// Accès pour les tests automatiques.
(window as unknown as { console_graffwall: unknown }).console_graffwall = { appel, aller };
