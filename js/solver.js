// Intégrateur de Dormand-Prince 5(4) à pas adaptatif
// (le schéma de scipy.integrate.solve_ivp, méthode RK45).
// Les sorties sont données sur une grille régulière : on intègre de point en point.

const C2 = 1 / 5, C3 = 3 / 10, C4 = 4 / 5, C5 = 8 / 9;
const A21 = 1 / 5;
const A31 = 3 / 40, A32 = 9 / 40;
const A41 = 44 / 45, A42 = -56 / 15, A43 = 32 / 9;
const A51 = 19372 / 6561, A52 = -25360 / 2187, A53 = 64448 / 6561, A54 = -212 / 729;
const A61 = 9017 / 3168, A62 = -355 / 33, A63 = 46732 / 5247, A64 = 49 / 176, A65 = -5103 / 18656;
const B1 = 35 / 384, B3 = 500 / 1113, B4 = 125 / 192, B5 = -2187 / 6784, B6 = 11 / 84;
const E1 = 71 / 57600, E3 = -71 / 16695, E4 = 71 / 1920, E5 = -17253 / 339200,
  E6 = 22 / 525, E7 = -1 / 40;

/**
 * Intègre dy/dt = f(t, y) de 0 à tEnd.
 * @returns {{t: Float64Array, Y: Float64Array[]}} Y[i][j] = composante i au temps t[j]
 */
export function integrate(f, y0, { tEnd = 200, dtOut = 0.5, rtol = 1e-7, atol = 1e-9 } = {}) {
  const n = y0.length;
  const nOut = Math.round(tEnd / dtOut) + 1;
  const t = new Float64Array(nOut);
  const Y = Array.from({ length: n }, () => new Float64Array(nOut));
  let tc = 0;
  const y = Float64Array.from(y0);
  const save = (j) => { t[j] = tc; for (let i = 0; i < n; i++) Y[i][j] = y[i]; };
  save(0);
  if (n === 0) {
    for (let j = 1; j < nOut; j++) t[j] = j * dtOut;
    return { t, Y };
  }

  const tmp = new Float64Array(n), y5 = new Float64Array(n);
  let k1 = f(0, y);
  let h = dtOut / 4;
  let steps = 0;

  for (let j = 1; j < nOut; j++) {
    const target = j * dtOut;
    while (target - tc > 1e-12) {
      const hh = Math.min(h, target - tc);
      const clipped = hh < h;
      for (let i = 0; i < n; i++) tmp[i] = y[i] + hh * A21 * k1[i];
      const k2 = f(tc + C2 * hh, tmp);
      for (let i = 0; i < n; i++) tmp[i] = y[i] + hh * (A31 * k1[i] + A32 * k2[i]);
      const k3 = f(tc + C3 * hh, tmp);
      for (let i = 0; i < n; i++) tmp[i] = y[i] + hh * (A41 * k1[i] + A42 * k2[i] + A43 * k3[i]);
      const k4 = f(tc + C4 * hh, tmp);
      for (let i = 0; i < n; i++)
        tmp[i] = y[i] + hh * (A51 * k1[i] + A52 * k2[i] + A53 * k3[i] + A54 * k4[i]);
      const k5 = f(tc + C5 * hh, tmp);
      for (let i = 0; i < n; i++)
        tmp[i] = y[i] + hh * (A61 * k1[i] + A62 * k2[i] + A63 * k3[i] + A64 * k4[i] + A65 * k5[i]);
      const k6 = f(tc + hh, tmp);
      for (let i = 0; i < n; i++)
        y5[i] = y[i] + hh * (B1 * k1[i] + B3 * k3[i] + B4 * k4[i] + B5 * k5[i] + B6 * k6[i]);
      const k7 = f(tc + hh, y5);

      let err = 0;
      for (let i = 0; i < n; i++) {
        const e = hh * (E1 * k1[i] + E3 * k3[i] + E4 * k4[i] + E5 * k5[i] + E6 * k6[i] + E7 * k7[i]);
        const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(y5[i]));
        err += (e / sc) ** 2;
      }
      err = Math.sqrt(err / n);

      if (!Number.isFinite(err)) {
        h = hh / 4;
        if (h < 1e-10) throw new Error("La simulation diverge.");
        continue;
      }
      const fac = err === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * err ** -0.2));
      if (err <= 1) {
        tc += hh;
        y.set(y5);
        k1 = k7;
        h = clipped ? Math.max(h, hh * fac) : hh * fac;
      } else {
        h = hh * Math.max(0.2, fac);
        if (h < 1e-10) throw new Error("Pas de temps trop petit : le modèle est trop raide.");
      }
      if (++steps > 200000) throw new Error("Trop de pas de calcul.");
    }
    save(j);
  }
  return { t, Y };
}
