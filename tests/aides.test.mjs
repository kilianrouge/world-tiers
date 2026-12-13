// Les aides réglées par l'enseignant voyagent dans le lien élève.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AIDES, lireAides, lienEleve } from "../js/aides.js";

const base = "https://exemple.org/world-tiers/";
const defauts = Object.fromEntries(AIDES.map((a) => [a.id, a.defaut]));

test("sans réglage, le lien est nu et les aides sont celles par défaut", () => {
  assert.equal(lienEleve(base), base);
  assert.deepEqual(lireAides(""), defauts);
  assert.equal(defauts.indices, false, "les indices sont à activer");
});

test("le lien porte le mode, l'étape et les aides, et se relit", () => {
  const aides = { ...defauts, signes: false, indices: true };
  const lien = lienEleve(base, { mode: "guide", etape: 3, aides });
  assert.equal(lien, `${base}?mode=guide&etape=3&aides=silhouette,indices,couleurs,symboles,completion,explications,legendes`);
  assert.deepEqual(lireAides(new URL(lien).search), aides);
});

test("toutes les aides retirées ; le mode libre n'a pas d'étape", () => {
  const aucune = Object.fromEntries(AIDES.map((a) => [a.id, false]));
  const lien = lienEleve(base, { mode: "libre", etape: 4, aides: aucune });
  assert.equal(lien, `${base}?mode=libre&aides=`);
  assert.deepEqual(lireAides(new URL(lien).search), aucune);
});

test("le relais Albert voyage dans le lien", () => {
  const lien = lienEleve(base, { mode: "guide", albert: "https://relais.workers.dev/" });
  assert.equal(new URL(lien).searchParams.get("albert"), "https://relais.workers.dev/");
});
