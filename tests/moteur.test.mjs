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
  (m) => { addNode(m, "Rmax"); addLink(m, { from: "Rmax", toLink: loopOf(m, "R").id }); },
  (m) => { addNode(m, "Cmax"); addLink(m, { from: "Cmax", toLink: loopOf(m, "C").id }); },
];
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
for (const k of [1, 2, 3, 4, 5, 6]) test(`configuration ${k} identique au prototype`, () => check(scenario(k), REF[`s${k}`], `config ${k}`));
test("capacité de charge avec g = 0 : plateau", () => {
  const m = scenario(5);
  m.params[loopOf(m, "C").params.taux].value = 0;
  check(m, REF.s5g0, "g = 0");
});

test("l'ordre de construction ne change rien", () => {
  const m = initialModel();
  addNode(m, "R"); addNode(m, "Rmax");
  addLink(m, { from: "R", to: "R" });
  addLink(m, { from: "Rmax", toLink: loopOf(m, "R").id });
  addLink(m, { from: "C", to: "C" });
  addLink(m, { from: "C", to: "R" });
  addLink(m, { from: "R", to: "C" });
  check(m, REF.s5, "ordre inversé");
});

test("équations : sans boucle, C_0 ; boucle seule, dC/dt = gC", () => {
  assert.deepEqual(equations(scenario(0), "C"), ["C = C_0"]);
  assert.deepEqual(equations(scenario(2), "C"), ["C = C_0\\,\\frac{R}{R_0}"]);
  const m = initialModel();
  addLink(m, { from: "C", to: "C" });
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C"]);
});

test("équations", () => {
  const m = scenario(6);
  assert.deepEqual(equations(m, "C"), [
    "C = \\frac{C_0\\,e^{g\\,t}}{1+\\frac{C_0}{C_{max}}\\left(e^{g\\,t}-1\\right)}\\,\\frac{R}{R_0}",
  ]);
  assert.deepEqual(equations(scenario(3), "C"), ["C = C_0\\,e^{g\\,t}\\,\\frac{R}{R_0}"]);
  assert.deepEqual(equations(m, "R"), ["\\frac{dR}{dt} = r\\,R\\,\\left(1-\\frac{R}{R_{max}}\\right) - C"]);
});

test("gestes impossibles refusés", () => {
  const m = scenario(5);
  assert.ok(addLink(m, { from: "C", to: "Rmax" }).err);
  assert.ok(addLink(m, { from: "R", to: "C" }).err, "doublon");
});

test("supprimer la boucle de R retire aussi sa modulation", () => {
  const m = scenario(5);
  removeLink(m, loopOf(m, "R").id);
  assert.equal(m.links.filter((L) => L.toLink).length, 0);
  check(m, REF.s3, "après suppression");
});

test("supprimer R retire toutes ses flèches", () => {
  const m = scenario(5);
  removeNode(m, "R");
  assert.deepEqual(m.links.map((L) => [L.from, L.to]), [["C", "C"]]);
  assert.ok(!Object.keys(m.params).some((k) => k.startsWith("R.")));
  simulate(m);
});

test("un paramètre ne se pose que sur une boucle", () => {
  const m = scenario(4);
  addNode(m, "Cmax");
  const rc = m.links.find((L) => L.from === "R" && L.to === "C");
  assert.ok(addLink(m, { from: "Cmax", toLink: rc.id }).err, "pas sur une flèche R → C");
  assert.ok(!addLink(m, { from: "Cmax", toLink: loopOf(m, "C").id }).err, "sur la boucle de C");
});

test("C_max sur la boucle de C : plateau de C non nul", () => {
  const m = scenario(6);
  const C = simulate(m).series.C;
  assert.ok(C.at(-1) > 2 && Math.abs(C.at(-1) - C.at(-41)) < 0.05, `C(200) = ${C.at(-1)}`);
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
  assert.deepEqual(equations(m, "P"), ["\\frac{dP}{dt} = C + r_{P}\\,P"]);
  const P2 = addNode(m, null, 0, 0, { nom: "Autre", tex: "P", kind: "param" });
  assert.equal(P2.id, "P2");
});

test("brique libre avec indice : pas de double indice", () => {
  const m = initialModel();
  const K = addNode(m, null, 0, 0, { nom: "Capital", tex: "K_1", kind: "stock" });
  assert.equal(m.params[K.params.init].tex, "{K_1}_0");
  addLink(m, { from: K.id, to: "C" });
  assert.deepEqual(equations(m, "C"), ["C = C_0\\,\\frac{K_1}{{K_1}_0}"]);
});
