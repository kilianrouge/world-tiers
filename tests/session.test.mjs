import test from "node:test";
import assert from "node:assert/strict";
import { nettoyerConfig, vue, nomPropre, idPropre, recente } from "../serveur/sessions.js";
import { serveurDe, SERVEUR_DEFAUT, urlWs, nomAuto } from "../js/session.js";
import { lienEleve } from "../js/aides.js";

test("serveur : https ou local seulement, sinon le serveur par défaut", () => {
  assert.equal(serveurDe(""), SERVEUR_DEFAUT);
  assert.equal(serveurDe("?serveur=http://127.0.0.1:8790"), "http://127.0.0.1:8790");
  assert.equal(serveurDe("?serveur=http://ailleurs.example"), SERVEUR_DEFAUT);
  assert.equal(urlWs("https://s.example", "eleve", { id: "x", nom: "Léa B" }), "wss://s.example/eleve?id=x&nom=L%C3%A9a+B");
});

test("nom par défaut : stable et lisible", () => {
  const id = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
  assert.equal(nomAuto(id), nomAuto(id));
  assert.match(nomAuto(id), /^\p{L}+ \d{2}$/u);
});

test("configuration : seuls les champs attendus passent", () => {
  const c = nettoyerConfig({ mode: "guide", imposee: "pic", masquees: ["pression", "pression", "<x>"], aides: { signes: 1 },
    albert: "javascript:alert(1)", pirate: true });
  assert.deepEqual(Object.keys(c).sort(), ["aides", "albert", "imposee", "masquees", "mode", "nomExige"]);
  assert.equal(c.nomExige, false);
  assert.equal(nettoyerConfig({ nomExige: true }).nomExige, true);
  assert.equal(nettoyerConfig({ nomExige: "oui" }).nomExige, false);
  assert.equal(c.mode, "guide");
  assert.equal(c.imposee, "pic");
  assert.deepEqual(c.masquees, ["pression"]);
  assert.equal(c.aides.signes, true);
  assert.equal(c.aides.couleurs, false);
  assert.equal(c.albert, "");
  assert.equal(nettoyerConfig({}).aides, null);
});

test("ce que l'enseignant reçoit d'une session", () => {
  const s = { id: "abc", nom: "Léa", nomChoisi: true, cree: 1, maj: 5, parcours: { etape: "pic", faits: ["croissance"] },
    modele: { nodes: [1] } };
  assert.deepEqual(vue(s, true), { id: "abc", nom: "Léa", nomChoisi: true, enLigne: true, cree: 1, maj: 5,
    etape: "pic", faits: ["croissance"], modele: { nodes: [1] } });
});

test("sessions : 24 h, noms et identifiants nettoyés", () => {
  const h = 3600 * 1000;
  assert.ok(recente({ maj: 0 }, 23 * h));
  assert.ok(!recente({ maj: 0 }, 25 * h));
  assert.equal(nomPropre("  <b>Léa</b>  "), "bLéa/b");
  assert.equal(nomPropre("x".repeat(50)).length, 30);
  assert.equal(idPropre("1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed"), "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed");
  assert.equal(idPropre("../x"), null);
});

test("lien sans serveur : les étapes masquées voyagent dans ?sans=", () => {
  const l = new URL(lienEleve("https://x.example/", { masquees: ["pression", "progres"] }));
  assert.equal(l.searchParams.get("sans"), "pression,progres");
});
