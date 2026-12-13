// La grammaire de World⅓.
//
// Deux briques : stock et variable. Elles évoluent selon une équation différentielle :
// dX/dt = somme des termes apportés par les flèches. Une flèche vers X (ou une boucle sur X)
// porte un terme, écrit au clavier (« g C », « -C », « r R (1 - R/R_max) ») avec les briques
// reliées à la flèche (sa source, sa cible, ce qu'on a relié à la flèche) et des paramètres.
// Les paramètres ne sont pas des briques : tout nom nouveau dans un terme en crée un, calibré
// et légendé automatiquement (calibrage.js) ; il disparaît quand plus aucun terme ne l'utilise.
// Règle : une grandeur (stock ou variable) ne devient jamais négative (termes négatifs × X/(X+h)).

import { LIB, RELATIONS } from "./library.js";
import { integrate } from "./solver.js";
import { calibrate } from "./calibrage.js";
import { vocabulary, parse, toTex, toFn, refs, symboles, leadingMinus, plainName } from "./expr.js";

export const T_END = 200;
export const DT_OUT = 0.5;
export const VERSION = 5;
const AUTO = "p:"; // préfixe des paramètres nés d'un terme : p:g, p:R_max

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
  else t.init = { tex: z, label: `${nom} initial(e)`, value: 100, min: 0, max: 1000, step: 5 };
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
  syncParams(m);
}

/** Supprime un nœud et toutes les flèches qui le touchent. */
export function removeNode(m, id) {
  const n = getNode(m, id);
  if (!n) return;
  for (const L of m.links.filter((L) => L.from === id || L.to === id)) removeLink(m, L.id);
  for (const pid of Object.values(n.params)) delete m.params[pid];
  m.nodes = m.nodes.filter((x) => x.id !== id);
  syncParams(m);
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
  if (m.links.some((L) => !L.toLink && L.from === A.id && L.to === B.id)) return "Cette flèche existe déjà.";
  return null;
}

const name = (m, id) => plainName(getNode(m, id).tex);

/** Le terme proposé à la création d'une flèche (modifiable ensuite) : « paramètre × source ». */
// Entre briques de la bibliothèque, la relation usuelle (g C, -C…) ; sinon g_X X (boucle) ou a_XY X.
function defaultExpr(m, L) {
  const A = getNode(m, L.from), B = getNode(m, L.to);
  const rel = A.lib && B.lib && RELATIONS[`${A.lib}>${B.lib}`];
  if (rel) return rel;
  const court = (n) => plainName(n.tex).replace(/_/g, "");
  return L.from === L.to ? `g_${court(A)} ${name(m, A.id)}` : `a_${court(A)}${court(B)} ${name(m, A.id)}`;
}

export function addLink(m, spec) {
  const err = checkLink(m, spec);
  if (err) return { err };
  const id = `L${m.seq++}`;
  const L = { id, from: spec.from, to: spec.to ?? null, toLink: spec.toLink ?? null, sign: 1, expr: "" };
  m.links.push(L);
  if (!L.toLink) setExpr(m, L, spec.expr ?? defaultExpr(m, L));
  return { link: L };
}

// ---------- Termes ----------

/** Le vocabulaire d'une flèche : source, cible, briques reliées, paramètres ; dérivées. */
// La cible n'est jamais proposée (comprise si on la tape) ; la source et les briques reliées le sont ;
// les paramètres du terme sont proposés, les autres seulement par l'autocomplétion (discret).
export function linkVocabulary(m, L) {
  const ids = [L.from, ...m.links.filter((M) => M.toLink === L.id).map((M) => M.from), L.to];
  const uniq = [...new Set(ids)].map((id) => getNode(m, id)).filter(Boolean);
  // chaque grandeur vient avec sa valeur initiale (R_0, C_0), qu'on peut taper
  const syms = uniq.flatMap((n) => {
    const p0 = n.params.init ?? n.params.base;
    return [{ id: n.id, tex: n.tex }, ...(p0 && m.params[p0] ? [{ id: n.id, pid: p0, tex: m.params[p0].tex }] : [])];
  });
  const autos = Object.keys(m.params).filter((k) => k.startsWith(AUTO));
  const voc = vocabulary([...syms, ...autos.map((pid) => ({ pid, tex: m.params[pid].tex }))], uniq.map((n) => n.id));
  const cible = L.to !== L.from ? L.to : null;
  const deCible = (v) => v.ref.id === cible || v.ref.der === cible || (v.ref.pid && v.ref.pid.startsWith(`${cible}.`));
  const duTerme = new Set(autos.filter((pid) => ecritDans(L.expr, pid)));
  for (const v of voc) {
    if (cible && deCible(v)) v.cache = true;
    if (v.ref.pid?.startsWith(AUTO) && !duTerme.has(v.ref.pid)) v.discret = true;
  }
  return voc;
}

/** Le nom du paramètre figure-t-il, écrit en toutes lettres, dans le texte du terme ? */
const ecritDans = (expr, pid) =>
  new RegExp(`(^|[^\\p{L}\\d_])${pid.slice(AUTO.length).replace(/_/g, "_?")}(?![\\p{L}\\d_])`, "u").test(expr ?? "");

/** Les noms réservés aux briques (et à leurs valeurs initiales) : jamais pris pour un paramètre nouveau. */
function reserves(m) {
  const out = new Set();
  for (const n of m.nodes) {
    const p0 = m.params[n.params.init ?? n.params.base];
    for (const t of [n.tex, p0?.tex].filter(Boolean)) { const s = plainName(t); out.add(s); out.add(s.replace(/_/g, "")); }
  }
  return out;
}

/** Analyse le terme d'une flèche : { e } (null si vide) ou { err }. Les noms nouveaux y sont des paramètres. */
export function parseLink(m, L) {
  try { return { e: parse(L.expr ?? "", linkVocabulary(m, L), { nouveaux: true, reserves: reserves(m) }) }; }
  catch (x) { return { err: x.message }; }
}

export function setExpr(m, L, text) {
  L.expr = text;
  syncParams(m, L);
  const { e } = parseLink(m, L);
  L.sign = leadingMinus(e) ? -1 : 1;
}

// ---------- Paramètres automatiques ----------

const valeurInitiale = (m, n) => m.params[n.params.init ?? n.params.base]?.value ?? 1;

/** Les paramètres automatiques utilisés par au moins un terme. */
export function usedParams(m) {
  const used = new Set();
  for (const L of m.links) {
    if (L.toLink) continue;
    for (const r of refs(parseLink(m, L).e)) if (r.pid?.startsWith(AUTO)) used.add(r.pid);
  }
  return used;
}

/**
 * Crée les paramètres des noms nouveaux et retire ceux qu'aucun terme n'utilise plus (sauf si l'élève
 * a bougé leur curseur). Légende et valeur suivent la place du paramètre dans son terme (calibrage.js) :
 * si l'élève le déplace (b R devient R/(b C)), la légende suit ; la valeur aussi, tant qu'il n'y a pas touché.
 */
export function syncParams(m, Lfirst = null) {
  const noeuds = {};
  for (const n of m.nodes) {
    const lib = n.lib && LIB[n.lib], ref = lib && (lib.init ?? lib.base)?.value;
    noeuds[n.id] = { nom: n.nom, kind: n.kind, x0: valeurInitiale(m, n), ref };
  }
  const links = m.links.filter((L) => !L.toLink);
  if (Lfirst) links.sort((a, b) => (b === Lfirst) - (a === Lfirst));
  const vus = new Set();
  for (const L of links) {
    const { e } = parseLink(m, L);
    if (!e) continue;
    for (const s of symboles(e)) {
      const pid = s.ref?.pid;
      if (!pid?.startsWith(AUTO) || vus.has(pid)) continue;
      vus.add(pid);
      const A = getNode(m, L.from), B = getNode(m, L.to);
      const fn = toFn(e);
      const get = (p) => (r) => r.der ? 0 : r.pid === pid ? p : r.pid ? m.params[r.pid]?.value ?? 1 : valeurInitiale(m, getNode(m, r.id));
      const c = calibrate({ e, pid, boucle: L.from === L.to, noeuds, f: (p) => fn(get(p)),
        A: { nom: A.nom, kind: A.kind, x0: valeurInitiale(m, A) },
        B: { nom: B.nom, kind: B.kind, x0: valeurInitiale(m, B), taux: B.lib && LIB[B.lib]?.taux } });
      const P = m.params[pid];
      if (!P) m.params[pid] = { tex: s.tex, ...c, auto: true };
      else if (!P.touche && P.role !== c.role) m.params[pid] = { ...P, ...c };
      else Object.assign(P, { label: c.label, role: c.role });
    }
  }
  // un terme en cours de frappe (incomplet) garde les paramètres qu'il nomme
  const used = usedParams(m);
  const enCours = links.filter((L) => parseLink(m, L).err).map((L) => L.expr);
  for (const pid of Object.keys(m.params)) {
    if (!pid.startsWith(AUTO) || used.has(pid) || m.params[pid].touche || enCours.some((x) => ecritDans(x, pid))) continue;
    delete m.params[pid];
  }
}

// ---------- Simulation ----------

export function compile(m) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const pv = (id) => m.params[id]?.value ?? NaN;
  const states = m.nodes;
  const idx = {}, y0 = [];
  for (const n of states) { idx[n.id] = y0.length; y0.push(pv(n.kind === "stock" ? n.params.init : n.params.base)); }

  const terms = {}, deps = {}, bad = [];
  for (const n of states) {
    terms[n.id] = [];
    deps[n.id] = new Set();
    for (const L of m.links) {
      if (L.toLink || L.to !== n.id) continue;
      const { e, err } = parseLink(m, L);
      if (err || refs(e).some((r) => r.pid && !m.params[r.pid])) { bad.push(L.id); continue; }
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

  function evalAll(y) {
    const v = {};
    for (const n of states) v[n.id] = y[idx[n.id]];
    return v;
  }

  function rhs(t, y) {
    const v = evalAll(y);
    for (const n of states) v[n.id] = Math.max(0, v[n.id]);
    const dy = new Float64Array(y.length), der = {};
    const get = (r) => (r.der ? der[r.der] : r.pid ? pv(r.pid) : v[r.id]);
    for (const id of order) {
      // h : une petite part de la valeur initiale (ou de la bibliothèque, si l'élève a mis 0)
      const lib = N[id].lib && LIB[N[id].lib], ref = lib && (lib.init ?? lib.base)?.value;
      // (pour une variable, h infime : la règle n'agit qu'au voisinage de zéro)
      const S = v[id], h = (N[id].kind === "stock" ? 0.005 : 1e-6) * (Math.abs(pv(N[id].params.init ?? N[id].params.base)) || ref || 1);
      let d = 0;
      for (const f of terms[id]) {
        const x = f(get);
        d += x < 0 ? (x * S) / (S + h) : x;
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
  const used = usedParams(m);
  const params = Object.entries(m.params).filter(([k]) => !k.startsWith(AUTO) || used.has(k)).map(([, p]) => `${p.tex} = ${texVal(p)}`);
  return { lines, params };
}
