// La grammaire de World⅓.
//
// Trois briques : stock, variable, paramètre (constant). Stocks et variables évoluent
// selon une équation différentielle : dX/dt = somme des termes apportés par les flèches.
// Une flèche vers X (ou une boucle sur X) porte un terme, écrit au clavier par l'élève
// (« r R (1 - R/R_max) », « -C », « C/R dR/dt ») avec les briques reliées à la flèche :
// sa source, sa cible, et ce qu'on a relié à la flèche elle-même (paramètres, autres grandeurs).
// Règle : un stock ne devient jamais négatif (termes négatifs × X/(X+h)).

import { LIB } from "./library.js";
import { integrate } from "./solver.js";
import { vocabulary, parse, toTex, toFn, refs, leadingMinus, plainName } from "./expr.js";

export const T_END = 200;
export const DT_OUT = 0.5;
export const VERSION = 4;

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
  const t = { kind, tex, nom, desc: "Brique créée par vous.", pos: null };
  if (kind === "var") t.base = { tex: z, label: `${nom} initial(e)`, value: 1, min: 0, max: 10, step: 0.05 };
  else if (kind === "stock") t.init = { tex: z, label: `${nom} initial(e)`, value: 100, min: 0, max: 1000, step: 5 };
  else t.valeur = { tex, label: nom, value: 1, min: 0, max: 10, step: 0.05 };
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
  if (L.kind === "var") n.params.base = mkParam(m, `${id}.base`, L.base);
  if (L.kind === "stock") n.params.init = mkParam(m, `${id}.init`, L.init);
  if (L.kind === "param") n.params.valeur = mkParam(m, `${id}.valeur`, L.valeur);
  m.nodes.push(n);
  return n;
}

/** Modèle de départ : la consommation seule. */
export function initialModel() {
  const m = newModel();
  addNode(m, "C");
  return m;
}

/** Supprime une flèche, et les flèches posées sur elle. */
export function removeLink(m, id) {
  if (!getLink(m, id)) return;
  for (const M of m.links.filter((M) => M.toLink === id)) removeLink(m, M.id);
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
  return getNode(m, L.to).kind === "stock" ? "terme" : "facteur";
}

export const loopOf = (m, id) => m.links.find((L) => !L.toLink && L.from === id && L.to === id);

/** Renvoie un message d'erreur (en français) si la flèche est impossible, sinon null. */
export function checkLink(m, spec) {
  const A = getNode(m, spec.from);
  if (!A) return "Commencez la flèche sur une brique.";
  if (spec.toLink) {
    const T = getLink(m, spec.toLink);
    if (!T) return "Flèche introuvable.";
    if (T.toLink) return "On relie une brique à une flèche, pas à une flèche déjà posée sur une autre.";
    if (T.from === A.id || T.to === A.id) return `${A.nom} est déjà au bout de cette flèche : son symbole est disponible.`;
    if (m.links.some((L) => L.from === A.id && L.toLink === T.id)) return "Cette brique est déjà reliée à cette flèche.";
    return null;
  }
  const B = getNode(m, spec.to);
  if (!B) return "Terminez la flèche sur une brique ou sur une flèche.";
  if (B.kind === "param") return A.id === B.id ? "Un paramètre ne peut pas boucler sur lui-même."
    : "Un paramètre est constant : aucune flèche ne peut y arriver. Reliez-le plutôt à une flèche.";
  if (m.links.some((L) => !L.toLink && L.from === A.id && L.to === B.id)) return "Cette flèche existe déjà.";
  return null;
}

const name = (m, id) => plainName(getNode(m, id).tex);

/** Le terme proposé à la création d'une flèche (modifiable ensuite). */
// Toute flèche propose d'abord sa source ; l'élève écrit le reste (signe, taux, forme).
const defaultExpr = (m, L) => name(m, L.from);

export function addLink(m, spec) {
  const err = checkLink(m, spec);
  if (err) return { err };
  const id = `L${m.seq++}`;
  const L = { id, from: spec.from, to: spec.to ?? null, toLink: spec.toLink ?? null, sign: 1, expr: "" };
  m.links.push(L);
  if (L.toLink) {
    // paramètre relié à une flèche encore à son terme d'origine (la source seule) : « taux × source »
    const T = getLink(m, L.toLink);
    const src = name(m, T.from), e = T.expr.trim();
    if (getNode(m, L.from).kind === "param" && (!e || e === src || e === `-${src}`)) {
      setExpr(m, T, `${e.startsWith("-") ? "-" : ""}${name(m, L.from)} ${src}`);
    }
  } else setExpr(m, L, spec.expr ?? defaultExpr(m, L));
  return { link: L };
}

// ---------- Termes ----------

/** Le vocabulaire d'une flèche : source, cible, briques reliées ; dérivées des grandeurs qui évoluent. */
// La cible n'est jamais proposée (comprise si on la tape) ; la source et les briques reliées le sont.
export function linkVocabulary(m, L) {
  const ids = [L.from, ...m.links.filter((M) => M.toLink === L.id).map((M) => M.from), L.to];
  const uniq = [...new Set(ids)].map((id) => getNode(m, id)).filter(Boolean);
  // chaque grandeur vient avec sa valeur initiale (R_0, C_0), qu'on peut taper
  const syms = uniq.flatMap((n) => {
    const p0 = n.params.init ?? n.params.base;
    return [{ id: n.id, tex: n.tex }, ...(p0 && m.params[p0] ? [{ id: n.id, pid: p0, tex: m.params[p0].tex }] : [])];
  });
  const voc = vocabulary(syms, uniq.filter((n) => n.kind !== "param").map((n) => n.id));
  const cible = L.to !== L.from ? L.to : null;
  const deCible = (v) => v.ref.id === cible || v.ref.der === cible || (v.ref.pid && v.ref.pid.startsWith(`${cible}.`));
  for (const v of voc) if (cible && deCible(v)) v.cache = true;
  return voc;
}

/** Analyse le terme d'une flèche : { e } (null si vide) ou { err }. */
export function parseLink(m, L) {
  try { return { e: parse(L.expr ?? "", linkVocabulary(m, L)) }; } catch (x) { return { err: x.message }; }
}

export function setExpr(m, L, text) {
  L.expr = text;
  const { e } = parseLink(m, L);
  L.sign = leadingMinus(e) ? -1 : 1;
}

// ---------- Simulation ----------

export function compile(m) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const pv = (id) => m.params[id].value;
  const states = m.nodes.filter((n) => n.kind !== "param");
  const idx = {}, y0 = [];
  for (const n of states) { idx[n.id] = y0.length; y0.push(pv(n.kind === "stock" ? n.params.init : n.params.base)); }

  const terms = {}, deps = {}, bad = [];
  for (const n of states) {
    terms[n.id] = [];
    deps[n.id] = new Set();
    for (const L of m.links) {
      if (L.toLink || L.to !== n.id) continue;
      const { e, err } = parseLink(m, L);
      if (err) { bad.push(L.id); continue; }
      if (!e) continue;
      terms[n.id].push(toFn(e));
      for (const r of refs(e)) if (r.der) deps[n.id].add(r.der);
    }
  }

  // Ordre de calcul des dérivées (C/R dR/dt demande dR/dt avant dC/dt).
  const order = [], mark = {};
  const visit = (id) => {
    if (mark[id] === 2) return;
    if (mark[id] === 1) throw new Error("Dérivées qui dépendent les unes des autres en boucle : simplifiez une expression.");
    mark[id] = 1;
    for (const d of deps[id]) visit(d);
    mark[id] = 2;
    order.push(id);
  };
  states.forEach((n) => visit(n.id));

  const val = {};
  for (const n of m.nodes) if (n.kind === "param") val[n.id] = pv(n.params.valeur);
  function evalAll(y) {
    const v = { ...val };
    for (const n of states) v[n.id] = y[idx[n.id]];
    return v;
  }

  function rhs(t, y) {
    const v = evalAll(y);
    for (const n of states) if (N[n.id].kind === "stock") v[n.id] = Math.max(0, v[n.id]);
    const dy = new Float64Array(y.length), der = {};
    const get = (r) => (r.der ? der[r.der] : r.pid ? pv(r.pid) : v[r.id]);
    for (const id of order) {
      const stock = N[id].kind === "stock";
      const S = v[id], h = 0.005 * pv(N[id].params.init ?? N[id].params.base);
      let d = 0;
      for (const f of terms[id]) {
        const x = f(get);
        d += stock && x < 0 ? (x * S) / (S + h) : x;
      }
      der[id] = d;
      dy[idx[id]] = d;
    }
    return dy;
  }

  return { y0, rhs, evalAll, bad };
}

/** Simule le modèle : renvoie t, la série de chaque nœud, et les flèches dont le terme est incorrect. */
export function simulate(m) {
  const sys = compile(m);
  const { t, Y } = integrate(sys.rhs, sys.y0, { tEnd: T_END, dtOut: DT_OUT });
  const series = {};
  for (const n of m.nodes) series[n.id] = new Float64Array(t.length);
  const y = new Float64Array(sys.y0.length);
  for (let j = 0; j < t.length; j++) {
    for (let i = 0; i < y.length; i++) y[i] = Y[i][j];
    const v = sys.evalAll(y);
    for (const n of m.nodes) series[n.id][j] = v[n.id];
  }
  return { t, series, bad: sys.bad };
}

// ---------- Équations en LaTeX ----------

export const fmtNum = (v, pct = false) => {
  if (pct) return `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  const a = Math.abs(v);
  const d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return v.toLocaleString("fr-FR", { maximumFractionDigits: d });
};
const texNum = (v) => fmtNum(v).replace(",", "{,}").replace(/ | /g, "\\,");
const texVal = (p) => (p.pct ? `${texNum(p.value * 100)}\\,\\%` : texNum(p.value));

/** LaTeX du terme d'une flèche (null si vide, \boxed{?} si incorrect). */
export function termTex(m, L) {
  const { e, err } = parseLink(m, L);
  if (err) return "\\boxed{?}";
  return e ? toTex(e) : null;
}

/** L'équation d'un nœud : une équation différentielle pour ce qui évolue. */
export function equations(m, id) {
  const n = getNode(m, id);
  if (!n) return [];
  if (n.kind === "param") return [`${m.params[n.params.valeur].tex} = ${texVal(m.params[n.params.valeur])}`];
  const links = m.links.filter((L) => !L.toLink && L.to === id);
  links.sort((a, b) => (b.from === id) - (a.from === id)); // la boucle d'abord
  const parts = links.map((L) => termTex(m, L)).filter(Boolean);
  const rhs = parts.map((t, i) => (i === 0 ? t : t.startsWith("-") ? ` - ${t.slice(1)}` : ` + ${t}`)).join("") || "0";
  return [`\\frac{d${n.tex}}{dt} = ${rhs}`];
}

/** Le système complet, pour l'export. */
export function systemTex(m) {
  const lines = [];
  for (const k of ["stock", "var"])
    for (const n of m.nodes.filter((n) => n.kind === k)) lines.push(...equations(m, n.id));
  const params = Object.values(m.params).map((p) => `${p.tex} = ${texVal(p)}`);
  return { lines, params };
}
