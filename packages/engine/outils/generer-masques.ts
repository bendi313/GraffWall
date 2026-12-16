// npx tsx outils/generer-masques.ts : régénère packages/rules/src/masques-pochoirs.ts
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fichierMasques } from "./masques.js";

const cible = fileURLToPath(new URL("../../rules/src/masques-pochoirs.ts", import.meta.url));
writeFileSync(cible, fichierMasques());
console.log("Écrit :", cible);
