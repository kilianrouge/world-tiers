// Calibrage automatique d'un paramètre : valeur, plage du curseur et légende,
// d'après la PLACE qu'il occupe dans le terme, jamais d'après sa lettre
// (k, b ou R_max se lisent pareil s'ils sont au même endroit).
//
// Rôles reconnus, dans l'équation d'une grandeur X (ou la formule d'une variable calculée) :
//   taux      p × (… X …)            taux de croissance, de régénération, de dépréciation ; p × A : effet de A
//   plafond   X/p, (p − X)           capacité, niveau de saturation de X
//   part      X/(p Y)                plafond de X exprimé en part de Y (part du stock utilisable)
//   demi      X/(X + p)              seuil de demi-saturation
//   exposant  X^p                    élasticité
//   duree     X/p, seul facteur      délai, temps caractéristique
//   apport    p seul                 apport ou prélèvement constant
//   seuil     (1 − p/X)              niveau de X en dessous duquel le terme s'inverse
//   dose      p × S, S/p…, S^p       ce qui accompagne un stock dans la formule d'une autre brique (e S, e S/m, K^alpha) :
//                                    lu dans la bibliothèque (part, minimum, exposant)
//   reste     (1 − p) × X            la part gardée une fois p retiré
//   frein     − p X², − X²/p …       un terme négatif plus que proportionnel à X, dans l'équation de X : p règle
//                                    le niveau où X se stabilise (là où le mettrait la forme canonique)
// Sinon : la valeur qui donne au terme, au départ, une ampleur de 5 % par an de sa cible.
//
// fixe : la valeur vient de la bibliothèque (le modèle visé) ; Albert peut préciser la légende et la plage, pas la valeur.
// Chaque calibrage dit s'il est sûr (sur : true) : une forme reconnue, dont la légende et la valeur ont un sens.
// Sinon (effet d'une autre brique dans un terme composé, forme inconnue), l'app peut demander à Albert (albert.js).

/** « Ressource » → « ressource », mais « PIB » reste « PIB ». */
export const minuscule = (s) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** Arrondi « rond » vers le haut : 1, 2, 2,5, 5 × 10^k. */
const rond = (x) => {
  if (!(x > 0) || !isFinite(x)) return 1;
  const e = 10 ** Math.floor(Math.log10(x)), f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};
const deuxChiffres = (x) => Number(x.toPrecision(2));

// Plafond par défaut, en multiple de la valeur de référence de la grandeur plafonnée :
// une ressource plafonne à son niveau intact ; une variable sature loin au-dessus de son départ.
const PLAFOND = { stock: 1, var: 30 };
// Plafond relatif X/(p Y) : au départ, Y permet 50 fois la valeur de X.
const MARGE_PART = 50;

// ----- lecture de l'arbre du terme -----
const nu = (e) => (e && e.t === "par" ? nu(e.a) : e);
const estP = (e, pid) => nu(e)?.t === "sym" && nu(e).ref?.pid === pid;
function contient(e, pid) {
  e = nu(e);
  if (!e) return false;
  if (e.t === "sym") return e.ref?.pid === pid;
  return contient(e.a, pid) || contient(e.b, pid) || (e.args ?? []).some((a) => contient(a, pid));
}
/** Les grandeurs (briques) nommées dans e. */
function etats(e, out = []) {
  e = nu(e);
  if (!e) return out;
  if (e.t === "sym" && e.ref?.id && !e.ref.pid && !out.includes(e.ref.id)) out.push(e.ref.id);
  for (const x of [e.a, e.b, ...(e.args ?? [])]) if (x) etats(x, out);
  return out;
}
/** Les termes additifs, avec leur signe. */
function termes(e, s = 1, out = []) {
  e = nu(e);
  if (e.t === "add") { termes(e.a, s, out); termes(e.b, s, out); }
  else if (e.t === "sub") { termes(e.a, s, out); termes(e.b, -s, out); }
  else if (e.t === "neg") termes(e.a, -s, out);
  else out.push({ e, s });
  return out;
}
/** Le signe d'un produit : « -k R » se lit (-k) × R. */
function signe(e) {
  e = nu(e);
  if (e.t === "neg") return -signe(e.a);
  if (e.t === "mul" || e.t === "div") return signe(e.a) * signe(e.b);
  return 1;
}
/** Les facteurs d'un produit, ceux du dénominateur marqués den. */
function facteurs(e, den = false, out = []) {
  e = nu(e);
  if (e.t === "mul") { facteurs(e.a, den, out); facteurs(e.b, den, out); }
  else if (e.t === "div") { facteurs(e.a, den, out); facteurs(e.b, !den, out); }
  else if (e.t === "neg") facteurs(e.a, den, out);
  else out.push({ e, den });
  return out;
}

/** Les produits (au plus profond) dont pid est un facteur direct : [{ F, ici }]. */
function produitsDe(e, pid, out = []) {
  e = nu(e);
  if (!e || !contient(e, pid)) return out;
  if (e.t === "mul" || e.t === "div") {
    const F = facteurs(e), ici = F.find((f) => estP(f.e, pid));
    if (ici) out.push({ F, ici });
    for (const f of F) if (f !== ici) produitsDe(f.e, pid, out);
    return out;
  }
  for (const x of [e.a, e.b, ...(e.args ?? [])]) if (x) produitsDe(x, pid, out);
  return out;
}
/** Les puissances dont l'exposant est exactement pid : la grandeur élevée. */
function elevees(e, pid, out = []) {
  e = nu(e);
  if (!e) return out;
  if (e.t === "pow" && estP(e.b, pid)) out.push(...etats(e.a));
  for (const x of [e.a, e.b, ...(e.args ?? [])]) if (x) elevees(x, pid, out);
  return out;
}
/** Ce que pid règle à côté d'un stock dans la formule d'une autre brique : { quoi, X } (voir la bibliothèque), ou null. */
function dose(e, pid, B, noeuds) {
  for (const X of elevees(e, pid)) if (X !== B.id && noeuds[X]?.exposant) return { quoi: "exposant", X };
  for (const { F, ici } of produitsDe(e, pid)) {
    const X = F.filter((f) => !f.den && nu(f.e).t === "sym").map((f) => nu(f.e).ref?.id).find((x) => x && x !== B.id && (noeuds[x]?.part || noeuds[x]?.minimum));
    if (!X) continue;
    if (!ici.den && noeuds[X].part) return { quoi: "part", X };
    if (ici.den && F.length === 2 && noeuds[X].delai) return { quoi: "delai", X };
    if (ici.den && noeuds[X].minimum) return { quoi: "minimum", X };
  }
  return null;
}
/** (a + b P) X dans l'équation de X : pid est l'un des morceaux de son taux. Renvoie les grandeurs qui l'accompagnent, ou null. */
function morceauDeTaux(e, pid, id) {
  for (const { e: T, s } of termes(e)) {
    if (s < 0 || !contient(T, pid)) continue;
    const F = facteurs(T);
    if (!F.some((f) => !f.den && nu(f.e).t === "sym" && nu(f.e).ref?.id === id)) continue;
    const somme = F.find((f) => !f.den && nu(f.e).t === "add" && contient(f.e, pid));
    if (!somme) continue;
    const t = termes(somme.e).find((x) => contient(x.e, pid)), G = facteurs(t.e);
    if (t.s > 0 && G.some((f) => !f.den && estP(f.e, pid)) && G.every((f) => !f.den)) return etats(t.e);
  }
  return null;
}
/** (1 − p) × X : pid est-il la part retirée ? */
function retire(e, pid) {
  e = nu(e);
  if (!e || !contient(e, pid)) return false;
  if (e.t === "sub" && nu(e.a).t === "num" && nu(e.a).v === 1 && estP(e.b, pid)) return true;
  return e.t === "mul" && (retire(e.a, pid) || retire(e.b, pid));
}

/** Le rôle de pid dans le terme e, ou null. */
// formule : e est la formule d'une variable calculée (P = C/(k R) y est un rapport fermé).
export function role(e, pid, formule = false) {
  // 1. facteur direct d'un terme additif
  for (const { e: T, s: s0 } of termes(e)) {
    if (!contient(T, pid)) continue;
    const s = s0 * signe(T);
    const F = facteurs(T);
    const ici = F.find((f) => estP(f.e, pid));
    if (!ici) continue;
    const autres = F.filter((f) => f !== ici);
    const X = etats(T);
    if (!ici.den && !X.length && autres.every((f) => nu(f.e).t === "num")) return { r: "apport", s };
    // direct : les grandeurs qui sont elles-mêmes des facteurs du terme (C dans r C (1 - C/K))
    const direct = autres.filter((f) => !f.den && nu(f.e).t === "sym" && nu(f.e).ref?.id && !nu(f.e).ref.pid).map((f) => nu(f.e).ref.id);
    // seul : le terme est exactement p × une grandeur (r C, -e C) ; puissance : une grandeur y est élevée à une puissance
    const seul = autres.length === 1 && direct.length === 1;
    const puissance = autres.filter((f) => nu(f.e).t === "pow").flatMap((f) => etats(f.e));
    if (!ici.den && X.length) return { r: "taux", s, X, direct, seul, puissance };
    // X/p : un délai dans une équation (M/T), un seuil dans la formule d'une variable calculée (M/M_s dans la pression)
    if (ici.den && X.length && F.filter((f) => f.den).length === 1 && !formule) return { r: "duree" };
  }
  // 2. plus profond : fraction, différence, puissance
  return profond(e, pid, formule);
}
// ferme : l'expression est la formule d'une variable calculée, ou un opérande d'une différence (1 - C/K), éventuellement
// multiplié : un vrai plafond. Ailleurs (exp(-R/s), -C/(e A) dans dR/dt), le même rapport n'est qu'une échelle.
function profond(e, pid, ferme = true) {
  e = nu(e);
  if (!e || !contient(e, pid)) return null;
  if (e.t === "div" && contient(e.b, pid)) {
    const X = etats(e.a), den = nu(e.b);
    if (X.length) {
      const T = termes(den);
      // X/(X + p) : la grandeur qui sature est celle qu'on ajoute à p au dénominateur
      const Xden = T.map((t) => etats(t.e)).find((x) => x.length);
      if (T.length > 1 && T.some((t) => estP(t.e, pid)) && Xden) return { r: "demi", X: Xden[0] };
      if (facteurs(den).some((f) => estP(f.e, pid) && !f.den)) {
        const Y = etats(den);
        if (!ferme) return { r: "echelle", X: X[0], Y };
        return Y.length ? { r: "part", X: X[0], Y } : { r: "plafond", X: X[0] };
      }
    }
  }
  // p/X : p se compare à X (exp(-c/R))
  const num = nu(e.a)?.t === "neg" ? e.a.a ?? nu(e.a).a : e.a;
  if (e.t === "div" && estP(num, pid) && etats(e.b).length === 1 && !contient(e.b, pid))
    return ferme ? { r: "seuil", X: etats(e.b)[0] } : { r: "echelle", X: etats(e.b)[0], Y: [] };
  if (e.t === "sub" || e.t === "add") {
    const [a, b] = [nu(e.a), nu(e.b)];
    if (estP(a, pid) && etats(b).length === 1) return { r: "plafond", X: etats(b)[0] };
    if (estP(b, pid) && etats(a).length === 1 && e.t === "sub") return { r: "plafond", X: etats(a)[0] };
  }
  if (e.t === "pow" && contient(e.b, pid)) return { r: "exposant", X: etats(e.a)[0] };
  // min(K/v, k A R) : ce que chaque facteur permet de produire. X/p : un rapport (v) ; p × grandeurs : une part (k)
  if (e.t === "fn" && (e.f === "min" || e.f === "max")) {
    for (const a of e.args) {
      if (!contient(a, pid)) continue;
      const F = facteurs(a), ici = F.find((f) => estP(f.e, pid)), X = etats(a);
      if (!ici || !X.length || F.length - 1 !== X.length) break;
      return ici.den ? { r: "rapport", X: X[0] } : { r: "part", X: null, Y: X };
    }
  }
  const sousFerme = e.t === "sub" || e.t === "add" ? true : e.t === "mul" || e.t === "neg" ? ferme : false;
  for (const x of [e.a, e.b, ...(e.args ?? [])]) {
    const r = x && profond(x, pid, sousFerme);
    if (r) return r;
  }
  return null;
}

// un taux sur un stock se lit comme une régénération, sur une variable comme une croissance
const labelTaux = (B, cible) => `${B.kind === "stock" ? "Taux de régénération" : "Taux de croissance"} (${cible})`;

/**
 * ctx : { e, pid, B, f, noeuds }
 *  e : l'équation analysée ; B : la brique dont c'est l'équation { id, nom, kind, x0, taux? } (taux : taux
 *  propre de la brique de bibliothèque, pour p × B dans sa propre équation) ; val(x)(p) : la valeur au départ
 *  de la sous-expression x si le paramètre vaut p ; noeuds : { id → { nom, kind, x0, ref } } (ref : valeur initiale de bibliothèque).
 * Renvoie { label, value, min, max, step, pct, role } ; role résume la place du paramètre.
 */
export function calibrate(ctx) {
  const { e, pid, B, val, noeuds } = ctx;
  const cible = minuscule(B.nom);
  const inter = B.inter ?? B.kind === "aux"; // une variable calculée (X = …), pas une équation dX/dt
  const R = e ? role(e, pid, inter) : null;
  const ref = (id) => Math.abs(noeuds[id]?.ref ?? noeuds[id]?.x0) || 1;
  const nomDe = (id) => minuscule(noeuds[id]?.nom ?? id);
  // un taux sur la grandeur elle-même (p C dans dC/dt) ; sinon, l'effet d'une autre brique (p R dans dC/dt)
  // propre : la grandeur est facteur du terme (r C), ou la seule grandeur qui y figure (g (R_max - R))
  const autresGrandeurs = R?.r === "taux" ? [...R.direct, ...R.X].filter((x) => x !== B.id) : [];
  const propre = R?.r === "taux" && !inter && (R.direct.includes(B.id) || (R.X.includes(B.id) && !autresGrandeurs.length));
  const source = R?.r === "taux" && !propre ? [...R.direct, ...R.X].find((x) => x !== B.id) ?? null : null;
  const signature = R ? [R.r, R.s ?? "", propre ? "propre" : source ?? "", R.X && !Array.isArray(R.X) ? R.X : "",
    (R.Y ?? []).join("·"), B.id].join("|") : "ampleur";
  const fin = (o) => plage({ pct: false, sur: true, role: signature, ...o });

  // e S, e S/m, K^alpha dans la formule d'une variable : le stock dit ce que règle le paramètre
  const D = inter && e ? dose(e, pid, B, noeuds) : null;
  if (D) return plage({ pct: false, sur: true, ...noeuds[D.X][D.quoi], fixe: true, role: ["dose", D.quoi, D.X, B.id].join("|") });
  if (inter && e && retire(e, pid)) return plage({ sur: true, value: 0.25, min: 0, max: 1, step: 0.01, pct: true,
    label: `Part retirée (${cible})`, role: `reste||${B.id}` });

  const M = !inter && e && B.taux ? morceauDeTaux(e, pid, B.id) : null;
  if (M && !M.length) return fin({ min: 0, step: 0.001, pct: true, ...B.taux, fixe: true, label: B.taux.label ?? labelTaux(B, cible), role: `morceau||${B.id}` });
  if (M && B.induit) return fin({ ...B.induit, fixe: true, role: `morceau|induit|${B.id}` });

  const frein = !inter && e && val?.length !== undefined ? freinage(ctx, ref) : null;
  // la valeur a un sens (le niveau de stabilisation) ; la légende reste générale : Albert peut la préciser
  if (frein) return plage({ pct: false, sur: false, ...frein, label: `Frein à la croissance (${cible})`,
    role: `frein||${B.id}` });

  // le capital : s C dans dK/dt (épargne) ; une variable calculée : son coefficient (c_0 R_0/R)
  if (B.apport && R?.r === "taux" && !inter && !propre && R.s > 0 && source && noeuds[source]?.kind === "var")
    return fin({ ...B.apport, fixe: true });
  if (B.coef && inter && R?.r === "taux" && R.s > 0) return fin({ ...B.coef, fixe: true });
  if (propre) {
    // b C² : pas un taux, une forme à interpréter
    const sur = !R.puissance.includes(B.id);
    // g C R : le taux porte sur un terme où une autre grandeur multiplie ; au départ, le terme vaut le taux propre (3 % de C)
    const facteursAutres = R.direct.filter((x) => x !== B.id);
    if (R.s > 0 && facteursAutres.length && B.induit) return fin({ ...B.induit, fixe: true, role: `${signature}|induit` });
    if (R.s > 0 && facteursAutres.length && val) {
      const T = termes(e).find((x) => contient(x.e, pid))?.e, t1 = T ? Math.abs(val(T)(1)) : NaN;
      if (isFinite(t1) && t1 > 0) {
        const value = deuxChiffres(((B.taux?.value ?? 0.03) * (Math.abs(B.x0) || 1)) / t1);
        return fin({ value, min: 0, max: rond(4 * value), step: rond(value / 100), pct: value < 1 && value * 4 <= 1, sur,
          label: B.taux?.label ?? labelTaux(B, cible) });
      }
    }
    if (R.s > 0 && B.taux) return fin({ min: 0, step: 0.001, pct: true, ...B.taux, fixe: sur, label: B.taux.label ?? labelTaux(B, cible), sur });
    // − b M C dans dC/dt : l'effet d'une autre grandeur, qui annule la croissance quand elle atteint son niveau de référence
    const autres = R.X.filter((x) => x !== B.id);
    if (R.s < 0 && autres.length) {
      const value = deuxChiffres((B.taux?.value ?? 0.03) / autres.reduce((a, x) => a * ref(x), 1));
      return fin({ value, min: 0, max: rond(4 * value), step: rond(value / 100), sur,
        label: `Effet de ${autres.map(nomDe).join(" × ")} sur ${cible}` });
    }
    if (R.s < 0 && B.perte) return fin({ min: 0, step: 0.001, pct: true, ...B.perte, fixe: sur, sur });
    // une perte propre (− d C) : un tiers du taux propre de la brique, pour qu'elle ne fige pas sa croissance
    const value = R.s < 0 && B.taux ? deuxChiffres(B.taux.value / 3) : 0.03;
    return fin({ value, min: 0, max: 0.1, step: 0.001, pct: true, sur,
      label: R.s > 0 ? labelTaux(B, cible) : `Taux de dépréciation (${cible})` });
  }
  // p × S dans l'équation d'un stock, S une variable (un flux) : une unité de S prélève ou apporte p unités
  if (R?.r === "taux" && !inter && R.seul && B.kind === "stock" && source && noeuds[source]?.kind === "var") {
    return fin({ value: 1, min: 0, max: 2, step: 0.01,
      label: `${R.s < 0 ? "Prélèvement" : "Apport"} par unité de ${nomDe(source)} (${cible})` });
  }
  // X/v, X une brique qui a un rapport propre (le coefficient de capital K/v) : dans toute autre équation que la sienne
  if ((R?.r === "plafond" || R?.r === "echelle" || R?.r === "rapport") && R.X !== B.id && noeuds[R.X]?.rapport)
    return fin({ ...noeuds[R.X].rapport, fixe: true });
  if (R?.r === "rapport") {
    const value = deuxChiffres(ref(R.X) / (Math.abs(B.x0) || 1));
    return fin({ value, min: 0, max: rond(4 * value), step: rond(value / 100), label: `Rapport ${nomDe(R.X)} / ${cible}` });
  }
  if (R?.r === "plafond") {
    const X = noeuds[R.X], value = deuxChiffres((PLAFOND[X?.kind] ?? 1) * ref(R.X));
    const max = rond(5 * value), min = deuxChiffres(value / 5);
    return fin({ value, min, max, step: rond((max - min) / 200),
      // le plafond d'un stock dans sa propre équation est sa capacité ; dans celle d'une autre brique, un seuil (M_s)
      label: X?.kind !== "stock" ? `Niveau de saturation (${nomDe(R.X)})`
        : R.X === B.id ? `Capacité du milieu (${nomDe(R.X)})` : `Seuil de ${nomDe(R.X)} (${cible})` });
  }
  if (R?.r === "part") {
    // une variable calculée (le prix p dans k A R p^σ) vaut 1 au départ : elle ne change pas la part
    const value = deuxChiffres((MARGE_PART * ref(R.X ?? B.id)) / R.Y.filter((y) => noeuds[y]?.kind === "stock" || noeuds[y]?.x0 != null).reduce((a, y) => a * ref(y), 1));
    const stock = R.Y.find((y) => noeuds[y]?.kind === "stock");
    const label = stock ? `Part du stock extractible chaque année (${nomDe(stock)})`
      : `Plafond de ${nomDe(R.X ?? B.id)} (en part de ${R.Y.map(nomDe).join(" × ")})`;
    const max = rond(4 * value);
    return fin({ value, min: 0, max, step: rond(max / 400), pct: !!stock && value < 1, label });
  }
  if (R?.r === "demi") {
    const value = deuxChiffres(ref(R.X)), max = rond(5 * value);
    return fin({ value, min: 0, max, step: rond(max / 400), label: `Seuil de demi-saturation (${nomDe(R.X)})` });
  }
  if (R?.r === "exposant") {
    return fin({ value: 1, min: 0, max: 3, step: 0.05,
      label: R.X ? `Élasticité (${nomDe(R.X)} → ${cible})` : `Exposant (${cible})` });
  }
  if (R?.r === "echelle") {
    const value = deuxChiffres(ref(R.X) / R.Y.reduce((a, y) => a * ref(y), 1));
    return fin({ value, min: 0, max: rond(4 * value), sur: false, label: `Échelle de ${nomDe(R.X)} (${cible})` });
  }
  if (R?.r === "duree") return fin({ value: 10, min: 1, max: 50, step: 1, label: `Délai, en années (${cible})` });
  if (R?.r === "seuil") {
    // (1 − p/X) : le terme change de signe quand X passe sous p ; par défaut, à la moitié de sa valeur de référence
    const value = deuxChiffres(0.5 * ref(R.X)), max = rond(2 * ref(R.X));
    return fin({ value, min: 0, max, step: rond(max / 400), label: `Seuil de ${nomDe(R.X)} (${cible})` });
  }

  // ampleur : |terme(p)| ≈ 5 % par an de la valeur initiale de la grandeur ; ≈ 1 pour une variable calculée.
  // Seul le terme qui contient p compte : dans a + r C, a se règle sans r.
  const cibleAmpleur = inter ? 1 : 0.05 * (Math.abs(B.x0) || 1);
  const terme = e ? termes(e).find((t) => contient(t.e, pid))?.e ?? e : null;
  const f = terme && val ? val(terme) : () => NaN;
  let value = 1;
  const f1 = f(1), f2 = f(2);
  if (isFinite(f1) && isFinite(f2) && Math.abs(f2 - f1) > 1e-12 * (1 + Math.abs(f1))) {
    let ecart = Infinity;
    for (let k = -50; k <= 50; k++) {
      const p = 10 ** (k / 10), y = Math.abs(f(p));
      if (!isFinite(y) || y === 0) continue;
      const er = Math.abs(Math.log(y / cibleAmpleur));
      if (er < ecart - 1e-9) { ecart = er; value = p; }
    }
    value = deuxChiffres(value);
  }
  const max = rond(4 * value);
  const label = R?.r === "apport" ? (inter ? `Constante (${cible})` : `${R.s > 0 ? "Apport" : "Prélèvement"} constant (${cible})`)
    : source ? (inter ? `Coefficient de ${nomDe(source)} (${cible})` : `Effet de ${nomDe(source)} sur ${cible}`)
    : `Paramètre (${cible})`;
  return fin({ label, value, min: 0, max, step: rond(max / 400), sur: R?.r === "apport" });
}

/**
 * Frein : p est dans un terme négatif de l'équation de X, plus que proportionnel à X (b C², R²/K, C²/(k R)),
 * et l'équation a aussi un terme positif. p fixe alors le niveau où X se stabilise ; on le choisit pour que ce
 * soit celui de la forme canonique : un stock à son niveau intact, une variable à 50 fois son départ si le frein
 * dépend d'une autre grandeur (comme k R : part du stock), 30 fois sinon. Les autres grandeurs à leur valeur de départ.
 * val(x, sous)(p) évalue x avec les grandeurs de sous fixées. Renvoie { value, min, max, step } ou null.
 */
function freinage({ e, pid, B, val }, ref) {
  const T = termes(e).find((t) => contient(t.e, pid));
  if (!T || T.s * signe(T.e) > 0 || !etats(T.e).includes(B.id)) return null;
  const x0 = ref(B.id), autres = etats(T.e).filter((x) => x !== B.id).length > 0;
  const cible = B.kind === "stock" ? PLAFOND.stock * x0 : (autres ? MARGE_PART : PLAFOND.var) * x0;
  // plus que proportionnel : doubler X fait plus que doubler le terme (p fixé à 1)
  const t = (x) => Math.abs(val(T.e, { [B.id]: x })(1));
  const a = t(cible), b = t(2 * cible);
  if (!(isFinite(a) && isFinite(b) && a > 0 && b / a > 2.2)) return null;
  // l'équation entière à X = cible, selon p : on cherche p où elle s'annule (changement de signe)
  const f = (p) => val(e, { [B.id]: cible })(p);
  let avant = null;
  for (let k = -120; k <= 120; k++) {
    const p = 10 ** (k / 10), y = f(p);
    if (!isFinite(y)) { avant = null; continue; }
    if (avant && Math.sign(y) !== Math.sign(avant.y) && y !== 0) {
      let lo = Math.log10(avant.p), hi = Math.log10(p);
      for (let i = 0; i < 40; i++) {
        const mi = (lo + hi) / 2, ym = f(10 ** mi);
        if (Math.sign(ym) === Math.sign(avant.y)) lo = mi; else hi = mi;
      }
      const value = deuxChiffres(10 ** ((lo + hi) / 2)), max = rond(4 * value);
      return { value, min: 0, max, step: rond(max / 400) };
    }
    avant = { p, y };
  }
  return null;
}

/** Une plage toujours cohérente : min ≤ valeur ≤ max, un pas d'environ 1/400 de la plage. */
export function plage(c) {
  let { value, min, max } = c;
  if (!isFinite(value)) value = 1;
  // un taux ou une part s'affiche en % et ne dépasse pas 100 % ; au-delà, ce n'en est pas un
  if (c.pct && Math.abs(value) >= 1) c = { ...c, pct: false };
  if (c.pct && isFinite(max) && max > 1) max = 1;
  if (!isFinite(min) || min > value) min = value >= 0 ? 0 : -rond(4 * -value);
  if (!isFinite(max) || max <= value) max = rond(Math.max(4 * Math.abs(value), min + 1e-9));
  if (max <= min) max = min + 1;
  const n = (max - min) / c.step; // entre 20 et 2000 crans, sinon un pas neuf
  const step = n >= 20 && n <= 2000 ? c.step : rond((max - min) / 400);
  return { ...c, value, min, max, step };
}
