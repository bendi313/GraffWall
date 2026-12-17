// Génère l'image de partage par défaut (apps/web/public/partage.png), utilisée
// tant qu'un graff n'a pas encore son image : npx tsx scripts/render/image-partage.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { genererSurface, RenduGraff } from "../../packages/engine/src/index.js";
import { GRAFF_DEMO } from "../../packages/engine/outils/demo.js";
import { plateformeNode } from "../../packages/engine/outils/plateforme-node.js";

const L = 1200, H = 630;
const c = createCanvas(L, H);
const ctx = c.getContext("2d");
const brique = genererSurface("brique", plateformeNode);
ctx.fillStyle = ctx.createPattern(brique.fond as never, "repeat");
ctx.fillRect(0, 0, L, H);
const calque = createCanvas(L, H);
const k = calque.getContext("2d");
k.translate(L / 2 - 512 * 0.62, 40);
k.scale(0.62, 0.62);
RenduGraff.dessiner(k as never, GRAFF_DEMO, plateformeNode);
k.setTransform(1, 0, 0, 1, 0, 0);
k.globalCompositeOperation = "source-atop";
k.fillStyle = k.createPattern(brique.relief as never, "repeat");
k.fillRect(0, 0, L, H);
ctx.drawImage(calque, 0, 0);
ctx.fillStyle = "rgba(17,17,17,0.88)";
ctx.fillRect(0, H - 110, L, 110);
ctx.fillStyle = "#ff4fa3";
ctx.font = "bold 64px sans-serif";
ctx.fillText("GraffWall", 40, H - 35);
ctx.fillStyle = "#dddddd";
ctx.font = "26px sans-serif";
ctx.fillText("Le mur de street-art partagé : peins, like, fais vivre les graffs", 390, H - 47);
mkdirSync("apps/web/public", { recursive: true });
writeFileSync("apps/web/public/partage.png", c.toBuffer("image/png"));
console.log("apps/web/public/partage.png écrit");
