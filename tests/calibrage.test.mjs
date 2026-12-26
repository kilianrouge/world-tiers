// Un paramètre se lit à sa place dans l'équation, jamais à sa lettre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addNode, addLink, initialModel, setEquation, getNode } from "../js/model.js";

const eq = (m, id, texte) => setEquation(m, getNode(m, id), texte);
// C et S reliées dans les deux sens ; renvoie [légende, valeur] du paramètre `nom` après les équations données.
function lire(eqC, nom, eqS = null) {
  const m = initialModel();
  addNode(m, "S");
  addLink(m, { from: "C", to: "S" });
  addLink(m, { from: "S", to: "C" });
  addLink(m, { from: "C", to: "C" }); addLink(m, { from: "S", to: "S" });
  eq(m, "C", eqC);
  if (eqS) eq(m, "S", eqS);
  const P = m.params[`p:${nom}`];
  return P && [P.label, P.value];
}

test("même place, autre lettre : même légende, même valeur", () => {
  for (const [a, b] of [["k", "q"], ["r", "z"], ["k", "beta"]]) {
    const f = (x, y) => `${x === "r" || x === "z" ? x : "r"} C (1 - C/(${y} S))`;
    if (a === "r") assert.deepEqual(lire(f("r", "k"), "r"), lire(f("z", "k"), "z"));
    else assert.deepEqual(lire(`r C (1 - C/(${a} S))`, a), lire(`r C (1 - C/(${b} S))`, b));
  }
  assert.deepEqual(lire("r C", "x", "g S (1 - S/x)"), ["Capacité du milieu (ressource)", 1000]);
  assert.deepEqual(lire("r C", "x", "g (x - S)"), ["Capacité du milieu (ressource)", 1000]);
});

test("chaque place a son rôle", () => {
  assert.deepEqual(lire("r C", "r"), ["Taux de croissance (consommation)", 0.15]);
  assert.deepEqual(lire("r C (1 - C/s)", "s"), ["Niveau de saturation (consommation)", 30]);
  assert.deepEqual(lire("r C (1 - C/(k S))", "k"), ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.deepEqual(lire("r C S/(S + h)", "h"), ["Seuil de demi-saturation (ressource)", 1000]);
  assert.deepEqual(lire("r C (S/1000)^e", "e"), ["Élasticité (ressource → consommation)", 1]);
  assert.deepEqual(lire("r C", "d", "-d S"), ["Taux de dépréciation (ressource)", 0.027], "un tiers du taux de régénération");
  assert.deepEqual(lire("r C - b C^2", "b"), ["Frein à la croissance (consommation)", 0.005], "C se stabilise à 30 fois son départ");
  assert.deepEqual(lire("r C", "K", "g S - g S^2/K - C"), ["Frein à la croissance (ressource)", 1000], "S se stabilise à son niveau intact");
  assert.equal(lire("r C + u", "u")[0], "Apport constant (consommation)");
  assert.deepEqual(lire("r C (1 - c/S)", "c"), ["Seuil de ressource (consommation)", 500]);
});

test("déplacer un paramètre dans l'équation le recalibre ; chaque place garde le réglage de l'élève", () => {
  const m = initialModel();
  addNode(m, "S");
  addLink(m, { from: "S", to: "C" });
  addLink(m, { from: "C", to: "C" });
  eq(m, "C", "k C");
  assert.equal(m.params["p:k"].label, "Taux de croissance (consommation)");
  eq(m, "C", "r C (1 - C/(k S))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.05]);
  m.params["p:k"].value = 0.1; m.params["p:k"].touche = true;
  eq(m, "C", "k C");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value, m.params["p:k"].max], ["Taux de croissance (consommation)", 0.15, 0.3],
    "autre place : la part de 10 % ne devient pas un taux de 10 %");
  eq(m, "C", "r C (1 - C/(k S))");
  assert.deepEqual([m.params["p:k"].label, m.params["p:k"].value], ["Part du stock extractible chaque année (ressource)", 0.1],
    "retour à la place réglée (une frappe en cours) : le réglage revient");
  // la plage contient toujours la valeur
  for (const P of Object.values(m.params)) assert.ok(P.min <= P.value && P.value <= P.max && P.step > 0, P.tex);
});

test("un taux sur la grandeur elle-même, un effet sur une autre", () => {
  assert.deepEqual(lire("r C + s S", "s"), ["Effet de ressource sur consommation", lire("r C + s S", "s")[1]]);
  assert.equal(lire("r C", "b", "b S - C")[0], "Taux de régénération (ressource)");
  assert.deepEqual(lire("r C", "w", "-w C"), ["Prélèvement par unité de consommation (ressource)", 1], "une unité consommée, une unité prélevée");
});

test("variable intermédiaire : coefficients et constantes", () => {
  const m = initialModel();
  const P = addNode(m, null, 0, 0, { nom: "Prix", tex: "X", kind: "aux" });
  addLink(m, { from: "C", to: "X" });
  setEquation(m, P, "c C + p_0");
  assert.equal(m.params["p:c"].label, "Coefficient de consommation (prix)");
  assert.equal(m.params["p:p_0"].label, "Constante (prix)");
});

test("C/kS se lit comme à la main : C/(k S) ; un espace sépare", () => {
  assert.deepEqual(lire("r C (1-C/kS)", "k"), ["Part du stock extractible chaque année (ressource)", 0.05]);
  assert.deepEqual(lire("r C (1 - C/k S)", "k")[0], "Niveau de saturation (consommation)", "un espace sépare : (C/k) S");
});


test("plage : un pourcentage ne dépasse pas 100 %", async () => {
  const { plage } = await import("../js/calibrage.js");
  assert.equal(plage({ value: 0.5, min: 0, max: 2, step: 0.01, pct: true }).max, 1);
  assert.equal(plage({ value: 3, min: 0, max: 10, step: 0.1, pct: true }).pct, false, "au-delà de 100 %, un nombre");
});

test("briques du modèle visé : chaque paramètre a la valeur et la légende du modèle", async () => {
  const { modeleEtape } = await import("../js/etapes.js");
  const m = modeleEtape(16, true);
  const attendu = { r: 0.15, e: 0.05, i: 0.25, delta: 0.05, alpha: 0.6, beta: 0.03, m: 0.3 };
  for (const [k, v] of Object.entries(attendu)) {
    const P = m.params[`p:${k}`];
    assert.equal(P.value, v, k);
    assert.ok(P.sur && P.fixe, `${k} : une forme reconnue, dont Albert ne change pas la valeur`);
  }
  assert.equal(m.params["p:alpha"].label, "Poids du capital dans la production");
  assert.equal(m.params["p:m"].label, "Minimum de ressource par unité produite");
  assert.equal(lire("g C S", "g")[1], 0.00015, "g C S : 15 % de C au départ");
});

test("d'autres écritures de la même idée : S/T, (1 - s) Y, (a + b P) A", async () => {
  const { modeleEtape } = await import("../js/etapes.js");
  const val = (k, id, texte, nom) => { const m = modeleEtape(k, true); eq(m, id, texte); return m.params[`p:${nom}`].value; };
  assert.equal(val(3, "Q", "S/T", "T"), 20, "vingt ans pour tout extraire : 5 % par an");
  assert.equal(val(11, "C", "(1 - s) Y", "s"), 0.25);
  assert.equal(val(11, "C", "c Y", "c"), 0.75);
  assert.deepEqual([val(15, "A", "(a + b P) A", "a"), val(15, "A", "(a + b P) A", "b")], [0.01, 0.03]);
  assert.equal(val(15, "A", "a P A", "a"), 0.03, "a change de place : ce n'est plus un progrès donné d'avance");
});

test("un paramètre partagé suit la brique où il est né", async () => {
  const { modeleEtape } = await import("../js/etapes.js");
  const m = modeleEtape(13, true); // e S dans Q, puis P e S dans R
  m.params["p:e"].value = 0.08; m.params["p:e"].touche = true;
  eq(m, "R", "P e S + 0");
  assert.equal(m.params["p:e"].value, 0.08);
  eq(m, "Q", "A S");
  assert.ok(m.params["p:e"], "encore cité par R");
});

test("K et p restent des noms de paramètre tant que le capital et le prix ne sont pas dans le schéma", () => {
  assert.deepEqual(lire("r C", "K", "g S (1 - S/K) - C"), ["Capacité du milieu (ressource)", 1000]);
});
