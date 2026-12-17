import { calculerEmpreinte } from "@graff-wall/rules";
import { assemblerParametres, compacterTraces, deplierTraces, type ConfigMur, type DemandePublication, type MessageDirect, type Trace } from "@graff-wall/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { CoeurMur, DepotMemoire, traiterConsole, VuesConsole } from "./index.js";

const P = assemblerParametres();
const H = 3_600_000;
const mur: ConfigMur = { id: "main", largeur: 8192, hauteur: 8192, tailleZone: 2048, zones: [], surfaces: [] };
const limites = { largeur: 8192 / P.TAILLE_CELLULE, hauteur: 8192 / P.TAILLE_CELLULE };

function trait(longueur = 200, couleur = "#ff0000"): Trace {
  const points = [];
  for (let i = 0; i <= longueur; i += 4) points.push({ x: i, y: Math.round(20 * Math.sin(i / 30)) || 0, t: i * 2, p: 200 });
  return { couleur, buse: 24, points };
}

/** Ce que fait la page : empreinte moins les cases protégées qu'elle connaît. */
function demande(coeur: CoeurMur, joueur: string, x: number, y: number, traces = [trait()]): DemandePublication {
  const origine = { x, y }, graine = 1234;
  const verrou = coeur.cellulesVerrouillees(joueur);
  const cellules = calculerEmpreinte({ graine, traces }, origine, limites, P).cellules.filter((c) => !verrou.has(c));
  return { origine, graine, traces, cellules };
}

describe("cœur du serveur", () => {
  let t: number, depot: DepotMemoire, messages: MessageDirect[], coeur: CoeurMur;
  beforeEach(async () => {
    t = Date.UTC(2026, 11, 16, 10);
    depot = new DepotMemoire();
    messages = [];
    coeur = new CoeurMur(mur, P, depot, () => t, (m) => messages.push(m));
    await coeur.charger();
    // Joueurs de confiance : leurs graffs s'affichent tout de suite (la bâche est testée plus bas).
    await coeur.creerJoueur("Alice", "a", { valides: P.NB_GRAFFS_CONFIANCE });
    await coeur.creerJoueur("Bob", "b", { valides: P.NB_GRAFFS_CONFIANCE });
  });

  it("publie, débite encre et bombe, et diffuse", async () => {
    const r = await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    expect(r.ok).toBe(true);
    const e = (await coeur.etat("a"))!;
    expect(e.encre).toBeLessThan(P.ENCRE_MAX);
    expect(e.publiesAujourdhui).toBe(1);
    expect(messages.map((m) => m.type)).toEqual(["graff_publie"]);
    expect((await coeur.graffsVisibles("a"))[0]!.auteurNom).toBe("Alice");
  });

  it("refuse les cases protégées des autres, accepte les siennes (fresque)", async () => {
    await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    // Bob triche : il envoie l'empreinte complète, sans retirer les cases protégées.
    const triche = demande(coeur, "a", 1000, 1000);
    const rb = await coeur.publier("b", triche);
    expect(rb.ok).toBe(false);
    // Bob honnête : la partie libre seulement… il n'y a rien de libre au même endroit.
    expect((await coeur.publier("b", demande(coeur, "b", 1000, 1000))).ok).toBe(false);
    // Alice repasse au même endroit : accepté.
    expect((await coeur.publier("a", demande(coeur, "a", 1000, 1000))).ok).toBe(true);
  });

  it("refuse des cases inventées et un pochoir inconnu", async () => {
    const d = demande(coeur, "a", 1000, 1000);
    expect((await coeur.publier("a", { ...d, cellules: d.cellules.slice(1) })).ok).toBe(false);
    const avecPochoir = trait();
    avecPochoir.pochoir = { id: "inexistant", x: 0, y: 0, taille: 200, angle: 0 };
    expect((await coeur.publier("a", demande(coeur, "a", 1000, 1000, [avecPochoir]))).ok).toBe(false);
  });

  it("votes : pas pour soi, une seule fois, le like prolonge et se diffuse", async () => {
    const r = await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    if (!r.ok) throw new Error(r.motif);
    const id = r.graff.id;
    expect((await coeur.voter("a", id, "like")).ok).toBe(false);
    t += H;
    const v = await coeur.voter("b", id, "like");
    expect(v.ok && v.maj.immunityEnd).toBeGreaterThan(r.graff.immunityEnd);
    expect((await coeur.voter("b", id, "dislike")).ok).toBe(false);
    expect((await coeur.etat("b"))!.mesVotes).toEqual([id]);
    expect(messages.at(-1)).toMatchObject({ type: "graff_maj", maj: { id, likes: 1 } });
  });

  it("un graff sans like finit effacé, et le mur se recharge sans lui", async () => {
    await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    t += 30 * 24 * H;
    expect(coeur.fichesVisibles()).toEqual([]);
    const relu = new CoeurMur(mur, P, depot, () => t);
    await relu.charger();
    expect(relu.fichesVisibles()).toEqual([]);
  });

  it("se recharge depuis le dépôt à l'identique", async () => {
    await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    const relu = new CoeurMur(mur, P, depot, () => t);
    await relu.charger();
    expect(await relu.graffsVisibles("a")).toEqual(await coeur.graffsVisibles("a"));
    expect(await relu.etat("a")).toEqual(await coeur.etat("a"));
  });
});

describe("fond et encre", () => {
  it("le fond occupe tout le rectangle, et l'encre suit la place occupée", async () => {
    const t = Date.UTC(2026, 11, 16, 10);
    const coeur = new CoeurMur(mur, assemblerParametres(), new DepotMemoire(), () => t);
    await coeur.charger();
    await coeur.creerJoueur("Alice", "a", { valides: 3 });
    const traces = [trait(), { ...trait(), points: trait().points.map((p) => ({ ...p, y: p.y + 300 })) }];
    const avec = { ...demande(coeur, "a", 1000, 1000, traces), fond: "#204060" };
    avec.cellules = calculerEmpreinte(avec, avec.origine, limites, P).cellules;
    const r = await coeur.publier("a", avec);
    if (!r.ok) throw new Error(r.motif);
    expect(r.graff.fond).toBe("#204060");
    const e = (await coeur.etat("a"))!;
    expect(P.ENCRE_MAX - e.encre).toBeCloseTo((avec.cellules.length * 256) / P.PX2_PAR_UNITE_ENCRE, 5);
    expect((await coeur.publier("a", { ...avec, fond: "bleu" })).ok).toBe(false);
  });
});

describe("modération", () => {
  let t: number, depot: DepotMemoire, messages: MessageDirect[], coeur: CoeurMur, Pm: ReturnType<typeof assemblerParametres>;
  beforeEach(async () => {
    t = Date.UTC(2026, 11, 17, 10);
    depot = new DepotMemoire();
    messages = [];
    Pm = assemblerParametres();
    coeur = new CoeurMur(mur, Pm, depot, () => t, (m) => messages.push(m));
    await coeur.charger();
    await coeur.creerJoueur("Nouvelle", "n");
    await coeur.creerJoueur("Admin", "adm", { role: "admin", valides: 3 });
    await coeur.creerJoueur("Modo", "mod", { role: "moderateur", valides: 3 });
    await coeur.creerJoueur("Témoin", "x", { valides: 3 });
  });

  async function publierNouvelle(x = 1000) {
    const r = await coeur.publier("n", demande(coeur, "n", x, 1000));
    if (!r.ok) throw new Error(r.motif);
    return r.graff;
  }

  it("un nouveau passe sous bâche : en clair pour lui, bâche pour les autres, cases réservées", async () => {
    const g = await publierNouvelle();
    expect(g.statut).toBe("en_attente");
    expect((await coeur.graffsVisibles("n"))[0]!.traces.length).toBeGreaterThan(0);
    expect((await coeur.graffsVisibles("x"))[0]!.traces).toEqual([]);
    expect(await coeur.graffsAffiches()).toEqual([]);
    expect((await coeur.publier("x", demande(coeur, "n", 1000, 1000))).ok).toBe(false);
    expect((await coeur.voter("x", g.id, "like")).ok).toBe(false);
    expect((await coeur.etat("n"))!.sousBache).toBe(true);
  });

  it("NB_VALIDATIONS avis OK : la bâche tombe et l'immunité démarre à la validation", async () => {
    const g = await publierNouvelle();
    expect((await coeur.moderer("x", g.id, true)).ok).toBe(false); // pas modérateur
    expect((await coeur.moderer("n", g.id, true)).ok).toBe(false);
    t += 3_600_000;
    expect(await coeur.moderer("mod", g.id, true)).toMatchObject({ ok: true, issue: "en_attente" });
    expect((await coeur.moderer("mod", g.id, true)).ok).toBe(false); // une seule fois
    expect(await coeur.moderer("adm", g.id, true)).toMatchObject({ ok: true, issue: "valide" });
    const affiche = (await coeur.graffsAffiches())[0]!;
    expect(affiche.statut).toBe("actif");
    expect(affiche.immunityEnd).toBe(t + Pm.IMMUNITE_DEPART);
    expect(messages.at(-1)).toMatchObject({ type: "graff_publie" });
    expect(coeur.lireMessages("n")[0]!.titre).toContain("sur le mur");
  });

  it("refus : motif, contestation une seule fois, rétablissement par l'admin et désaveu", async () => {
    await coeur.creerJoueur("Modo 2", "mod2", { role: "moderateur" });
    const g = await publierNouvelle();
    expect((await coeur.moderer("mod", g.id, false)).ok).toBe(false); // motif obligatoire
    await coeur.moderer("mod", g.id, false, "haine");
    expect(await coeur.moderer("mod2", g.id, false, "autre")).toMatchObject({ issue: "refuse" });
    expect(messages.at(-1)).toEqual({ type: "graff_retire", id: g.id, motif: "refuse" });
    const boite = coeur.lireMessages("n");
    expect(boite[0]).toMatchObject({ graffId: g.id, contestable: true });
    expect(boite[0]!.texte).toContain("Haine");
    expect((await coeur.contester("x", g.id, "autre", "")).ok).toBe(false);
    expect((await coeur.contester("n", g.id, "mal_compris", "x".repeat(400))).ok).toBe(false);
    expect((await coeur.contester("n", g.id, "mal_compris", "C'est un dessin de chat.")).ok).toBe(true);
    expect((await coeur.contester("n", g.id, "autre", "")).ok).toBe(false);
    const vues = new VuesConsole(coeur);
    expect(vues.file("contestations").map((c) => c.graffId)).toEqual([g.id]);
    expect((await coeur.agirGraff("mod", g.id, "retablir")).ok).toBe(false); // réservé aux admins
    const r = await coeur.agirGraff("adm", g.id, "retablir", { message: { titre: "Rétabli", texte: "Désolés {pseudo}" } });
    expect(r.ok).toBe(true);
    expect((await coeur.graffsAffiches()).map((x) => x.id)).toEqual([g.id]);
    expect(vues.file("contestations")).toEqual([]);
    expect(coeur.joueur("mod")!.desaveux).toHaveLength(1);
    const journal = await coeur.journal(10);
    expect(journal[0]).toMatchObject({ action: "retablir", acteurNom: "Admin", cible: { type: "graff", id: g.id } });
  });

  it("trois désaveux en 30 jours retirent le rôle de modérateur", async () => {
    await coeur.creerJoueur("Modo 2", "mod2", { role: "moderateur" });
    for (let i = 0; i < 3; i++) {
      const g = await publierNouvelle(1000 + i * 400);
      await coeur.moderer("mod", g.id, false, "autre");
      await coeur.moderer("mod2", g.id, false, "autre");
      await coeur.agirGraff("adm", g.id, "retablir");
      t += 86_400_000;
    }
    expect(coeur.joueur("mod")!.role).toBeUndefined();
  });

  it("signalements : au seuil, le graff est masqué ; un seul par joueur ; limite par jour", async () => {
    Pm.SEUIL_SIGNALEMENT = 0.5; // deux visiteurs à 0,25
    const g = await publierNouvelle();
    await coeur.agirGraff("adm", g.id, "valider");
    expect((await coeur.signalerGraff("n", g.id, "haine")).ok).toBe(false); // le sien
    expect(await coeur.signalerGraff("x", g.id, "haine")).toMatchObject({ ok: true, masque: false });
    expect((await coeur.signalerGraff("x", g.id, "haine")).ok).toBe(false);
    expect(await coeur.signalerGraff("mod", g.id, "sexuel")).toMatchObject({ ok: true, masque: true });
    expect(messages.at(-1)).toEqual({ type: "graff_retire", id: g.id, motif: "masque" });
    expect(new VuesConsole(coeur).file("masques").map((c) => c.graffId)).toEqual([g.id]);
    expect((await coeur.etat("n"))!.sousBache).toBe(true); // retour sous bâche
    await coeur.agirGraff("adm", g.id, "confirmer", { message: { titre: "Confirmé", texte: "Refus confirmé." } });
    expect(coeur.lireMessages("n")[0]).toMatchObject({ titre: "Confirmé", contestable: false });
  });

  it("signalements mitigés : score entre les seuils depuis plus de 24 h", async () => {
    Pm.SEUIL_SIGNALEMENT_MITIGE = 0.25;
    const g = await publierNouvelle();
    await coeur.agirGraff("adm", g.id, "valider");
    await coeur.signalerGraff("x", g.id, "autre");
    const vues = new VuesConsole(coeur);
    expect(vues.file("mitiges")).toEqual([]);
    t += 25 * 3_600_000;
    expect(vues.file("mitiges").map((c) => c.graffId)).toEqual([g.id]);
    await coeur.agirGraff("adm", g.id, "garder");
    expect(vues.file("mitiges")).toEqual([]);
  });

  it("validations expirées, joueurs signalés, et tableau de la console", async () => {
    const g = await publierNouvelle();
    expect((await coeur.signalerJoueur("x", "n", "spam")).ok).toBe(true);
    expect((await coeur.signalerJoueur("x", "n", "spam")).ok).toBe(false);
    t += Pm.DELAI_VALIDATION_MAX + 1;
    const tab = new VuesConsole(coeur).tableau();
    expect(Object.fromEntries(tab.files.map((f) => [f.cle, f.nombre]))).toEqual({ contestations: 0, mitiges: 0, expirees: 1, joueurs: 1, masques: 0 });
    expect(tab.aValider).toBe(1);
    await coeur.agirJoueur("adm", "n", "classer");
    expect(new VuesConsole(coeur).file("joueurs")).toEqual([]);
    expect((await traiterConsole(coeur, "x", { action: "tableau" })).ok).toBe(false);
    expect((await traiterConsole(coeur, "mod", { action: "tableau" })).ok).toBe(true);
    expect((await traiterConsole(coeur, "mod", { action: "journal" })).ok).toBe(false);
    expect((await traiterConsole(coeur, "mod", { action: "a_valider" })) as { graffs: unknown[] }).toMatchObject({ ok: true, graffs: [{ id: g.id }] });
  });

  it("sanctions : suspension, bannissement, vote retiré, signalements annulés", async () => {
    const g = await publierNouvelle();
    await coeur.agirGraff("adm", g.id, "valider");
    await coeur.agirJoueur("adm", "x", "suspendre", { jours: 7, message: { titre: "Suspendu", texte: "7 jours" } });
    expect((await coeur.voter("x", g.id, "like")).ok).toBe(false);
    expect((await coeur.etat("x"))!.suspenduJusqua).toBe(t + 7 * 86_400_000);
    await coeur.agirJoueur("adm", "x", "lever_suspension");
    await coeur.agirJoueur("adm", "x", "retirer_vote");
    const v = await coeur.voter("x", g.id, "like");
    expect(v.ok && v.maj.likes).toBe(0);
    await coeur.signalerGraff("mod", g.id, "autre");
    await coeur.agirJoueur("adm", "mod", "annuler_signalements");
    expect((await coeur.graff(g.id))!.moderation!.score).toBe(0);
    expect((await coeur.agirJoueur("adm", "adm", "bannir")).ok).toBe(false);
    await coeur.agirJoueur("adm", "n", "bannir");
    expect((await coeur.publier("n", demande(coeur, "n", 3000, 3000))).ok).toBe(false);
    expect((await coeur.etat("n"))!.banni).toBe(true);
  });

  it("paramètres modifiables sans redéployer, notés au journal, gardés au rechargement", async () => {
    expect((await coeur.changerParametres("mod", { MODE_VALIDATION: "tous" })).ok).toBe(false);
    expect((await coeur.changerParametres("adm", { MODE_VALIDATION: "n'importe" })).ok).toBe(false);
    expect((await coeur.changerParametres("adm", { TAILLE_CELLULE: 8 })).ok).toBe(false);
    expect((await coeur.changerParametres("adm", { MODE_VALIDATION: "tous", NB_VALIDATIONS: 3 })).ok).toBe(true);
    const r = await coeur.publier("x", demande(coeur, "x", 3000, 3000));
    expect(r.ok && r.graff.statut).toBe("en_attente"); // même un joueur de confiance
    const relu = new CoeurMur(mur, assemblerParametres(), depot, () => t);
    await relu.charger();
    expect(relu.P.MODE_VALIDATION).toBe("tous");
    expect(relu.P.NB_VALIDATIONS).toBe(3);
    expect((await coeur.journal(1))[0]!.details).toContain("MODE_VALIDATION : nouveaux → tous");
  });

  it("modèles de message modifiables et remplis avec les variables du cas", async () => {
    await coeur.changerModele("adm", "graff_refuse", { titre: "Non merci", texte: "Désolé {pseudo}, motif : {motif}." });
    await coeur.creerJoueur("Modo 2", "mod2", { role: "moderateur" });
    const g = await publierNouvelle();
    await coeur.moderer("mod", g.id, false, "harcelement");
    await coeur.moderer("mod2", g.id, false, "harcelement");
    expect(coeur.lireMessages("n")[0]).toMatchObject({ titre: "Non merci", texte: "Désolé Nouvelle, motif : Harcèlement." });
    expect((await coeur.etat("n"))!.messagesNonLus).toBe(1);
    await coeur.marquerLus("n");
    expect((await coeur.etat("n"))!.messagesNonLus).toBe(0);
  });
});

describe("tracés compacts", () => {
  it("aller-retour exact, et refus des données mal formées", () => {
    const traces = [trait(), { ...trait(80, "#00ff00"), pochoir: { id: "alphabet", lettre: "B", x: 1, y: -2, taille: 300, angle: -45 } }];
    traces[0]!.points.push({ x: -1024, y: 1023, t: 4_000_000, p: 0 });
    expect(deplierTraces(JSON.parse(JSON.stringify(compacterTraces(traces))))).toEqual(traces);
    expect(() => deplierTraces([{ couleur: "rouge", buse: 8, points: "" }])).toThrow();
    expect(() => deplierTraces([{ couleur: "#ffffff", buse: 8, points: "AAA" }])).toThrow();
  });
});
