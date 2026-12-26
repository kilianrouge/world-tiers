// Équations saisies au clavier pour une grandeur : « r C (1 - C/(k R)) », « -C », « g R (1 - R/R_max) ».
// Les noms connus sont la grandeur elle-même, les briques dont une flèche arrive sur elle et les
// paramètres déjà créés ; un nom nouveau (une lettre, un mot grec, avec un indice éventuel : k, R_max,
// gamma) devient un nouveau paramètre. La multiplication peut être implicite (« gC » = g × C).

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
    out.push({ nom, alias: [...alias], tex: s.tex, ref: s.pid ? { pid: s.pid } : { id: s.id } });
  }
  for (const id of ders) {
    const s = syms.find((x) => x.id === id);
    if (!s) continue;
    const nom = `d${plainName(s.tex)}/dt`;
    // dérivées : comprises si on les tape, mais jamais proposées
    out.push({ nom, alias: [nom, nom.replace(/_/g, "")], tex: `\\frac{d${s.tex}}{dt}`, ref: { der: id }, cache: true });
  }
  return out;
}

// Fonctions usuelles : ln et log sont le logarithme naturel ; min et max prennent plusieurs arguments.
const un = (cmd) => ({ n: 1, tex: ([a]) => `${cmd}\\left(${a}\\right)` });
const FONCTIONS = {
  exp: { ...un("\\exp"), f: Math.exp },
  ln: { ...un("\\ln"), f: Math.log },
  log: { ...un("\\ln"), f: Math.log },
  log10: { n: 1, tex: ([a]) => `\\log_{10}\\left(${a}\\right)`, f: Math.log10 },
  sqrt: { n: 1, tex: ([a]) => `\\sqrt{${a}}`, f: Math.sqrt },
  racine: { n: 1, tex: ([a]) => `\\sqrt{${a}}`, f: Math.sqrt },
  abs: { n: 1, tex: ([a]) => `\\left|${a}\\right|`, f: Math.abs },
  sin: { ...un("\\sin"), f: Math.sin },
  cos: { ...un("\\cos"), f: Math.cos },
  tan: { ...un("\\tan"), f: Math.tan },
  asin: { ...un("\\arcsin"), f: Math.asin },
  acos: { ...un("\\arccos"), f: Math.acos },
  atan: { ...un("\\arctan"), f: Math.atan },
  arcsin: { ...un("\\arcsin"), f: Math.asin },
  arccos: { ...un("\\arccos"), f: Math.acos },
  arctan: { ...un("\\arctan"), f: Math.atan },
  sinh: { ...un("\\sinh"), f: Math.sinh },
  cosh: { ...un("\\cosh"), f: Math.cosh },
  tanh: { ...un("\\tanh"), f: Math.tanh },
  floor: { n: 1, tex: ([a]) => `\\left\\lfloor ${a}\\right\\rfloor`, f: Math.floor },
  ceil: { n: 1, tex: ([a]) => `\\left\\lceil ${a}\\right\\rceil`, f: Math.ceil },
  min: { n: 0, tex: (as) => `\\min\\left(${as.join(",\\,")}\\right)`, f: Math.min },
  max: { n: 0, tex: (as) => `\\max\\left(${as.join(",\\,")}\\right)`, f: Math.max },
};
// Constantes : seulement si aucune brique ne porte ce nom.
const CONSTANTES = { pi: { tex: "\\pi", v: Math.PI }, "π": { tex: "\\pi", v: Math.PI } };
export const NOMS_FONCTIONS = Object.keys(FONCTIONS);

const NOMS_GRECS = Object.keys(GREC).filter((g) => g !== "pi").sort((a, b) => b.length - a.length);
const GREC_INV = Object.fromEntries(Object.entries(GREC).map(([k, v]) => [v, k]));
const indice = (sub) => (sub ? (sub.length > 1 ? `_{${sub}}` : `_${sub}`) : "");

/** Un nom nouveau à la position i : { nom, tex, len } ou null. « R_max », « k2 », « gamma », « η ». */
function nomNouveau(src, i) {
  let base = NOMS_GRECS.find((g) => src.startsWith(g, i)), len = base?.length, tex = base && `\\${base}`;
  if (!base && GREC_INV[src[i]] && GREC_INV[src[i]] !== "pi") { base = GREC_INV[src[i]]; len = 1; tex = `\\${base}`; }
  if (!base && /[A-Za-z]/.test(src[i])) { base = tex = src[i]; len = 1; }
  if (!base) return null;
  const m = src.slice(i + len).match(/^_(?:\{([\p{L}\d]+)\}|([\p{L}\d]+))|^(\d+)/u);
  const sub = m ? m[1] ?? m[2] ?? m[3] : "";
  return { nom: base + (sub ? `_${sub}` : ""), tex: tex + indice(sub), len: len + (m ? m[0].length : 0), grec: tex !== base };
}

// ---------- Saisie en LaTeX ----------
// \dfrac{C}{k R}, \left( … \right), \cdot, R_{max}, \eta, \sqrt{…}, \exp, {,} : traduits dans la saisie usuelle.

/** La saisie ressemble-t-elle à du LaTeX ? */
export const estLatex = (src) => /\\[A-Za-z,;!: ]|[{}]/.test(src ?? "");

// le groupe {…} qui commence en i (accolades imbriquées) : [contenu, position après]
function groupe(s, i) {
  while (s[i] === " ") i++;
  if (s[i] !== "{") return s[i] ? [s[i], i + 1] : ["", i]; // \frac12 : un seul caractère
  let n = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "{") n++;
    else if (s[j] === "}" && --n === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}

export function deLatex(src) {
  let s = src.replace(/\{,\}/g, ",");
  let n = 0;
  for (const c of s) { n += c === "{" ? 1 : c === "}" ? -1 : 0; if (n < 0) break; }
  if (n > 0) throw new Error("Accolade non fermée.");
  if (n < 0) throw new Error("Accolade fermante en trop.");
  // fractions, de l'intérieur vers l'extérieur ; \frac{dR}{dt} reste une dérivée
  const FRAC = /\\[dtc]?frac(?![A-Za-z])/;
  for (let m; (m = s.match(FRAC)); ) {
    const [a, i1] = groupe(s, m.index + m[0].length);
    const [b, i2] = groupe(s, i1);
    const num = a.replace(/\s+/g, ""), den = b.replace(/\s+/g, "");
    const der = /^d(?!t$)[\p{L}\\][\p{L}\d_{}\\]*$/u.test(num) && den === "dt";
    s = s.slice(0, m.index) + (der ? ` ${num}/dt ` : ` (${a})/(${b}) `) + s.slice(i2);
  }
  s = s
    .replace(/\\(left|right|bigg?|Bigg?)\s*([()[\]|.])/g, (_, __, c) => (c === "." ? "" : c === "[" ? "(" : c === "]" ? ")" : c))
    .replace(/\\(left|right)\\([{}])/g, (_, __, c) => (c === "{" ? "(" : ")"))
    .replace(/\\(cdot|times|ast)(?![A-Za-z])/g, " * ")
    .replace(/\\div(?![A-Za-z])/g, " / ")
    .replace(/\\(mathrm|mathit|text|textrm|operatorname|mathbf)\s*\{([^{}]*)\}/g, "$2")
    .replace(/\\([,;:! ]|quad|qquad)/g, " ")
    .replace(/_\s*\{([^{}]*)\}/g, (_, x) => "_" + x.replace(/[\s\\]/g, ""))
    .replace(/\\([A-Za-z]+)/g, " $1")
    .replace(/\{/g, "(").replace(/\}/g, ")");
  return s;
}

// tolerant : ne lève jamais d'erreur (pour colorer la saisie) ; les noms inconnus deviennent des jetons
// « inconnu » ou « horslien » (brique existante mais non reliée). pasRelie(nom) : le message d'erreur.
function tokenize(src, voc, { nouveaux = false, reserves = new Set(), tolerant = false,
  pasRelie = (w) => `« ${w} » n'est pas relié à cette équation.` } = {}) {
  if (estLatex(src)) src = deLatex(src);
  const names = voc.flatMap((v) => v.alias.map((a) => ({ a, v }))).sort((x, y) => y.a.length - x.a.length);
  const toks = [];
  // esp : le jeton suit un espace (C/kR colle k R au dénominateur, C/R dR/dt les sépare) ; deb : sa position
  let esp = false, i = 0;
  const ajouter = toks.push.bind(toks);
  toks.push = (t) => { t.esp = esp; t.deb = i; esp = false; return ajouter(t); };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; esp = true; continue; }
    const num = src.slice(i).match(/^(?:\d+(?:[.,]\d+)?|\.\d+)/);
    if (num) { toks.push({ t: "num", v: parseFloat(num[0].replace(",", ".")) }); i += num[0].length; continue; }
    if (c === "?" || c === "□") { toks.push({ t: "hole" }); i++; continue; }
    if (src.startsWith("**", i)) { toks.push({ t: "op", v: "^" }); i += 2; continue; }
    if (c === "," || c === ";") { toks.push({ t: "op", v: "," }); i++; continue; }
    if ("+-−–*×·⋅./÷:^()[]{}".includes(c)) {
      const v = { "−": "-", "–": "-", "×": "*", "·": "*", "⋅": "*", ".": "*", "÷": "/", ":": "/",
        "[": "(", "{": "(", "]": ")", "}": ")" }[c] ?? c;
      toks.push({ t: "op", v });
      i++; continue;
    }
    const hit = names.find((n) => src.startsWith(n.a, i));
    const nonRelie = (w) => new Error(pasRelie(w));
    const nouveau = (nv) => {
      if (reserves.has(nv.nom) || reserves.has(nv.nom.replace(/_/g, ""))) {
        if (!tolerant) throw nonRelie(nv.nom);
        toks.push({ t: "horslien", nom: nv.nom });
      } else toks.push({ t: "new", nom: nv.nom, tex: nv.tex });
      i += nv.len;
    };
    // « Rmax » sans brique R_max : R_max (et non R × max)
    const mm = nouveaux && src.slice(i).match(/^([A-Za-z])(max|min)(?![\p{L}\d_(])/u);
    if (mm && (!hit || hit.a.length < 4)) { nouveau({ nom: `${mm[1]}_${mm[2]}`, tex: `${mm[1]}_{${mm[2]}}`, len: 4 }); continue; }
    const fn = NOMS_FONCTIONS.filter((f) => src.startsWith(f, i)).sort((a, b) => b.length - a.length)[0];
    if (fn && (!hit || fn.length > hit.a.length)) { toks.push({ t: "fn", v: fn }); i += fn.length; continue; }
    const cst = !hit && Object.keys(CONSTANTES).find((k) => src.startsWith(k, i));
    if (cst) { toks.push({ t: "cst", v: cst }); i += cst.length; continue; }
    const nv = nouveaux ? nomNouveau(src, i) : null;
    // un nom connu, sauf s'il n'est que le début d'un nom nouveau plus long (R dans R_max, r dans rho)
    if (hit && !(nv && nv.len > hit.a.length && (nv.nom.includes("_") || nv.grec))) { toks.push({ t: "sym", v: hit.v }); i += hit.a.length; continue; }
    if (nv) { nouveau(nv); continue; }
    const word = src.slice(i).match(/^[\p{L}_][\p{L}\d_]*/u)?.[0] ?? c;
    if (!tolerant) throw nonRelie(word);
    toks.push({ t: reserves.has(word) ? "horslien" : "inconnu", nom: word });
    i += word.length;
  }
  return toks;
}

/**
 * La saisie découpée pour la colorer : [{ texte, classe }], classe : « grandeur », « param »,
 * « fonction », « horslien », « inconnu » ou « » (nombres, opérateurs, espaces).
 */
export function surligner(src, voc, { reserves } = {}) {
  if (estLatex(src)) return [{ texte: src, classe: "" }]; // LaTeX : affiché mis en forme une fois la saisie quittée
  const toks = tokenize(src, voc, { nouveaux: true, reserves, tolerant: true });
  const classe = (t) => t.t === "sym" ? (t.v.ref.pid ? "param" : "grandeur") : t.t === "new" ? "param"
    : t.t === "fn" || t.t === "cst" ? "fonction" : t.t === "horslien" || t.t === "inconnu" ? t.t : "";
  const out = [];
  let pos = 0;
  toks.forEach((t, k) => {
    if (t.deb > pos) out.push({ texte: src.slice(pos, t.deb), classe: "" });
    const fin = k + 1 < toks.length ? toks[k + 1].deb : src.length;
    const texte = src.slice(t.deb, fin), corps = texte.replace(/\s+$/, "");
    out.push({ texte: corps, classe: classe(t) });
    if (corps.length < texte.length) out.push({ texte: texte.slice(corps.length), classe: "" });
    pos = fin;
  });
  if (pos < src.length) out.push({ texte: src.slice(pos), classe: "" });
  return out;
}

/**
 * L'équation où une brique change de nom : brique (id), sa valeur initiale (pid) et sa dérivée prennent les noms
 * de « nouveau » ({ nom, nom0 }) ; tout le reste du texte est gardé tel quel. ancien : son nom tapé (cité sans flèche).
 */
export function renommer(src, voc, { id, pid, ancien, nouveau, reserves }) {
  if (!src) return src;
  if (estLatex(src)) src = deLatex(src).replace(/\s+/g, " ").trim();
  const toks = tokenize(src, voc, { nouveaux: true, reserves, tolerant: true });
  let out = "", pos = 0;
  toks.forEach((t, k) => {
    const ref = t.t === "sym" ? t.v.ref : null;
    const nom = ref?.id === id && !ref.pid ? nouveau.nom : ref?.pid && ref.pid === pid ? nouveau.nom0
      : ref?.der === id ? `d${nouveau.nom}/dt` : t.t === "horslien" && t.nom === ancien ? nouveau.nom : null;
    if (!nom) return;
    const texte = src.slice(t.deb, k + 1 < toks.length ? toks[k + 1].deb : src.length);
    out += src.slice(pos, t.deb) + nom;
    pos = t.deb + texte.replace(/\s+$/, "").length;
  });
  return out + src.slice(pos);
}

/** Analyse une expression ; lève une erreur en français si elle est incorrecte. */
export function parse(src, voc, { holes = false, nouveaux = false, reserves, pasRelie } = {}) {
  const toks = tokenize(src, voc, { nouveaux, reserves, pasRelie });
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
    if (k.t === "new") { i++; return { t: "sym", ref: { pid: `p:${k.nom}` }, tex: k.tex, nom: k.nom, nouveau: true }; }
    if (k.t === "cst") { i++; return { t: "cst", c: k.v }; }
    if (k.t === "fn") {
      i++;
      if (!isOp("(")) throw new Error(`Après ${k.v}, ouvrez une parenthèse : ${k.v}(…).`);
      i++;
      const args = [sum()];
      while (isOp(",")) { i++; args.push(sum()); }
      if (!isOp(")")) throw new Error("Parenthèse non fermée.");
      i++;
      const n = FONCTIONS[k.v].n;
      if (n && args.length !== n) throw new Error(`${k.v} prend un seul argument.`);
      if (!n && args.length < 2) throw new Error(`${k.v} compare au moins deux termes : ${k.v}(a, b).`);
      return { t: "fn", f: k.v, args };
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
  // Après « / », ce qui est collé reste au dénominateur, comme à la main : C/kR = C/(k R) ;
  // un espace sépare : C/R dR/dt = (C/R) dR/dt.
  const implicite = () => {
    let a = unary();
    while (startsAtom() && !peek().esp) a = { t: "mul", a, b: power(), imp: true };
    return a;
  };
  const product = () => {
    let a = unary();
    for (;;) {
      if (isOp("*")) { i++; a = { t: "mul", a, b: unary() }; }
      else if (isOp("/")) { i++; a = { t: "div", a, b: implicite() }; }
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
  if (i < toks.length) throw new Error(isOp(")") ? "Parenthèse fermante en trop."
    : isOp(",") ? "Virgule hors de min( ) ou max( ) : pour un nombre décimal, écrivez 0.5 ou 0,5." : "Expression mal formée.");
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

/** Les nœuds « symbole » d'une expression analysée (avec nom et tex pour les noms nouveaux). */
export function symboles(e, out = []) {
  if (!e) return out;
  if (e.t === "sym") out.push(e);
  if (e.a) symboles(e.a, out);
  if (e.b) symboles(e.b, out);
  if (e.args) e.args.forEach((a) => symboles(a, out));
  return out;
}

/** Les symboles (et dérivées) utilisés par une expression analysée. */
export function refs(e, out = []) {
  if (!e) return out;
  if (e.t === "sym") out.push(e.ref);
  if (e.a) refs(e.a, out);
  if (e.b) refs(e.b, out);
  if (e.args) e.args.forEach((a) => refs(a, out));
  return out;
}

const fmt = (v) => String(v).replace(".", "{,}");
const strip = (e) => (e.t === "par" ? e.a : e);

/** LaTeX d'une expression analysée. st(sym) : le LaTeX d'un symbole (pour colorer grandeurs et paramètres). */
export function toTex(e, st = null) {
  switch (e.t) {
    case "num": return fmt(e.v);
    case "hole": return `\\htmlData{case=${e.k}}{\\boxed{\\phantom{R}}}`;
    case "sym": return st ? st(e) : e.tex;
    case "fn": return FONCTIONS[e.f].tex(e.args.map((a) => toTex(a, st)));
    case "cst": return CONSTANTES[e.c].tex;
    case "par": return `\\left(${toTex(e.a, st)}\\right)`;
    case "neg": return `-${toTex(e.a, st)}`;
    case "add": return `${toTex(e.a, st)} + ${toTex(e.b, st)}`;
    case "sub": return `${toTex(e.a, st)} - ${toTex(e.b, st)}`;
    case "div":
      // « r R (…) ?/(? + ?) » se lit r R (…) · ?/(? + ?) : la fraction ne prend que le dernier facteur
      if (e.a.t === "mul" && e.a.imp) return `${toTex(e.a.a, st)}\\,\\frac{${toTex(strip(e.a.b), st)}}{${toTex(strip(e.b), st)}}`;
      if (strip(e.a).t === "neg") return `-\\frac{${toTex(strip(strip(e.a).a), st)}}{${toTex(strip(e.b), st)}}`; // −C²/R, pas (−C²)/R
      return `\\frac{${toTex(strip(e.a), st)}}{${toTex(strip(e.b), st)}}`;
    case "pow": return `{${toTex(e.a, st)}}^{${toTex(strip(e.b), st)}}`;
    case "mul": {
      const b = toTex(e.b, st);
      return e.b.t === "num" || e.b.t === "neg" ? `${toTex(e.a, st)} \\times ${b}` : `${toTex(e.a, st)}\\,${b}`;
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
    case "fn": { const as = e.args.map(toFn), f = FONCTIONS[e.f].f; return (g) => f(...as.map((a) => a(g))); }
    case "cst": { const v = CONSTANTES[e.c].v; return () => v; }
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

/** Les termes additifs d'une expression, avec leur signe : « r C - C/A » → [r C, +1], [C/A, -1]. */
export function additifs(e, s = 1, out = []) {
  if (!e) return out;
  if (e.t === "par") return additifs(e.a, s, out);
  if (e.t === "add") { additifs(e.a, s, out); additifs(e.b, s, out); }
  else if (e.t === "sub") { additifs(e.a, s, out); additifs(e.b, -s, out); }
  else if (e.t === "neg") additifs(e.a, -s, out);
  else out.push({ e, s });
  return out;
}
