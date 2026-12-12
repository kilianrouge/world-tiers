// Le moteur JavaScript doit redonner les courbes du prototype Python (scipy RK45).
// Valeurs de référence : app_simulation/prototype/sequence.py, C et R à t = 50, 100, 200.
import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, equations, addNode, addLink, getNode, loopOf, initialModel,
  removeNode, removeLink, setExpr, parseLink, linkVocabulary } from "../js/model.js";
import { previewTex, fillHole } from "../js/expr.js";

const REF = {"s1": {"C": [1.0, 1.0, 1.0], "R": [200.0, 200.0, 200.0]}, "s2": {"C": [0.7799005044634323, 0.608485086702957, 0.37101109578259217], "R": [155.98010089268647, 121.6970173405914, 74.20221915651844]}, "s3": {"C": [2.5183815216486733, 0.925508456301064, 0.03494554050872883], "R": [112.38537384170677, 9.215670497516536, 0.01732426680387437]}, "s4": {"C": [30.589876769567027, 124.15428758282464, 0.08714123599918915], "R": [1365.1048132840108, 1236.2555946830928, 0.043200305480359684]}, "s5": {"C": [3.35566265291886, 4.042456637734491, 0.08620257143035115], "R": [149.7499081696452, 40.252412705181655, 0.04273496199916351]}, "s5g0": {"C": [0.9100654977792079, 0.901542732356681, 0.9005630836370411], "R": [182.01309955584156, 180.3085464713362, 180.1126167274082]}, "s6": {"C": [2.1644100230249963, 2.7691817543550123, 2.615351686511945], "R": [163.8476232388471, 132.8263808341892, 105.65131706858766]}};

// Les configurations testées par le prototype (même ordre de construction).
// Le taux d'une boucle est une brique reliée à la boucle ; le terme s'écrit au clavier.
const term = (m, from, to) => m.links.find((L) => !L.toLink && L.from === from && L.to === to);
const BUILD = [
  () => {},
  // C = C_0 R/R_0 du prototype, écrit comme équation différentielle (tapé, jamais proposé)
  (m) => { addNode(m, "R"); addLink(m, { from: "R", to: "C", expr: "C/R dR/dt" }); },
  (m) => addLink(m, { from: "C", to: "R", expr: "-C" }),
  (m) => { addNode(m, "g"); addLink(m, { from: "C", to: "C" }); addLink(m, { from: "g", toLink: loopOf(m, "C").id }); },
  (m) => { addNode(m, "r"); addLink(m, { from: "R", to: "R" }); addLink(m, { from: "r", toLink: loopOf(m, "R").id }); },
  (m) => { addNode(m, "Rmax"); addLink(m, { from: "Rmax", toLink: loopOf(m, "R").id });
    setExpr(m, loopOf(m, "R"), "r R (1 - R/R_max)"); },
  (m) => { addNode(m, "Cmax"); addLink(m, { from: "Cmax", toLink: loopOf(m, "C").id });
    setExpr(m, loopOf(m, "C"), "gC(1-C/Cmax)"); },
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
for (const k of [1, 2, 3, 4, 5]) test(`configuration ${k} identique au prototype`, () => check(scenario(k), REF[`s${k}`], `config ${k}`));
test("capacité de charge avec g = 0 : plateau", () => {
  const m = scenario(5);
  m.params["g.valeur"].value = 0;
  check(m, REF.s5g0, "g = 0");
});

test("l'ordre de construction ne change rien", () => {
  const m = initialModel();
  addNode(m, "R"); addNode(m, "Rmax"); addNode(m, "r"); addNode(m, "g");
  addLink(m, { from: "R", to: "R" });
  addLink(m, { from: "Rmax", toLink: loopOf(m, "R").id });
  addLink(m, { from: "r", toLink: loopOf(m, "R").id });
  setExpr(m, loopOf(m, "R"), "r*R*(1-R/R_max)");
  addLink(m, { from: "C", to: "C" });
  addLink(m, { from: "g", toLink: loopOf(m, "C").id });
  addLink(m, { from: "C", to: "R", expr: "-C" });
  addLink(m, { from: "R", to: "C", expr: "C/R dR/dt" });
  check(m, REF.s5, "ordre inversé");
});

test("équations : toujours une équation différentielle", () => {
  assert.deepEqual(equations(scenario(0), "C"), ["\\frac{dC}{dt} = 0"]);
  assert.deepEqual(equations(scenario(1), "C"), ["\\frac{dC}{dt} = \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  assert.deepEqual(equations(scenario(3), "C"), ["\\frac{dC}{dt} = g\\,C + \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  const m = scenario(6);
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C\\,\\left(1 - \\frac{C}{C_{max}}\\right) + \\frac{C}{R}\\,\\frac{dR}{dt}"]);
  assert.deepEqual(equations(m, "R"), ["\\frac{dR}{dt} = r\\,R\\,\\left(1 - \\frac{R}{R_{max}}\\right) - C"]);
  assert.deepEqual(equations(m, "g"), ["g = 3\\,\\%"]);
});

test("saisie : erreurs en français, symboles non reliés refusés", () => {
  const m = scenario(4);
  const L = loopOf(m, "R");
  setExpr(m, L, "r R (1 - R/R_max");
  assert.match(parseLink(m, L).err, /R_max|relié/);
  setExpr(m, L, "r R (1 - R");
  assert.equal(parseLink(m, L).err, "Parenthèse non fermée.");
  setExpr(m, L, "r R +");
  assert.equal(parseLink(m, L).err, "Expression incomplète.");
  assert.ok(simulate(m).bad.includes(L.id), "terme incorrect signalé");
  setExpr(m, L, "rR");
  assert.equal(parseLink(m, L).err, undefined);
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
  assert.ok(addLink(m, { from: "R", toLink: loopOf(m, "R").id }).err, "R est déjà au bout de sa boucle");
});

test("supprimer la boucle de R retire aussi ce qui y est relié", () => {
  const m = scenario(5);
  removeLink(m, loopOf(m, "R").id);
  assert.ok(!m.links.some((L) => L.from === "r" || L.from === "Rmax"));
  check(m, REF.s3, "après suppression");
});

test("supprimer R retire toutes ses flèches", () => {
  const m = scenario(5);
  removeNode(m, "R");
  assert.deepEqual(m.links.map((L) => [L.from, L.to ?? "flèche"]), [["C", "C"], ["g", "flèche"]]);
  assert.ok(!Object.keys(m.params).some((k) => k.startsWith("R.")));
  simulate(m);
});

test("frein écrit dans le terme de C : plateau C = C_max", () => {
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
  setExpr(m, L, "C");
  const rp = addNode(m, null, 0, 0, { nom: "Taux", tex: "r_P", kind: "param" });
  assert.ok(!addLink(m, { from: "P", to: "P" }).err, "boucle sur une brique libre");
  addLink(m, { from: rp.id, toLink: loopOf(m, "P").id });
  m.params[`${rp.id}.valeur`].value = 0.03;
  const res = simulate(m);
  assert.ok(res.series.P.at(-1) > 100);
  assert.deepEqual(equations(m, "P"), ["\\frac{dP}{dt} = r_P\\,P + C"]);
  const P2 = addNode(m, null, 0, 0, { nom: "Autre", tex: "P", kind: "param" });
  assert.equal(P2.id, "P2");
});

test("brique libre avec indice : pas de double indice", () => {
  const m = initialModel();
  const K = addNode(m, null, 0, 0, { nom: "Capital", tex: "K_1", kind: "stock" });
  assert.equal(m.params[K.params.init].tex, "{K_1}_0");
  addLink(m, { from: K.id, to: "C" });
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = K_1"]);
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

test("flèche R → C : terme proposé R ; dérivées jamais proposées", () => {
  const m = initialModel();
  addNode(m, "R");
  const { link } = addLink(m, { from: "R", to: "C" });
  assert.equal(link.expr, "R");
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = R"]);
  const cr = addLink(m, { from: "C", to: "R" }).link;
  assert.equal(cr.expr, "C");
  const visibles = (L) => linkVocabulary(m, L).filter((v) => !v.cache).map((v) => v.nom);
  assert.deepEqual(visibles(link), ["R", "R_0"], "ni la cible C ni dR/dt");
  assert.deepEqual(visibles(cr), ["C", "C_0"]);
  // boucle : terme R, puis « r R » quand on relie r
  addNode(m, "r");
  const { link: b } = addLink(m, { from: "R", to: "R" });
  assert.equal(b.expr, "R");
  assert.deepEqual(visibles(b), ["R", "R_0"]);
  addLink(m, { from: "r", toLink: b.id });
  assert.equal(b.expr, "r R");
  assert.deepEqual(visibles(b), ["R", "R_0", "r"]);
});

test("valeurs initiales : R_0 se tape et se propose", () => {
  const m = initialModel();
  addNode(m, "R");
  const { link } = addLink(m, { from: "R", to: "C" });
  const visibles = linkVocabulary(m, link).filter((v) => !v.cache).map((v) => v.nom);
  assert.deepEqual(visibles, ["R", "R_0"], "C et C_0 (la cible) ne sont pas proposés");
  setExpr(m, link, "g0 R/R_0");
  assert.match(parseLink(m, link).err, /g0|relié/);
  addNode(m, "g");
  addLink(m, { from: "g", toLink: link.id });
  setExpr(m, link, "g C_0 R/R0");
  assert.equal(parseLink(m, link).err, undefined);
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C_0\\,\\frac{R}{R_0}"]);
  const C = simulate(m).series.C;
  assert.ok(Math.abs(C[2] - (1 + 0.03 * 1)) < 1e-3, `C(1) = ${C[2]}`); // R reste à R_0 : +g C_0 par an
});

test("modèle simple écrit en termes : g C et -C^2/R (C suit R), proche du prototype", () => {
  const m = initialModel(); addNode(m, "R"); addNode(m, "g");
  setExpr(m, addLink(m, { from: "C", to: "R" }).link, "-C");
  addLink(m, { from: "C", to: "C" }); addLink(m, { from: "g", toLink: loopOf(m, "C").id });
  setExpr(m, addLink(m, { from: "R", to: "C" }).link, "-C^2/R");
  assert.deepEqual(equations(m, "C"), ["\\frac{dC}{dt} = g\\,C - \\frac{{C}^{2}}{R}"]);
  const C = simulate(m).series.C;
  assert.ok(Math.abs(C[100] - REF.s3.C[0]) < 0.02 && Math.abs(C[200] - REF.s3.C[1]) < 0.03);
});
