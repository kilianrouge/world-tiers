// World⅓ : assemblage de l'interface.

import { LIB } from "./library.js";
import { simulate, addNode, addLink, getNode, getLink, linkKind, removeNode, removeLink,
  equations, systemTex, fmtNum, initialModel, loopOf, VERSION, parseLink, setExpr, linkVocabulary, usedParams, syncParams } from "./model.js";
import { NOMS_FONCTIONS } from "./expr.js";
import { MISSIONS, ETOILES, evaluer, silhouette } from "./objectifs.js";
import { createCanvas } from "./canvas.js";
import { drawChart } from "./chart.js";
import { shareUrl, readHash, latexDocument, download } from "./share.js";
import { icone, poserIcones } from "./icones.js";

const KEY = `world-tiers:modele:v${VERSION}`;
const KEY_MODE = "world-tiers:mode";
const KEY_PARCOURS = "world-tiers:parcours:v1";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mobile = () => matchMedia("(max-width: 860px)").matches;

// Le mode peut être imposé par l'enseignant dans le lien : ?mode=guide ou ?mode=libre.
const modeImpose = ["guide", "libre"].includes(new URLSearchParams(location.search).get("mode"))
  ? new URLSearchParams(location.search).get("mode") : null;

const S = {
  m: null, sel: null, res: null, ghost: null, err: null, hist: [], fut: [],
  tool: "select", params: false,
  mode: modeImpose ?? (localStorage.getItem(KEY_MODE) === "libre" ? "libre" : "guide"),
};

const tex = (s, display = false) =>
  window.katex ? window.katex.renderToString(s, { throwOnError: false, displayMode: display, strict: false,
    trust: (c) => c.command === "\\htmlData" }) : `<code>${s}</code>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const TYPES = {
  stock: { nom: "Stock", aide: "S'accumule au fil du temps : une ressource, un capital." },
  var: { nom: "Variable", aide: "Croît d'elle-même ou suit d'autres grandeurs : une consommation, un prix." },
};
const KINDS = { boucle: "Boucle", terme: "Flèche vers un stock", facteur: "Flèche vers une variable", modulation: "Brique reliée à une flèche" };


// ---------- état ----------

let toastTimer = null;
function toast(msg, duree = 2200) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("vu");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("vu"), duree);
}

function load() {
  try {
    const h = readHash();
    if (h) {
      history.replaceState(null, "", location.pathname + location.search);
      setTimeout(() => toast("Modèle partagé chargé."), 300);
      return h;
    }
  } catch {
    setTimeout(() => toast("Ce lien de partage est invalide : on repart de zéro."), 300);
  }
  try {
    const m = JSON.parse(localStorage.getItem(KEY));
    if (m?.v === VERSION && Array.isArray(m.nodes)) { syncParams(m); return m; }
  } catch { /* stockage indisponible */ }
  return initialModel();
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S.m)); } catch { /* rien */ } };
const snapshot = () => {
  S.hist.push(JSON.stringify(S.m));
  if (S.hist.length > 80) S.hist.shift();
  S.fut = [];
};
const kindsOf = (m) => Object.fromEntries(m.links.map((L) => [L.id, linkKind(m, L)]));
const renderCanvas = () => cv.render(S.m, S.sel, kindsOf(S.m), new Set(S.res?.bad ?? []));

function recompute() {
  try { S.res = simulate(S.m); S.err = null; } catch (e) { S.res = null; S.err = e.message; }
  verifierMission();
}

// ---------- parcours (mode guidé) ----------

// Progression : mission courante, missions accomplies, étoiles, indices déjà montrés.
// L'enseignant peut faire commencer à une mission : ?mission=5.
function chargerParcours() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY_PARCOURS)); } catch { /* rien */ }
  p = { n: 0, faits: [], etoiles: [], indices: {}, replie: false, ...(p ?? {}) };
  const q = +new URLSearchParams(location.search).get("mission");
  if (q >= 1 && q <= MISSIONS.length) p.n = q - 1;
  p.n = Math.min(Math.max(0, p.n), MISSIONS.length - 1);
  return p;
}
const sauverParcours = () => { try { localStorage.setItem(KEY_PARCOURS, JSON.stringify(S.parcours)); } catch { /* rien */ } };

let reussite = false;
function verifierMission() {
  if (S.mode !== "guide" || !S.parcours) return;
  const P = S.parcours, M = MISSIONS[P.n];
  const r = evaluer(S.m, S.res, P.n);
  if (r.mission && !P.faits.includes(M.id)) { P.faits.push(M.id); reussite = true; }
  const neuves = r.etoiles.filter((e) => !P.etoiles.includes(e));
  if (neuves.length) {
    P.etoiles.push(...neuves);
    toast(`Étoile trouvée : ${ETOILES.find((e) => e.id === neuves[0]).titre.toLowerCase()}.`);
  }
  if (reussite || neuves.length) sauverParcours();
  renderMission();
}

function renderMission() {
  const box = $("#mission");
  const P = S.parcours;
  box.hidden = S.mode !== "guide" || !P;
  if (box.hidden) return;
  const M = MISSIONS[P.n], fait = P.faits.includes(M.id), nIndices = P.indices[M.id] ?? 0;
  const atteinte = (k) => k <= P.n || P.faits.includes(MISSIONS[k - 1]?.id);
  const pas = MISSIONS.map((X, k) => `<button type="button" data-aller="${k}" class="${P.faits.includes(X.id) ? "fait" : ""}${k === P.n ? " courant" : ""}"
    title="${esc(X.titre)}" aria-label="Mission ${k + 1}" ${atteinte(k) ? "" : "disabled"}></button>`).join("");
  const etoiles = ETOILES.map((e) => P.etoiles.includes(e.id) ? `<span title="${esc(e.titre)}">${icone("etoile", "plein")}</span>`
    : `<span title="Étoile à découvrir">${icone("etoile")}</span>`).join("");
  box.classList.toggle("accomplie", fait);
  box.innerHTML = `<header class="mission-tete">
      <span class="mission-num">Mission ${P.n + 1} / ${MISSIONS.length}</span>
      <span class="mission-pas">${pas}</span>
      <span class="mission-etoiles" aria-label="${P.etoiles.length} étoile(s) sur ${ETOILES.length}">${etoiles}</span>
      <button class="icone-btn" data-replier aria-label="${P.replie ? "Déplier" : "Replier"} la mission">${icone(P.replie ? "deplier" : "replier")}</button>
    </header>
    ${P.replie ? "" : `<div class="mission-corps">${silhouette(M.forme)}
      <div><p class="mission-titre">${esc(M.titre)}</p><p class="mission-detail">${esc(M.detail)}</p></div></div>
    ${nIndices ? `<ol class="indices">${M.indices.slice(0, nIndices).map((h) => `<li>${esc(h)}</li>`).join("")}</ol>` : ""}
    <footer class="mission-pied">${fait
      ? `<span class="mission-ok">${icone("coche")}Mission accomplie</span><p class="mission-ensuite">${esc(M.ensuite)}</p>
         ${P.n < MISSIONS.length - 1 ? `<button class="btn principal" data-suivante>Mission suivante</button>`
           : `<button class="btn" data-recommencer>Reprendre le parcours au début</button>`}`
      : nIndices < M.indices.length ? `<button class="btn lien" data-indice>${nIndices ? "Un autre indice" : "Un indice"}</button>` : ""}
    </footer>`}`;
  if (reussite) { box.classList.remove("reussie"); void box.offsetWidth; box.classList.add("reussie"); reussite = false; }
  const aller = (k) => { P.n = k; sauverParcours(); verifierMission(); };
  $("[data-replier]", box).addEventListener("click", () => { P.replie = !P.replie; sauverParcours(); renderMission(); });
  $("[data-indice]", box)?.addEventListener("click", () => { P.indices[M.id] = nIndices + 1; sauverParcours(); renderMission(); });
  $("[data-suivante]", box)?.addEventListener("click", () => aller(P.n + 1));
  $("[data-recommencer]", box)?.addEventListener("click", () => { P.faits = []; aller(0); });
  $$("[data-aller]", box).forEach((b) => b.addEventListener("click", () => aller(+b.dataset.aller)));
}

function refresh() {
  if (S.sel?.type === "node" && !getNode(S.m, S.sel.id)) S.sel = null;
  if (S.sel?.type === "link" && !getLink(S.m, S.sel.id)) S.sel = null;
  recompute();
  renderCanvas();
  renderPanel();
  renderParams();
  $("#btn-annuler").disabled = !S.hist.length;
  $("#btn-retablir").disabled = !S.fut.length;
  save();
}

function select(sel) {
  S.sel = sel;
  S.ghost = null;
  renderCanvas();
  renderPanel();
}

function undo() {
  const last = S.hist.pop();
  if (!last) return;
  S.fut.push(JSON.stringify(S.m));
  S.m = JSON.parse(last);
  S.ghost = null;
  refresh();
}
function redo() {
  const next = S.fut.pop();
  if (!next) return;
  S.hist.push(JSON.stringify(S.m));
  S.m = JSON.parse(next);
  S.ghost = null;
  refresh();
}

// ---------- mode guidé / libre ----------

function setMode(mode) {
  if (modeImpose) mode = modeImpose;
  S.mode = mode;
  if (!modeImpose) localStorage.setItem(KEY_MODE, mode);
  $$("#mode [data-mode]").forEach((b) => {
    b.setAttribute("aria-checked", b.dataset.mode === mode);
    b.disabled = !!modeImpose;
  });
  verifierMission();
  $("#mode").title = modeImpose ? "Mode fixé par l'enseignant"
    : mode === "guide" ? "Guidé : on ajoute les briques de la bibliothèque" : "Libre : on crée aussi ses propres briques";
}

// ---------- outils ----------

const CONSIGNES = {
  select: "",
  link: "Tirez d'une brique à une autre · revenez dessus : boucle · lâchez sur une flèche : son symbole y devient disponible",
};
let consigneTimer = null;
function setTool(t) {
  S.tool = t;
  cv.setTool(t);
  $$(".outil[data-outil]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.outil === t));
  const c = $("#consigne-outil");
  if (CONSIGNES[t]) c.textContent = CONSIGNES[t];
  c.classList.toggle("vu", !!CONSIGNES[t]);
  clearTimeout(consigneTimer);
  if (CONSIGNES[t]) consigneTimer = setTimeout(() => c.classList.remove("vu"), 2500);
}

// Paramètres apparus depuis « avant » : la barre des curseurs s'ouvre et on les annonce.
const autoKeys = () => Object.keys(S.m.params).filter((k) => k.startsWith("p:"));
function annoncerParams(avant) {
  const neufs = autoKeys().filter((k) => !avant.includes(k));
  if (!neufs.length) return false;
  S.params = true;
  const p = S.m.params[neufs[0]];
  toast(neufs.length === 1 ? `Nouveau paramètre ${p.tex.replace(/[\\{}]/g, "")} : ${p.label.toLowerCase()}`
    : `${neufs.length} nouveaux paramètres, réglables en bas.`);
  return true;
}

function onLink(spec) {
  const before = JSON.stringify(S.m), avant = autoKeys();
  const r = addLink(S.m, spec);
  if (r.err) { toast(r.err); return; }
  S.hist.push(before);
  S.fut = [];
  S.sel = { type: "link", id: spec.toLink ?? r.link.id };
  const A = getNode(S.m, spec.from), B = spec.to && getNode(S.m, spec.to);
  // Une flèche A → B s'ajoute à la croissance de B : pour la freiner, A doit être reliée à la boucle de B.
  const conseil = B && spec.from !== spec.to && loopOf(S.m, B.id)
    ? `Cette flèche s'ajoute à la boucle de ${B.nom.toLowerCase()}. Pour que ${A.nom.toLowerCase()} freine sa croissance, tirez plutôt un lien de ${A.nom.toLowerCase()} jusqu'à la boucle.`
    : null;
  if (conseil) { annoncerParams(avant); toast(conseil, 6000); }
  else if (!annoncerParams(avant) && spec.toLink) {
    const T = getLink(S.m, spec.toLink);
    toast(`${A.nom} : symbole disponible dans le terme de ${T.from === T.to ? "la boucle" : "la flèche"}.`);
  }
  S.ghost = null;
  refresh();
}

function deleteSelection() {
  if (!S.sel) return;
  snapshot();
  if (S.sel.type === "node") removeNode(S.m, S.sel.id); else removeLink(S.m, S.sel.id);
  S.sel = null;
  refresh();
}

function insets() {
  const insp = $("#inspecteur");
  const open = !insp.hidden;
  if (mobile()) return { top: 60, right: 12, bottom: (open ? insp.getBoundingClientRect().height : 0) + 60, left: 12 };
  return { top: 70, right: (open ? insp.getBoundingClientRect().width + 28 : 0) + 20, bottom: 64, left: 20 };
}

const cv = createCanvas($("#canvas"), {
  onSelect: select,
  onLink,
  onMoved: () => save(),
  onHint: toast,
  onAddAt: (p) => openAddDialog(p),
  insets,
});

// ---------- ajout d'une brique ----------

// Symbole saisi → LaTeX : « Pop » → \mathit{Pop}, « η » → \eta, « R_min » → R_{min}.
const GREC = { α: "alpha", β: "beta", γ: "gamma", δ: "delta", ε: "epsilon", η: "eta", θ: "theta", κ: "kappa",
  λ: "lambda", μ: "mu", π: "pi", ρ: "rho", σ: "sigma", τ: "tau", φ: "phi", χ: "chi", ψ: "psi", ω: "omega",
  Δ: "Delta", Γ: "Gamma", Λ: "Lambda", Π: "Pi", Σ: "Sigma", Φ: "Phi", Ω: "Omega" };
function normTex(s) {
  s = s.trim().replace(/\s+/g, "").replace(/[αβγδεηθκλμπρσταφχψωΔΓΛΠΣΦΩ]/g, (c) => `\\${GREC[c]} `).trim();
  const i = s.indexOf("_");
  let main = i < 0 ? s : s.slice(0, i), sub = i < 0 ? "" : s.slice(i + 1).replace(/^\{(.*)\}$/, "$1");
  main = main.replace(/\s+$/, "");
  if (/^[A-Za-z][A-Za-z0-9]+$/.test(main)) main = `\\mathit{${main}}`;
  if (sub) sub = sub.length > 1 ? `_{${sub}}` : `_${sub}`;
  return main + sub;
}
const sameTex = (a, b) => normTex(a).replace(/[{}]/g, "") === normTex(b).replace(/[{}]/g, "");
function libMatch(nom, t) {
  return Object.keys(LIB).find((k) => !getNode(S.m, k) &&
    ((t && sameTex(LIB[k].tex, t)) || (nom && LIB[k].nom.toLowerCase() === nom.trim().toLowerCase())));
}
const suggestions = () => Object.keys(LIB).filter((k) => !getNode(S.m, k));

function placeNode(k, custom, at) {
  snapshot();
  const [x, y] = cv.freeSpot(at ?? (k && LIB[k].pos));
  const node = k ? addNode(S.m, k, x, y) : addNode(S.m, null, x, y, custom);
  closeSheet();
  S.sel = { type: "node", id: node.id };
  refresh();
  toast(`${node.nom} ajoutée.`);
}

const dialogHead = (titre) => `<header class="dialogue-tete"><h2>${titre}</h2>
  <button type="button" class="icone-btn" data-close aria-label="Fermer">${icone("croix")}</button></header>`;

function openAddDialog(at = null) {
  if (S.mode === "guide") return openLibraryDialog(at);
  const sug = suggestions();
  const f = openSheet(`<form class="dialogue" id="form-ajout" autocomplete="off" novalidate>
    ${dialogHead("Nouvelle brique")}
    ${sug.length ? `<div class="suggestions"><span class="etiquette">Bibliothèque</span>${sug.map((k) =>
      `<button type="button" class="puce" data-sug="${k}">${tex(LIB[k].tex)}<span>${LIB[k].nom}</span></button>`).join("")}</div>` : ""}
    <div class="champs">
      <label class="champ"><span class="etiquette">Nom</span><input name="nom" required placeholder="ex. Pollution"></label>
      <label class="champ champ-sym"><span class="etiquette">Symbole</span>
        <span class="sym-saisie"><input name="tex" required placeholder="ex. P, Pop, η" spellcheck="false"><span class="apercu" aria-hidden="true"></span></span></label>
    </div>
    <fieldset class="types"><legend class="etiquette">Type</legend>
      ${Object.entries(TYPES).map(([k, T]) => `<label class="type-carte">
        <input type="radio" name="kind" value="${k}" ${k === "stock" ? "checked" : ""}>
        <span class="type-ico ${k}">${icone(k)}</span><span class="type-nom">${T.nom}</span><span class="type-aide">${T.aide}</span></label>`).join("")}
    </fieldset>
    <p class="note" id="note-ajout"></p>
    <footer class="dialogue-pied">
      <button type="button" class="btn" data-close>Annuler</button>
      <button type="submit" class="btn principal">Ajouter</button>
    </footer></form>`);
  const form = $("#form-ajout", f);
  const nom = form.elements.nom, sym = form.elements.tex;
  // En mode libre, rien n'est imposé : la bibliothèque n'est qu'un raccourci, le type reste au choix.
  const libChoice = () => {
    const k = libMatch(nom.value, sym.value);
    return k && form.elements.kind.value === LIB[k].kind ? k : null;
  };
  const update = () => {
    const k = libChoice();
    $(".apercu", form).innerHTML = sym.value.trim() ? tex(normTex(sym.value)) : "";
    $$("[data-sug]", form).forEach((b) => b.setAttribute("aria-pressed", b.dataset.sug === k));
    const note = $("#note-ajout");
    note.textContent = k ? `De la bibliothèque : ${LIB[k].desc.toLowerCase().replace(/\.$/, "")}.` : "";
    note.classList.remove("erreur");
  };
  $$("[data-sug]", form).forEach((b) => b.addEventListener("click", () => {
    const L = LIB[b.dataset.sug];
    nom.value = L.nom;
    sym.value = L.tex;
    form.querySelector(`input[name="kind"][value="${L.kind}"]`).checked = true;
    update();
  }));
  nom.addEventListener("input", update);
  sym.addEventListener("input", update);
  $$('input[name="kind"]', form).forEach((r) => r.addEventListener("change", update));
  update();
  setTimeout(() => nom.focus(), 30);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const note = $("#note-ajout");
    const n = nom.value.trim(), t = normTex(sym.value);
    const fail = (msg) => { note.textContent = msg; note.classList.add("erreur"); };
    if (!n) return fail("Donnez un nom à la brique.");
    if (!t) return fail("Donnez-lui un symbole.");
    if (!/^(\\[a-zA-Z]+|\\mathit\{[A-Za-z0-9]+\}|[A-Za-z])(_(\{[A-Za-z0-9,]+\}|[A-Za-z0-9]))?$/.test(t))
      return fail("Symbole : des lettres et des chiffres, éventuellement un indice : P, Pop, CO2, E_p, η.");
    if (S.m.nodes.some((x) => sameTex(x.tex, t))) return fail("Ce symbole est déjà utilisé.");
    if (Object.entries(S.m.params).some(([k, p]) => k.startsWith("p:") && sameTex(p.tex, t)))
      return fail("Ce symbole est déjà un paramètre d'une flèche.");
    const k = libChoice();
    placeNode(k, k ? null : { nom: n, tex: t, kind: form.elements.kind.value }, at);
  });
}

// Mode guidé : on choisit dans la bibliothèque, la brique suivante est proposée.
function openLibraryDialog(at) {
  const sug = suggestions();
  const f = openSheet(`<form class="dialogue" id="form-ajout">
    ${dialogHead("Ajouter une brique")}
    ${sug.length ? `<div class="liste-lib" role="radiogroup">${sug.map((k, i) => `<label class="lib-ligne">
        <input type="radio" name="k" value="${k}" ${i === 0 ? "checked" : ""}>
        <span class="lib-sym ${LIB[k].kind}">${tex(LIB[k].tex)}</span>
        <span class="lib-texte"><b>${LIB[k].nom}</b><span>${LIB[k].desc}</span></span>
        <span class="lib-type">${TYPES[LIB[k].kind].nom}</span></label>`).join("")}</div>`
      : `<p class="note">Toute la bibliothèque est déjà sur le schéma.${modeImpose ? "" : " En mode libre, vous pouvez créer vos propres briques."}</p>`}
    <footer class="dialogue-pied">
      <button type="button" class="btn" data-close>Annuler</button>
      ${sug.length ? `<button type="submit" class="btn principal">Ajouter</button>` : ""}
    </footer></form>`);
  const form = $("#form-ajout", f);
  setTimeout(() => $("input:checked", form)?.focus(), 30);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const k = form.elements.k?.value;
    if (k) placeNode(k, null, at);
  });
}

// ---------- panneau de détails ----------

function chartNode() {
  if (!S.sel || !S.res) return null;
  if (S.sel.type === "node") return getNode(S.m, S.sel.id) ?? null;
  const L = getLink(S.m, S.sel.id);
  if (!L) return null;
  return getNode(S.m, L.toLink ? getLink(S.m, L.toLink)?.to : L.to) ?? null;
}

function slider(pid) {
  const p = S.m.params[pid];
  if (!p) return "";
  const pc = ((p.value - p.min) / (p.max - p.min || 1)) * 100;
  return `<div class="curseur">
    <label for="p-${pid}"><span class="ctex">${tex(p.tex)}</span><span class="clab">${p.label}</span></label>
    <output>${fmtNum(p.value, p.pct)}</output>
    <input id="p-${pid}" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}" data-p="${pid}" style="--p:${pc}%">
  </div>`;
}

const eqBlock = (id) => `<div class="equations">${equations(S.m, id).map((e) => `<div class="eq">${tex(e, true)}</div>`).join("")}</div>`;
const section = (titre, html) => (html ? `<section class="bloc"><h3>${titre}</h3>${html}</section>` : "");
const graphBlock = () => `<div class="graphe" id="graphe"></div>
  <p class="legende-fantome"${S.ghost ? "" : " hidden"}><i class="tiret"></i>avant le changement</p>`;

function headerHtml(titre, sous) {
  return `<header class="tete">
    <div class="tete-texte"><h2>${titre}</h2><p>${sous}</p></div>
    <button class="icone-btn danger" data-act="supprimer" title="Supprimer" aria-label="Supprimer">${icone("corbeille")}</button>
    <button class="icone-btn" data-act="fermer" title="Fermer (Échap)" aria-label="Fermer">${icone("croix")}</button>
  </header>`;
}

function panelHtml() {
  if (S.err) return `<p class="note erreur">${S.err}</p>`;
  if (S.sel.type === "node") {
    const n = getNode(S.m, S.sel.id);
    const h = headerHtml(`${tex(n.tex)} <span class="nom">${esc(n.nom)}</span>`, TYPES[n.kind]?.nom ?? "");
    return h + graphBlock() + eqBlock(n.id);
  }
  const L = getLink(S.m, S.sel.id);
  const kind = linkKind(S.m, L);
  const A = getNode(S.m, L.from);
  const B = getNode(S.m, L.toLink ? getLink(S.m, L.toLink).to : L.to);
  const titre = kind === "boucle" ? `Boucle sur ${tex(A.tex)}`
    : kind === "modulation" ? `${tex(A.tex)} sur la boucle de ${tex(B.tex)}`
    : `${tex(A.tex)} → ${tex(B.tex)}`;
  let h = headerHtml(titre, KINDS[kind]);
  if (kind === "modulation") {
    const T = getLink(S.m, L.toLink);
    return h + `<p class="note">Le symbole ${tex(A.tex)} est disponible dans le terme de cette flèche.</p>
      <button class="btn" data-ouvrir="${T.id}">Écrire le terme</button>`;
  }
  return h + editorHtml(L);
}

// ---------- éditeur du terme d'une flèche ----------

function editorHtml(L) {
  const voc = linkVocabulary(S.m, L);
  const err = parseLink(S.m, L).err;
  return `<section class="bloc editeur">
    <div class="saisie-boite">
      <input id="saisie" class="saisie${err ? " invalide" : ""}" value="${esc(L.expr)}" spellcheck="false" autocomplete="off"
        aria-label="Terme de la flèche" aria-invalid="${!!err}">
      <ul class="completion" id="completion" role="listbox" hidden></ul>
    </div>
    <p class="note erreur" id="saisie-note">${esc(err ?? "")}</p>
    <div class="symboles">${voc.filter((v) => !v.cache && !v.discret).map((v) => `<button type="button" class="puce-sym" data-nom="${esc(v.nom)}">${esc(v.nom)}</button>`).join("")}</div>
  </section>`;
}

let annonceTimer = null, avantFrappe = null;
function bindEditor(panel) {
  const inp = $("#saisie", panel);
  if (!inp) return;
  const L = getLink(S.m, S.sel.id);
  const voc = linkVocabulary(S.m, L);
  const liste = $("#completion", panel);
  let touched = false, choix = 0;

  const appliquer = () => {
    if (!touched) { snapshot(); touched = true; }
    const avant = autoKeys();
    setExpr(S.m, L, inp.value);
    const apres = autoKeys();
    if (apres.length !== avant.length || apres.some((k) => !avant.includes(k))) {
      clearTimeout(annonceTimer);
      // annoncé quand la frappe s'arrête (pas pour chaque lettre de « R_max »)
      annonceTimer = setTimeout(() => { annoncerParams(avantFrappe ?? avant); avantFrappe = null; renderParams(); }, 700);
      avantFrappe ??= avant;
      renderParams();
    }
    const { err } = parseLink(S.m, L);
    inp.classList.toggle("invalide", !!err);
    inp.setAttribute("aria-invalid", !!err);
    $("#saisie-note", panel).textContent = err ?? "";
    recompute();
    renderCanvas();
    $("#btn-annuler").disabled = false;
    save();
  };
  const inserer = (texte) => {
    const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
    const avant = inp.value.slice(0, a), apres = inp.value.slice(b);
    const sep = avant && !/[\s(]$/.test(avant) ? " " : "";
    inp.value = avant + sep + texte + apres;
    const pos = (avant + sep + texte).length;
    inp.focus();
    inp.setSelectionRange(pos, pos);
    appliquer();
  };

  // autocomplétion des symboles de la flèche
  const motCourant = () => {
    const a = inp.selectionStart ?? inp.value.length;
    const avant = inp.value.slice(0, a);
    // une dérivée en cours de frappe (« dR/d ») ou un nom (« Rm »)
    return avant.match(/(?<![\p{L}\d_])d[\p{L}\d_]+\/d?t?$/u)?.[0] ?? avant.match(/[\p{L}_][\p{L}\d_]*$/u)?.[0] ?? "";
  };
  const propositions = () => {
    const w = motCourant();
    if (!w) return [];
    const fns = w.length >= 2 ? NOMS_FONCTIONS.map((f) => ({ nom: `${f}(`, alias: [f] })) : [];
    return [...voc.filter((v) => !v.cache), ...fns].filter((v) => v.alias.some((x) => x.toLowerCase().startsWith(w.toLowerCase())) && v.nom !== w).slice(0, 6);
  };
  const montrer = () => {
    const p = propositions();
    liste.hidden = !p.length;
    choix = Math.min(choix, Math.max(0, p.length - 1));
    liste.innerHTML = p.map((v, i) => `<li role="option" data-i="${i}" aria-selected="${i === choix}">${esc(v.nom)}</li>`).join("");
    $$("li", liste).forEach((li) => li.addEventListener("mousedown", (e) => { e.preventDefault(); accepter(p[+li.dataset.i]); }));
  };
  const accepter = (v) => {
    const a = inp.selectionStart ?? inp.value.length, w = motCourant();
    inp.value = inp.value.slice(0, a - w.length) + v.nom + inp.value.slice(a);
    const pos = a - w.length + v.nom.length;
    inp.setSelectionRange(pos, pos);
    liste.hidden = true;
    appliquer();
  };
  inp.addEventListener("input", () => { choix = 0; montrer(); appliquer(); });
  inp.addEventListener("blur", () => setTimeout(() => { liste.hidden = true; }, 100));
  inp.addEventListener("keydown", (e) => {
    if (liste.hidden) return;
    const p = propositions();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      choix = (choix + (e.key === "ArrowDown" ? 1 : p.length - 1)) % p.length;
      montrer();
    } else if ((e.key === "Enter" || e.key === "Tab") && p[choix]) { e.preventDefault(); accepter(p[choix]); }
    else if (e.key === "Escape") { e.stopPropagation(); liste.hidden = true; }
  });
  $$(".puce-sym", panel).forEach((b) => b.addEventListener("click", () => inserer(b.dataset.nom)));
}

function drawCurrentChart() {
  const host = $("#graphe");
  const n = chartNode();
  if (!host || !n || !S.res) return;
  drawChart(host, { t: S.res.t, y: S.res.series[n.id], ghost: S.ghost, log: false });
  const lg = $(".legende-fantome");
  if (lg) lg.hidden = !S.ghost;
}

let ajustTimer = null;
function renderPanel() {
  const insp = $("#inspecteur");
  const wasOpen = !insp.hidden;
  insp.hidden = !S.sel;
  if (S.sel) {
    insp.innerHTML = panelHtml();
    bindPanel(insp);
    drawCurrentChart();
  } else insp.innerHTML = "";
  if (wasOpen !== !insp.hidden) {
    clearTimeout(ajustTimer);
    ajustTimer = setTimeout(() => cv.ajuster(), 30);
  }
}

// ---------- panneau des paramètres (en bas) ----------

function renderParams() {
  const box = $("#parametres");
  box.hidden = !S.params;
  $("#btn-parametres").setAttribute("aria-pressed", S.params);
  if (!S.params) return;
  const used = usedParams(S.m);
  const inits = S.m.nodes.map((n) => n.params.init ?? n.params.base).filter((k) => S.m.params[k]);
  const ids = [...inits, ...Object.keys(S.m.params).filter((k) => used.has(k))];
  box.innerHTML = `<header class="parametres-tete"><h3>Paramètres</h3>
    <button class="icone-btn" data-act="fermer-params" aria-label="Masquer les paramètres">${icone("croix")}</button></header>
    <div class="parametres-grille">${ids.map(slider).join("") || `<p class="note">Aucun paramètre.</p>`}</div>`;
  $('[data-act="fermer-params"]', box).addEventListener("click", () => toggleParams(false));
  bindSliders(box);
}
function toggleParams(v = !S.params) {
  S.params = v;
  renderParams();
}

// ---------- liaisons ----------

function bindSliders(root) {
  $$("input[type=range]", root).forEach((inp) => {
    let touched = false;
    const grab = () => {
      if (touched) return;
      touched = true;
      snapshot();
      $("#btn-annuler").disabled = false;
      $("#btn-retablir").disabled = true;
      const n = chartNode();
      if (n && S.res && !S.ghost) S.ghost = Float64Array.from(S.res.series[n.id]);
    };
    inp.addEventListener("pointerdown", grab);
    inp.addEventListener("keydown", grab);
    inp.addEventListener("input", () => {
      grab();
      const pid = inp.dataset.p, p = S.m.params[pid];
      p.value = +inp.value;
      p.touche = true; // gardé même si un terme cesse de l'utiliser
      // le même paramètre peut être affiché deux fois (détails et panneau du bas)
      $$(`input[data-p="${CSS.escape(pid)}"]`).forEach((o) => {
        if (o !== inp) o.value = p.value;
        o.style.setProperty("--p", `${((p.value - p.min) / (p.max - p.min || 1)) * 100}%`);
        o.previousElementSibling.textContent = fmtNum(p.value, p.pct);
      });
      recompute();
      drawCurrentChart();
    });
    inp.addEventListener("change", () => { touched = false; save(); });
  });
}

function bindPanel(panel) {
  bindSliders(panel);
  bindEditor(panel);
  $$("[data-ouvrir]", panel).forEach((b) => b.addEventListener("click", () => select({ type: "link", id: b.dataset.ouvrir })));
  $('[data-act="supprimer"]', panel)?.addEventListener("click", deleteSelection);
  $('[data-act="fermer"]', panel)?.addEventListener("click", () => select(null));
}

// ---------- feuilles ----------

function openSheet(html) {
  const f = $("#feuille");
  f.innerHTML = `<div class="feuille-fond" data-close></div><div class="feuille-carte" role="dialog" aria-modal="true">${html}</div>`;
  f.hidden = false;
  $$("[data-close]", f).forEach((b) => b.addEventListener("click", closeSheet));
  return f;
}
const closeSheet = () => { $("#feuille").hidden = true; $("#feuille").innerHTML = ""; };

function openEquations() {
  const { lines, params } = systemTex(S.m);
  const doc = latexDocument(S.m);
  const f = openSheet(`<div class="dialogue">
    ${dialogHead("Équations du modèle")}
    <div class="equations">${lines.map((l) => `<div class="eq">${tex(l, true)}</div>`).join("") || "<p>Aucune équation pour l'instant.</p>"}</div>
    <p class="params-liste">${params.map((p) => `<span>${tex(p)}</span>`).join("")}</p>
    <footer class="dialogue-pied">
      <button class="btn" data-copier>${icone("copier")}Copier le LaTeX</button>
      <button class="btn principal" data-telecharger>${icone("telecharger")}Télécharger le .tex</button>
    </footer></div>`);
  $("[data-copier]", f).addEventListener("click", () =>
    navigator.clipboard.writeText(doc).then(() => toast("LaTeX copié."), () => toast("Copie impossible : utilisez le téléchargement.")));
  $("[data-telecharger]", f).addEventListener("click", () => download("world-tiers-modele.tex", doc));
}

// ---------- clavier et boutons ----------

document.addEventListener("keydown", (e) => {
  const open = !$("#feuille").hidden;
  if (e.key === "Escape") {
    if (open) closeSheet();
    else if (S.tool !== "select") setTool("select");
    else if (S.sel) select(null);
    return;
  }
  if (open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === "v") setTool("select");
  else if (k === "l") setTool("link");
  else if (k === "p") toggleParams();
  else if (k === "a" || k === "+") { e.preventDefault(); openAddDialog(); }
  else if ((k === "backspace" || k === "delete") && S.sel) { e.preventDefault(); deleteSelection(); }
});

$$("#mode [data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
$$(".outil[data-outil]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.outil)));
$("#btn-ajouter").addEventListener("click", () => openAddDialog());
$("#btn-annuler").addEventListener("click", undo);
$("#btn-retablir").addEventListener("click", redo);
$("#btn-parametres").addEventListener("click", () => toggleParams());
$("#btn-exporter").addEventListener("click", openEquations);
$("#btn-partager").addEventListener("click", () => {
  const url = shareUrl(S.m);
  navigator.clipboard.writeText(url).then(
    () => toast("Lien copié : il contient tout le modèle."),
    () => window.prompt("Copiez ce lien pour partager le modèle :", url));
});
$("#btn-effacer").addEventListener("click", () => {
  if (!confirm("Repartir de la consommation seule ? (Annuler reste possible.)")) return;
  snapshot();
  S.m = initialModel();
  S.sel = null; S.ghost = null;
  refresh();
  cv.recenter();
});
$("#btn-centrer").addEventListener("click", () => cv.recenter());
$("#btn-zoom-plus").addEventListener("click", () => cv.zoom(1 / 1.25));
$("#btn-zoom-moins").addEventListener("click", () => cv.zoom(1.25));
new ResizeObserver(() => drawCurrentChart()).observe($("#inspecteur"));

poserIcones();
S.parcours = chargerParcours();
S.m = load();
setMode(S.mode);
setTool("select");
refresh();
