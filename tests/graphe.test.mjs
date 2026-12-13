import { test } from "node:test";
import assert from "node:assert/strict";
import { echelle } from "../js/chart.js";

const expo = (r) => Array.from({ length: 401 }, (_, i) => Math.exp(r * i * 0.5));

test("une exponentielle plus petite reste lisible devant l'ancienne", () => {
  const avant = expo(0.03), apres = expo(0.01); // 403 contre 7,4 en 200 ans
  const e = echelle(apres, avant);
  assert.ok(e.hi <= 2 * Math.max(...apres) + 1e-9, "l'échelle suit la nouvelle courbe");
  assert.ok(e.coupe, "l'ancienne courbe est coupée");
});

test("un fantôme proche de la courbe actuelle reste entier", () => {
  const e = echelle(expo(0.01), expo(0.011));
  assert.ok(!e.coupe);
  assert.ok(e.hi >= Math.max(...expo(0.011)));
});

test("échelle log : une décade de marge au plus pour le fantôme", () => {
  const e = echelle(expo(0.01), expo(0.05), true);
  assert.ok(e.hi <= 10 * Math.max(...expo(0.01)) * 1.0001);
  assert.ok(e.coupe);
});

test("sans fantôme : de 0 au maximum", () => {
  assert.deepEqual(echelle([1, 3, 2], null), { lo: 0, hi: 3, coupe: false });
});
