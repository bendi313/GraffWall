import { assemblerParametres } from "@graff-wall/shared";
import { describe, expect, it } from "vitest";
import { appliquerDislike, appliquerLike, estImmunise, immuniteDeDepart, remplissageHalo, type EtatVotes } from "./immunite.js";
import { debutUsure, estEfface, opacite } from "./usure.js";

const P = assemblerParametres();
const MIN = 60_000, H = 60 * MIN;
const T0 = Date.UTC(2027, 0, 10, 12);
const D = P.IMMUNITE_DEPART; // immunité de départ (6 h)

const neuf = (): EtatVotes => ({ afficheLe: T0, immunityEnd: immuniteDeDepart(T0, P), dernierLike: null, usureAvancee: 0 });

describe("immunité", () => {
  it("un graff naît avec 6 h d'immunité", () => {
    const e = neuf();
    expect(D).toBe(6 * H);
    expect(e.immunityEnd).toBe(T0 + D);
    expect(estImmunise(e.immunityEnd, T0 + D - 1)).toBe(true);
    expect(estImmunise(e.immunityEnd, T0 + D)).toBe(false);
  });

  it("un like de visiteur ajoute 10 min, un like de membre 30 min", () => {
    expect(appliquerLike(neuf(), T0 + H, "visiteur", P).immunityEnd).toBe(T0 + D + 10 * MIN);
    expect(appliquerLike(neuf(), T0 + H, "membre", P).immunityEnd).toBe(T0 + D + 30 * MIN);
  });

  it("un like après la fin de l'immunité repart de maintenant", () => {
    const now = T0 + 8 * H;
    expect(appliquerLike(neuf(), now, "visiteur", P).immunityEnd).toBe(now + 10 * MIN);
  });

  it("l'immunité restante ne dépasse jamais 72 h", () => {
    let e = neuf();
    for (let i = 0; i < 500; i++) e = appliquerLike(e, T0, "membre", P);
    expect(e.immunityEnd).toBe(T0 + 72 * H);
    expect(remplissageHalo(e.immunityEnd, T0, P)).toBe(1);
    // 10 h plus tard, un like ajoute 30 min ; beaucoup de likes la remontent au plafond, pas au-delà.
    e = appliquerLike(e, T0 + 10 * H, "membre", P);
    expect(e.immunityEnd).toBe(T0 + 72 * H + 30 * MIN);
    for (let i = 0; i < 100; i++) e = appliquerLike(e, T0 + 10 * H, "membre", P);
    expect(e.immunityEnd).toBe(T0 + 82 * H);
  });
});

describe("dislikes", () => {
  it("retirent la moitié du gain d'un like", () => {
    let e = neuf();
    for (let i = 0; i < 6; i++) e = appliquerLike(e, T0, "visiteur", P); // +60 min
    e = appliquerDislike(e, T0, "visiteur", P);
    expect(e.immunityEnd).toBe(T0 + D + 55 * MIN);
    e = appliquerDislike(e, T0, "membre", P);
    expect(e.immunityEnd).toBe(T0 + D + 40 * MIN);
  });

  it("ne touchent jamais aux 6 h d'immunité de départ", () => {
    let e = neuf();
    for (let i = 0; i < 50; i++) e = appliquerDislike(e, T0 + MIN, "membre", P);
    expect(e.immunityEnd).toBe(T0 + D);
  });

  it("après l'immunité, avancent l'usure de la même durée, et un like l'annule", () => {
    const now = T0 + 30 * H;
    let e = appliquerDislike(neuf(), now, "membre", P);
    expect(e.usureAvancee).toBe(15 * MIN);
    expect(debutUsure(e, P)).toBe(T0 + 24 * H - 15 * MIN);
    e = appliquerLike(e, now, "visiteur", P);
    expect(e.usureAvancee).toBe(0);
  });
});

describe("usure", () => {
  it("commence 24 h après le dernier like (ou la publication), pas avant la fin de l'immunité", () => {
    expect(debutUsure(neuf(), P)).toBe(T0 + 24 * H);
    const aime = appliquerLike(neuf(), T0 + 10 * H, "visiteur", P);
    expect(debutUsure(aime, P)).toBe(T0 + 34 * H);
    let tresAime = neuf();
    for (let i = 0; i < 300; i++) tresAime = appliquerLike(tresAime, T0, "membre", P);
    expect(debutUsure(tresAime, P)).toBe(T0 + 72 * H);
  });

  it("estompe linéairement en 72 h puis efface", () => {
    const e = neuf();
    expect(opacite(e, T0 + 24 * H, P)).toBe(1);
    expect(opacite(e, T0 + 60 * H, P)).toBeCloseTo(0.5);
    expect(opacite(e, T0 + 96 * H, P)).toBe(0);
    expect(estEfface(e, T0 + 96 * H - 1, P)).toBe(false);
    expect(estEfface(e, T0 + 96 * H, P)).toBe(true);
  });

  it("un like pendant l'usure remet l'opacité à 100 %", () => {
    const now = T0 + 60 * H;
    expect(opacite(appliquerLike(neuf(), now, "visiteur", P), now, P)).toBe(1);
  });

  it("l'admin peut allonger l'usure sans rien changer aux graffs", () => {
    const lent = assemblerParametres({ DUREE_USURE: 144 * H });
    expect(opacite(neuf(), T0 + 96 * H, lent)).toBeCloseTo(0.5);
  });
});
