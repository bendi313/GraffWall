import { assemblerParametres } from "@graff-wall/shared";
import { describe, expect, it } from "vitest";
import { attributionDuJour, controlerPublication, jourLocal, likesRecus, mouvementPublication, soldeBombes, type MouvementBombe } from "./bombes.js";
import { coutEncre, coutGraff, debiterEncre, encreActuelle } from "./encre.js";

const P = assemblerParametres();
const MIN = 60_000;
const T0 = Date.UTC(2027, 0, 10, 12);

describe("encre", () => {
  it("se recharge linéairement de 0 à 100 en 60 min, sans dépasser 100", () => {
    const vide = { encre: 0, majLe: T0 };
    expect(encreActuelle(vide, T0 + 30 * MIN, P)).toBeCloseTo(50);
    expect(encreActuelle(vide, T0 + 60 * MIN, P)).toBe(100);
    expect(encreActuelle(vide, T0 + 600 * MIN, P)).toBe(100);
  });

  it("un graff coûte la place qu'il occupe, jamais plus qu'un réservoir plein", () => {
    expect(coutEncre(36_000, P)).toBe(36_000 / P.PX2_PAR_UNITE_ENCRE);
    expect(coutGraff(100, P)).toBe((100 * 256) / P.PX2_PAR_UNITE_ENCRE);
    expect(coutGraff(1_000_000, P)).toBe(P.ENCRE_MAX);
    expect(P.ENCRE_MAX * P.PX2_PAR_UNITE_ENCRE).toBeGreaterThanOrEqual(P.TAILLE_MAX_GRAFF ** 2);
  });

  it("bloque une publication trop coûteuse et débite sinon", () => {
    const e = { encre: 20, majLe: T0 };
    expect(debiterEncre(e, 30, T0, P).ok).toBe(false);
    const r = debiterEncre(e, 30, T0 + 6 * MIN, P);
    expect(r.ok && r.etat.encre).toBeCloseTo(0);
  });
});

describe("bombes", () => {
  // Hiver : Bruxelles est à UTC+1, minuit à Bruxelles = 23 h UTC.
  const avantMinuit = Date.UTC(2027, 0, 10, 22, 59);
  const apresMinuit = Date.UTC(2027, 0, 10, 23, 1);

  it("le jour change à minuit heure de Bruxelles", () => {
    expect(jourLocal(avantMinuit, P)).toBe("2027-01-10");
    expect(jourLocal(apresMinuit, P)).toBe("2027-01-11");
  });

  it("les bombes gratuites remplissent le stock une fois par jour, jusqu'à 3", () => {
    const m: MouvementBombe[] = [];
    const a = attributionDuJour(m, avantMinuit, P)!;
    expect(a.quantite).toBe(3);
    m.push(a);
    expect(attributionDuJour(m, avantMinuit - 30 * MIN, P)).toBeUndefined();
    m.push(mouvementPublication("g1", avantMinuit));
    const b = attributionDuJour(m, apresMinuit, P)!;
    expect(b.quantite).toBe(1);
    m.push(b);
    expect(soldeBombes(m)).toBe(3);
  });

  it("une seule bombe gratuite par jour après la période de lancement", () => {
    const normal = assemblerParametres({ BOMBES_GRATUITES_JOUR: 1 });
    expect(attributionDuJour([], T0, normal)!.quantite).toBe(1);
  });

  it("publier coûte une bombe, et un 4e graff dans la journée est refusé quelle que soit la source", () => {
    const m: MouvementBombe[] = [
      { quantite: 3, raison: "gratuite", creeLe: T0 },
      { quantite: 5, raison: "achat", creeLe: T0 },
    ];
    for (let i = 0; i < 3; i++) {
      expect(controlerPublication(m, T0, P)).toEqual({ ok: true });
      m.push(mouvementPublication(`g${i}`, T0));
    }
    expect(soldeBombes(m)).toBe(5);
    expect(controlerPublication(m, T0, P)).toEqual({ ok: false, motif: "plafond_du_jour" });
  });

  it("sans bombe, pas de publication", () => {
    expect(controlerPublication([], T0, P)).toEqual({ ok: false, motif: "plus_de_bombe" });
  });

  it("10 likes pondérés donnent une bombe, 30 likes de visiteurs aussi", () => {
    let r = { compteur: 0, nouveaux: [] as MouvementBombe[] };
    for (let i = 0; i < 9; i++) r = likesRecus(r.compteur, 1, [], T0, P);
    expect(r.nouveaux).toHaveLength(0);
    expect(likesRecus(r.compteur, 1, [], T0, P).nouveaux).toHaveLength(1);

    let v = { compteur: 0, nouveaux: [] as MouvementBombe[] };
    let total = 0;
    for (let i = 0; i < 30; i++) {
      v = likesRecus(v.compteur, P.POIDS_LIKE_VISITEUR, [], T0, P);
      total += v.nouveaux.length;
    }
    expect(total).toBe(1);
  });

  it("au plus 2 bombes gagnées par jour, et jamais au-delà d'un stock de 3", () => {
    const m: MouvementBombe[] = [];
    const r = likesRecus(0, 50, m, T0, P);
    expect(r.nouveaux).toHaveLength(2);
    const plein: MouvementBombe[] = [{ quantite: 3, raison: "gratuite", creeLe: T0 }];
    expect(likesRecus(0, 10, plein, T0, P).nouveaux).toHaveLength(0);
  });
});
