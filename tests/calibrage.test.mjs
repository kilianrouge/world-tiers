// Un paramètre se lit à sa place dans le terme, jamais à sa lettre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addNode, addLink, initialModel, setExpr, loopOf } from "../js/model.js";

// C, R, C → R, R reliée à la boucle de C ; renvoie [légende, valeur] du paramètre `nom` après le terme donné.
function lire(boucleC, nom, boucleR = null) {
  const m = initialModel();
  const bC = addLink(m, { from: "C", to: "C" }).link;
  addNode(m, "R");
  addLink(m, { from: "C", to: "R" });
  addLink(m, { from: "R", toLink: bC.id });
  setExpr(m, bC, boucleC);
  if (boucleR) setExpr(m, addLink(m, { from: "R", to: "R" }).link, boucleR);
  const P = m.params[`p:${nom}`];
  return P && [P.label, P.value];
}

test("même place, autre lettre : même légende, même valeur", () => {
  for (const [a, b] of [["k", "q"], ["r", "z"], ["k", "beta"]]) {
    const f = (x, y) => `${x === "r" || x === "z" ? x : "r"} C (1 - C/(${y} R))`;
    if (a === "r") assert.deepEqual(lire(f("r", "k"), "r"), lire(f("z", "k"), "z"));
    else assert.deepEqual(lire(`r C (1 - C/(${a} R))`, a), lire(`r C (1 - C/(${b} R))`, b));
  }
  assert.deepEqual(lire("r C", "x", "g R (1 - R/x)"), ["Capacité du milieu (ressource)", 1000]);
  assert.deepEqual(lire("r C", "x", "g (x - R)"), ["Capacité du milieu (ressource)", 1000]);
});

test("chaque place a son rôle", () => {
  assert.deepEqual(lire("r C", "r"), ["Taux de croissance (consommation)", 0.15]);
  assert.deepEqual(lire("r C (1 - C/s)", "s"), ["Niveau de saturation (consommation)", 30]);
  assert.deepEqual(lire("r C (1 - C/(k R))", "k"), ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.deepEqual(lire("r C R/(R + h)", "h"), ["Seuil de demi-saturation (ressource)", 1000]);
  assert.deepEqual(lire("r C (R/1000)^e", "e"), ["Élasticité (ressource → consommation)", 1]);
  assert.deepEqual(lire("r C", "d", "-d R"), ["Taux de dépréciation (ressource)", 0.05]);
  assert.equal(lire("r C + u", "u")[0], "Apport constant (consommation)");
});

test("déplacer un paramètre dans le terme change sa légende ; sa valeur suit tant qu'on n'y a pas touché", () => {
  const m = initialModel();
  const bC = addLink(m, { from: "C", to: "C" }).link;
  addNode(m, "R");
  addLink(m, { from: "R", toLink: bC.id });
  setExpr(m, bC, "k C");
  assert.equal(m.params["p:k"].label, "Taux de croissance (consommation)");
  setExpr(m, bC, "r C (1 - C/(k R))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.05]);
  m.params["p:k"].value = 0.1; m.params["p:k"].touche = true;
  setExpr(m, bC, "k C");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Taux de croissance (consommation)", 0.1], "réglage de l'élève gardé");
  assert.ok(loopOf(m, "C"));
});

test("C/kR se lit comme à la main : C/(k R) ; un espace sépare", () => {
  assert.deepEqual(lire("r C (1-C/kR)", "k"), ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.deepEqual(lire("r C (1 - C/k R)", "k")[0], "Niveau de saturation (consommation)", "un espace sépare : (C/k) R");
});
