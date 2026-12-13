// Le tracé des flèches : quel que soit l'agencement, les flèches restent lisibles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addNode, addLink, initialModel, getNode } from "../js/model.js";
import { layout, inside, distToPolyline } from "../js/trace.js";

// Le modèle complet : C ⇄ R, A → C, A → R, et les boucles de C, R et A.
function charge() {
  const m = initialModel();
  addNode(m, "R");
  addNode(m, "A");
  for (const [a, b] of [["C", "R"], ["R", "C"], ["A", "C"], ["A", "R"]]) addLink(m, { from: a, to: b });
  for (const x of ["C", "R", "A"]) addLink(m, { from: x, to: x });
  return m;
}
const place = (m, id, x, y) => Object.assign(getNode(m, id), { x, y });

// Le plus long tronçon où un trait court sur un autre (à moins de 5 unités).
function pireRecouvrement(m, g) {
  let pire = { n: 0 };
  for (const L of m.links) for (const M of m.links) {
    if (L.id === M.id) continue;
    let run = 0;
    for (const p of g[L.id].pts) {
      const pres = distToPolyline(p, g[M.id].pts) < 5;
      run = pres ? run + 1 : 0;
      if (run > pire.n) pire = { n: run, L: L.id, M: M.id };
    }
  }
  return pire;
}
// Les points d'un trait qui passent dans une brique qui n'est pas à ses bouts.
function traversees(m, g) {
  const out = [];
  for (const L of m.links) for (const n of m.nodes) {
    if (n.id === L.from || n.id === L.to) continue;
    if (g[L.id].pts.some(([x, y]) => inside(n, x, y, 2))) out.push(`${L.id} traverse ${n.id}`);
  }
  return out;
}

const AGENCEMENTS = {
  "par défaut": () => {},
  "A entre R et C": (m) => place(m, "A", 0, 40),
  "A sous C": (m) => place(m, "A", 210, 260),
  "serré": (m) => { place(m, "R", -120, 40); place(m, "C", 120, 40); place(m, "A", 0, -90); },
  "en colonne": (m) => { place(m, "R", 0, 300); place(m, "C", 0, 0); place(m, "A", 0, -300); },
};

for (const [nom, agencer] of Object.entries(AGENCEMENTS)) {
  test(`flèches lisibles : ${nom}`, () => {
    const m = charge();
    agencer(m);
    const g = layout(m);
    assert.equal(Object.keys(g).length, m.links.length, "toutes les flèches ont un tracé");
    assert.deepEqual(traversees(m, g), []);
    const r = pireRecouvrement(m, g);
    assert.ok(r.n <= 3, `${r.L} court sur ${r.M} sur ${r.n} points`);
    // les signes ne se chevauchent pas et ne sont pas sur une brique
    const signes = m.links.map((L) => g[L.id].signe);
    for (let i = 0; i < signes.length; i++) {
      for (const n of m.nodes) assert.ok(!inside(n, ...signes[i], 4), "signe sur une brique");
      for (let j = i + 1; j < signes.length; j++) {
        assert.ok(Math.hypot(signes[i][0] - signes[j][0], signes[i][1] - signes[j][1]) > 12, "deux signes l'un sur l'autre");
      }
    }
  });
}

test("A → B et B → A ne se recouvrent pas", () => {
  const m = initialModel();
  addNode(m, "R");
  addLink(m, { from: "C", to: "R" });
  addLink(m, { from: "R", to: "C" });
  const g = layout(m);
  assert.ok(pireRecouvrement(m, g).n === 0);
});

test("une variable intermédiaire entre deux briques : contournée", () => {
  const m = charge();
  const P = addNode(m, null, 0, 0, { nom: "Pression", tex: "P", kind: "aux" });
  const C = getNode(m, "C"), R = getNode(m, "R");
  Object.assign(P, { x: (C.x + R.x) / 2, y: (C.y + R.y) / 2 });
  for (const x of ["C", "R"]) addLink(m, { from: x, to: "P" });
  addLink(m, { from: "P", to: "C" });
  const g = layout(m);
  assert.deepEqual(traversees(m, g), []);
});

test("assez rapide pour suivre une brique qu'on déplace", () => {
  const m = charge();
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) { place(m, "A", i * 10, -200 + i * 5); layout(m); }
  const ms = (performance.now() - t0) / 20;
  assert.ok(ms < 25, `${ms.toFixed(1)} ms par tracé`);
});
