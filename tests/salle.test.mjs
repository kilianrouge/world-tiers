import test from "node:test";
import assert from "node:assert/strict";
import { nouveauCode, nettoyerConfig, resume, pseudoPropre, idPropre } from "../serveur/salle.js";
import { codeDe, serveurDe, SERVEUR_DEFAUT, urlWs } from "../js/salle.js";
import { lienEleve } from "../js/aides.js";

test("code de salle : 6 caractères faciles à dicter, lu dans le lien", () => {
  const c = nouveauCode();
  assert.match(c, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(codeDe(`?salle=${c.toLowerCase()}`), c);
  assert.equal(codeDe("?salle=ABC"), null);
  assert.equal(codeDe("?salle=ABCDE0"), null); // 0 exclu
  assert.equal(codeDe(""), null);
});

test("serveur : https ou local seulement, sinon le serveur par défaut", () => {
  assert.equal(serveurDe(""), SERVEUR_DEFAUT);
  assert.equal(serveurDe("?serveur=http://127.0.0.1:8790"), "http://127.0.0.1:8790");
  assert.equal(serveurDe("?serveur=http://ailleurs.example"), SERVEUR_DEFAUT);
  assert.equal(urlWs("https://s.example", "ABCDEF", "eleve", { id: "x", pseudo: "Léa B" }),
    "wss://s.example/salles/ABCDEF/eleve?id=x&pseudo=L%C3%A9a+B");
});

test("configuration de salle : seuls les champs attendus passent", () => {
  const c = nettoyerConfig({ mode: "guide", imposee: "pic", masquees: ["pression", "pression", "<x>"], aides: { signes: 1 },
    albert: "javascript:alert(1)", pirate: true });
  assert.deepEqual(Object.keys(c).sort(), ["aides", "albert", "imposee", "masquees", "mode"]);
  assert.equal(c.mode, "guide");
  assert.equal(c.imposee, "pic");
  assert.deepEqual(c.masquees, ["pression"]);
  assert.equal(c.aides.signes, true);
  assert.equal(c.aides.couleurs, false);
  assert.equal(c.albert, "");
  assert.equal(nettoyerConfig({ mode: "autre" }).mode, "");
  assert.equal(nettoyerConfig({}).aides, null);
});

test("résumé d'une session pour la liste de l'enseignant", () => {
  const r = resume({ id: "abc", pseudo: "Léa", maj: 5, parcours: { etape: "pic", faits: ["croissance", "ressource"] },
    modele: { nodes: [1, 2, 3], links: [1] } }, true);
  assert.deepEqual(r, { id: "abc", pseudo: "Léa", enLigne: true, maj: 5, etape: "pic", faits: 2, briques: 3, fleches: 1 });
  assert.equal(resume({ id: "x", pseudo: "Y" }, false).briques, 0);
});

test("pseudo et identifiant nettoyés", () => {
  assert.equal(pseudoPropre("  <b>Léa</b>  "), "bLéa/b");
  assert.equal(pseudoPropre(""), "Anonyme");
  assert.equal(pseudoPropre("x".repeat(50)).length, 24);
  assert.equal(idPropre("1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed"), "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed");
  assert.equal(idPropre("../x"), null);
});

test("lien sans salle : les étapes masquées voyagent dans ?sans=", () => {
  const l = new URL(lienEleve("https://x.example/", { masquees: ["pression", "progres"] }));
  assert.equal(l.searchParams.get("sans"), "pression,progres");
});
