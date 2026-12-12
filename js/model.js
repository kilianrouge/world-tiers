// La grammaire de World⅓.
//
// Trois types de nœuds : stock (s'accumule), variable (calculée), paramètre (constant).
// Une seule flèche, l'influence. Ce qu'elle fait dépend de sa cible :
//   - vers un stock : un terme de dX/dt (signe + ou −) ;
//   - vers une variable : un facteur multiplicatif (forme au choix) ;
//   - boucle sur soi : croissance (du stock, ou de la base d'une variable) ;
//   - vers une flèche : modulation de cette flèche (ex. logistique).
// Règle : un stock ne devient jamais négatif (termes négatifs × X/(X+h)).

import { LIB } from "./library.js";
import { integrate } from "./solver.js";

export const T_END = 200;
export const DT_OUT = 0.5;

export const FORMES = {
  facteur: {
    proportionnel: {
      label: "Proportionnelle", aide: "Deux fois plus de source, deux fois plus d'effet.",
      f: (x) => x,
    },
    puissance: {
      label: "Puissance", aide: "Un effet plus (α > 1) ou moins (α < 1) que proportionnel.",
      params: { alpha: { tex: "\\alpha", label: "Exposant", value: 2, min: 0, max: 4, step: 0.05 } },
      f: (x, p) => Math.pow(x, p.alpha),
    },
    saturant: {
      label: "Saturante", aide: "L'effet plafonne quand la source est abondante.",
      params: { k: { tex: "k", label: "Demi-saturation", value: 0.3, min: 0.02, max: 2, step: 0.01 } },
      f: (x, p) => (x * (1 + p.k)) / (x + p.k),
    },
  },
  modulation: {
    logistique: {
      label: "Logistique", aide: "La croissance ralentit puis s'arrête à l'approche du plafond.",
      f: (X, P) => 1 - X / P,
    },
    diviseur: {
      label: "Diviseur", aide: "La flèche est divisée par la variable.",
      f: (X, P) => 1 / P,
    },
  },
};

// ---------- Construction ----------

export function newModel() {
  return { v: 2, nodes: [], links: [], params: {}, seq: 1 };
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

export function addNode(m, key, x, y) {
  const L = LIB[key];
  if (!L || getNode(m, key)) return null;
  const n = { id: key, lib: key, kind: L.kind, tex: L.tex, nom: L.nom,
    x: x ?? L.pos[0], y: y ?? L.pos[1], params: {} };
  if (L.kind === "var") n.params.base = mkParam(m, `${key}.base`, L.base);
  if (L.kind === "stock") n.params.init = mkParam(m, `${key}.init`, L.init);
  if (L.kind === "param") n.params.valeur = mkParam(m, `${key}.valeur`, L.valeur);
  m.nodes.push(n);
  return n;
}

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
  return getNode(m, L.to).kind === "stock" ? "terme" : "facteur";
}

export const loopOf = (m, id) => m.links.find((L) => !L.toLink && L.from === id && L.to === id);

/** Renvoie un message d'erreur (en français) si la flèche est impossible, sinon null. */
export function checkLink(m, spec) {
  const A = getNode(m, spec.from);
  if (!A) return "Commencez la flèche sur une variable.";
  if (spec.toLink) {
    const T = getLink(m, spec.toLink);
    if (!T) return "Flèche introuvable.";
    if (T.toLink) return "On ne peut pas moduler une flèche qui en module déjà une autre.";
    if (A.kind !== "param") return "Seul un paramètre peut moduler une flèche (pour l'instant).";
    if (m.links.some((L) => L.from === A.id && L.toLink === T.id)) return "Cette flèche existe déjà.";
    return null;
  }
  const B = getNode(m, spec.to);
  if (!B) return "Terminez la flèche sur une variable ou sur une flèche.";
  if (B.kind === "param") return "Un paramètre est constant : aucune flèche ne peut y arriver.";
  if (A.id === B.id && A.kind === "param") return "Un paramètre ne peut pas boucler sur lui-même.";
  if (A.id === B.id && !LIB[A.lib]?.boucle) return "Cette variable ne peut pas boucler sur elle-même.";
  if (m.links.some((L) => !L.toLink && L.from === A.id && L.to === B.id)) return "Cette flèche existe déjà.";
  return null;
}

export function addLink(m, spec) {
  const err = checkLink(m, spec);
  if (err) return { err };
  const id = `L${m.seq++}`;
  const L = { id, from: spec.from, to: spec.to ?? null, toLink: spec.toLink ?? null,
    form: null, sign: 1, params: {} };
  m.links.push(L);
  const kind = linkKind(m, L);
  if (kind === "boucle") {
    L.form = "exponentielle";
    L.params.taux = mkParam(m, `${id}.taux`, LIB[getNode(m, L.from).lib].boucle);
  } else if (kind === "terme") {
    L.form = "lineaire";
    L.sign = spec.sign ?? (getNode(m, L.from).kind === "param" ? 1 : -1);
  } else if (kind === "facteur") {
    L.form = spec.form ?? "proportionnel";
  } else {
    const T = getLink(m, L.toLink);
    L.form = spec.form ?? (linkKind(m, T) === "boucle" ? "logistique" : "diviseur");
  }
  setFormParams(m, L);
  return { link: L };
}

function formDef(m, L) {
  const kind = linkKind(m, L);
  if (kind === "facteur") return FORMES.facteur[L.form];
  if (kind === "modulation") return FORMES.modulation[L.form];
  return null;
}

function setFormParams(m, L) {
  for (const k of Object.keys(L.params)) {
    if (k === "taux") continue;
    delete m.params[L.params[k]];
    delete L.params[k];
  }
  const F = formDef(m, L);
  if (F?.params) for (const [k, tpl] of Object.entries(F.params)) L.params[k] = mkParam(m, `${L.id}.${k}`, tpl);
}

export function setForm(m, L, form) {
  L.form = form;
  setFormParams(m, L);
}

// ---------- Simulation ----------

export function compile(m) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const pv = (id) => m.params[id].value;
  const links = m.links;
  const stocks = m.nodes.filter((n) => n.kind === "stock");
  const vars = m.nodes.filter((n) => n.kind === "var");
  const pars = m.nodes.filter((n) => n.kind === "param");
  const mods = (Lid) => links.filter((M) => M.toLink === Lid);
  const incoming = (id) => links.filter((L) => !L.toLink && L.to === id && L.from !== id);

  const idx = {}, y0 = [], keys = [];
  for (const s of stocks) { idx[s.id] = y0.length; y0.push(pv(s.params.init)); keys.push(s.id); }
  for (const v of vars) if (loopOf(m, v.id)) {
    idx[`${v.id}#base`] = y0.length; y0.push(pv(v.params.base)); keys.push(`${v.id}#base`);
  }

  // Ordre de calcul des variables (une variable peut dépendre d'une autre).
  const order = [], mark = {};
  let cycle = null;
  const visit = (id) => {
    if (mark[id] === 2) return;
    if (mark[id] === 1) { cycle = id; return; }
    mark[id] = 1;
    for (const L of incoming(id)) {
      if (N[L.from].kind === "var") visit(L.from);
      for (const M of mods(L.id)) if (N[M.from].kind === "var") visit(M.from);
    }
    mark[id] = 2;
    order.push(id);
  };
  vars.forEach((v) => visit(v.id));
  if (cycle) throw new Error("Boucle entre variables sans stock : ajoutez un stock dans la boucle.");

  const ref0 = (id) => {
    const n = N[id];
    if (n.kind === "stock") return pv(n.params.init);
    if (n.kind === "var") return pv(n.params.base);
    return pv(n.params.valeur);
  };
  const fparams = (L) => Object.fromEntries(Object.entries(L.params).map(([k, pid]) => [k, pv(pid)]));
  const modFactor = (L, X, val) => {
    let f = 1;
    for (const M of mods(L.id)) f *= FORMES.modulation[M.form].f(X, val[M.from]);
    return f;
  };

  function evalAll(y) {
    const val = {}, base = {};
    for (const s of stocks) val[s.id] = y[idx[s.id]];
    for (const p of pars) val[p.id] = pv(p.params.valeur);
    for (const v of vars) base[v.id] = `${v.id}#base` in idx ? y[idx[`${v.id}#base`]] : pv(v.params.base);
    for (const id of order) {
      let x = base[id];
      for (const L of incoming(id)) {
        const src = Math.max(0, val[L.from]);
        x *= FORMES.facteur[L.form].f(src / ref0(L.from), fparams(L)) * modFactor(L, src, val);
      }
      val[id] = x;
    }
    return { val, base };
  }

  function rhs(t, y) {
    const { val, base } = evalAll(y);
    const dy = new Float64Array(y.length);
    for (const s of stocks) {
      const S = Math.max(0, val[s.id]);
      const h = 0.005 * ref0(s.id);
      let d = 0;
      for (const L of links) {
        if (L.toLink || L.to !== s.id) continue;
        if (L.from === s.id) d += pv(L.params.taux) * S * modFactor(L, S, val);
        else {
          const term = L.sign * val[L.from] * modFactor(L, val[L.from], val);
          d += term < 0 ? (term * S) / (S + h) : term;
        }
      }
      dy[idx[s.id]] = d;
    }
    for (const v of vars) {
      const L = loopOf(m, v.id);
      if (!L) continue;
      const B = base[v.id];
      dy[idx[`${v.id}#base`]] = pv(L.params.taux) * B * modFactor(L, B, val);
    }
    return dy;
  }

  return { y0, keys, rhs, evalAll };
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
    const { val } = sys.evalAll(y);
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
const texNum = (v) => fmtNum(v).replace(",", "{,}").replace(/ | /g, "\\,");

function texHelpers(m) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const ptex = (id) => m.params[id].tex;
  const baseTex = (n) => ptex(n.params.base);
  const valTex = (id) => {
    const n = N[id];
    return n.kind === "param" ? ptex(n.params.valeur) : n.tex;
  };
  const ref0Tex = (id) => {
    const n = N[id];
    if (n.kind === "stock") return ptex(n.params.init);
    if (n.kind === "var") return baseTex(n);
    return ptex(n.params.valeur);
  };
  // modulations d'une flèche : facteurs au numérateur / dénominateur
  const modsTex = (L, X) => {
    const num = [], den = [];
    for (const M of m.links.filter((M) => M.toLink === L.id)) {
      const P = valTex(M.from);
      if (M.form === "logistique") num.push(`\\left(1-\\frac{${X}}{${P}}\\right)`);
      else den.push(P);
    }
    return { num, den };
  };
  const product = (parts, den) => {
    const num = parts.filter(Boolean).join("\\,") || "1";
    return den.length ? `\\frac{${num}}{${den.join("\\,")}}` : num;
  };
  const factorTex = (L) => {
    const r = `\\frac{${valTex(L.from)}}{${ref0Tex(L.from)}}`;
    let f = r;
    if (L.form === "puissance") f = `\\left(${r}\\right)^{${ptex(L.params.alpha)}}`;
    if (L.form === "saturant") {
      const k = ptex(L.params.k);
      f = `\\frac{(1+${k})\\,${r}}{${k}+${r}}`;
    }
    const { num, den } = modsTex(L, valTex(L.from));
    return { parts: [f, ...num], den };
  };
  return { N, ptex, baseTex, valTex, modsTex, product, factorTex };
}

/** Les équations d'un nœud, en LaTeX (une ou deux lignes). */
export function equations(m, id) {
  const H = texHelpers(m);
  const n = H.N[id];
  if (!n) return [];
  if (n.kind === "param") return [`${H.ptex(n.params.valeur)} = ${texNum(m.params[n.params.valeur].value)}`];

  if (n.kind === "stock") {
    const terms = [];
    for (const L of m.links) {
      if (L.toLink || L.to !== id) continue;
      if (L.from === id) {
        const { num, den } = H.modsTex(L, n.tex);
        terms.push({ s: 1, t: H.product([H.ptex(L.params.taux), n.tex, ...num], den) });
      } else {
        const { num, den } = H.modsTex(L, H.valTex(L.from));
        terms.push({ s: L.sign, t: H.product([H.valTex(L.from), ...num], den) });
      }
    }
    terms.sort((a, b) => b.s - a.s); // les termes positifs d'abord
    let rhs = terms.map((x, i) => (i ? (x.s < 0 ? " - " : " + ") : x.s < 0 ? "-" : "") + x.t).join("");
    if (!rhs) rhs = "0";
    return [`\\frac{d${n.tex}}{dt} = ${rhs}`];
  }

  // variable
  const B = H.baseTex(n);
  const parts = [B], den = [];
  for (const L of m.links) {
    if (L.toLink || L.to !== id || L.from === id) continue;
    const f = H.factorTex(L);
    parts.push(...f.parts);
    den.push(...f.den);
  }
  const lines = [`${n.tex} = ${H.product(parts, den)}`];
  const loop = loopOf(m, id);
  if (loop) {
    const { num, den: d2 } = H.modsTex(loop, B);
    lines.push(`\\frac{d${B}}{dt} = ${H.product([H.ptex(loop.params.taux), B, ...num], d2)}`);
  }
  return lines;
}

/** Le système complet, pour l'export. */
export function systemTex(m) {
  const lines = [];
  for (const n of m.nodes.filter((n) => n.kind === "stock")) lines.push(...equations(m, n.id));
  for (const n of m.nodes.filter((n) => n.kind === "var")) lines.push(...equations(m, n.id));
  const params = Object.values(m.params).map((p) => `${p.tex} = ${p.pct ? texNum(p.value * 100) + "\\,\\%" : texNum(p.value)}`);
  return { lines, params };
}
