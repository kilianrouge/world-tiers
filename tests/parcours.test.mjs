// Chaque étape accepte plusieurs écritures de la même idée, et refuse les contresens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, addLink, initialModel, setEquation, getNode, estEtat } from "../js/model.js";
import { evaluer, preparer, MISSIONS, FORMES } from "../js/objectifs.js";
import { modeleEtape } from "../js/etapes.js";

// à la solution de l'étape, on remplace des équations ; + : flèches en plus
const VARIANTES = {
  constante: { oui: [{ C: "0.1" }, { C: "r C" }], non: [{ C: "-b" }] },
  exponentielle: { oui: [{ C: "0.05 C" }, { C: "g*C" }], non: [{ C: "b" }, { C: "-r C" }] },
  puiser: { oui: [{ S: "-k C" }], non: [{ S: "C" }] },
  capacite: { oui: [{ Q: "0.05 S" }, { Q: "k S" }, { Q: "S/T" }], non: [{ Q: "S" }] },
  pression: { oui: [{ P: "C/(e S)", "+": [["S", "P"]] }], non: [{ P: "Q/C" }, { P: "C - Q" }] },
  freiner: { oui: [{ C: "r C - r P C" }, { C: "r (1 - P) C" }, { C: "r C (1 - P^2)" }, { C: "r C (1 - C/Q)", "+": [["Q", "C"]] }],
    non: [{ C: "r C" }, { C: "r C/(1 + P)" }, { C: "r C - P" }] },
  regeneration: { oui: [{ S: "g S (1 - S/S_0) - C" }, { S: "g (S_0 - S) - C" }], non: [{ S: "-C - g S" }] },
  plafond: { oui: [{ S: "g S (1 - S/S_0) - C" }, { S: "g S (1 - S/S_max) - C" }, { S: "g (S_max - S) - C" }, { S: "g S_0 - g S - C" }],
    non: [{ S: "g S - C" }, { S: "g (S - S_0) - C" }] },
  efficacite: { oui: [{ R: "C/A" }], non: [{ R: "C A" }, { R: "C" }] },
  rebond: { oui: [{ Q: "e S A" }, { Q: "e A^gamma S" }], non: [{ Q: "e S/A" }] },
  investir: { oui: [{ I: "s Y", C: "(1 - s) Y" }, { I: "0.2 Y", C: "0.8 Y" }, { I: "Y - C", C: "c Y", "-": ["I", "C"], "+": [["C", "I"]] }], non: [{ C: "Y" }] },
  accumuler: { oui: [{ K: "I - d K" }, { K: "i Y - d K", "+": [["Y", "K"]] }], non: [{ K: "I" }, { K: "I + d K" }] },
  extraire: { oui: [{ R: "e S P" }], non: [{ R: "P Q/A", "+": [["Q", "R"], ["A", "R"]] }] },
  substituer: { oui: [{ Q: "A K^0.6 (e S)^0.4" }, { Q: "A K^a_K (e S)^(1 - a_K)" }], non: [{ Q: "A K e S" }, { Q: "A (K + e S)" }] },
  innover: { oui: [{ A: "a P A" }, { A: "(a + b P) A" }], non: [{ A: "a A" }, { A: "-beta P A" }] },
  minimum: { oui: [{ Q: "min(e S/m, A K^alpha (e S)^(1 - alpha))" }, { Q: "min(A K^alpha (e S)^(1 - alpha), S/T)" }],
    non: [{ Q: "min(A K^alpha (e S)^(1 - alpha), Q_max)" }] },
};
MISSIONS.forEach((M, k) => {
  if (M.regimes) return;
  test(`étape ${k + 1}, ${M.id} : écritures acceptées et refusées`, () => {
    for (const attendu of ["oui", "non"]) for (const v of VARIANTES[M.id][attendu]) {
      const m = modeleEtape(k, true);
      if (v["-"]) m.links = m.links.filter((L) => !(L.from === v["-"][0] && L.to === v["-"][1]));
      for (const [from, to] of v["+"] ?? []) addLink(m, { from, to });
      for (const [id, texte] of Object.entries(v)) if (id.length === 1 && /[A-Z]/.test(id)) setEquation(m, getNode(m, id), texte);
      const res = simulate(m);
      assert.deepEqual(res.bad, [], JSON.stringify(v));
      assert.equal(evaluer(m, res, k), attendu === "oui", JSON.stringify(v));
    }
  });
});

test("croître exige la boucle de C, pas seulement une équation qui monte", () => {
  const m = initialModel();
  setEquation(m, getNode(m, "C"), "0.1");
  assert.ok(!evaluer(m, simulate(m), 0));
});

test("à l'étape 12, C devient Y dans les équations de l'élève, même écrites autrement", () => {
  const m = modeleEtape(10, true);
  setEquation(m, getNode(m, "C"), "z C - z C P");
  const avant = simulate(m).series.C;
  assert.ok(!preparer(m, 10), "pas avant l'étape 12");
  assert.ok(preparer(m, 11));
  assert.equal(getNode(m, "Y").expr, "z Y - z Y P");
  assert.equal(getNode(m, "R").expr, "Y/A");
  assert.ok(estEtat(getNode(m, "Y"), m) && !getNode(m, "C"));
  assert.deepEqual([...simulate(m).series.Y], [...avant]);
  assert.ok(!preparer(m, 11), "une seule fois");
});

test("chaque étape a un titre, une consigne, des indices et une silhouette", () => {
  for (const M of MISSIONS) assert.ok(M.titre && M.detail && FORMES[M.forme] && M.indices.length && M.ensuite, M.id);
  assert.equal(new Set(MISSIONS.map((M) => M.id)).size, MISSIONS.length);
});
