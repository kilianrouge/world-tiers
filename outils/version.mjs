// Numéro de version des fichiers, pour que le navigateur ne mélange jamais
// un ancien fichier gardé en cache avec les nouveaux (ce qui casse l'app après une mise à jour).
// La version est une empreinte du contenu de js/ et css/ : elle change dès qu'un fichier change.
// index.html charge chaque fichier avec ?v=<version> (une « import map » pour les modules importés).
//   node outils/version.mjs          réécrit index.html
//   node outils/version.mjs --verif  vérifie seulement (code de sortie 1 si index.html est en retard)
// Un test (tests/version.test.mjs) échoue tant que index.html est en retard.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(racine, p), "utf8");

export function attendu() {
  const modules = readdirSync(join(racine, "js")).filter((f) => f.endsWith(".js")).sort();
  const h = createHash("sha256");
  for (const f of [...modules.map((m) => `js/${m}`), "css/style.css"]) h.update(f).update(lire(f));
  const v = h.digest("hex").slice(0, 10);
  const imports = Object.fromEntries(modules.map((m) => [`./js/${m}`, `./js/${m}?v=${v}`]));
  const bloc = [
    "<!-- version : écrit par outils/version.mjs, ne pas modifier à la main -->",
    `  <link rel="stylesheet" href="css/style.css?v=${v}">`,
    `  <script type="importmap">${JSON.stringify({ imports })}</script>`,
    `  <script type="module" src="js/main.js?v=${v}"></script>`,
    "  <!-- /version -->",
  ].join("\n");
  const html = lire("index.html").replace(/<!-- version :[\s\S]*?<!-- \/version -->/, bloc);
  return { v, html };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { v, html } = attendu();
  if (!/<!-- version :/.test(html)) { console.error("index.html : bloc de version introuvable"); process.exit(1); }
  if (process.argv.includes("--verif")) {
    if (html !== lire("index.html")) { console.error("index.html en retard : lancer node outils/version.mjs"); process.exit(1); }
  } else {
    writeFileSync(join(racine, "index.html"), html);
    console.log(`version ${v}`);
  }
}
