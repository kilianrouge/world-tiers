// Le parcours guidé joué comme un élève : chaque étape est atteinte par ses gestes, pas avant.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, addNode, addLink, loopOf, initialModel, setExpr, removeLink } from "../js/model.js";
import { evaluer, MISSIONS } from "../js/objectifs.js";

const n = (id) => MISSIONS.findIndex((M) => M.id === id);
const ok = (m, id) => evaluer(m, simulate(m), n(id)).mission;
const etoiles = (m) => evaluer(m, simulate(m), 0).etoiles;
const flecheCR = (m) => m.links.find((L) => L.from === "C" && L.to === "R");

test("le parcours, geste par geste", () => {
  const m = initialModel();
  assert.ok(!ok(m, "croissance"), "C seule, constante");
  // 1. boucle sur C : r C proposé
  const bC = addLink(m, { from: "C", to: "C" }).link;
  assert.equal(bC.expr, "r C");
  assert.equal(m.params["p:r"].label, "Taux de croissance (consommation)");
  assert.ok(ok(m, "croissance"));

  // 2. la ressource, et C → R : -C proposé
  addNode(m, "R");
  assert.ok(!ok(m, "ressource"));
  assert.equal(addLink(m, { from: "C", to: "R" }).link.expr, "-C");
  assert.ok(ok(m, "ressource"));
  assert.ok(!ok(m, "limite"), "pas de rétroaction : C croît toujours");

  // 3-4. R reliée à la boucle de C, plafond k R : pic puis effondrement
  addLink(m, { from: "R", toLink: bC.id });
  setExpr(m, bC, "r C (1 - C/(k R))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.ok(ok(m, "limite") && ok(m, "effondrement"));

  // 5. ressource renouvelable : C₀ = 0, R₀ = 100 ; g R s'emballe, le plafond R_max stabilise
  m.params["C.base"].value = 0;
  m.params["R.init"].value = 100;
  const bR = addLink(m, { from: "R", to: "R" }).link;
  assert.equal(bR.expr, "g R");
  assert.equal(m.params["p:g"].label, "Taux de régénération (ressource)");
  assert.ok(!ok(m, "renouvelable"), "g R : croissance sans fin");
  for (const forme of ["g R (1 - R/R_max)", "g (R_max - R)", "g R (1 - R/Rmax)"]) {
    setExpr(m, bR, forme);
    assert.deepEqual([m.params["p:R_max"].value, m.params["p:R_max"].label], [1000, "Capacité du milieu (ressource)"],
      "R_max calé sur la ressource intacte, pas sur R₀ = 100");
    assert.ok(ok(m, "renouvelable"), forme);
  }

  // 6. stabiliser : on remet de la consommation, ressource intacte
  setExpr(m, bR, "g R (1 - R/R_max)");
  m.params["C.base"].value = 1;
  m.params["R.init"].value = 1000;
  assert.ok(ok(m, "stabiliser"));
  setExpr(m, bR, "g (R_max - R)");
  assert.ok(ok(m, "stabiliser"), "les deux formes stabilisent avec les valeurs proposées");

  // 7. progrès technique, ressource non renouvelable
  removeLink(m, bR.id);
  assert.ok(ok(m, "effondrement"));
  addNode(m, "A");
  const bA = addLink(m, { from: "A", to: "A" }).link;
  assert.equal(bA.expr, "a A");
  assert.ok(!ok(m, "progres"), "A n'agit encore sur rien");
  addLink(m, { from: "A", toLink: bC.id });
  addLink(m, { from: "A", toLink: flecheCR(m).id });
  setExpr(m, bC, "r C (1 - C/(k A R))");
  setExpr(m, flecheCR(m), "-C/A");
  assert.ok(ok(m, "progres"));
  assert.deepEqual(etoiles(m), [], "a = 3 % < k : pas de croissance sans fin");

  // pas d'étoile sans progrès technique : une flèche R → C positive fait croître C sans fin, sans mérite
  {
    const t = initialModel(); addNode(t, "R");
    addLink(t, { from: "C", to: "C" }); addLink(t, { from: "C", to: "R" }); addLink(t, { from: "R", to: "C" });
    assert.ok(simulate(t).series.C.at(-1) > 1e6);
    assert.deepEqual(etoiles(t), []);
  }
  // étoile : a > k, croissance sans fin
  m.params["p:a"].value = 0.06;
  assert.deepEqual(etoiles(m), ["sans-fin"]);
  // étoile : demande saturée, la moitié du stock reste en terre (effet rebond évité)
  m.params["p:a"].value = 0.03;
  setExpr(m, bC, "r C min(1 - C/(k A R), 1 - C/C_sat)");
  assert.equal(m.params["p:C_sat"].value, 30);
  assert.ok(etoiles(m).includes("preserver"), `S(200) = ${simulate(m).series.R.at(-1)}`);
});

test("chaque étape a un titre, une consigne et une silhouette", () => {
  for (const M of MISSIONS) assert.ok(M.titre && M.detail && M.forme, M.id);
});
