import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../js/model.js";
import { evaluer, MISSIONS } from "../js/objectifs.js";
import { modeleEtape } from "../js/etapes.js";

test("chaque étape : le point de départ ne la franchit pas, la solution oui", () => {
  MISSIONS.forEach((M, k) => {
    const depart = modeleEtape(k), sol = modeleEtape(k, true);
    assert.ok(!evaluer(depart, simulate(depart), k), `départ de ${M.id}`);
    assert.ok(evaluer(sol, simulate(sol), k), `solution de ${M.id}`);
  });
});

test("la solution d'une étape est le départ de la suivante", () => {
  for (let k = 0; k < MISSIONS.length - 1; k++)
    assert.deepEqual(modeleEtape(k, true), modeleEtape(k + 1));
});
