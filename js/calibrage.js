// Calibrage automatique d'un paramètre : valeur, plage du curseur et légende,
// d'après la PLACE qu'il occupe dans le terme, jamais d'après sa lettre
// (k, b ou R_max se lisent pareil s'ils sont au même endroit).
//
// Rôles reconnus, dans l'équation d'une grandeur X (ou la formule d'une variable intermédiaire) :
//   taux      p × (… X …)            taux de croissance, de régénération, de dépréciation ; p × A : effet de A
//   plafond   X/p, (p − X)           capacité, niveau de saturation de X
//   part      X/(p Y)                plafond de X exprimé en part de Y (part du stock utilisable)
//   demi      X/(X + p)              seuil de demi-saturation
//   exposant  X^p                    élasticité
//   duree     X/p, seul facteur      délai, temps caractéristique
//   apport    p seul                 apport ou prélèvement constant
// Sinon : la valeur qui donne au terme, au départ, une ampleur de 5 % par an de sa cible.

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

/** Le rôle de pid dans le terme e, ou null. */
export function role(e, pid) {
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
    if (!ici.den && X.length) return { r: "taux", s, X, direct };
    if (ici.den && X.length && F.filter((f) => f.den).length === 1) return { r: "duree" };
  }
  // 2. plus profond : fraction, différence, puissance
  return profond(e, pid);
}
function profond(e, pid) {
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
        return Y.length ? { r: "part", X: X[0], Y } : { r: "plafond", X: X[0] };
      }
    }
  }
  if (e.t === "sub" || e.t === "add") {
    const [a, b] = [nu(e.a), nu(e.b)];
    if (estP(a, pid) && etats(b).length === 1) return { r: "plafond", X: etats(b)[0] };
    if (estP(b, pid) && etats(a).length === 1 && e.t === "sub") return { r: "plafond", X: etats(a)[0] };
  }
  if (e.t === "pow" && contient(e.b, pid)) return { r: "exposant", X: etats(e.a)[0] };
  for (const x of [e.a, e.b, ...(e.args ?? [])]) {
    const r = x && profond(x, pid);
    if (r) return r;
  }
  return null;
}

// un taux sur un stock se lit comme une régénération, sur une variable comme une croissance
const labelTaux = (B, cible) => `${B.kind === "stock" ? "Taux de régénération" : "Taux de croissance"} (${cible})`;

/**
 * ctx : { e, pid, B, f, noeuds }
 *  e : l'équation analysée ; B : la brique dont c'est l'équation { id, nom, kind, x0, taux? } (taux : taux
 *  propre de la brique de bibliothèque, pour p × B dans sa propre équation) ; f(p) : l'équation au départ
 *  si le paramètre vaut p ; noeuds : { id → { nom, kind, x0, ref } } (ref : valeur initiale de bibliothèque).
 * Renvoie { label, value, min, max, step, pct, role } ; role résume la place du paramètre.
 */
export function calibrate(ctx) {
  const { e, pid, B, f, noeuds } = ctx;
  const cible = minuscule(B.nom);
  const inter = B.kind === "aux";
  const R = e ? role(e, pid) : null;
  const ref = (id) => Math.abs(noeuds[id]?.ref ?? noeuds[id]?.x0) || 1;
  const nomDe = (id) => minuscule(noeuds[id]?.nom ?? id);
  // un taux sur la grandeur elle-même (p C dans dC/dt) ; sinon, l'effet d'une autre brique (p R dans dC/dt)
  // propre : la grandeur est facteur du terme (r C), ou la seule grandeur qui y figure (g (R_max - R))
  const autresGrandeurs = R?.r === "taux" ? [...R.direct, ...R.X].filter((x) => x !== B.id) : [];
  const propre = R?.r === "taux" && !inter && (R.direct.includes(B.id) || (R.X.includes(B.id) && !autresGrandeurs.length));
  const source = R?.r === "taux" && !propre ? [...R.direct, ...R.X].find((x) => x !== B.id) ?? null : null;
  const signature = R ? [R.r, R.s ?? "", propre ? "propre" : source ?? "", R.X && !Array.isArray(R.X) ? R.X : "",
    (R.Y ?? []).join("·"), B.id].join("|") : "ampleur";
  const fin = (o) => ({ pct: false, ...o, role: signature });

  if (propre) {
    if (R.s > 0 && B.taux) return fin({ min: 0, step: 0.001, pct: true, ...B.taux, label: B.taux.label ?? labelTaux(B, cible) });
    return fin({ value: 0.05, min: 0, max: 0.2, step: 0.001, pct: true,
      label: R.s > 0 ? labelTaux(B, cible) : `Taux de dépréciation (${cible})` });
  }
  if (R?.r === "plafond") {
    const X = noeuds[R.X], value = deuxChiffres((PLAFOND[X?.kind] ?? 1) * ref(R.X));
    const max = rond(5 * value), min = deuxChiffres(value / 5);
    return fin({ value, min, max, step: rond((max - min) / 200),
      label: X?.kind === "stock" ? `Capacité du milieu (${nomDe(R.X)})` : `Niveau de saturation (${nomDe(R.X)})` });
  }
  if (R?.r === "part") {
    const value = deuxChiffres((MARGE_PART * ref(R.X)) / R.Y.reduce((a, y) => a * ref(y), 1));
    const stock = R.Y.find((y) => noeuds[y]?.kind === "stock");
    const label = stock ? `Part du stock extractible chaque année (${nomDe(stock)})`
      : `Plafond de ${nomDe(R.X)} (en part de ${R.Y.map(nomDe).join(" × ")})`;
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
  if (R?.r === "duree") return fin({ value: 10, min: 1, max: 50, step: 1, label: `Délai, en années (${cible})` });

  // ampleur : |équation(p)| ≈ 5 % par an de la valeur initiale de la grandeur ; ≈ 1 pour une intermédiaire
  const cibleAmpleur = inter ? 1 : 0.05 * (Math.abs(B.x0) || 1);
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
    : source ? (inter ? `Coefficient de ${nomDe(source)} (${cible})` : `Effet (${nomDe(source)} → ${cible})`)
    : `Paramètre (${cible})`;
  return fin({ label, value, min: 0, max, step: rond(max / 400) });
}
