// Le moteur JavaScript doit redonner les courbes du prototype Python (scipy RK45).
// Valeurs de référence : app_simulation/prototype/sequence.py, C et R à t = 50, 100, 200.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, equations, addNode, addLink, loopOf, initialModel, systemTex,
  removeNode, removeLink, setExpr, parseLink, linkVocabulary } from "../js/model.js";
import { previewTex, fillHole } from "../js/expr.js";

const REF = {"s1": {"C": [1.0, 1.0, 1.0], "R": [200.0, 200.0, 200.0]}, "s2": {"C": [0.7799005044634323, 0.608485086702957, 0.37101109578259217], "R": [155.98010089268647, 121.6970173405914, 74.20221915651844]}, "s3": {"C": [2.5183815216486733, 0.925508456301064, 0.03494554050872883], "R": [112.38537384170677, 9.215670497516536, 0.01732426680387437]}, "s4": {"C": [30.589876769567027, 124.15428758282464, 0.08714123599918915], "R": [1365.1048132840108, 1236.2555946830928, 0.043200305480359684]}, "s5": {"C": [3.35566265291886, 4.042456637734491, 0.08620257143035115], "R": [149.7499081696452, 40.252412705181655, 0.04273496199916351]}, "s5g0": {"C": [0.9100654977792079, 0.901542732356681, 0.9005630836370411], "R": [182.01309955584156, 180.3085464713362, 180.1126167274082]}, "s6": {"C": [2.1644100230249963, 2.7691817543550123, 2.615351686511945], "R": [163.8476232388471, 132.8263808341892, 105.65131706858766]}};

// Les configurations testées par le prototype (même ordre de construction).
// Pas de brique paramètre : g, r, R_max, C_max naissent des termes, calibrés automatiquement.
const BUILD = [
  () => {},
  // C = C_0 R/R_0 du prototype, écrit comme équation différentielle
  (m) => { addNode(m, "R"); addLink(m, { from: "R", to: "C", expr: "C/R dR/dt" }); },
  (m) => addLink(m, { from: "C", to: "R" }), // proposé : -C
  (m) => addLink(m, { from: "C", to: "C", expr: "g C" }),
  (m) => addLink(m, { from: "R", to: "R", expr: "r R" }),
  (m) => setExpr(m, loopOf(m, "R"), "r R (1 - R/R_max)"), // R_max = R_0
  (m) => setExpr(m, loopOf(m, "C"), "gC(1-C/Cmax)"), // C_max = 2 C_0
];
// Valeurs du prototype Python (l'ancienne bibliothèque) : R₀ = 200, g = 3 %, r = 5 %, R_max = 200, C_max = 2.
const PROTO = { "R.init": 200, "p:g": 0.03, "p:r": 0.05, "p:R_max": 200, "p:C_max": 2 };
const proto = (m) => { for (const [k, v] of Object.entries(PROTO)) if (m.params[k]) m.params[k].value = v; return m; };
const scenario = (k) => { const m = initialModel(); for (let i = 1; i <= k; i++) { BUILD[i](m); proto(m); } return m; };

const at = (res, id, t) => res.series[id][Math.round(t / 0.5)];
function check(m, ref, label) {
  const res = simulate(m);
  [50, 100, 200].forEach((t, i) => {
    for (const id of ["C", "R"]) {
      if (!res.series[id]) continue;
      const got = at(res, id, t), exp = ref[id][i];
      const tol = 1e-4 * Math.max(1, Math.abs(exp));
      assert.ok(Math.abs(got - exp) <= tol, `${label} ${id}(${t}) = ${got}, attendu ${exp}`);
    }
  });
}

test("C seule : constante", () => {
  assert.ok(simulate(scenario(0)).series.C.every((v) => v === 1));
});
for (const k of [1, 2, 3, 4, 5]) test(`configuration ${k} identique au prototype`, () => check(scenario(k), REF[`s${k}`], `config ${k}`));
test("capacité de charge avec g = 0 : plateau", () => {
  const m = scenario(5);
  m.params["p:g"].value = 0;
  check(m, REF.s5g0, "g = 0");
});

test("(C/R) dR/dt : C suit bien les variations de R", () => {
  const m = scenario(6);
  const { t, series: { C, R } } = simulate(m);
  const g = 0.03, Cmax = 2;
  let worst = 0;
  for (let j = 20; j < t.length - 20; j += 10) {
    const dC = (C[j + 1] - C[j - 1]) / 1, dR = (R[j + 1] - R[j - 1]) / 1;
    const rhs = g * C[j] * (1 - C[j] / Cmax) + (C[j] / R[j]) * dR;
    worst = Math.max(worst, Math.abs(dC - rhs) / Math.max(1e-3, Math.abs(C[j])));
  }
  assert.ok(worst < 1e-3, `écart ${worst}`);
});

test("frein écrit dans le terme de C : plateau C = C_max", () => {
  const m = scenario(6);
  const { series: { C, R } } = simulate(m);
  assert.ok(Math.abs(C.at(-1) - 2) < 0.06 && C.at(-1) - C.at(-101) < 0.06 && R.at(-1) > 100, `C(200) = ${C.at(-1)}, R(200) = ${R.at(-1)}`);
});

test("formes usuelles : cases à remplir", () => {
  const m = scenario(4);
  const L = loopOf(m, "R");
  setExpr(m, L, "r R (1 - ?/?)");
  assert.equal(parseLink(m, L).err, "Complétez les cases vides.");
  assert.equal(previewTex("r R (1 - ?/?)", linkVocabulary(m, L)),
    "r\\,R\\,\\left(1 - \\frac{\\htmlData{case=0}{\\boxed{\\phantom{R}}}}{\\htmlData{case=1}{\\boxed{\\phantom{R}}}}\\right)");
  assert.equal(fillHole("r R (1 - ?/?)", 1, "R"), "r R (1 - ?/R)");
});

test("affichage : une forme ajoutée en fin ne prend que le dernier facteur", () => {
  const m = scenario(5);
  setExpr(m, loopOf(m, "R"), "r R (1 - R/R_max) R/(R + R_max)");
  assert.equal(equations(m, "R")[0],
    "\\frac{dR}{dt} = r\\,R\\,\\left(1 - \\frac{R}{R_{max}}\\right)\\,\\frac{R}{R + R_{max}} - C");
});

test("saisie : opérateurs usuels", () => {
  const m = scenario(5);
  const L = loopOf(m, "R");
  const ref = equations(m, "R")[0];
  for (const v of ["r*R*(1-R/R_max)", "r.R.(1 - R/Rmax)", "r R [1 - R/R_max]", "r × R × (1 − R ÷ R_max)", "r·R·(1-R/R_max)"]) {
    setExpr(m, L, v);
    assert.equal(equations(m, "R")[0], ref, v);
  }
  setExpr(m, L, "r R**2 / R_max");
  assert.equal(parseLink(m, L).err, undefined);
  assert.match(equations(m, "R")[0], /\{R\}\^\{2\}/);
  setExpr(m, L, "0.05 R + .5 r + 1,5 r");
  assert.equal(parseLink(m, L).err, undefined);
  setExpr(m, L, "r R exp(-R/R_max) + sqrt(R) ln(R) abs(R)");
  assert.equal(parseLink(m, L).err, undefined);
  setExpr(m, L, "r exp R");
  assert.match(parseLink(m, L).err, /exp/);
});

test("saisie : min, max, trigonométrie", () => {
  const m = scenario(5);
  const L = loopOf(m, "R");
  setExpr(m, L, "r min(R, R_max - R) + max(R; 1, 2) sin(R) cos(pi R) tanh(R) arctan(R)");
  assert.equal(parseLink(m, L).err, undefined);
  assert.match(equations(m, "R")[0], /\\min\\left\(R,\\,R_{max} - R\\right\)/);
  assert.match(equations(m, "R")[0], /\\cos\\left\(\\pi\\,R\\right\)/);
  setExpr(m, L, "max(R)");
  assert.match(parseLink(m, L).err, /au moins deux/);
  setExpr(m, L, "sin(R, R)");
  assert.match(parseLink(m, L).err, /un seul argument/);
  setExpr(m, L, "1,5 R");
  assert.equal(parseLink(m, L).err, undefined, "virgule décimale");
  setExpr(m, L, "R, R");
  assert.match(parseLink(m, L).err, /Virgule/);
  // le calcul suit : min(R, 0) = 0 → dR/dt = -C seulement
  setExpr(m, L, "min(r R, 0)");
  const R = simulate(m).series.R;
  assert.ok(R.at(-1) < R[0]);
});

test("l'ordre de construction ne change rien", () => {
  const m = initialModel();
  addNode(m, "R");
  addLink(m, { from: "R", to: "R", expr: "r R (1 - R/R_max)" });
  addLink(m, { from: "C", to: "C", expr: "g C" });
  addLink(m, { from: "C", to: "R" });
  addLink(m, { from: "R", to: "C", expr: "C/R dR/dt" });
  check(proto(m), REF.s5, "ordre inversé");
});

test("équations : toujours une équation différentielle", () => {
  assert.deepEqual(equations(scenario(0), "C"), ["\\frac{dC}{dt} = 0"]);
  assert.deepEqual(equations(scenario(1), "C"), ["\\frac{dC}{dt} = \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  assert.deepEqual(equations(scenario(3), "C"), ["\\frac{dC}{dt} = g\\,C + \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  const m = scenario(6);
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C\\,\\left(1 - \\frac{C}{C_{max}}\\right) + \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  assert.deepEqual(equations(m, "R"), ["\\frac{dR}{dt} = r\\,R\\,\\left(1 - \\frac{R}{R_{max}}\\right) - C"]);
  assert.ok(systemTex(m).params.includes("g = 3\\,\\%"));
});

test("modèle simple : -C, r C proposés ; -η C²/R tapé ; proche du prototype", () => {
  const m = initialModel(); addNode(m, "R");
  assert.equal(addLink(m, { from: "C", to: "R" }).link.expr, "-C");
  const bC = addLink(m, { from: "C", to: "C" }).link;
  assert.equal(bC.expr, "r C");
  setExpr(m, bC, "g C");
  const rc = addLink(m, { from: "R", to: "C" }).link;
  assert.equal(rc.expr, "a_RC R", "pas de forme toute faite : taux × source");
  setExpr(m, rc, "-eta C^2/R");
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C - \\eta\\,\\frac{{C}^{2}}{R}"]);
  assert.equal(m.params["p:g"].label, "Taux de croissance (consommation)");
  assert.equal(m.params["p:eta"].label, "Effet (ressource → consommation)", "lu à sa place, pas à sa lettre");
  m.params["p:eta"].value = 1; // la valeur du prototype
  const C = simulate(proto(m)).series.C;
  assert.ok(Math.abs(C[100] - REF.s3.C[0]) < 0.02 && Math.abs(C[200] - REF.s3.C[1]) < 0.03);
  m.params["p:eta"].value = 0; // la consommation ignore la rareté : elle croît sans fin
  assert.ok(simulate(m).series.C.at(-1) > 100);
});

test("paramètres : un nom nouveau en crée un, calibré et légendé ; retiré quand il ne sert plus", () => {
  const m = scenario(4);
  const L = loopOf(m, "R");
  setExpr(m, L, "r R (1 - R/Rmax)");
  assert.deepEqual([m.params["p:R_max"].value, m.params["p:R_max"].label], [1000, "Capacité du milieu (ressource)"]);
  setExpr(m, L, "r R (1 - R/R_max"); // en cours de frappe : R_max reste
  assert.equal(parseLink(m, L).err, "Parenthèse non fermée.");
  assert.ok(m.params["p:R_max"]);
  setExpr(m, L, "r R");
  assert.ok(!m.params["p:R_max"], "plus utilisé : retiré");
  setExpr(m, L, "b R");
  assert.deepEqual([m.params["p:b"].label, m.params["p:b"].value], ["Taux de régénération (ressource)", 0.08],
    "b à la place d'un taux : le taux de la ressource, quelle que soit la lettre");
  m.params["p:b"].value = 0.02; m.params["p:b"].touche = true;
  setExpr(m, L, "r R");
  setExpr(m, L, "b R");
  assert.equal(m.params["p:b"].value, 0.02, "réglage de l'élève conservé");
  setExpr(m, L, "-delta R + gamma + η R + alpha_2");
  assert.equal(parseLink(m, L).err, undefined);
  assert.deepEqual(["delta", "gamma", "eta", "alpha_2"].map((k) => !!m.params[`p:${k}`]), [true, true, true, true]);
});

test("saisie : erreurs en français, brique non reliée refusée", () => {
  const m = scenario(4);
  const L = loopOf(m, "R");
  setExpr(m, L, "r R + C");
  assert.equal(parseLink(m, L).err, "« C » n'est pas relié à cette flèche.");
  setExpr(m, L, "r R + C_0");
  assert.match(parseLink(m, L).err, /C_0/);
  assert.ok(!m.params["p:C_0"], "pas de paramètre au nom d'une brique");
  setExpr(m, L, "r R (1 - R");
  assert.equal(parseLink(m, L).err, "Parenthèse non fermée.");
  setExpr(m, L, "r R +");
  assert.equal(parseLink(m, L).err, "Expression incomplète.");
  assert.ok(simulate(m).bad.includes(L.id), "terme incorrect signalé");
  setExpr(m, L, "rR");
  assert.equal(parseLink(m, L).err, undefined);
});

test("gestes impossibles refusés", () => {
  const m = scenario(5);
  assert.ok(addLink(m, { from: "R", to: "C" }).err, "doublon");
  assert.ok(addLink(m, { from: "R", toLink: loopOf(m, "R").id }).err, "R est déjà au bout de sa boucle");
});

test("supprimer la boucle de R retire ses paramètres", () => {
  const m = scenario(5);
  removeLink(m, loopOf(m, "R").id);
  assert.ok(!m.params["p:r"] && !m.params["p:R_max"]);
  check(m, REF.s3, "après suppression");
});

test("supprimer R retire toutes ses flèches", () => {
  const m = scenario(5);
  removeNode(m, "R");
  assert.deepEqual(m.links.map((L) => [L.from, L.to]), [["C", "C"]]);
  assert.deepEqual(Object.keys(m.params).sort(), ["C.base", "p:g"]);
  simulate(m);
});

test("brique libre : flèches proposées avec un paramètre calibré", () => {
  const m = scenario(3);
  const P = addNode(m, null, 0, 0, { nom: "Pollution", tex: "P", kind: "stock" });
  assert.equal(P.id, "P");
  const cp = addLink(m, { from: "C", to: "P" }).link;
  assert.equal(cp.expr, "a_CP C");
  assert.deepEqual([m.params["p:a_CP"].value, m.params["p:a_CP"].label], [5, "Effet (consommation → pollution)"]);
  const pp = addLink(m, { from: "P", to: "P" }).link;
  assert.equal(pp.expr, "g_P P");
  assert.equal(m.params["p:g_P"].label, "Taux de régénération (pollution)", "un taux sur un stock");
  setExpr(m, pp, "-delta P");
  assert.equal(m.params["p:delta"].label, "Taux de dépréciation (pollution)");
  assert.deepEqual(equations(m, "P"), ["\\frac{dP}{dt} = -\\delta\\,P + a_{CP}\\,C"]);
  assert.ok(Math.max(...simulate(m).series.P) > 150, "C alimente P");
  const visibles = linkVocabulary(m, cp).filter((v) => !v.cache && !v.discret).map((v) => v.nom);
  assert.deepEqual(visibles, ["C", "C_0", "a_CP"], "la source et les paramètres du terme ; pas delta ni g");
});

test("brique libre avec indice : pas de double indice", () => {
  const m = initialModel();
  const K = addNode(m, null, 0, 0, { nom: "Capital", tex: "K_1", kind: "stock" });
  assert.equal(m.params[K.params.init].tex, "{K_1}_0");
  addLink(m, { from: K.id, to: "C", expr: "K_1" });
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = K_1"]);
});
