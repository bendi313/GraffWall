import { describe, expect, it } from "vitest";
import { assemblerParametres, PARAMETRES_PAR_DEFAUT } from "./parametres.js";

describe("assemblerParametres", () => {
  it("garde les valeurs de lancement sans réglage", () => {
    expect(assemblerParametres().IMMUNITE_DEPART).toBe(6 * 3_600_000);
  });

  it("le réglage du mur l'emporte sur le réglage global", () => {
    const p = assemblerParametres({ DUREE_USURE: 1 }, { DUREE_USURE: 2 });
    expect(p.DUREE_USURE).toBe(2);
  });

  it("ne modifie jamais les valeurs par défaut", () => {
    assemblerParametres({ ENCRE_MAX: 5 });
    expect(PARAMETRES_PAR_DEFAUT.ENCRE_MAX).toBe(100);
  });
});
