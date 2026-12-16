// Produit des images d'essai du moteur : npx tsx outils/apercu.ts <dossier>
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { genererSurface, RenduGraff, SURFACES } from "../src/index.js";
import { GRAFF_DEMO } from "./demo.js";
import { plateformeNode } from "./plateforme-node.js";

const dossier = process.argv[2] ?? ".";

for (const s of SURFACES) {
  const t0 = performance.now();
  const surface = genererSurface(s.id, plateformeNode);
  const t1 = performance.now();
  const c = createCanvas(1024, 1024);
  const ctx = c.getContext("2d");
  ctx.fillStyle = ctx.createPattern(surface.fond as never, "repeat");
  ctx.fillRect(0, 0, 1024, 1024);
  const t2 = performance.now();
  RenduGraff.dessiner(ctx as never, GRAFF_DEMO, plateformeNode);
  const t3 = performance.now();
  ctx.fillStyle = ctx.createPattern(surface.relief as never, "repeat");
  ctx.fillRect(0, 0, 1024, 1024);
  writeFileSync(join(dossier, `apercu-${s.id}.png`), c.toBuffer("image/png"));
  console.log(`${s.id}: surface ${Math.round(t1 - t0)} ms, graff ${Math.round(t3 - t2)} ms`);
}
