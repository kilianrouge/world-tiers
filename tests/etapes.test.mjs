import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate } from "../js/model.js";
import { evaluer, regimeVu, preparer, MISSIONS, ETAPE_Y } from "../js/objectifs.js";
import { modeleEtape } from "../js/etapes.js";

test("chaque étape : le point de départ ne la franchit pas, la solution oui", () => {
  MISSIONS.forEach((M, k) => {
    if (M.regimes) return;
    const depart = modeleEtape(k), sol = modeleEtape(k, true);
    assert.ok(!evaluer(depart, simulate(depart), k), `départ de ${M.id}`);
    assert.ok(evaluer(sol, simulate(sol), k), `solution de ${M.id}`);
  });
});

test("le réglage de g laissé par l'élève ne bloque aucune étape", () => {
  for (const g of [0.005, 0.3]) for (let k = 9; k < 17; k++) for (const fini of [false, true]) {
    const m = modeleEtape(k, fini);
    m.params["p:g"].value = g;
    assert.equal(evaluer(m, simulate(m), k), fini, `${MISSIONS[k].id}, g = ${g}`);
  }
});

test("la solution d'une étape est le départ de la suivante (C devient Y en entrant dans l'étape 12)", () => {
  for (let k = 0; k < MISSIONS.length - 1; k++) {
    const fini = modeleEtape(k, true);
    assert.equal(preparer(fini, k + 1), k + 1 === ETAPE_Y);
    assert.deepEqual(fini, modeleEtape(k + 1));
  }
});

test("étapes à régimes : chaque avenir se retrouve aux curseurs, et il faut les trouver tous", () => {
  const regler = (k, reglages) => {
    const m = modeleEtape(k);
    for (const [p, v] of Object.entries(reglages)) {
      const P = m.params[`p:${p}`];
      assert.ok(P.min <= v && v <= P.max, `${p} = ${v} est dans la plage du curseur`);
      P.value = v;
    }
    return regimeVu(m, simulate(m), k);
  };
  const k = MISSIONS.findIndex((M) => M.id === "regimes"), b = MISSIONS.length - 1;
  assert.deepEqual([regler(k, { g: 0.3 }), regler(k, { g: 0.02 }), regler(k, { g: 0 })], ["stabilisation", "recul", "effondrement"]);
  assert.deepEqual([regler(b, { g: 0 }), regler(b, { g: 0.02 }), regler(b, { m: 0 })], ["effondrement", "plateau", "croissance"]);
  const m = modeleEtape(k), res = simulate(m);
  assert.ok(!evaluer(m, res, k, ["recul", "effondrement"]));
  assert.ok(evaluer(m, res, k, ["recul", "effondrement", "stabilisation"]));
});

// Valeurs du modèle de référence, calculé à part en Python : app_simulation/modele_cible/modele_cible.py
test("le modèle complet redonne les plateaux du modèle de référence", () => {
  const fin = (k, reglages) => {
    const m = modeleEtape(k, true);
    for (const [p, v] of Object.entries(reglages)) m.params[`p:${p}`].value = v;
    return simulate(m).series[m.nodes.some((n) => n.id === "Y") ? "Y" : "C"];
  };
  const pic = Math.max(...fin(5, {}));
  assert.ok(Math.abs(pic - 29.05) < 0.1, `pic de Hubbert ${pic}`);
  const pres = (y, v, tol) => assert.ok(Math.abs(y.at(-1) / v - 1) < tol, `${y.at(-1)} au lieu de ${v}`);
  pres(fin(8, { g: 0.02 }), 14.29, 0.03);
  pres(fin(8, { g: 0.3 }), 42.9, 0.01);
  pres(fin(16, { g: 0.02 }), 47.62, 0.03);
  pres(fin(16, { g: 0.3, m: 0.6 }), 71.43, 0.02);
  pres(fin(15, { g: 0 }), 14100, 0.02);
});
