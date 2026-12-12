// Le moteur JavaScript doit redonner les courbes du prototype Python (scipy RK45).
// Valeurs de référence : app_simulation/prototype/sequence.py, C et R à t = 50, 100, 200.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, equations, addNode, addLink, getNode, loopOf, initialModel,
  removeNode, removeLink } from "../js/model.js";

const REF = {"s1": {"C": [1.0, 1.0, 1.0], "R": [200.0, 200.0, 200.0]}, "s2": {"C": [0.7799005044634323, 0.608485086702957, 0.37101109578259217], "R": [155.98010089268647, 121.6970173405914, 74.20221915651844]}, "s3": {"C": [2.5183815216486733, 0.925508456301064, 0.03494554050872883], "R": [112.38537384170677, 9.215670497516536, 0.01732426680387437]}, "s4": {"C": [30.589876769567027, 124.15428758282464, 0.08714123599918915], "R": [1365.1048132840108, 1236.2555946830928, 0.043200305480359684]}, "s5": {"C": [3.35566265291886, 4.042456637734491, 0.08620257143035115], "R": [149.7499081696452, 40.252412705181655, 0.04273496199916351]}, "s5g0": {"C": [0.9100654977792079, 0.901542732356681, 0.9005630836370411], "R": [182.01309955584156, 180.3085464713362, 180.1126167274082]}, "s6": {"C": [2.1644100230249963, 2.7691817543550123, 2.615351686511945], "R": [163.8476232388471, 132.8263808341892, 105.65131706858766]}};

// Les configurations testées par le prototype (même ordre de construction).
const BUILD = [
  () => {},
  (m) => { addNode(m, "R"); addLink(m, { from: "R", to: "C" }); },
  (m) => addLink(m, { from: "C", to: "R" }),
  (m) => addLink(m, { from: "C", to: "C" }),
  (m) => addLink(m, { from: "R", to: "R" }),
  (m) => brake(m, "R"),
  (m) => brake(m, "C"),
];
// Frein : L = 1 − X/X_max, relié à la grandeur, à son maximum, puis posé sur la boucle.
function brake(m, X) {
  addNode(m, `${X}max`); addNode(m, `L${X}`);
  addLink(m, { from: X, to: `L${X}` });
  addLink(m, { from: `${X}max`, to: `L${X}` });
  addLink(m, { from: `L${X}`, toLink: loopOf(m, X).id });
}
const scenario = (k) => { const m = initialModel(); for (let i = 1; i <= k; i++) BUILD[i](m); return m; };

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
  m.params[loopOf(m, "C").params.taux].value = 0;
  check(m, REF.s5g0, "g = 0");
});

test("l'ordre de construction ne change rien", () => {
  const m = initialModel();
  addNode(m, "R"); addNode(m, "Rmax"); addNode(m, "LR");
  addLink(m, { from: "Rmax", to: "LR" });
  addLink(m, { from: "R", to: "R" });
  addLink(m, { from: "LR", toLink: loopOf(m, "R").id });
  addLink(m, { from: "R", to: "LR" });
  addLink(m, { from: "C", to: "C" });
  addLink(m, { from: "C", to: "R" });
  addLink(m, { from: "R", to: "C" });
  check(m, REF.s5, "ordre inversé");
});

test("équations : toujours une équation différentielle", () => {
  assert.deepEqual(equations(scenario(0), "C"), ["\\frac{dC}{dt} = 0"]);
  assert.deepEqual(equations(scenario(1), "C"), ["\\frac{dC}{dt} = \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  assert.deepEqual(equations(scenario(3), "C"), ["\\frac{dC}{dt} = g\\,C + \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  const m = scenario(6);
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C\\,L_C + \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  assert.deepEqual(equations(m, "R"), ["\\frac{dR}{dt} = r\\,R\\,L_R - C"]);
  assert.deepEqual(equations(m, "LR"), ["L_R = 1 - \\frac{R}{R_{max}}"]);
  const m2 = scenario(4); addNode(m2, "LR");
  assert.deepEqual(equations(m2, "LR"), ["L_R = 1 - \\frac{\\square}{\\square}"]);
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

test("gestes impossibles refusés", () => {
  const m = scenario(5);
  assert.ok(addLink(m, { from: "C", to: "Rmax" }).err);
  assert.ok(addLink(m, { from: "R", to: "C" }).err, "doublon");
});

test("supprimer la boucle de R retire aussi son frein", () => {
  const m = scenario(5);
  removeLink(m, loopOf(m, "R").id);
  assert.equal(m.links.filter((L) => L.toLink).length, 0);
  check(m, REF.s3, "après suppression");
});

test("supprimer R retire toutes ses flèches", () => {
  const m = scenario(5);
  removeNode(m, "R");
  assert.deepEqual(m.links.map((L) => [L.from, L.to]), [["C", "C"], ["Rmax", "LR"]]);
  assert.ok(!Object.keys(m.params).some((k) => k.startsWith("R.")));
  simulate(m);
});

test("un maximum passe par un frein, un frein se pose sur une boucle", () => {
  const m = scenario(4);
  addNode(m, "Cmax"); addNode(m, "LC");
  const rc = m.links.find((L) => L.from === "R" && L.to === "C");
  assert.ok(addLink(m, { from: "Cmax", toLink: loopOf(m, "C").id }).err, "pas de paramètre sur une boucle");
  assert.ok(addLink(m, { from: "LC", toLink: rc.id }).err, "pas de frein sur R → C");
  assert.ok(addLink(m, { from: "LC", to: "C" }).err, "pas de frein vers une variable");
  assert.ok(addLink(m, { from: "Cmax", to: "C" }).err, "pas de paramètre vers une variable");
  assert.ok(!addLink(m, { from: "C", to: "LC" }).err);
  assert.ok(addLink(m, { from: "R", to: "LC" }).err, "un frein ne mesure qu'une grandeur");
  assert.ok(!addLink(m, { from: "LC", toLink: loopOf(m, "C").id }).err);
});

test("frein sur C : plateau C = C_max", () => {
  const m = scenario(6);
  const { series: { C, R } } = simulate(m);
  assert.ok(Math.abs(C.at(-1) - 2) < 0.06 && C.at(-1) - C.at(-101) < 0.06 && R.at(-1) > 100, `C(200) = ${C.at(-1)}, R(200) = ${R.at(-1)}`);
});

test("brique libre : un stock de pollution alimenté par C", () => {
  const m = scenario(3);
  const P = addNode(m, null, 0, 0, { nom: "Pollution", tex: "P", kind: "stock" });
  assert.equal(P.id, "P");
  assert.ok(!addLink(m, { from: "C", to: "P" }).err);
  const L = m.links.find((L) => L.to === "P");
  L.sign = 1;
  assert.ok(!addLink(m, { from: "P", to: "P" }).err, "boucle sur une brique libre");
  const res = simulate(m);
  assert.ok(res.series.P.at(-1) > 100);
  assert.deepEqual(equations(m, "P"), ["\\frac{dP}{dt} = r_{P}\\,P + C"]);
  const P2 = addNode(m, null, 0, 0, { nom: "Autre", tex: "P", kind: "param" });
  assert.equal(P2.id, "P2");
});

test("brique libre avec indice : pas de double indice", () => {
  const m = initialModel();
  const K = addNode(m, null, 0, 0, { nom: "Capital", tex: "K_1", kind: "stock" });
  assert.equal(m.params[K.params.init].tex, "{K_1}_0");
  addLink(m, { from: K.id, to: "C" });
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = \\frac{C}{K_1}\\,\\frac{dK_1}{dt}"]);
});
