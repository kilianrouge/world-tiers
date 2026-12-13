// Numéro de version des fichiers, pour que le navigateur ne mélange jamais
// un ancien fichier gardé en cache avec les nouveaux (ce qui casse l'app après une mise à jour).
// La version est une empreinte du contenu de js/ et css/ : elle change dès qu'un fichier change.
// index.html et admin.html chargent chaque fichier avec ?v=<version> (une « import map » pour les modules importés).
//   node outils/version.mjs          réécrit index.html
//   node outils/version.mjs --verif  vérifie seulement (code de sortie 1 si index.html est en retard)
// Un test (tests/version.test.mjs) échoue tant que index.html est en retard.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(racine, p), "utf8");

// Les pages et leur module d'entrée.
export const PAGES = { "index.html": "main.js", "admin.html": "admin.js" };

export function attendu(page = "index.html") {
  const modules = readdirSync(join(racine, "js")).filter((f) => f.endsWith(".js")).sort();
  const h = createHash("sha256");
  for (const f of [...modules.map((m) => `js/${m}`), "css/style.css"]) h.update(f).update(lire(f));
  const v = h.digest("hex").slice(0, 10);
  const imports = Object.fromEntries(modules.map((m) => [`./js/${m}`, `./js/${m}?v=${v}`]));
  const bloc = [
    "<!-- version : écrit par outils/version.mjs, ne pas modifier à la main -->",
    `  <link rel="stylesheet" href="css/style.css?v=${v}">`,
    `  <script type="importmap">${JSON.stringify({ imports })}</script>`,
    `  <script type="module" src="js/${PAGES[page]}?v=${v}"></script>`,
    "  <!-- /version -->",
  ].join("\n");
  const html = lire(page).replace(/<!-- version :[\s\S]*?<!-- \/version -->/, bloc);
  return { v, html };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let retard = false;
  for (const page of Object.keys(PAGES)) {
    const { v, html } = attendu(page);
    if (!/<!-- version :/.test(html)) { console.error(`${page} : bloc de version introuvable`); process.exit(1); }
    if (process.argv.includes("--verif")) {
      if (html !== lire(page)) { console.error(`${page} en retard : lancer node outils/version.mjs`); retard = true; }
    } else {
      writeFileSync(join(racine, page), html);
      console.log(`${page} : version ${v}`);
    }
  }
  if (retard) process.exit(1);
}
