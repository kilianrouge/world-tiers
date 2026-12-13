// index.html charge les fichiers avec leur numéro de version : sinon un navigateur peut garder
// un ancien fichier en cache et le mélanger aux nouveaux (l'app casse après une mise à jour).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attendu, PAGES } from "../outils/version.mjs";

for (const page of Object.keys(PAGES)) {
  test(`${page} porte la version des fichiers actuels (sinon : node outils/version.mjs)`, () => {
    const { html } = attendu(page);
    assert.ok(html === readFileSync(new URL(`../${page}`, import.meta.url), "utf8"));
  });
}
