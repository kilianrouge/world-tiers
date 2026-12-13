// Un paramètre se lit à sa place dans l'équation, jamais à sa lettre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addNode, addLink, initialModel, setEquation, getNode } from "../js/model.js";

const eq = (m, id, texte) => setEquation(m, getNode(m, id), texte);
// C et R reliées dans les deux sens ; renvoie [légende, valeur] du paramètre `nom` après les équations données.
function lire(eqC, nom, eqR = null) {
  const m = initialModel();
  addNode(m, "R");
  addLink(m, { from: "C", to: "R" });
  addLink(m, { from: "R", to: "C" });
  addLink(m, { from: "C", to: "C" }); addLink(m, { from: "R", to: "R" });
  eq(m, "C", eqC);
  if (eqR) eq(m, "R", eqR);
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
  assert.deepEqual(lire("r C", "r"), ["Taux de croissance (consommation)", 0.03]);
  assert.deepEqual(lire("r C (1 - C/s)", "s"), ["Niveau de saturation (consommation)", 30]);
  assert.deepEqual(lire("r C (1 - C/(k R))", "k"), ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.deepEqual(lire("r C R/(R + h)", "h"), ["Seuil de demi-saturation (ressource)", 1000]);
  assert.deepEqual(lire("r C (R/1000)^e", "e"), ["Élasticité (ressource → consommation)", 1]);
  assert.deepEqual(lire("r C", "d", "-d R"), ["Taux de dépréciation (ressource)", 0.027], "un tiers du taux de régénération");
  assert.deepEqual(lire("r C - b C^2", "b"), ["Frein à la croissance (consommation)", 0.001], "C se stabilise à 30 fois son départ");
  assert.deepEqual(lire("r C", "K", "g R - g R^2/K - C"), ["Frein à la croissance (ressource)", 1000], "R se stabilise à son niveau intact");
  assert.equal(lire("r C + u", "u")[0], "Apport constant (consommation)");
  assert.deepEqual(lire("r C (1 - c/R)", "c"), ["Seuil de ressource (consommation)", 500]);
});

test("déplacer un paramètre dans l'équation le recalibre ; chaque place garde le réglage de l'élève", () => {
  const m = initialModel();
  addNode(m, "R");
  addLink(m, { from: "R", to: "C" });
  addLink(m, { from: "C", to: "C" });
  eq(m, "C", "k C");
  assert.equal(m.params["p:k"].label, "Taux de croissance (consommation)");
  eq(m, "C", "r C (1 - C/(k R))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.05]);
  m.params["p:k"].value = 0.1; m.params["p:k"].touche = true;
  eq(m, "C", "k C");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value, m.params["p:k"].max], ["Taux de croissance (consommation)", 0.03, 0.1],
    "autre place : la part de 10 % ne devient pas un taux de 10 %");
  eq(m, "C", "r C (1 - C/(k R))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.1],
    "retour à la place réglée (une frappe en cours) : le réglage revient");
  // la plage contient toujours la valeur
  for (const P of Object.values(m.params)) assert.ok(P.min <= P.value && P.value <= P.max && P.step > 0, P.tex);
});

test("un taux sur la grandeur elle-même, un effet sur une autre", () => {
  assert.deepEqual(lire("r C + s R", "s"), ["Effet de ressource sur consommation", lire("r C + s R", "s")[1]]);
  assert.equal(lire("r C", "b", "b R - C")[0], "Taux de régénération (ressource)");
  assert.deepEqual(lire("r C", "w", "-w C"), ["Prélèvement par unité de consommation (ressource)", 1], "une unité consommée, une unité prélevée");
});

test("variable intermédiaire : coefficients et constantes", () => {
  const m = initialModel();
  const P = addNode(m, null, 0, 0, { nom: "Prix", tex: "P", kind: "aux" });
  addLink(m, { from: "C", to: "P" });
  setEquation(m, P, "c C + p_0");
  assert.equal(m.params["p:c"].label, "Coefficient de consommation (prix)");
  assert.equal(m.params["p:p_0"].label, "Constante (prix)");
});

test("C/kR se lit comme à la main : C/(k R) ; un espace sépare", () => {
  assert.deepEqual(lire("r C (1-C/kR)", "k"), ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.deepEqual(lire("r C (1 - C/k R)", "k")[0], "Niveau de saturation (consommation)", "un espace sépare : (C/k) R");
});

test("pollution : apport, absorption, seuil et effet sur la consommation", async () => {
  const { modeleEtape } = await import("../js/etapes.js");
  const m = modeleEtape(8, true);
  const P = (pid) => [m.params[pid].label, m.params[pid].value];
  assert.deepEqual(P("p:e"), ["Apport par unité de consommation (pollution)", 1]);
  assert.deepEqual(P("p:d"), ["Taux d'absorption (pollution)", 0.05]);
  assert.deepEqual(P("p:M_s"), ["Seuil de pollution (consommation)", 200], "M_s se lit au niveau de référence de la pollution");
  eq(m, "C", "r C (1 - P) - b M C");
  assert.deepEqual(P("p:b"), ["Effet de pollution sur consommation", 0.00015], "b M annule r quand M atteint 200");
});
