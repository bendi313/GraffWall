import { assemblerParametres } from "@graff-wall/shared";
import { describe, expect, it } from "vitest";
import { doitMasquer, issueValidation, passeSousBache, peutContester, peutVoter, poidsSignalement } from "./moderation.js";

const P = assemblerParametres();
const H = 3_600_000, J = 24 * H;
const T0 = Date.UTC(2027, 0, 10, 12);

describe("signalements", () => {
  it("pèsent 1, 0,5 ou 0,25 selon l'identité", () => {
    expect(poidsSignalement({ type: "membre", inscritLe: T0 - 8 * J }, T0, P)).toBe(1);
    expect(poidsSignalement({ type: "membre", inscritLe: T0 - 2 * J }, T0, P)).toBe(0.5);
    expect(poidsSignalement({ type: "visiteur" }, T0, P)).toBe(0.25);
  });

  it("5 points masquent un graff", () => {
    expect(doitMasquer(4.75, P)).toBe(false);
    expect(doitMasquer(20 * 0.25, P)).toBe(true);
  });

  it("un visiteur vote au plus 30 fois par jour", () => {
    expect(peutVoter("visiteur", 29, P)).toBe(true);
    expect(peutVoter("visiteur", 30, P)).toBe(false);
  });
});

describe("validation sous bâche", () => {
  it("en mode « nouveaux », sous bâche jusqu'à 3 graffs validés sans refus", () => {
    expect(passeSousBache(0, P)).toBe(true);
    expect(passeSousBache(2, P)).toBe(true);
    expect(passeSousBache(3, P)).toBe(false);
  });

  it("en mode « tous », tout le monde passe sous bâche ; en « aucun », personne", () => {
    expect(passeSousBache(99, P, "tous")).toBe(true);
    expect(passeSousBache(0, P, "aucun")).toBe(false);
  });

  it("2 OK valident, 2 Pas OK refusent, 12 h sans décision expirent", () => {
    expect(issueValidation({ ok: 2, pasOk: 0 }, T0, T0, P)).toBe("valide");
    expect(issueValidation({ ok: 1, pasOk: 2 }, T0, T0, P)).toBe("refuse");
    expect(issueValidation({ ok: 1, pasOk: 1 }, T0, T0 + 11 * H, P)).toBe("en_attente");
    expect(issueValidation({ ok: 1, pasOk: 1 }, T0, T0 + 12 * H, P)).toBe("expire");
  });

  it("on conteste une seule fois, dans les 7 jours", () => {
    expect(peutContester(T0, false, T0 + 6 * J, P)).toBe(true);
    expect(peutContester(T0, true, T0 + J, P)).toBe(false);
    expect(peutContester(T0, false, T0 + 8 * J, P)).toBe(false);
  });
});
