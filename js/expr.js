// Expressions saisies au clavier sur une flèche : « r R (1 - R/R_max) », « -C », « C/R dR/dt ».
// Les noms possibles sont les briques reliées à la flèche ; la multiplication peut être implicite.

const GREC = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", eta: "η", theta: "θ", kappa: "κ",
  lambda: "λ", mu: "μ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Delta: "Δ", Gamma: "Γ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Omega: "Ω" };

/** Le nom à taper pour un symbole LaTeX : R_{max} → R_max, \alpha → alpha, \mathit{Pop} → Pop. */
export function plainName(tex) {
  return tex.replace(/\\(mathit|mathrm|text)\{([^}]*)\}/g, "$2").replace(/\\([a-zA-Z]+)\s*/g, "$1").replace(/[{}\s]/g, "");
}

/**
 * Le vocabulaire d'une flèche. syms : [{ id, tex }] ; ders : ids dont on peut écrire la dérivée.
 * Renvoie la liste des entrées { nom, alias[], tex, ref } (ref = { id } ou { der: id }).
 */
export function vocabulary(syms, ders = []) {
  const out = [];
  for (const s of syms) {
    const nom = plainName(s.tex);
    const alias = new Set([nom, nom.replace(/_/g, "")]);
    const g = s.tex.match(/^\\([a-zA-Z]+)/);
    if (g && GREC[g[1]]) alias.add(nom.replace(g[1], GREC[g[1]]));
    out.push({ nom, alias: [...alias], tex: s.tex, ref: { id: s.id } });
  }
  for (const id of ders) {
    const s = syms.find((x) => x.id === id);
    if (!s) continue;
    const nom = `d${plainName(s.tex)}/dt`;
    out.push({ nom, alias: [nom, nom.replace(/_/g, "")], tex: `\\frac{d${s.tex}}{dt}`, ref: { der: id } });
  }
  return out;
}

// Fonctions usuelles : ln et log sont le logarithme naturel.
const FONCTIONS = {
  exp: { tex: (a) => `\\exp\\left(${a}\\right)`, f: Math.exp },
  ln: { tex: (a) => `\\ln\\left(${a}\\right)`, f: Math.log },
  log: { tex: (a) => `\\ln\\left(${a}\\right)`, f: Math.log },
  sqrt: { tex: (a) => `\\sqrt{${a}}`, f: Math.sqrt },
  racine: { tex: (a) => `\\sqrt{${a}}`, f: Math.sqrt },
  abs: { tex: (a) => `\\left|${a}\\right|`, f: Math.abs },
};
export const NOMS_FONCTIONS = Object.keys(FONCTIONS);

function tokenize(src, voc) {
  const names = voc.flatMap((v) => v.alias.map((a) => ({ a, v }))).sort((x, y) => y.a.length - x.a.length);
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = src.slice(i).match(/^(?:\d+(?:[.,]\d+)?|\.\d+)/);
    if (num) { toks.push({ t: "num", v: parseFloat(num[0].replace(",", ".")) }); i += num[0].length; continue; }
    if (c === "?" || c === "□") { toks.push({ t: "hole" }); i++; continue; }
    if (src.startsWith("**", i)) { toks.push({ t: "op", v: "^" }); i += 2; continue; }
    if ("+-−–*×·⋅./÷:^()[]{}".includes(c)) {
      const v = { "−": "-", "–": "-", "×": "*", "·": "*", "⋅": "*", ".": "*", "÷": "/", ":": "/",
        "[": "(", "{": "(", "]": ")", "}": ")" }[c] ?? c;
      toks.push({ t: "op", v });
      i++; continue;
    }
    const hit = names.find((n) => src.startsWith(n.a, i));
    const fn = NOMS_FONCTIONS.filter((f) => src.startsWith(f, i)).sort((a, b) => b.length - a.length)[0];
    if (fn && (!hit || fn.length > hit.a.length)) { toks.push({ t: "fn", v: fn }); i += fn.length; continue; }
    if (hit) { toks.push({ t: "sym", v: hit.v }); i += hit.a.length; continue; }
    const word = src.slice(i).match(/^[\p{L}_][\p{L}\d_]*/u)?.[0] ?? c;
    throw new Error(`« ${word} » n'est pas relié à cette flèche.`);
  }
  return toks;
}

/** Analyse une expression ; lève une erreur en français si elle est incorrecte. */
export function parse(src, voc, { holes = false } = {}) {
  const toks = tokenize(src, voc);
  if (!toks.length) return null;
  let i = 0, nHoles = 0;
  const peek = () => toks[i];
  const isOp = (v) => peek()?.t === "op" && peek().v === v;
  const fail = () => { throw new Error(i >= toks.length ? "Expression incomplète." : "Expression mal formée."); };
  const atom = () => {
    const k = toks[i];
    if (!k) fail();
    if (k.t === "num") { i++; return { t: "num", v: k.v }; }
    if (k.t === "hole") { i++; return { t: "hole", k: nHoles++ }; }
    if (k.t === "sym") { i++; return { t: "sym", ref: k.v.ref, tex: k.v.tex }; }
    if (k.t === "fn") {
      i++;
      if (!isOp("(")) throw new Error(`Après ${k.v}, ouvrez une parenthèse : ${k.v}(…).`);
      i++;
      const a = sum();
      if (!isOp(")")) throw new Error("Parenthèse non fermée.");
      i++;
      return { t: "fn", f: k.v, a };
    }
    if (k.v === "(") {
      i++;
      const e = sum();
      if (!isOp(")")) throw new Error("Parenthèse non fermée.");
      i++;
      return { t: "par", a: e };
    }
    return fail();
  };
  const power = () => {
    const a = atom();
    if (isOp("^")) { i++; return { t: "pow", a, b: unary() }; }
    return a;
  };
  const unary = () => {
    if (isOp("-")) { i++; return { t: "neg", a: unary() }; }
    if (isOp("+")) { i++; return unary(); }
    return power();
  };
  const startsAtom = () => peek() && (peek().t !== "op" || peek().v === "(");
  const product = () => {
    let a = unary();
    for (;;) {
      if (isOp("*")) { i++; a = { t: "mul", a, b: unary() }; }
      else if (isOp("/")) { i++; a = { t: "div", a, b: unary() }; }
      else if (startsAtom()) a = { t: "mul", a, b: power(), imp: true }; // multiplication implicite
      else return a;
    }
  };
  const sum = () => {
    let a = product();
    while (isOp("+") || isOp("-")) {
      const op = toks[i++].v;
      a = { t: op === "+" ? "add" : "sub", a, b: product() };
    }
    return a;
  };
  const e = sum();
  if (i < toks.length) throw new Error(isOp(")") ? "Parenthèse fermante en trop." : "Expression mal formée.");
  if (nHoles && !holes) throw new Error("Complétez les cases vides.");
  return e;
}

/** LaTeX d'aperçu, cases vides comprises (cliquables : \htmlData{case=k}), ou null si illisible. */
export function previewTex(src, voc) {
  try { const e = parse(src, voc, { holes: true }); return e ? toTex(e) : ""; } catch { return null; }
}

/** Remplace la k-ième case vide par un nom. */
export function fillHole(src, k, nom) {
  let n = -1;
  return src.replace(/[?□]/g, (c) => (++n === k ? nom : c));
}

/** Les symboles (et dérivées) utilisés par une expression analysée. */
export function refs(e, out = []) {
  if (!e) return out;
  if (e.t === "sym") out.push(e.ref);
  if (e.a) refs(e.a, out);
  if (e.b) refs(e.b, out);
  return out;
}

const fmt = (v) => String(v).replace(".", "{,}");
const strip = (e) => (e.t === "par" ? e.a : e);

/** LaTeX d'une expression analysée. */
export function toTex(e) {
  switch (e.t) {
    case "num": return fmt(e.v);
    case "hole": return `\\htmlData{case=${e.k}}{\\boxed{\\phantom{R}}}`;
    case "sym": return e.tex;
    case "fn": return FONCTIONS[e.f].tex(toTex(e.a));
    case "par": return `\\left(${toTex(e.a)}\\right)`;
    case "neg": return `-${toTex(e.a)}`;
    case "add": return `${toTex(e.a)} + ${toTex(e.b)}`;
    case "sub": return `${toTex(e.a)} - ${toTex(e.b)}`;
    case "div":
      // « r R (…) ?/(? + ?) » se lit r R (…) · ?/(? + ?) : la fraction ne prend que le dernier facteur
      if (e.a.t === "mul" && e.a.imp) return `${toTex(e.a.a)}\\,\\frac{${toTex(strip(e.a.b))}}{${toTex(strip(e.b))}}`;
      return `\\frac{${toTex(strip(e.a))}}{${toTex(strip(e.b))}}`;
    case "pow": return `{${toTex(e.a)}}^{${toTex(strip(e.b))}}`;
    case "mul": {
      const b = toTex(e.b);
      return e.b.t === "num" || e.b.t === "neg" ? `${toTex(e.a)} \\times ${b}` : `${toTex(e.a)}\\,${b}`;
    }
  }
  return "";
}

/** Fonction de calcul : get(ref) donne la valeur d'un symbole ou d'une dérivée. */
export function toFn(e) {
  switch (e.t) {
    case "num": { const v = e.v; return () => v; }
    case "sym": { const r = e.ref; return (get) => get(r); }
    case "par": return toFn(e.a);
    case "fn": { const a = toFn(e.a), f = FONCTIONS[e.f].f; return (g) => f(a(g)); }
    case "neg": { const a = toFn(e.a); return (g) => -a(g); }
    case "add": { const a = toFn(e.a), b = toFn(e.b); return (g) => a(g) + b(g); }
    case "sub": { const a = toFn(e.a), b = toFn(e.b); return (g) => a(g) - b(g); }
    case "mul": { const a = toFn(e.a), b = toFn(e.b); return (g) => a(g) * b(g); }
    case "div": { const a = toFn(e.a), b = toFn(e.b); return (g) => a(g) / b(g); }
    case "pow": { const a = toFn(e.a), b = toFn(e.b); return (g) => Math.pow(a(g), b(g)); }
  }
  return () => 0;
}

/** Le terme est-il négatif en tête (« -C ») ? Sert au signe dessiné sur la flèche. */
export const leadingMinus = (e) => !!e && (e.t === "neg" || (["mul", "div", "add", "sub"].includes(e.t) && leadingMinus(e.a)));
