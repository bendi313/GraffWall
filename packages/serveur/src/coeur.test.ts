import { calculerEmpreinte } from "@graff-wall/rules";
import { assemblerParametres, compacterTraces, deplierTraces, type ConfigMur, type DemandePublication, type MessageDirect, type Trace } from "@graff-wall/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { CoeurMur, DepotMemoire } from "./index.js";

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
    await coeur.creerJoueur("Alice", "a");
    await coeur.creerJoueur("Bob", "b");
  });

  it("publie, débite encre et bombe, et diffuse", async () => {
    const r = await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    expect(r.ok).toBe(true);
    const e = (await coeur.etat("a"))!;
    expect(e.encre).toBeLessThan(P.ENCRE_MAX);
    expect(e.publiesAujourdhui).toBe(1);
    expect(messages.map((m) => m.type)).toEqual(["graff_publie"]);
    expect((await coeur.graffsActifs())[0]!.auteurNom).toBe("Alice");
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
    expect(coeur.fichesActives()).toEqual([]);
    const relu = new CoeurMur(mur, P, depot, () => t);
    await relu.charger();
    expect(relu.fichesActives()).toEqual([]);
  });

  it("se recharge depuis le dépôt à l'identique", async () => {
    await coeur.publier("a", demande(coeur, "a", 1000, 1000));
    const relu = new CoeurMur(mur, P, depot, () => t);
    await relu.charger();
    expect(await relu.graffsActifs()).toEqual(await coeur.graffsActifs());
    expect(await relu.etat("a")).toEqual(await coeur.etat("a"));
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
