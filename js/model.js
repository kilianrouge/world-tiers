// La grammaire de World⅓.
//
// Deux briques :
//   - stock : il évolue selon une équation différentielle dX/dt = …, écrite au clavier ;
//   - variable : avec une boucle sur elle-même, elle évolue aussi (dC/dt = r C) ; sans boucle, elle se calcule
//     à chaque instant par une formule (P = C/(k R), la pression ; p = R_0/R, le prix). La boucle fait la différence.
// Une flèche A → B ne porte rien : elle rend A (et sa valeur initiale A_0, et dA/dt) disponible
// dans l'équation de B. Une boucle A → A rend A disponible dans sa propre équation (r C : la croissance).
// Les paramètres ne sont pas des briques : tout nom nouveau dans une équation en crée un, calibré
// et légendé d'après sa place dans l'équation (calibrage.js) ; il disparaît quand plus rien ne l'utilise.
// Règle : une grandeur (stock ou variable) ne devient jamais négative (termes négatifs × X/(X+h)).

import { LIB } from "./library.js";
import { integrate } from "./solver.js";
import { calibrate } from "./calibrage.js";
import { vocabulary, parse, toTex, toFn, refs, symboles, plainName, additifs, renommer } from "./expr.js";

export const T_END = 200;
export const DT_OUT = 0.5;
export const VERSION = 8;
const AUTO = "p:"; // préfixe des paramètres nés d'une équation : p:g, p:R_max

// ---------- Construction ----------

export function newModel() {
  return { v: VERSION, nodes: [], links: [], params: {}, seq: 1 };
}

export const getNode = (m, id) => m.nodes.find((n) => n.id === id);
export const getLink = (m, id) => m.links.find((l) => l.id === id);
/** La brique porte-t-elle une boucle sur elle-même ? */
export const aBoucle = (m, n) => m.links.some((L) => L.from === n.id && L.to === n.id);
/** Une grandeur qui évolue (dX/dt) : un stock, ou une variable qui a sa boucle. Sinon, une formule X = …. */
export const estEtat = (n, m) => n.kind === "stock" || (n.kind === "var" && aBoucle(m, n));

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
  if (kind === "stock") t.init = { tex: z, label: `${nom} initial(e)`, value: 100, min: 0, max: 1000, step: 5 };
  return t;
}

/** La place par défaut d'une brique de la bibliothèque, dans ce schéma. */
export const posDe = (m, L) => (L?.pos2 && getNode(m, "Y") ? L.pos2 : L?.pos);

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
    x: x ?? posDe(m, L)?.[0] ?? 0, y: y ?? posDe(m, L)?.[1] ?? 0, params: {}, expr: "" };
  if (L.kind === "var" && L.base) n.params.base = mkParam(m, `${id}.base`, L.base); // le prix, le coût : pas de valeur initiale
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

/**
 * Enlever la flèche A → B retire de l'équation de B les termes additifs qui nomment A (« - C » dans
 * dR/dt = g R (1 - R/R_max) - C). Si tous les termes nomment A, l'équation reste telle quelle (l'élève la reprend).
 * Renvoie les termes retirés (texte), ou [].
 */
export function removeLink(m, id) {
  const L = getLink(m, id);
  m.links = m.links.filter((x) => x.id !== id);
  const retires = L ? retirerTermes(m, L.from, L.to) : [];
  syncParams(m);
  return retires;
}

/** Coupe une équation tapée en termes additifs, au premier niveau : « a - b (c - d) + e » → ["a", "- b (c - d)", "+ e"]. */
export function decouperTermes(texte) {
  const out = [];
  let prof = 0, debut = 0, avant = "";
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (c === "(" || c === "[" || c === "{") prof++;
    else if (c === ")" || c === "]" || c === "}") prof--;
    else if ((c === "+" || c === "-") && prof === 0 && /[\p{L}\d_)\]}.]/u.test(avant)
      && !/\d[eE]$/.test(texte.slice(Math.max(0, i - 2), i))) {
      out.push(texte.slice(debut, i).trim());
      debut = i;
    }
    if (c !== " ") avant = c;
  }
  out.push(texte.slice(debut).trim());
  return out.filter(Boolean);
}

function retirerTermes(m, from, to) {
  const A = getNode(m, from), B = getNode(m, to);
  if (!A || !B || !B.expr || /\\[A-Za-z]|[{}]/.test(B.expr)) return [];
  const noms = [...new Set([...nomsDe(A.tex, m.params[A.params.init ?? A.params.base]?.tex), `d${plainName(A.tex)}/dt`])];
  const nomme = (t) => noms.some((w) => new RegExp(`(^|[^\\p{L}\\d_])${w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?![\\p{L}\\d_])`, "u").test(t));
  const termes = decouperTermes(B.expr);
  const gardes = termes.filter((t) => !nomme(t)), retires = termes.filter(nomme);
  if (!retires.length || !gardes.length) return [];
  B.expr = gardes.join(" ").replace(/^\+\s*/, "");
  return retires;
}

/** Supprime une brique et toutes les flèches qui la touchent. */
export function removeNode(m, id) {
  const n = getNode(m, id);
  if (!n) return;
  for (const L of m.links.filter((x) => x.from === id && x.to !== id)) retirerTermes(m, L.from, L.to);
  m.links = m.links.filter((L) => L.from !== id && L.to !== id);
  for (const pid of Object.values(n.params)) delete m.params[pid];
  m.nodes = m.nodes.filter((x) => x.id !== id);
  syncParams(m);
}

/**
 * Une brique en devient une autre de la bibliothèque (la consommation C devient la production Y) : même place,
 * mêmes flèches, même équation et mêmes réglages ; son nom change partout. Renvoie { node } ou { err }.
 */
export function renommerBrique(m, id, cle) {
  const n = getNode(m, id), L = LIB[cle], nom = plainName(L?.tex ?? "");
  if (!n || !L) return { err: "Brique introuvable." };
  if (getNode(m, cle) || m.nodes.some((x) => x !== n && plainName(x.tex) === nom)) return { err: `Le symbole ${nom} est déjà utilisé.` };
  if (m.params[AUTO + nom]) return { err: `${nom} est déjà le nom d'un paramètre : renommez-le d'abord.` };
  const pid = n.params.init ?? n.params.base, modele = L.init ?? L.base, slot = L.init ? "init" : "base";
  const res = reserves(m), ancien = plainName(n.tex);
  const textes = m.nodes.map((x) => renommer(x.expr, nodeVocabulary(m, x), { id, pid, ancien, reserves: res,
    nouveau: { nom, nom0: modele ? plainName(modele.tex) : nom } }));
  m.nodes.forEach((x, i) => { x.expr = textes[i]; });
  if (pid && m.params[pid]) {
    const P = m.params[pid];
    delete m.params[pid];
    n.params = {};
    if (modele) {
      n.params[slot] = `${cle}.${slot}`;
      m.params[`${cle}.${slot}`] = { ...P, tex: modele.tex, label: modele.label };
    }
  }
  Object.assign(n, { id: cle, lib: cle, tex: L.tex, nom: L.nom, kind: L.kind });
  for (const l of m.links) { if (l.from === id) l.from = cle; if (l.to === id) l.to = cle; }
  for (const P of Object.values(m.params)) if (P.brique === id) P.brique = cle;
  syncParams(m, null, { garder: true });
  return { node: n };
}

/** Les briques dont une flèche arrive sur id. */
export const entrees = (m, id) => m.links.filter((L) => L.to === id).map((L) => L.from);

/** Renvoie un message d'erreur (en français) si la flèche est impossible, sinon null. */
export function checkLink(m, spec) {
  const A = getNode(m, spec.from);
  if (!A) return "Commencez la flèche sur une brique.";
  const B = getNode(m, spec.to);
  if (!B) return "Terminez la flèche sur une brique.";
  if (A.id === B.id && A.kind !== "stock" && A.kind !== "var") return "Cette brique ne peut pas dépendre d'elle-même.";
  if (m.links.some((L) => L.from === A.id && L.to === B.id)) return "Cette flèche existe déjà.";
  return null;
}

export function addLink(m, spec) {
  const err = checkLink(m, spec);
  if (err) return { err };
  const L = { id: `L${m.seq++}`, from: spec.from, to: spec.to };
  m.links.push(L);
  syncParams(m); // une équation qui attendait cette flèche devient lisible : ses paramètres naissent
  return { link: L };
}

// ---------- Équations ----------

export const valeurInitiale = (m, n) => m.params[n.params.init ?? n.params.base]?.value ?? 1;

/**
 * Le vocabulaire de l'équation de n : les briques dont une flèche arrive sur n (n lui-même s'il a
 * sa boucle), leurs valeurs initiales et leurs dérivées, les paramètres.
 * Les paramètres absents de l'équation ne sont proposés que par l'autocomplétion (discret).
 */
export function nodeVocabulary(m, n) {
  const ent = entrees(m, n.id);
  const ids = [...new Set([...(ent.includes(n.id) ? [n.id] : []), ...ent])];
  const uniq = ids.map((id) => getNode(m, id)).filter(Boolean);
  const syms = uniq.flatMap((x) => {
    const p0 = x.params.init ?? x.params.base;
    return [{ id: x.id, tex: x.tex }, ...(p0 && m.params[p0] ? [{ id: x.id, pid: p0, tex: m.params[p0].tex }] : [])];
  });
  const autos = Object.keys(m.params).filter((k) => k.startsWith(AUTO));
  const ders = uniq.filter((x) => estEtat(x, m) && x.id !== n.id).map((x) => x.id);
  const voc = vocabulary([...syms, ...autos.map((pid) => ({ pid, tex: m.params[pid].tex }))], ders);
  const ecrits = new Set(autos.filter((pid) => ecritDans(n.expr, pid)));
  for (const v of voc) if (v.ref.pid?.startsWith(AUTO) && !ecrits.has(v.ref.pid)) v.discret = true;
  return voc;
}

/** Le nom du paramètre figure-t-il, écrit en toutes lettres, dans le texte de l'équation ? */
const ecritDans = (expr, pid) =>
  new RegExp(`(^|[^\\p{L}\\d_])${pid.slice(AUTO.length).replace(/_/g, "_?")}(?![\\p{L}\\d_])`, "u").test(expr ?? "");

/**
 * Les noms réservés aux briques (et à leurs valeurs initiales) : jamais pris pour un paramètre nouveau.
 * Ceux de la bibliothèque le restent même hors du schéma : une équation qui cite R, une fois R supprimée,
 * devient incorrecte au lieu de faire de R un paramètre.
 */
const nomsDe = (tex, t0) => [tex, t0].filter(Boolean).flatMap((t) => [plainName(t), plainName(t).replace(/_/g, "")]);
export function reserves(m) {
  const out = new Set();
  for (const n of m.nodes) nomsDe(n.tex, m.params[n.params.init ?? n.params.base]?.tex).forEach((x) => out.add(x));
  for (const L of Object.values(LIB)) if (!L.libre) nomsDe(L.tex, (L.init ?? L.base)?.tex).forEach((x) => out.add(x));
  return out;
}

/** Le message quand on tape le nom d'une brique qui n'est pas reliée à n. */
function pasRelie(m, n) {
  return (w) => {
    const B = m.nodes.find((x) => nomsDe(x.tex, m.params[x.params.init ?? x.params.base]?.tex).includes(w));
    if (!B) {
      const L = Object.values(LIB).find((x) => !x.libre && nomsDe(x.tex, (x.init ?? x.base)?.tex).includes(w));
      return L ? `« ${w} » (${L.nom.toLowerCase()}) n'est pas dans le schéma.` : `« ${w} » : nom inconnu.`;
    }
    if (B.id === n.id) return `« ${w} » n'est pas disponible dans sa propre équation : tracez une boucle de ${n.nom.toLowerCase()} sur elle-même${
      n.kind === "var" ? " (elle évoluera alors selon dX/dt)" : ""}.`;
    return `« ${w} » n'est pas relié à ${n.nom.toLowerCase()} : tracez une flèche de ${B.nom.toLowerCase()} vers ${n.nom.toLowerCase()}.`;
  };
}

/** Analyse l'équation d'une brique : { e } (null si vide) ou { err }. Les noms nouveaux y sont des paramètres. */
export function parseNode(m, n) {
  try {
    return { e: parse(n.expr ?? "", nodeVocabulary(m, n), { nouveaux: true, reserves: reserves(m), pasRelie: pasRelie(m, n) }) };
  } catch (x) { return { err: x.message }; }
}

export function setEquation(m, n, text) {
  n.expr = text;
  syncParams(m, n);
}

/** Les paramètres que l'équation de n utilise. */
export const paramsDe = (m, n) => refs(parseNode(m, n).e).filter((r) => r.pid).map((r) => r.pid);

/** L'équation de n fait-elle intervenir la brique id ? */
export function utilise(m, n, id) {
  const { e } = parseNode(m, n);
  return refs(e).some((r) => r.id === id || r.der === id);
}

// ---------- Paramètres automatiques ----------

/** Les paramètres automatiques utilisés par au moins une équation. */
export function usedParams(m) {
  const used = new Set();
  for (const n of m.nodes) for (const r of refs(parseNode(m, n).e)) if (r.pid?.startsWith(AUTO)) used.add(r.pid);
  return used;
}

// ce qu'un paramètre garde de sa place : calibrage, réglage de l'élève, proposition d'Albert
const reglage = (P) => Object.fromEntries(["value", "min", "max", "step", "pct", "label", "sur", "touche", "albert"]
  .filter((k) => P[k] !== undefined).map((k) => [k, P[k]]));

/**
 * Crée les paramètres des noms nouveaux et retire ceux qu'aucune équation n'utilise plus.
 * Légende, valeur et plage suivent la place du paramètre dans l'équation (calibrage.js) : s'il change de
 * place, il est recalibré ; à la même place, il garde le réglage de l'élève (curseur, valeur saisie).
 * Un paramètre cité par plusieurs briques (e dans Q et dans R) suit celle où il est né, tant qu'elle le cite.
 * garder : une brique vient de changer de nom ; les places sont relues, les réglages gardés.
 */
export function syncParams(m, nFirst = null, { garder = false } = {}) {
  const noeuds = {};
  for (const n of m.nodes) {
    const lib = n.lib && LIB[n.lib], ref = lib && (lib.ref ?? (lib.init ?? lib.base)?.value);
    noeuds[n.id] = { nom: n.nom, kind: n.kind, x0: estEtat(n, m) ? valeurInitiale(m, n) : null, ref, rapport: lib?.rapport,
      part: lib?.part, minimum: lib?.minimum, delai: lib?.delai, exposant: lib?.exposant };
  }
  const nodes = [...m.nodes];
  if (nFirst) nodes.sort((a, b) => (b === nFirst) - (a === nFirst));
  const vus = new Set(), apres = [];
  const caler = (B, e, s, pid) => {
    // sous : des grandeurs fixées à une autre valeur que leur valeur de départ (calibrage d'un frein)
    const get = (p, sous = {}) => (r) => r.der ? 0 : r.pid === pid ? p : r.pid ? m.params[r.pid]?.value ?? 1
      : r.id in sous ? sous[r.id] : estEtat(getNode(m, r.id), m) ? valeurInitiale(m, getNode(m, r.id)) : 1;
    const c = calibrate({ e, pid, noeuds, val: (x, sous) => { const fn = toFn(x); return (p) => fn(get(p, sous)); },
      B: { id: B.id, nom: B.nom, kind: B.kind, inter: !estEtat(B, m), x0: noeuds[B.id].x0, taux: LIB[B.lib]?.taux, perte: LIB[B.lib]?.perte, apport: LIB[B.lib]?.apport, coef: LIB[B.lib]?.coef, induit: LIB[B.lib]?.induit } });
    poser(pid, s.tex, c, B.id);
  };
  const lues = nodes.map((B) => [B, parseNode(m, B).e]).filter(([, e]) => e);
  const cite = (id, pid) => lues.some(([B, e]) => B.id === id && symboles(e).some((s) => s.ref?.pid === pid));
  for (const [B, e] of lues) {
    for (const s of symboles(e)) {
      const pid = s.ref?.pid;
      if (!pid?.startsWith(AUTO) || vus.has(pid)) continue;
      const ne = m.params[pid]?.brique; // la brique où il est né
      if (ne && ne !== B.id && cite(ne, pid)) continue;
      vus.add(pid);
      // un nouveau paramètre réglé par l'ampleur de son terme attend que les autres aient leur valeur
      if (!m.params[pid]) apres.push([B, e, s, pid]);
      else caler(B, e, s, pid);
    }
  }
  for (const [B, e, s, pid] of apres) caler(B, e, s, pid);
  // un paramètre calé avant ses voisins du même terme (s et t dans s t R) est recalé une fois tous connus, s'il n'est pas sûr
  for (const [B, e, s, pid] of apres) if (!m.params[pid].sur) { delete m.params[pid]; caler(B, e, s, pid); }

  function poser(pid, tex, c, brique) {
    const P = m.params[pid];
    if (!P) m.params[pid] = { tex, ...c, auto: true, brique };
    else if (garder) Object.assign(P, { role: c.role, label: c.label, sur: c.sur, fixe: c.fixe, brique, memo: undefined, ...(P.albert ? { albert: c.role } : {}) });
    else if (P.role !== c.role) {
      // une autre place, un autre paramètre : nouveau calibrage, même si l'élève avait réglé l'ancien.
      // Chaque place garde son réglage : revenir à l'ancienne forme (une frappe en cours) le retrouve.
      const memo = { ...(P.memo ?? {}), ...(P.role ? { [P.role]: reglage(P) } : {}) };
      m.params[pid] = { tex, ...c, ...(memo[c.role] ?? {}), auto: true, brique, memo };
    } else Object.assign(P, { brique }, P.albert ? {} : { label: c.label, sur: c.sur }, { fixe: c.fixe });
  }
  // une équation en cours de frappe (incomplète) garde les paramètres qu'elle nomme
  const used = usedParams(m);
  const enCours = m.nodes.filter((n) => parseNode(m, n).err).map((n) => n.expr);
  for (const pid of Object.keys(m.params)) {
    if (!pid.startsWith(AUTO) || used.has(pid) || enCours.some((x) => ecritDans(x, pid))) continue;
    delete m.params[pid];
  }
}

// ---------- Simulation ----------

export function compile(m) {
  const N = Object.fromEntries(m.nodes.map((n) => [n.id, n]));
  const pv = (id) => m.params[id]?.value ?? NaN;
  const etat = (n) => estEtat(n, m);
  const states = m.nodes.filter(etat), auxs = m.nodes.filter((n) => !etat(n));
  const idx = {}, y0 = [];
  for (const n of states) { idx[n.id] = y0.length; y0.push(valeurInitiale(m, n)); }

  const termes = {}, formule = {}, depDer = {}, depAux = {}, bad = [];
  for (const n of m.nodes) {
    termes[n.id] = []; depDer[n.id] = new Set(); depAux[n.id] = new Set();
    const { e, err } = parseNode(m, n);
    if (err || refs(e).some((r) => r.pid && !m.params[r.pid])) { bad.push(n.id); continue; }
    if (!e) continue;
    for (const r of refs(e)) {
      if (r.der) depDer[n.id].add(r.der);
      if (r.id && N[r.id] && !etat(N[r.id])) depAux[n.id].add(r.id);
    }
    if (etat(n)) termes[n.id] = additifs(e).map(({ e: t, s }) => ({ f: toFn(t), s }));
    else formule[n.id] = toFn(e);
  }

  // Ordre de calcul : les variables calculées d'après celles dont elles dépendent ;
  // les dérivées d'après celles qu'elles citent (C/R dR/dt demande dR/dt avant dC/dt).
  const trier = (ids, deps, err) => {
    const order = [], mark = {};
    const visit = (id, chemin) => {
      if (mark[id] === 2) return;
      if (mark[id] === 1) throw new Error(err([...chemin.slice(chemin.indexOf(id)), id]));
      mark[id] = 1;
      for (const d of deps[id]) if (ids.includes(d)) visit(d, [...chemin, id]);
      mark[id] = 2;
      order.push(id);
    };
    ids.forEach((id) => visit(id, []));
    return order;
  };
  const noms = (ids) => [...new Set(ids)].map((id) => N[id].nom.toLowerCase()).join(" et ");
  const ordreAux = trier(auxs.map((n) => n.id), depAux,
    (c) => `Les variables ${noms(c)} se calculent l'une par l'autre : calculez-en une sans l'autre, ou tracez une boucle sur l'une d'elles pour qu'elle évolue (dX/dt).`);
  const ordre = trier(states.map((n) => n.id), depDer,
    () => "Dérivées qui dépendent les unes des autres en boucle : simplifiez une équation.");

  // valeurs de toutes les briques ; les variables calculées lisent les grandeurs ramenées à ≥ 0 ;
  // une variable sans boucle ni formule garde sa valeur initiale (C = C_0 au départ)
  // un stock épuisé vaut, pour les autres équations, un milliardième de son départ et non zéro : C/(e S) reste un nombre
  const plancher = Object.fromEntries(states.filter((n) => n.kind === "stock").map((n) => [n.id, 1e-9 * Math.max(0, valeurInitiale(m, n))]));
  const lu = (id, x) => Math.max(plancher[id] ?? 0, x);
  function valeurs(y, brut = false) {
    const v = {};
    for (const n of states) v[n.id] = brut ? y[idx[n.id]] : Math.max(0, y[idx[n.id]]);
    const get = (r) => (r.pid ? pv(r.pid) : r.der ? 0 : etat(N[r.id]) ? lu(r.id, v[r.id]) : v[r.id]);
    for (const id of ordreAux) v[id] = formule[id] ? formule[id](get) : N[id].params.base ? pv(N[id].params.base) : 0;
    return v;
  }

  function rhs(t, y) {
    const v = valeurs(y);
    const dy = new Float64Array(y.length), der = {};
    for (const id of ordre) {
      const get = (r) => (r.der ? der[r.der] : r.pid ? pv(r.pid) : r.id === id ? v[id] : r.id in idx ? lu(r.id, v[r.id]) : v[r.id]);
      // h : une petite part de la valeur initiale (ou de la bibliothèque, si l'élève a mis 0)
      const lib = N[id].lib && LIB[N[id].lib], ref = lib && (lib.init ?? lib.base)?.value;
      // (pour une variable, h infime : la règle n'agit qu'au voisinage de zéro)
      const S = v[id], h = (N[id].kind === "stock" ? 0.005 : 1e-6) * (Math.abs(pv(N[id].params.init ?? N[id].params.base)) || ref || 1);
      let d = 0;
      for (const { f, s } of termes[id]) {
        const x = s * f(get);
        d += x < 0 ? (x * S) / (S + h) : x;
      }
      der[id] = d;
      dy[idx[id]] = d;
    }
    return dy;
  }

  return { y0, idx, rhs, valeurs, bad };
}

/**
 * Simule le modèle : renvoie t, la série de chaque brique, et les briques dont l'équation est incorrecte.
 * depart : { id → valeur } fait partir une grandeur d'une autre valeur, sans toucher à son paramètre X_0 (S_0
 * reste le niveau d'origine dans g (S_0 - S) quand la ressource est déjà entamée).
 */
export function simulate(m, { depart = {}, tEnd = T_END } = {}) {
  const sys = compile(m);
  for (const [id, v] of Object.entries(depart)) if (id in sys.idx) sys.y0[sys.idx[id]] = v;
  const { t, Y } = integrate(sys.rhs, sys.y0, { tEnd, dtOut: DT_OUT });
  const series = {};
  for (const n of m.nodes) series[n.id] = new Float64Array(t.length);
  const y = new Float64Array(sys.y0.length);
  for (let j = 0; j < t.length; j++) {
    for (let i = 0; i < y.length; i++) y[i] = Y[i][j];
    const v = sys.valeurs(y, true);
    for (const n of m.nodes) series[n.id][j] = v[n.id];
  }
  return { t, series, bad: sys.bad };
}

/**
 * Le signe de chaque flèche (boucles comprises) : celui de l'effet de la source sur l'équation de la
 * cible, au départ. Une flèche dont la cible n'utilise pas la source est « inutile » : disponible,
 * pas encore employée.
 */
export function polarites(m) {
  const signes = {}, inutiles = new Set(), boucles = [];
  let sys;
  try { sys = compile(m); } catch { return { signes, inutiles: new Set(m.links.map((L) => L.id)), boucles }; }
  const v0 = sys.valeurs(Float64Array.from(sys.y0));
  // Si l'équation cite dA/dt (C/R dR/dt : C suit R), c'est le signe du coefficient de dA/dt qui compte.
  const effet = (B, A) => {
    const { e } = parseNode(m, B);
    if (!e) return 0;
    const parDer = A !== B.id && refs(e).some((r) => r.der === A);
    const f = toFn(e), x = parDer ? 0 : v0[A] ?? 0, eps = 1e-6 * (Math.abs(x) + 1);
    const get = (dx) => (r) => (r.der ? (parDer && r.der === A ? x + dx : 0) : r.pid ? m.params[r.pid]?.value ?? NaN
      : r.id === A && !parDer ? x + dx : v0[r.id]);
    const d = f(get(eps)) - f(get(-eps));
    return isFinite(d) && Math.abs(d) > 1e-12 * (1 + Math.abs(f(get(0)))) ? Math.sign(d) : 0;
  };
  for (const L of m.links) {
    const B = getNode(m, L.to);
    if (B && parseNode(m, B).err) continue; // équation en cours d'écriture : on ne juge pas la flèche
    // la boucle d'une variable la fait évoluer (dC/dt = b), même si son équation ne la cite pas
    if (B && L.from === L.to && B.kind === "var" && (B.expr ?? "").trim() && !utilise(m, B, L.from)) { signes[L.id] = 0; continue; }
    if (!B || !utilise(m, B, L.from)) { inutiles.add(L.id); continue; }
    signes[L.id] = effet(B, L.from);
  }
  return { signes, inutiles, boucles };
}

// ---------- Équations en LaTeX ----------

// trois chiffres significatifs : 0,001 ne s'affiche jamais « 0 »
export const fmtNum = (v, pct = false) => {
  const x = pct ? v * 100 : v, a = Math.abs(x);
  const t = a === 0 ? "0" : a >= 100 ? x.toLocaleString("fr-FR", { maximumFractionDigits: 0 })
    : x.toLocaleString("fr-FR", { maximumSignificantDigits: 3 });
  return pct ? `${t} %` : t;
};
const texNum = (v) => fmtNum(v).replace(",", "{,}").replace(/ | /g, "\\,");
const texVal = (p) => (p.pct ? `${texNum(p.value * 100)}\\,\\%` : texNum(p.value));

/** Couleurs des symboles : grandeurs en pétrole, paramètres (et valeurs initiales) en ocre. */
export const COULEURS = { grandeur: "#04474E", param: "#8A6D0B" };
export const enCouleur = (s) => `\\textcolor{${s.ref?.pid ? COULEURS.param : COULEURS.grandeur}}{${s.tex}}`;

/** L'équation d'une brique : dX/dt = … pour un stock ou une variable, Y = … pour une intermédiaire. */
export function equations(m, id, st = null) {
  const n = getNode(m, id);
  if (!n) return [];
  const { e, err } = parseNode(m, n);
  // une variable sans boucle ni formule garde sa valeur initiale : C = C_0
  const base = !estEtat(n, m) && n.params.base && m.params[n.params.base];
  const rhs = err ? "\\boxed{?}" : e ? toTex(e, st) : base ? base.tex : "0";
  const X = st ? st({ tex: n.tex, ref: { id } }) : n.tex;
  return [estEtat(n, m) ? `\\frac{d${X}}{dt} = ${rhs}` : `${X} = ${rhs}`];
}

/** Le système complet, pour l'export (st : couleurs pour l'affichage). */
export function systemTex(m, st = null) {
  const lines = [];
  // les stocks, puis les variables qui évoluent, puis celles qui se calculent
  const rang = (n) => (n.kind === "stock" ? 0 : estEtat(n, m) ? 1 : 2);
  for (const k of [0, 1, 2]) for (const n of m.nodes.filter((n) => rang(n) === k)) lines.push(...equations(m, n.id, st));
  const used = usedParams(m);
  const params = Object.entries(m.params).filter(([k]) => !k.startsWith(AUTO) || used.has(k)).map(([, p]) => `${p.tex} = ${texVal(p)}`);
  return { lines, params };
}

// ---------- Modèles enregistrés avant la version 6 ----------

/**
 * Version 5 : chaque flèche portait un terme, et l'on reliait une brique à une flèche.
 * Les termes arrivant sur une brique deviennent son équation ; une brique reliée à une flèche
 * devient une flèche vers la cible de celle-ci.
 */
export function migrer(old) {
  if (old?.v === 7 && Array.isArray(old.nodes)) return depuis7(old);
  if (old?.v === 6 && Array.isArray(old.nodes)) return depuis6(old);
  if (old?.v !== 5 || !Array.isArray(old.nodes)) return null;
  const m = { v: 6, nodes: old.nodes.map((n) => ({ ...n, expr: "" })), links: [], params: old.params ?? {}, seq: old.seq ?? 1 };
  const fleche = (a, b) => {
    if (a && b && getNode(m, a) && getNode(m, b) && !m.links.some((x) => x.from === a && x.to === b))
      m.links.push({ id: `L${m.seq++}`, from: a, to: b });
  };
  for (const L of old.links ?? []) {
    if (L.toLink) { fleche(L.from, old.links.find((H) => H.id === L.toLink)?.to); continue; }
    fleche(L.from, L.to);
    const n = getNode(m, L.to), t = (L.expr ?? "").trim();
    if (!n || !t) continue;
    n.expr = !n.expr ? t : t.startsWith("-") ? `${n.expr} - ${t.slice(1).trim()}` : `${n.expr} + ${t}`;
  }
  return depuis6(m);
}

/**
 * Version 6 : une variable évoluait toujours (dX/dt), et la variable intermédiaire était un type à part.
 * La variable intermédiaire devient une variable (sans boucle : une formule) ; une variable qui avait une
 * équation sans boucle reçoit sa boucle, pour garder dX/dt.
 */
function depuis6(old) {
  const m = { ...old, v: 7, nodes: old.nodes.map((n) => ({ ...n, kind: n.kind === "aux" ? "var" : n.kind })),
    links: [...(old.links ?? [])], seq: old.seq ?? 1 };
  for (const n of old.nodes) {
    if (n.kind !== "var" || !(n.expr ?? "").trim() || m.links.some((L) => L.from === n.id && L.to === n.id)) continue;
    m.links.push({ id: `L${m.seq++}`, from: n.id, to: n.id });
  }
  return depuis7(m);
}

/**
 * Version 7 : la ressource s'appelait R (R est maintenant l'extraction, S la ressource), et la bibliothèque avait
 * un prix et un coût d'extraction : ces briques restent, comme des briques créées par l'élève.
 */
function depuis7(old) {
  const m = { ...JSON.parse(JSON.stringify(old)), v: VERSION };
  for (const n of m.nodes) if (n.lib && (!LIB[n.lib] || (n.lib === "R" && n.kind !== "stock"))) n.lib = null;
  const R = m.nodes.find((n) => n.lib === "R");
  if (R && renommerBrique(m, R.id, "S").err) R.lib = null; // S est déjà pris : la ressource garde son nom
  syncParams(m, null, { garder: true });
  return m;
}
