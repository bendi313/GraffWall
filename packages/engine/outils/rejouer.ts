// Redessine un graff enregistré (JSON) en image PNG, sur fond blanc :
// npx tsx outils/rejouer.ts graff.json image.png
import { readFileSync, writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { RenduGraff, type Graff } from "../src/index.js";
import { plateformeNode } from "./plateforme-node.js";

const [entree, sortie] = process.argv.slice(2);
if (!entree || !sortie) throw new Error("Usage : rejouer.ts graff.json image.png");
const graff = JSON.parse(readFileSync(entree, "utf8")) as Graff;
const canvas = createCanvas(1024, 1024);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#ffffff";
ctx.fillRect(0, 0, 1024, 1024);
RenduGraff.dessiner(ctx as never, graff, plateformeNode);
writeFileSync(sortie, canvas.toBuffer("image/png"));
