// Calibrage automatique d'un paramètre nouveau : valeur, plage du curseur et légende,
// d'après son nom et la flèche où il apparaît.
//  1. un nom connu (g, r, delta, eta…) : valeurs de la bibliothèque, légende selon la flèche ;
//  2. un indice après le nom d'une brique (R_max, C_min) : un multiple de sa valeur initiale ;
//  3. sinon : la valeur qui donne au terme, au départ, une ampleur de 5 % par an de sa cible.

import { PARAMS, SUFFIXES } from "./library.js";

/** « Ressource » → « ressource », mais « PIB » reste « PIB ». */
export const minuscule = (s) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** Arrondi « rond » vers le haut : 1, 2, 2,5, 5 × 10^k. */
const rond = (x) => {
  if (!(x > 0) || !isFinite(x)) return 1;
  const e = 10 ** Math.floor(Math.log10(x)), f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};
const deuxChiffres = (x) => Number(x.toPrecision(2));

/**
 * ctx : { nom, A, B, boucle, f, briques }
 *  A, B : { nom, kind, x0 } source et cible de la flèche ; f(p) : le terme au départ si le paramètre vaut p ;
 *  briques : { nomTapé → { nom, kind, x0, ref } } toutes les briques ; ref : valeur initiale de bibliothèque.
 * Renvoie { label, value, min, max, step, pct }.
 */
export function calibrate(ctx) {
  const { nom, A, B, boucle, f, briques } = ctx;
  const lab = { cible: minuscule(B.nom), source: minuscule(A.nom), boucle, stock: B.kind === "stock" };
  const [base, suf] = nom.split(/_(.*)/);

  // 1. nom connu ; « g_P » : le g de la brique P
  const connu = PARAMS[nom] ?? (suf && briques[suf] && PARAMS[base]);
  if (connu) {
    const ctxLab = PARAMS[nom] ? lab : { ...lab, cible: minuscule(briques[suf].nom), stock: briques[suf].kind === "stock" };
    const { label, ...v } = connu;
    return { ...v, pct: !!v.pct, label: label(ctxLab) };
  }

  // 2. R_max, C_min… : relatif à la valeur initiale de la brique
  const X = suf && briques[base], S = suf && SUFFIXES[suf];
  if (X && S) {
    const x0 = Math.abs(X.ref ?? X.x0) || 1, value = deuxChiffres(S.k(X) * x0);
    const max = rond(5 * value), min = deuxChiffres(value / 5);
    return { label: S.label(minuscule(X.nom), X), value, min, max, step: rond((max - min) / 200), pct: false };
  }

  // 3. ampleur : |terme(p)| ≈ 5 % par an de la valeur initiale de la cible
  const cibleAmpleur = 0.05 * (Math.abs(B.x0) || 1);
  let value = 1;
  const f1 = f(1), f2 = f(2);
  if (isFinite(f1) && isFinite(f2) && Math.abs(f2 - f1) > 1e-12 * (1 + Math.abs(f1))) {
    let ecart = Infinity;
    for (let k = -50; k <= 50; k++) {
      const p = 10 ** (k / 10), y = Math.abs(f(p));
      if (!isFinite(y) || y === 0) continue;
      const e = Math.abs(Math.log(y / cibleAmpleur));
      if (e < ecart - 1e-9) { ecart = e; value = p; }
    }
    value = deuxChiffres(value);
  }
  const max = rond(4 * value);
  const label = boucle ? `Paramètre de la boucle (${lab.cible})` : `Effet (${lab.source} → ${lab.cible})`;
  return { label, value, min: 0, max, step: rond(max / 400), pct: false };
}
