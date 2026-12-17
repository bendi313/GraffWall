// Branche le robot de rendu (GitHub Actions) sur le site en ligne :
// crée une clé secrète, la donne à Cloudflare (CLE_ROBOT) et à GitHub
// (GRAFFWALL_CLE_ROBOT, avec l'adresse du site), puis lance un premier passage.
// Lancé par « Brancher le robot.bat ».
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";

const lancer = (commande, args, entree) => {
  const r = spawnSync(commande, args, { input: entree, shell: true, stdio: [entree === undefined ? "inherit" : "pipe", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error(`Échec de : ${commande} ${args.join(" ")}`);
};

const depot = spawnSync("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"], { shell: true, encoding: "utf8" });
if (depot.status !== 0 || !depot.stdout.trim()) {
  console.log("Le code n'est pas encore sur GitHub : demande à Claude de l'y envoyer, puis relance ce fichier.");
  process.exit(1);
}
const nomDepot = depot.stdout.trim();

const rl = createInterface({ input: process.stdin, output: process.stdout });
let url = (await rl.question("Adresse du site (affichée à la fin de « Mettre en ligne.bat », elle finit par .workers.dev) : ")).trim().replace(/\/$/, "");
rl.close();
if (!/^https:\/\//.test(url)) url = `https://${url}`;
const sante = await fetch(`${url}/api/sante`).then((r) => r.json()).catch(() => undefined);
if (!sante?.graffwall) {
  console.log(`Le site ne répond pas à cette adresse (${url}). Vérifie-la et relance.`);
  process.exit(1);
}

const cle = randomBytes(32).toString("hex");
console.log("Clé du robot donnée à Cloudflare...");
lancer("npx", ["wrangler", "secret", "put", "CLE_ROBOT", "--config", "apps/api/wrangler.jsonc"], cle);
console.log(`Clé et adresse données à GitHub (${nomDepot})...`);
lancer("gh", ["secret", "set", "GRAFFWALL_CLE_ROBOT"], cle);
lancer("gh", ["secret", "set", "GRAFFWALL_URL"], url);
console.log("Premier passage du robot...");
lancer("gh", ["workflow", "run", "apercus.yml"]);
console.log(`Robot branché. Il repasse toutes les 30 min. Suivi : https://github.com/${nomDepot}/actions`);
