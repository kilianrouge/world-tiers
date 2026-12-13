// Le parcours guidé joué comme un élève : chaque étape est atteinte par ses gestes, pas avant.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, addNode, addLink, initialModel, setEquation, getNode } from "../js/model.js";
import { evaluer, MISSIONS } from "../js/objectifs.js";

const n = (id) => MISSIONS.findIndex((M) => M.id === id);
const ok = (m, id) => evaluer(m, simulate(m), n(id));
const eq = (m, id, texte) => setEquation(m, getNode(m, id), texte);

test("le parcours, geste par geste", () => {
  const m = initialModel();
  assert.ok(!ok(m, "croissance"), "C seule, constante");
  // 1. la boucle de C, puis son équation : r C
  addLink(m, { from: "C", to: "C" });
  assert.ok(!ok(m, "croissance"), "la boucle seule ne fait rien");
  eq(m, "C", "r C");
  assert.equal(m.params["p:r"].label, "Taux de croissance (consommation)");
  assert.ok(ok(m, "croissance"));

  // 2. la ressource, C → R, et l'équation de R : -C
  addNode(m, "R");
  assert.ok(!ok(m, "ressource"));
  addLink(m, { from: "C", to: "R" });
  eq(m, "R", "-C");
  assert.ok(ok(m, "ressource"));
  assert.ok(!ok(m, "pic"), "pas de rétroaction : C croît toujours");

  // 3. R → C, plafond k R : pic puis déclin
  addLink(m, { from: "R", to: "C" });
  assert.ok(!ok(m, "pic"), "la flèche seule ne change rien : R n'est pas encore dans l'équation");
  eq(m, "C", "r C (1 - C/(k R))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.ok(ok(m, "pic"));

  // 5. ressource renouvelable : C₀ = 0, R₀ = 100 ; g R s'emballe, le plafond R_max stabilise
  m.params["C.base"].value = 0;
  m.params["R.init"].value = 100;
  addLink(m, { from: "R", to: "R" });
  eq(m, "R", "g R - C");
  assert.equal(m.params["p:g"].label, "Taux de régénération (ressource)");
  assert.ok(!ok(m, "renouvelable"), "g R : croissance sans fin");
  for (const forme of ["g R (1 - R/R_max) - C", "g (R_max - R) - C", "g R (1 - R/Rmax) - C"]) {
    eq(m, "R", forme);
    assert.deepEqual([m.params["p:R_max"].value, m.params["p:R_max"].label], [1000, "Capacité du milieu (ressource)"],
      "R_max calé sur la ressource intacte, pas sur R₀ = 100");
    assert.ok(ok(m, "renouvelable"), forme);
  }

  // 6. stabiliser : on remet de la consommation, ressource intacte
  eq(m, "R", "g R (1 - R/R_max) - C");
  m.params["C.base"].value = 1;
  m.params["R.init"].value = 1000;
  assert.ok(ok(m, "stabiliser"));
  eq(m, "R", "g (R_max - R) - C");
  assert.ok(ok(m, "stabiliser"), "les deux formes stabilisent avec les valeurs proposées");

  // 7. progrès technique, ressource non renouvelable
  eq(m, "R", "-C");
  assert.ok(ok(m, "pic"));
  addNode(m, "A");
  addLink(m, { from: "A", to: "A" });
  eq(m, "A", "a A");
  assert.equal(m.params["p:a"].label, "Progrès technique (par an)");
  assert.ok(!ok(m, "progres"), "A n'agit encore sur rien");
  addLink(m, { from: "A", to: "C" });
  addLink(m, { from: "A", to: "R" });
  eq(m, "C", "r C (1 - C/(k A R))");
  eq(m, "R", "-C/A");
  assert.ok(ok(m, "progres"));
  assert.ok(!ok(m, "pression"), "pas encore de variable intermédiaire");

  // 7. la même dynamique, en passant par une variable intermédiaire P = C/(k A R)
  const P = addNode(m, null, 0, 0, { nom: "Pression", tex: "P", kind: "aux" });
  for (const s of ["C", "A", "R"]) addLink(m, { from: s, to: "P" });
  setEquation(m, P, "C/(k A R)");
  assert.ok(!ok(m, "pression"), "P existe mais C ne l'utilise pas");
  const avant = simulate(m).series.C;
  addLink(m, { from: "P", to: "C" });
  eq(m, "C", "r C (1 - P)");
  assert.ok(ok(m, "pression"));
  assert.ok(ok(m, "progres"), "A agit sur C à travers P");
  const apres = simulate(m).series.C;
  assert.ok(Math.abs(apres.at(-1) - avant.at(-1)) < 1e-6 * Math.max(1, avant.at(-1)), "même simulation qu'en un seul bloc");
});

test("croître exige la boucle de C, pas seulement une équation qui monte", () => {
  const m = initialModel();
  eq(m, "C", "0.1");
  assert.ok(!ok(m, "croissance"));
});

test("chaque étape a un titre, une consigne et une silhouette", () => {
  for (const M of MISSIONS) assert.ok(M.titre && M.detail && M.forme && M.indice && M.ensuite, M.id);
});
