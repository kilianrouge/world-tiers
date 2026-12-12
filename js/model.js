// La grammaire de World⅓.
//
// Quatre briques : stock, variable, paramètre (constant), frein.
// Toute grandeur qui change a une équation différentielle. Une flèche, l'influence ;
// ce qu'elle fait dépend de sa cible :
//   - vers un stock : un terme de dX/dt (signe + ou −) ;
//   - vers une variable : la variable suit les variations de la source
//     (dC/dt ∋ (C/R)·dR/dt : si R baisse de 10 %, C baisse de 10 %) ;
//   - boucle sur soi : croissance (r R, g C) ;
//   - vers un frein : la grandeur qu'il mesure, ou (d'un paramètre) son maximum ;
//     le frein vaut L = 1 − X/X_max ;
//   - d'un frein vers une boucle : la boucle est multipliée par L.
// Règle : un stock ne devient jamais négatif (termes négatifs × X/(X+h)).

import { LIB } from "./library.js";
import { integrate } from "./solver.js";

export const T_END = 200;
export const DT_OUT = 0.5;
export const VERSION = 3;

// ---------- Construction ----------

export function newModel() {
  return { v: VERSION, nodes: [], links: [], params: {}, seq: 1 };
}

export const getNode = (m, id) => m.nodes.find((n) => n.id === id);
export const getLink = (m, id) => m.links.find((l) => l.id === id);

function mkParam(m, id, tpl) {
  m.params[id] = {
    tex: tpl.tex, label: tpl.label, value: tpl.value,
    min: tpl.min, max: tpl.max, step: tpl.step, pct: !!tpl.pct,
  };
  return id;
}

/** Le gabarit d'une brique hors bibliothèque : plages génériques, à ajuster aux curseurs. */
export function customTemplate({ nom, tex, kind }) {
  const z = tex.includes("_") ? `{${tex}}_0` : `${tex}_0`; // pas de double indice : {K_1}_0
  const t = { kind, tex, nom, sujet: nom.toLowerCase(), desc: "Brique créée par vous.", pos: null };
  if (kind === "var") {
    t.base = { tex: z, label: `${nom} initial(e)`, value: 1, min: 0, max: 10, step: 0.05 };
    t.boucle = { tex: `g_{${tex}}`, label: `Croissance de ${nom.toLowerCase()}`, value: 0.02, min: -0.1, max: 0.1, step: 0.001, pct: true };
  } else if (kind === "stock") {
    t.init = { tex: z, label: `${nom} initial(e)`, value: 100, min: 0, max: 1000, step: 5 };
    t.boucle = { tex: `r_{${tex}}`, label: `Taux de croissance de ${nom.toLowerCase()}`, value: 0.03, min: -0.1, max: 0.15, step: 0.001, pct: true };
  } else if (kind === "param") {
    t.valeur = { tex, label: nom, value: 1, min: 0, max: 10, step: 0.05 };
  }
  return t;
}

/** Ajoute une brique : clé de bibliothèque, ou gabarit {nom, tex, kind} pour une brique libre. */
export function addNode(m, key, x, y, custom = null) {
  const L = custom ? customTemplate(custom) : LIB[key];
  if (!L) return null;
  let id = key;
  if (custom) {
    const root = (custom.tex.replace(/\\(mathit|mathrm|text)/g, "").replace(/[^A-Za-z0-9]/g, "") || "X").slice(0, 12);
    id = root;
    for (let k = 2; getNode(m, id) || LIB[id]; k++) id = `${root}${k}`;
  } else if (getNode(m, key)) return null;
  const n = { id, lib: custom ? null : key, kind: L.kind, tex: L.tex, nom: L.nom,
    x: x ?? L.pos?.[0] ?? 0, y: y ?? L.pos?.[1] ?? 0, params: {} };
  if (custom) { n.sujet = L.sujet; n.boucle = L.boucle; }
  if (L.kind === "var") n.params.base = mkParam(m, `${id}.base`, L.base);
  if (L.kind === "stock") n.params.init = mkParam(m, `${id}.init`, L.init);
  if (L.kind === "param") n.params.valeur = mkParam(m, `${id}.valeur`, L.valeur);
  m.nodes.push(n);
  return n;
}

const loopTpl = (n) => (n.lib ? LIB[n.lib]?.boucle : n.boucle);
export const sujetOf = (n) => (n.lib ? LIB[n.lib]?.sujet : n.sujet) || n.nom;

/** Modèle de départ : la consommation seule. */
export function initialModel() {
  const m = newModel();
  addNode(m, "C");
  return m;
}

/** Supprime une flèche, et les flèches qui la modulent. */
export function removeLink(m, id) {
  const L = getLink(m, id);
  if (!L) return;
  for (const M of m.links.filter((M) => M.toLink === id)) removeLink(m, M.id);
  for (const pid of Object.values(L.params)) delete m.params[pid];
  m.links = m.links.filter((x) => x.id !== id);
}

/** Supprime un nœud et toutes les flèches qui le touchent. */
export function removeNode(m, id) {
  const n = getNode(m, id);
  if (!n) return;
  for (const L of m.links.filter((L) => L.from === id || L.to === id)) removeLink(m, L.id);
  for (const pid of Object.values(n.params)) delete m.params[pid];
  m.nodes = m.nodes.filter((x) => x.id !== id);
}

export function linkKind(m, L) {
  if (L.toLink) return "modulation";
  if (L.from === L.to) return "boucle";
  const k = getNode(m, L.to).kind;
  return k === "stock" ? "terme" : k === "frein" ? "mesure" : "facteur";
}

export const loopOf = (m, id) => m.links.find((L) => !L.toLink && L.from === id && L.to === id);

/** Ce que mesure un frein (lien depuis un stock ou une variable) et son maximum (lien depuis un paramètre). */
export function brakeInputs(m, id) {
  const ins = m.links.filter((L) => !L.toLink && L.to === id);
  const kindOf = (L) => getNode(m, L.from)?.kind;
  return { x: ins.find((L) => kindOf(L) !== "param"), max: ins.find((L) => kindOf(L) === "param") };
}

/** Renvoie un message d'erreur (en français) si la flèche est impossible, sinon null. */
export function checkLink(m, spec) {
  const A = getNode(m, spec.from);
  if (!A) return "Commencez la flèche sur une brique.";
  if (spec.toLink) {
    const T = getLink(m, spec.toLink);
    if (!T) return "Flèche introuvable.";
    if (A.kind === "param") return `Un maximum agit à travers un frein : reliez ${A.nom.toLowerCase()} à un frein, puis le frein à la boucle.`;
    if (A.kind !== "frein") return "Seul un frein se pose sur une flèche.";
    if (T.toLink || linkKind(m, T) !== "boucle") return "Un frein se pose sur une boucle.";
    if (m.links.some((L) => L.from === A.id && L.toLink === T.id)) return "Ce frein est déjà sur cette boucle.";
    return null;
  }
  const B = getNode(m, spec.to);
  if (!B) return "Terminez la flèche sur une brique ou sur une boucle.";
  if (A.id === B.id) {
    if (!loopTpl(A)) return `${A.nom} ne peut pas boucler sur elle-même.`;
  } else {
    if (B.kind === "param") return "Un paramètre est constant : aucune flèche ne peut y arriver.";
    if (A.kind === "frein") return "Un frein se pose sur une boucle : lâchez la flèche sur la boucle.";
    if (A.kind === "param" && B.kind === "var")
      return "Un paramètre est constant : il ne fait pas varier une variable. Il peut alimenter un stock ou servir de maximum à un frein.";
    if (B.kind === "frein") {
      const { x, max } = brakeInputs(m, B.id);
      if (A.kind === "param" && max) return `${B.nom} a déjà un maximum.`;
      if (A.kind !== "param" && x) return `${B.nom} mesure déjà une grandeur.`;
    }
  }
  if (m.links.some((L) => !L.toLink && L.from === A.id && L.to === B.id)) return "Cette flèche existe déjà.";
  return null;
}

export function addLink(m, spec) {
  const err = checkLink(m, spec);
  if (err) return { err };
  const id = `L${m.seq++}`;
  const L = { id, from: spec.from, to: spec.to ?? null, toLink: spec.toLink ?? null, sign: 1, params: {} };
  m.links.push(L);
  const kind = linkKind(m, L);
  const A = getNode(m, L.from);
  if (kind === "boucle") L.params.taux = mkParam(m, `${id}.taux`, loopTpl(A));
  else if (kind === "terme") L.sign = spec.sign ?? (A.kind === "param" ? 1 : -1);
  else if (kind === "mesure") L.sign = A.kind === "param" ? 1 : -1; // plus de X, moins de place
  return { link: L };
}

// ---------- Simulation ----------
//
// Une variable C qui suit R et croît (boucle g, freins L) : C = G · R/R_0, avec
// dG/dt = g G ∏L. C'est exactement dC/dt = g C ∏L + (C/R) dR/dt, sans avoir à dériver R.

export function compile(m) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const pv = (id) => m.params[id].value;
  const links = m.links;
  const stocks = m.nodes.filter((n) => n.kind === "stock");
  const vars = m.nodes.filter((n) => n.kind === "var");
  const pars = m.nodes.filter((n) => n.kind === "param");
  const freins = m.nodes.filter((n) => n.kind === "frein");
  const brakesOn = (Lid) => links.filter((M) => M.toLink === Lid && N[M.from]?.kind === "frein");
  const factors = (id) => links.filter((L) => !L.toLink && L.to === id && L.from !== id);

  const idx = {}, y0 = [];
  for (const s of stocks) { idx[s.id] = y0.length; y0.push(pv(s.params.init)); }
  for (const v of vars) if (loopOf(m, v.id)) { idx[`${v.id}#g`] = y0.length; y0.push(pv(v.params.base)); }

  // Ordre de calcul des variables (une variable peut suivre une autre variable).
  const order = [], mark = {};
  let cycle = null;
  const visit = (id) => {
    if (mark[id] === 2) return;
    if (mark[id] === 1) { cycle = id; return; }
    mark[id] = 1;
    for (const L of factors(id)) if (N[L.from].kind === "var") visit(L.from);
    mark[id] = 2;
    order.push(id);
  };
  vars.forEach((v) => visit(v.id));
  if (cycle) throw new Error("Boucle entre variables sans stock : ajoutez un stock dans la boucle.");

  const ref0 = (id) => (N[id].kind === "stock" ? pv(N[id].params.init) : pv(N[id].params.base));
  const brake = (L, val) => brakesOn(L.id).reduce((f, M) => f * val[M.from], 1);
  const brakeIn = Object.fromEntries(freins.map((f) => [f.id, brakeInputs(m, f.id)]));

  function evalAll(y) {
    const val = {};
    for (const s of stocks) val[s.id] = y[idx[s.id]];
    for (const p of pars) val[p.id] = pv(p.params.valeur);
    for (const id of order) {
      let x = `${id}#g` in idx ? y[idx[`${id}#g`]] : pv(N[id].params.base);
      for (const L of factors(id)) x *= Math.max(0, val[L.from]) / ref0(L.from);
      val[id] = x;
    }
    for (const f of freins) {
      const { x, max } = brakeIn[f.id];
      val[f.id] = x && max ? 1 - val[x.from] / val[max.from] : 1;
    }
    return val;
  }

  function rhs(t, y) {
    const val = evalAll(y);
    const dy = new Float64Array(y.length);
    for (const s of stocks) {
      const S = Math.max(0, val[s.id]);
      const h = 0.005 * ref0(s.id);
      let d = 0;
      for (const L of links) {
        if (L.toLink || L.to !== s.id) continue;
        if (L.from === s.id) d += pv(L.params.taux) * S * brake(L, val);
        else {
          const term = L.sign * val[L.from];
          d += term < 0 ? (term * S) / (S + h) : term;
        }
      }
      dy[idx[s.id]] = d;
    }
    for (const v of vars) {
      const L = loopOf(m, v.id);
      if (L) dy[idx[`${v.id}#g`]] = pv(L.params.taux) * y[idx[`${v.id}#g`]] * brake(L, val);
    }
    return dy;
  }

  return { y0, rhs, evalAll };
}

/** Simule le modèle : renvoie t et la série de chaque nœud. */
export function simulate(m) {
  const sys = compile(m);
  const { t, Y } = integrate(sys.rhs, sys.y0, { tEnd: T_END, dtOut: DT_OUT });
  const series = {};
  for (const n of m.nodes) series[n.id] = new Float64Array(t.length);
  const y = new Float64Array(sys.y0.length);
  for (let j = 0; j < t.length; j++) {
    for (let i = 0; i < y.length; i++) y[i] = Y[i][j];
    const val = sys.evalAll(y);
    for (const n of m.nodes) series[n.id][j] = val[n.id];
  }
  return { t, series };
}

// ---------- Équations en LaTeX ----------

export const fmtNum = (v, pct = false) => {
  if (pct) return `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  const a = Math.abs(v);
  const d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return v.toLocaleString("fr-FR", { maximumFractionDigits: d });
};
const texNum = (v) => fmtNum(v).replace(",", "{,}").replace(/ | /g, "\\,");

/** L'équation d'un nœud, en LaTeX : une équation différentielle pour ce qui change. */
export function equations(m, id) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const n = N[id];
  if (!n) return [];
  const ptex = (pid) => m.params[pid].tex;
  const valTex = (nid) => (N[nid].kind === "param" ? ptex(N[nid].params.valeur) : N[nid].tex);
  const loopTerm = (L, X) => [ptex(L.params.taux), X,
    ...m.links.filter((M) => M.toLink === L.id).map((M) => N[M.from].tex)].join("\\,");
  const sum = (terms) => {
    terms.sort((a, b) => b.s - a.s); // les termes positifs d'abord
    return terms.map((x, i) => (i ? (x.s < 0 ? " - " : " + ") : x.s < 0 ? "-" : "") + x.t).join("") || "0";
  };
  const d = (X) => `\\frac{d${X}}{dt}`;

  if (n.kind === "param") return [`${ptex(n.params.valeur)} = ${texNum(m.params[n.params.valeur].value)}`];
  if (n.kind === "frein") {
    const { x, max } = brakeInputs(m, id);
    return [`${n.tex} = 1 - \\frac{${x ? valTex(x.from) : "\\square"}}{${max ? valTex(max.from) : "\\square"}}`];
  }
  const terms = [];
  for (const L of m.links) {
    if (L.toLink || L.to !== id) continue;
    if (L.from === id) terms.unshift({ s: 1, t: loopTerm(L, n.tex) }); // la boucle d'abord
    else if (n.kind === "stock") terms.push({ s: L.sign, t: valTex(L.from) });
    else terms.push({ s: 1, t: `\\frac{${n.tex}}{${valTex(L.from)}}\\,${d(valTex(L.from))}` });
  }
  return [`${d(n.tex)} = ${sum(terms)}`];
}

/** Le système complet, pour l'export. */
export function systemTex(m) {
  const lines = [];
  for (const k of ["stock", "var", "frein"])
    for (const n of m.nodes.filter((n) => n.kind === k)) lines.push(...equations(m, n.id));
  const params = Object.values(m.params).map((p) => `${p.tex} = ${p.pct ? texNum(p.value * 100) + "\\,\\%" : texNum(p.value)}`);
  return { lines, params };
}
