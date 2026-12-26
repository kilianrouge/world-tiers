// Le moteur JavaScript doit redonner les courbes du prototype Python (scipy RK45).
// Valeurs de référence : app_simulation/prototype/sequence.py, C et S à t = 50, 100, 200.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, equations, addNode, addLink, removeLink, initialModel, systemTex, getNode, removeNode,
  setEquation, parseNode, nodeVocabulary, polarites, migrer, renommerBrique } from "../js/model.js";
import { previewTex, fillHole } from "../js/expr.js";

const REF = {"s1": {"C": [1.0, 1.0, 1.0], "S": [200.0, 200.0, 200.0]}, "s2": {"C": [0.7799005044634323, 0.608485086702957, 0.37101109578259217], "S": [155.98010089268647, 121.6970173405914, 74.20221915651844]}, "s3": {"C": [2.5183815216486733, 0.925508456301064, 0.03494554050872883], "S": [112.38537384170677, 9.215670497516536, 0.01732426680387437]}, "s4": {"C": [30.589876769567027, 124.15428758282464, 0.08714123599918915], "S": [1365.1048132840108, 1236.2555946830928, 0.043200305480359684]}, "s5": {"C": [3.35566265291886, 4.042456637734491, 0.08620257143035115], "S": [149.7499081696452, 40.252412705181655, 0.04273496199916351]}, "s5g0": {"C": [0.9100654977792079, 0.901542732356681, 0.9005630836370411], "S": [182.01309955584156, 180.3085464713362, 180.1126167274082]}, "s6": {"C": [2.1644100230249963, 2.7691817543550123, 2.615351686511945], "S": [163.8476232388471, 132.8263808341892, 105.65131706858766]}};

const eq = (m, id, texte) => setEquation(m, getNode(m, id), texte);
const err = (m, id) => parseNode(m, getNode(m, id)).err;

// Les configurations testées par le prototype (même ordre de construction).
// Une flèche rend sa source disponible ; l'équation de chaque grandeur est écrite au clavier.
const BUILD = [
  () => {},
  // C = C_0 S/S_0 du prototype, écrit comme équation différentielle
  (m) => { addNode(m, "S"); addLink(m, { from: "S", to: "C" }); addLink(m, { from: "C", to: "C" }); eq(m, "C", "C/S dS/dt"); },
  (m) => { addLink(m, { from: "C", to: "S" }); eq(m, "S", "-C"); },
  (m) => eq(m, "C", "g C + C/S dS/dt"),
  (m) => { addLink(m, { from: "S", to: "S" }); eq(m, "S", "r S - C"); },
  (m) => eq(m, "S", "r S (1 - S/S_max) - C"),
  (m) => eq(m, "C", "gC(1-C/Cmax) + C/S dS/dt"),
];
// Valeurs du prototype Python : S₀ = 200, g = 3 %, r = 5 %, S_max = 200, C_max = 2.
const PROTO = { "S.init": 200, "p:g": 0.03, "p:r": 0.05, "p:S_max": 200, "p:C_max": 2 };
const proto = (m) => { for (const [k, v] of Object.entries(PROTO)) if (m.params[k]) m.params[k].value = v; return m; };
const scenario = (k) => { const m = initialModel(); for (let i = 1; i <= k; i++) { BUILD[i](m); proto(m); } return m; };

const at = (res, id, t) => res.series[id][Math.round(t / 0.5)];
function check(m, ref, label) {
  const res = simulate(m);
  [50, 100, 200].forEach((t, i) => {
    for (const id of ["C", "S"]) {
      if (!res.series[id]) continue;
      const got = at(res, id, t), exp = ref[id][i];
      const tol = 1e-4 * Math.max(1, Math.abs(exp));
      assert.ok(Math.abs(got - exp) <= tol, `${label} ${id}(${t}) = ${got}, attendu ${exp}`);
    }
  });
}

test("C seule, sans équation : constante", () => {
  assert.ok(simulate(scenario(0)).series.C.every((v) => v === 1));
});
for (const k of [1, 2, 3, 4, 5]) test(`configuration ${k} identique au prototype`, () => check(scenario(k), REF[`s${k}`], `config ${k}`));
test("capacité de charge avec g = 0 : plateau", () => {
  const m = scenario(5);
  m.params["p:g"].value = 0;
  check(m, REF.s5g0, "g = 0");
});

test("(C/S) dS/dt : C suit bien les variations de S", () => {
  const m = scenario(6);
  const { t, series: { C, S } } = simulate(m);
  const g = 0.03, Cmax = 2;
  let worst = 0;
  for (let j = 20; j < t.length - 20; j += 10) {
    const dC = (C[j + 1] - C[j - 1]) / 1, dS = (S[j + 1] - S[j - 1]) / 1;
    const rhs = g * C[j] * (1 - C[j] / Cmax) + (C[j] / S[j]) * dS;
    worst = Math.max(worst, Math.abs(dC - rhs) / Math.max(1e-3, Math.abs(C[j])));
  }
  assert.ok(worst < 1e-3, `écart ${worst}`);
});

test("frein écrit dans l'équation de C : plateau C = C_max", () => {
  const m = scenario(6);
  const { series: { C, S } } = simulate(m);
  assert.ok(Math.abs(C.at(-1) - 2) < 0.06 && C.at(-1) - C.at(-101) < 0.06 && S.at(-1) > 100, `C(200) = ${C.at(-1)}, S(200) = ${S.at(-1)}`);
});

test("formes usuelles : cases à remplir", () => {
  const m = scenario(4);
  eq(m, "S", "r S (1 - ?/?)");
  assert.equal(err(m, "S"), "Complétez les cases vides.");
  assert.equal(previewTex("r S (1 - ?/?)", nodeVocabulary(m, getNode(m, "S"))),
    "r\\,S\\,\\left(1 - \\frac{\\htmlData{case=0}{\\boxed{\\phantom{R}}}}{\\htmlData{case=1}{\\boxed{\\phantom{R}}}}\\right)");
  assert.equal(fillHole("r S (1 - ?/?)", 1, "S"), "r S (1 - ?/S)");
});

test("affichage : une forme ajoutée en fin ne prend que le dernier facteur", () => {
  const m = scenario(5);
  eq(m, "S", "r S (1 - S/S_max) S/(S + S_max) - C");
  assert.equal(equations(m, "S")[0],
    "\\frac{dS}{dt} = r\\,S\\,\\left(1 - \\frac{S}{S_{max}}\\right)\\,\\frac{S}{S + S_{max}} - C");
});

test("saisie : opérateurs usuels", () => {
  const m = scenario(5);
  const ref = equations(m, "S")[0];
  for (const v of ["r*S*(1-S/S_max) - C", "r.S.(1 - S/Smax) - C", "r S [1 - S/S_max] - C", "r × S × (1 − S ÷ S_max) − C", "r·S·(1-S/S_max) - C"]) {
    eq(m, "S", v);
    assert.equal(equations(m, "S")[0], ref, v);
  }
  eq(m, "S", "r S**2 / S_max");
  assert.equal(err(m, "S"), undefined);
  assert.match(equations(m, "S")[0], /\{S\}\^\{2\}/);
  eq(m, "S", "0.05 S + .5 r + 1,5 r");
  assert.equal(err(m, "S"), undefined);
  eq(m, "S", "r S exp(-S/S_max) + sqrt(S) ln(S) abs(S)");
  assert.equal(err(m, "S"), undefined);
  eq(m, "S", "r exp S");
  assert.match(err(m, "S"), /exp/);
});

test("saisie : min, max, trigonométrie", () => {
  const m = scenario(5);
  eq(m, "S", "r min(S, S_max - S) + max(S; 1, 2) sin(S) cos(pi S) tanh(S) arctan(S)");
  assert.equal(err(m, "S"), undefined);
  assert.match(equations(m, "S")[0], /\\min\\left\(S,\\,S_{max} - S\\right\)/);
  assert.match(equations(m, "S")[0], /\\cos\\left\(\\pi\\,S\\right\)/);
  eq(m, "S", "max(S)");
  assert.match(err(m, "S"), /au moins deux/);
  eq(m, "S", "sin(S, S)");
  assert.match(err(m, "S"), /un seul argument/);
  eq(m, "S", "1,5 S");
  assert.equal(err(m, "S"), undefined, "virgule décimale");
  eq(m, "S", "S, S");
  assert.match(err(m, "S"), /Virgule/);
  // le calcul suit : min(S, 0) - C = -C
  eq(m, "S", "min(r S, 0) - C");
  const S = simulate(m).series.S;
  assert.ok(S.at(-1) < S[0]);
});

test("l'ordre de construction ne change rien", () => {
  const m = initialModel();
  addNode(m, "S");
  addLink(m, { from: "S", to: "S" }); addLink(m, { from: "C", to: "C" });
  eq(m, "S", "r S (1 - S/S_max)");
  eq(m, "C", "g C");
  addLink(m, { from: "C", to: "S" });
  eq(m, "S", "r S (1 - S/S_max) - C");
  addLink(m, { from: "S", to: "C" });
  eq(m, "C", "g C + C/S dS/dt");
  check(proto(m), REF.s5, "ordre inversé");
});

test("équations : dX/dt avec une boucle, X = … sans boucle", () => {
  assert.deepEqual(equations(scenario(0), "C"), ["C = C_0"], "la consommation seule, sans boucle : constante");
  assert.deepEqual(equations(scenario(1), "C"), ["\\frac{dC}{dt} = \\frac{C}{S}\\,\\frac{dS}{dt}"]);
  assert.deepEqual(equations(scenario(3), "C"), ["\\frac{dC}{dt} = g\\,C + \\frac{C}{S}\\,\\frac{dS}{dt}"]);
  const m = scenario(6);
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C\\,\\left(1 - \\frac{C}{C_{max}}\\right) + \\frac{C}{S}\\,\\frac{dS}{dt}"]);
  assert.deepEqual(equations(m, "S"), ["\\frac{dS}{dt} = r\\,S\\,\\left(1 - \\frac{S}{S_{max}}\\right) - C"]);
  assert.ok(systemTex(m).params.includes("g = 3\\,\\%"));
});

test("modèle simple : -η C²/S tapé, lu comme un effet de la ressource", () => {
  const m = initialModel();
  addNode(m, "S");
  addLink(m, { from: "C", to: "S" });
  eq(m, "S", "-C");
  addLink(m, { from: "S", to: "C" });
  eq(m, "C", "g C - eta C^2/S");
  assert.match(err(m, "C"), /tracez une boucle de consommation sur elle-même/, "sans boucle, C n'est pas disponible");
  addLink(m, { from: "C", to: "C" });
  eq(m, "C", "g C - eta C^2/S");
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C - \\eta\\,\\frac{{C}^{2}}{S}"]);
  assert.equal(m.params["p:g"].label, "Taux de croissance (consommation)");
  assert.equal(m.params["p:eta"].label, "Frein à la croissance (consommation)", "lu à sa place, pas à sa lettre");
  assert.equal(m.params["p:eta"].sur, false, "forme composée : calibrage incertain, Albert peut être consulté");
  m.params["p:eta"].value = 1; // la valeur du prototype
  const C = simulate(proto(m)).series.C;
  assert.ok(Math.abs(C[100] - REF.s3.C[0]) < 0.02 && Math.abs(C[200] - REF.s3.C[1]) < 0.03);
  m.params["p:eta"].value = 0; // la consommation ignore la rareté : elle croît sans fin
  assert.ok(simulate(m).series.C.at(-1) > 100);
});

test("paramètres : un nom nouveau en crée un, calibré et légendé ; retiré quand il ne sert plus", () => {
  const m = scenario(4);
  eq(m, "S", "r S (1 - S/Smax) - C");
  assert.deepEqual([m.params["p:S_max"].value, m.params["p:S_max"].label], [1000, "Capacité du milieu (ressource)"]);
  eq(m, "S", "r S (1 - S/S_max - C"); // en cours de frappe : S_max reste
  assert.equal(err(m, "S"), "Parenthèse non fermée.");
  assert.ok(m.params["p:S_max"]);
  eq(m, "S", "r S - C");
  assert.ok(!m.params["p:S_max"], "plus utilisé : retiré");
  eq(m, "S", "b S - C");
  assert.deepEqual([m.params["p:b"].label, m.params["p:b"].value], ["Taux de régénération (ressource)", 0.08],
    "b à la place d'un taux : le taux de la ressource, quelle que soit la lettre");
  m.params["p:b"].value = 0.02; m.params["p:b"].touche = true;
  eq(m, "S", "b S (1 - S/S_max) - C");
  assert.equal(m.params["p:b"].value, 0.02, "même place : réglage de l'élève conservé");
  eq(m, "S", "r S - C");
  assert.ok(!m.params["p:b"], "retiré dès qu'il ne sert plus, même réglé");
  eq(m, "S", "b S - C");
  assert.equal(m.params["p:b"].value, 0.08, "revenu : calibré à neuf");
  eq(m, "S", "-delta S + gamma + η S + alpha_2");
  assert.equal(err(m, "S"), undefined);
  assert.deepEqual(["delta", "gamma", "eta", "alpha_2"].map((k) => !!m.params[`p:${k}`]), [true, true, true, true]);
});

test("saisie : une brique non reliée est refusée, avec la flèche à tracer", () => {
  const m = scenario(4);
  addNode(m, "A");
  eq(m, "S", "r S + A");
  assert.equal(err(m, "S"), "« A » n'est pas relié à ressource : tracez une flèche de technique vers ressource.");
  eq(m, "S", "r S + A_0");
  assert.match(err(m, "S"), /A_0/);
  assert.ok(!m.params["p:A_0"], "pas de paramètre au nom d'une brique");
  eq(m, "S", "r S + u A");
  addLink(m, { from: "A", to: "S" });
  assert.equal(err(m, "S"), undefined, "la flèche rend A disponible");
  assert.ok(m.params["p:u"] && !simulate(m).bad.length, "et l'équation déjà écrite compte aussitôt");
  eq(m, "S", "r S (1 - S");
  assert.equal(err(m, "S"), "Parenthèse non fermée.");
  eq(m, "S", "r S +");
  assert.equal(err(m, "S"), "Expression incomplète.");
  assert.ok(simulate(m).bad.includes("S"), "équation incorrecte signalée");
  eq(m, "S", "rS");
  assert.equal(err(m, "S"), undefined);
});

test("gestes impossibles refusés", () => {
  const m = scenario(5);
  assert.ok(addLink(m, { from: "S", to: "C" }).err, "doublon");
  assert.equal(addLink(m, { from: "C", to: "C" }).err, "Cette flèche existe déjà.", "la boucle de C est déjà là");
});

test("retirer r S de l'équation de S retire ses paramètres", () => {
  const m = scenario(5);
  eq(m, "S", "-C");
  assert.ok(!m.params["p:r"] && !m.params["p:S_max"]);
  check(m, REF.s3, "après retrait");
});

test("supprimer S retire ses flèches et, dans l'équation de C, les termes qui la citaient", () => {
  const m = scenario(5);
  removeNode(m, "S");
  assert.deepEqual(m.links.map((L) => [L.from, L.to]), [["C", "C"]], "la boucle de C reste");
  assert.ok(!/S/.test(getNode(m, "C").expr), getNode(m, "C").expr);
  assert.equal(err(m, "C"), undefined);
  assert.ok(!simulate(m).bad.includes("C"));
});

test("brique libre : paramètres calibrés d'après leur place", () => {
  const m = scenario(3);
  const P = addNode(m, null, 0, 0, { nom: "Pollution", tex: "W", kind: "stock" });
  assert.equal(P.id, "W");
  addLink(m, { from: "C", to: "W" });
  addLink(m, { from: "W", to: "W" });
  eq(m, "W", "a_CP C");
  assert.deepEqual([m.params["p:a_CP"].value, m.params["p:a_CP"].label], [1, "Apport par unité de consommation (pollution)"]);
  eq(m, "W", "a_CP C + g_P W");
  assert.equal(m.params["p:g_P"].label, "Taux de régénération (pollution)", "un taux sur un stock");
  eq(m, "W", "a_CP C - delta W");
  assert.equal(m.params["p:delta"].label, "Taux de dépréciation (pollution)");
  assert.deepEqual(equations(m, "W"), ["\\frac{dW}{dt} = a_{CP}\\,C - \\delta\\,W"]);
  assert.ok(Math.max(...simulate(m).series.W) > 30, "C alimente P");
  const visibles = nodeVocabulary(m, P).filter((v) => !v.cache && !v.discret).map((v) => v.nom);
  assert.deepEqual(visibles, ["W", "W_0", "C", "C_0", "a_CP", "delta"], "la grandeur, ses entrées, les paramètres de l'équation");
});

test("variable intermédiaire : P = C/(k S) donne la même dynamique que le terme écrit d'un bloc", () => {
  const direct = initialModel();
  addNode(direct, "S");
  addLink(direct, { from: "C", to: "S" }); addLink(direct, { from: "S", to: "C" }); addLink(direct, { from: "C", to: "C" });
  eq(direct, "S", "-C");
  eq(direct, "C", "r C (1 - C/(k S))");

  const m = initialModel();
  addNode(m, "S");
  const P = addNode(m, "P");
  assert.deepEqual(P.params, {}, "pas de valeur initiale : elle se calcule");
  addLink(m, { from: "C", to: "S" }); addLink(m, { from: "C", to: "P" }); addLink(m, { from: "S", to: "P" }); addLink(m, { from: "P", to: "C" });
  addLink(m, { from: "C", to: "C" });
  eq(m, "S", "-C");
  eq(m, "P", "C/(k S)");
  eq(m, "C", "r C (1 - P)");
  assert.equal(m.params["p:k"].label, "Part du stock extractible chaque année (ressource)");
  assert.deepEqual(equations(m, "P"), ["P = \\frac{C}{k\\,S}"]);
  const a = simulate(direct).series, b = simulate(m).series;
  for (const j of [50, 100, 200, 400]) assert.ok(Math.abs(a.C[j] - b.C[j]) < 1e-9 * (1 + a.C[j]), `C(${j / 2})`);
  assert.ok(Math.abs(b.P[0] - 1 / (0.05 * 1000)) < 1e-12, "P a sa série, comme les autres briques");
});

test("variables intermédiaires : pas d'elle-même, pas en cercle", () => {
  const m = initialModel();
  const X = addNode(m, null, 0, 0, { nom: "Prix", tex: "X", kind: "aux" });
  const Z = addNode(m, null, 0, 0, { nom: "Part", tex: "Z", kind: "aux" });
  assert.match(addLink(m, { from: "X", to: "X" }).err, /elle-même/);
  setEquation(m, X, "X + 1");
  assert.match(parseNode(m, X).err, /elle-même/);
  addLink(m, { from: "X", to: "Z" }); addLink(m, { from: "Z", to: "X" });
  setEquation(m, X, "Z + 1"); setEquation(m, Z, "2 X");
  assert.throws(() => simulate(m), /prix et part se calculent l'une par l'autre/);
});

test("signes des flèches et boucles, lus dans les équations", () => {
  const m = scenario(5);
  addNode(m, "A");
  addLink(m, { from: "A", to: "C" });
  const { signes, inutiles } = polarites(m);
  const id = (a, b) => m.links.find((L) => L.from === a && L.to === b).id;
  assert.equal(signes[id("C", "S")], -1, "-C : la consommation vide la ressource");
  assert.equal(signes[id("S", "C")], 1, "C/S dS/dt : C suit S");
  assert.ok(inutiles.has(id("A", "C")), "A disponible, pas encore utilisée");
  assert.equal(signes[id("C", "C")], 1, "g C");
  // au départ S = S_max : la régénération freine quand S augmente, la boucle de S est négative
  assert.equal(signes[id("S", "S")], -1, "r S (1 - S/S_max) à S = S_max");
  m.params["S.init"].value = 50;
  assert.equal(polarites(m).signes[id("S", "S")], 1, "loin de S_max, la régénération entretient S");
});

test("un modèle enregistré en version 5 est repris : les termes des flèches forment les équations", () => {
  const v5 = { v: 5, seq: 5, nodes: [
    { id: "C", lib: "C", kind: "var", tex: "C", nom: "Consommation", x: 0, y: 0, params: { base: "C.base" } },
    { id: "R", lib: "R", kind: "stock", tex: "R", nom: "Ressource", x: 0, y: 0, params: { init: "R.init" } }],
  links: [
    { id: "L1", from: "C", to: "C", toLink: null, sign: 1, expr: "r C (1 - C/(k R))" },
    { id: "L2", from: "C", to: "R", toLink: null, sign: -1, expr: "-C" },
    { id: "L3", from: "R", to: null, toLink: "L1", sign: 1, expr: "" },
    { id: "L4", from: "R", to: "R", toLink: null, sign: 1, expr: "g R" }],
  params: { "C.base": { tex: "C_0", value: 1, min: 0, max: 5, step: 0.05 }, "R.init": { tex: "R_0", value: 1000, min: 50, max: 3000, step: 10 },
    "p:r": { tex: "r", value: 0.15, auto: true }, "p:k": { tex: "k", value: 0.05, auto: true }, "p:g": { tex: "g", value: 0.08, auto: true } } };
  const m = migrer(v5);
  // la ressource s'appelait R : elle s'appelle S
  assert.deepEqual([getNode(m, "C").expr, getNode(m, "S").expr], ["r C (1 - C/(k S))", "-C + g S"]);
  assert.deepEqual(m.links.map((L) => [L.from, L.to]), [["C", "C"], ["C", "S"], ["S", "C"], ["S", "S"]], "les boucles restent des boucles");
  assert.deepEqual([m.params["S.init"].value, m.params["S.init"].tex, m.params["p:k"].value, m.params["p:r"].value], [1000, "S_0", 0.05, 0.15], "ses réglages sont gardés");
  assert.equal(err(m, "C"), undefined);
});

test("saisie en LaTeX : \\dfrac, \\left(, \\cdot, S_{max}, \\eta… donnent la même équation", () => {
  const m = scenario(6);
  const pairs = [
    ["S", "r S (1 - S/S_max) - C", "r S \\left(1 - \\dfrac{S}{S_{max}}\\right) - C"],
    ["S", "r S (1 - S/S_max) - C", "r\\,S\\left(1-\\frac{S}{S_{\\mathrm{max}}}\\right)-C"],
    ["C", "gC(1-C/Cmax) + C/S dS/dt", "g C \\left(1 - \\frac{C}{C_{max}}\\right) + \\frac{C}{S}\\frac{dS}{dt}"],
    ["C", "g C - (eta C^2)/S + 0.5 sqrt(C) exp(-C)", "g \\cdot C - \\dfrac{\\eta C^{2}}{S} + 0{,}5\\sqrt{C}\\,\\exp\\left(-C\\right)"],
  ];
  for (const [id, plain, latex] of pairs) {
    eq(m, id, plain);
    const ref = equations(m, id)[0];
    eq(m, id, latex);
    assert.equal(err(m, id), undefined, latex);
    assert.equal(equations(m, id)[0], ref, latex);
  }
  eq(m, "C", "\\frac{C}{S");
  assert.equal(err(m, "C"), "Accolade non fermée.");
});

test("enlever une flèche retire de l'équation les termes qui nommaient sa source", async () => {
  const { decouperTermes } = await import("../js/model.js");
  assert.deepEqual(decouperTermes("g S (1 - S/S_max) - C"), ["g S (1 - S/S_max)", "- C"]);
  assert.deepEqual(decouperTermes("-C/A + 2e-3 S"), ["-C/A", "+ 2e-3 S"]);
  const m = initialModel();
  addNode(m, "S");
  for (const [a, b] of [["C", "S"], ["S", "S"]]) addLink(m, { from: a, to: b });
  eq(m, "S", "g S (1 - S/S_max) - C");
  const L = m.links.find((x) => x.from === "C" && x.to === "S");
  assert.deepEqual(removeLink(m, L.id), ["- C"]);
  assert.equal(getNode(m, "S").expr, "g S (1 - S/S_max)");
  // un seul terme, qui nomme la source : l'équation reste, l'élève la reprend
  const m2 = initialModel();
  addLink(m2, { from: "C", to: "C" });
  eq(m2, "C", "r C");
  assert.deepEqual(removeLink(m2, m2.links[0].id), []);
  assert.equal(getNode(m2, "C").expr, "r C");
});

test("une brique en devient une autre : mêmes flèches, mêmes réglages, son nom change partout", () => {
  const m = initialModel();
  addNode(m, "S");
  const P = addNode(m, "P");
  for (const [a, b] of [["C", "C"], ["C", "S"], ["C", "P"], ["S", "P"], ["P", "C"]]) addLink(m, { from: a, to: b });
  eq(m, "S", "-C + 0 C_0");
  setEquation(m, P, "C/(k S)");
  eq(m, "C", "r C (1 - P) + 0 C_max");
  m.params["p:r"].value = 0.1; m.params["p:r"].touche = true;
  m.params["C.base"].value = 2;
  const avant = simulate(m).series.C;
  assert.ok(renommerBrique(m, "C", "Y").node);
  assert.deepEqual(m.nodes.map((n) => n.expr), ["r Y (1 - P) + 0 C_max", "-Y + 0 Y_0", "Y/(k S)"], "C_max, un paramètre, garde son nom");
  assert.deepEqual([m.params["p:r"].value, m.params["Y.base"].value, m.params["Y.base"].tex, m.params["C.base"]], [0.1, 2, "Y_0", undefined]);
  assert.equal(m.params["p:r"].label, "Taux de croissance (production)");
  assert.deepEqual([...simulate(m).series.Y], [...avant], "la même simulation");
  addNode(m, "C");
  assert.match(renommerBrique(m, "C", "Y").err, /déjà utilisé/);
});
