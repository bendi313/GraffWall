// Le calcul des cases touchées (fait par le serveur sans dessiner) doit
// contenir chaque pixel réellement peint par le moteur.
import { createCanvas } from "@napi-rs/canvas";
import { calculerEmpreinte, cleCellule } from "@graff-wall/rules";
import { assemblerParametres, mulberry32, type Graff, type Trace } from "@graff-wall/shared";
import { describe, expect, it } from "vitest";
import { geste, zigzag } from "../outils/gestes.js";
import { plateformeNode } from "../outils/plateforme-node.js";
import { RenduGraff, type Ctx2D } from "./index.js";

const P = assemblerParametres();
const COTE = 1600;
const ORIGINE = { x: 160, y: 96 };

function graffAleatoire(graine: number): Graff {
  const alea = mulberry32(graine);
  const traces: Trace[] = [];
  for (let i = 0; i < 6; i++) {
    const buse = [4, 8, 24, 56, 96][Math.floor(alea() * 5)]!;
    const x0 = 250 + alea() * 500, y0 = 250 + alea() * 500;
    const dx = (alea() - 0.5) * 400, dy = (alea() - 0.5) * 300;
    const pochoir = alea() < 0.4
      ? { id: ["etoile", "coeur", "cadenas", "eclaboussure", "alphabet"][Math.floor(alea() * 5)]!, lettre: "W", x: Math.round(x0), y: Math.round(y0), taille: Math.round(120 + alea() * 250), angle: Math.round((alea() - 0.5) * 300) }
      : undefined;
    const chemin = pochoir ? zigzag(x0, y0, pochoir.taille, 5) : (u: number) => [x0 + dx * u, y0 + dy * u + Math.sin(u * 7) * 40] as [number, number];
    traces.push(geste(chemin, 400 + alea() * 1500, { couleur: "#000000", buse, pression: 0.4 + alea() * 0.6, pochoir, arretFinalMs: alea() < 0.6 ? 800 + alea() * 1500 : 0 }));
  }
  return { graine, traces };
}

describe("empreinte d'un graff", () => {
  it("chaque pixel peint est dans une case de l'empreinte", () => {
    let peintes = 0, annoncees = 0;
    for (let g = 1; g <= 8; g++) {
      const graff = graffAleatoire(g);
      const canvas = createCanvas(COTE, COTE);
      const ctx = canvas.getContext("2d") as unknown as Ctx2D;
      ctx.translate(ORIGINE.x, ORIGINE.y);
      RenduGraff.dessiner(ctx, graff, plateformeNode);
      const data = (ctx as unknown as CanvasRenderingContext2D).getImageData(0, 0, COTE, COTE).data;
      const empreinte = new Set(calculerEmpreinte(graff, ORIGINE, { largeur: 1000, hauteur: 1000 }, P).cellules);
      const vues = new Set<number>();
      const hors: string[] = [];
      for (let y = 0; y < COTE; y++) for (let x = 0; x < COTE; x++) {
        if (data[(y * COTE + x) * 4 + 3] === 0) continue;
        const cle = cleCellule(Math.floor(x / P.TAILLE_CELLULE), Math.floor(y / P.TAILLE_CELLULE));
        vues.add(cle);
        if (!empreinte.has(cle) && hors.length < 5) hors.push(`${x},${y}`);
      }
      expect(hors, `graff ${g}`).toEqual([]);
      peintes += vues.size;
      annoncees += empreinte.size;
    }
    // Pour information : part des cases annoncées qui reçoivent vraiment de la peinture.
    console.log(`Cases réellement peintes : ${Math.round((100 * peintes) / annoncees)} % des cases réservées`);
  });
});
