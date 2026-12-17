// Robot de rendu, lancé toutes les 30 min par GitHub Actions (ou à la main).
// Il lit le mur, calcule avec le moteur :
//   - l'aperçu de chaque zone qui a changé (vue de loin, 512 × 512 px) ;
//   - l'image de partage de chaque nouveau graff (1 200 × 630 px, réseaux sociaux) ;
// et les dépose sur le serveur.
//
// Utilisation : GRAFFWALL_URL=https://graffwall.xxx.workers.dev GRAFFWALL_CLE_ROBOT=... npx tsx scripts/render/rendre.ts

import { createCanvas } from "@napi-rs/canvas";
import { opacite } from "../../packages/rules/src/index.js";
import { boiteDesCellules, dessinerRegion, surfacesEnCache, type GraffAPoser } from "../../packages/engine/src/index.js";
import { plateformeNode } from "../../packages/engine/outils/plateforme-node.js";
import { deplierTraces, type ConfigMur, type FicheGraff, type Parametres, type TraceCompacte } from "../../packages/shared/src/index.js";
import murJson from "../../config/wall.json" with { type: "json" };

const mur = murJson as unknown as ConfigMur;
const URL_MUR = (process.env.GRAFFWALL_URL ?? "").replace(/\/$/, "");
const CLE = process.env.GRAFFWALL_CLE_ROBOT ?? "";
if (!URL_MUR || !CLE) {
  console.error("Il manque GRAFFWALL_URL ou GRAFFWALL_CLE_ROBOT.");
  process.exit(1);
}

const COTE_APERCU = 512;
const PARTAGE = { l: 1200, h: 630 };

async function deposer(chemin: string, image: Buffer, signature: string): Promise<void> {
  const r = await fetch(`${URL_MUR}/api/robot/apercus/${chemin}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${CLE}`, "content-type": "image/jpeg", "x-signature": signature },
    body: new Uint8Array(image),
  });
  if (!r.ok) throw new Error(`Dépôt de ${chemin} refusé : ${r.status} ${await r.text()}`);
}

const reponse = await fetch(`${URL_MUR}/api/robot/graffs`, { headers: { authorization: `Bearer ${CLE}` } });
if (!reponse.ok) throw new Error(`Lecture du mur impossible : ${reponse.status} ${await reponse.text()}`);
const { maintenant, parametres: P, graffs: recus, signatures } = (await reponse.json()) as {
  maintenant: number;
  parametres: Parametres;
  graffs: (FicheGraff & { traces: TraceCompacte[] })[];
  signatures: Record<string, string>;
};
const graffs = recus.map((g) => ({ ...g, traces: deplierTraces(g.traces), opacite: opacite(g, maintenant, P) }));
const surface = surfacesEnCache(plateformeNode);
const S = P.TAILLE_CELLULE;
let nbZones = 0, nbGraffs = 0;

// Aperçus des zones : seulement celles dont le contenu a changé (graffs ou opacité, au vingtième près).
for (const z of mur.zones) {
  const dedans = graffs.filter((g) => {
    const b = boiteDesCellules(g.cellules, S);
    return b.x < z.x + mur.tailleZone && b.x + b.largeur > z.x && b.y < z.y + mur.tailleZone && b.y + b.hauteur > z.y;
  });
  const signature = dedans.map((g) => `${g.id}@${Math.round(g.opacite * 20)}`).join(",");
  if (signatures[`zone:${z.id}`] === signature) continue;
  const c = createCanvas(COTE_APERCU, COTE_APERCU);
  dessinerRegion(c.getContext("2d") as never, {
    mur,
    surface,
    graffs: dedans as GraffAPoser[],
    region: { x: z.x, y: z.y, largeur: mur.tailleZone, hauteur: mur.tailleZone },
    echelle: COTE_APERCU / mur.tailleZone,
    tailleCellule: S,
    plateforme: plateformeNode,
  });
  await deposer(`zones/${z.id}`, c.toBuffer("image/jpeg", 85), signature);
  nbZones++;
}

// Image de partage de chaque graff qui n'en a pas encore.
for (const g of graffs) {
  if (signatures[`graff:${g.id}`]) continue;
  const b = boiteDesCellules(g.cellules, S);
  const k = Math.min((0.9 * PARTAGE.l) / b.largeur, (0.85 * PARTAGE.h) / b.hauteur, 2);
  const cx = b.x + b.largeur / 2, cy = b.y + b.hauteur / 2;
  const c = createCanvas(PARTAGE.l, PARTAGE.h);
  const ctx = c.getContext("2d");
  dessinerRegion(ctx as never, {
    mur,
    surface,
    graffs: [{ ...g, opacite: 1 }],
    region: { x: cx - PARTAGE.l / 2 / k, y: cy - PARTAGE.h / 2 / k, largeur: PARTAGE.l / k, hauteur: PARTAGE.h / k },
    echelle: k,
    tailleCellule: S,
    plateforme: plateformeNode,
  });
  ctx.fillStyle = "rgba(17,17,17,0.85)";
  ctx.fillRect(0, PARTAGE.h - 64, PARTAGE.l, 64);
  ctx.fillStyle = "#ff4fa3";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText("GraffWall", 28, PARTAGE.h - 20);
  ctx.fillStyle = "#dddddd";
  ctx.font = "26px sans-serif";
  ctx.fillText(`Graff de ${g.auteurNom}`, 240, PARTAGE.h - 22);
  await deposer(`graffs/${g.id}`, c.toBuffer("image/jpeg", 85), "1");
  nbGraffs++;
}

console.log(`Mur lu : ${graffs.length} graffs. Aperçus de zones recalculés : ${nbZones}. Images de partage ajoutées : ${nbGraffs}.`);
