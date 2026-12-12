// World⅓ : assemblage de l'interface.

import { LIB } from "./library.js";
import { simulate, addNode, addLink, getNode, getLink, linkKind, removeNode, removeLink,
  equations, systemTex, FORMES, fmtNum, loopOf, initialModel } from "./model.js";
import { createCanvas } from "./canvas.js";
import { drawChart } from "./chart.js";
import { shareUrl, readHash, latexDocument, download } from "./share.js";
import { icone, poserIcones } from "./icones.js";

const KEY = "world-tiers:modele:v2";
const KEY_MODE = "world-tiers:mode";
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
  window.katex ? window.katex.renderToString(s, { throwOnError: false, displayMode: display }) : `<code>${s}</code>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const TYPES = {
  stock: { nom: "Stock", aide: "S'accumule au fil du temps : une ressource, un capital." },
  var: { nom: "Variable", aide: "Calculée à chaque instant : une consommation, un prix." },
  param: { nom: "Paramètre", aide: "Une constante : un plafond, un seuil." },
};
const KINDS = { boucle: "Boucle", terme: "Terme du stock", facteur: "Facteur", modulation: "Modulation" };

// ---------- état ----------

let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("vu");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("vu"), 2200);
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
    if (m?.v === 2 && Array.isArray(m.nodes)) return m;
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

function recompute() {
  try { S.res = simulate(S.m); S.err = null; } catch (e) { S.res = null; S.err = e.message; }
}

function refresh() {
  if (S.sel?.type === "node" && !getNode(S.m, S.sel.id)) S.sel = null;
  if (S.sel?.type === "link" && !getLink(S.m, S.sel.id)) S.sel = null;
  recompute();
  cv.render(S.m, S.sel, kindsOf(S.m));
  renderPanel();
  renderParams();
  $("#btn-annuler").disabled = !S.hist.length;
  $("#btn-retablir").disabled = !S.fut.length;
  save();
}

function select(sel) {
  S.sel = sel;
  S.ghost = null;
  cv.render(S.m, S.sel, kindsOf(S.m));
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
  $("#mode").title = modeImpose ? "Mode fixé par l'enseignant"
    : mode === "guide" ? "Guidé : on ajoute les briques de la bibliothèque" : "Libre : on crée aussi ses propres briques";
}

// ---------- outils ----------

const CONSIGNES = {
  select: "",
  link: "Tirez d'une brique à une autre · revenez dessus : boucle · lâchez sur une flèche : modulation",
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

function onLink(spec) {
  const before = JSON.stringify(S.m);
  const r = addLink(S.m, spec);
  if (r.err) { toast(r.err); return; }
  S.hist.push(before);
  S.fut = [];
  const to = spec.toLink ? getLink(S.m, spec.toLink).to : spec.to;
  const n = getNode(S.m, to);
  S.sel = n && n.kind !== "param" ? { type: "node", id: n.id } : { type: "link", id: r.link.id };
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

const normTex = (s) => s.trim().replace(/\s+/g, "").replace(/_([A-Za-z0-9]{2,})$/, "_{$1}");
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
  const first = sug[0] ? LIB[sug[0]] : null;
  const f = openSheet(`<form class="dialogue" id="form-ajout" autocomplete="off" novalidate>
    ${dialogHead("Nouvelle brique")}
    ${sug.length ? `<div class="suggestions"><span class="etiquette">Bibliothèque</span>${sug.map((k) =>
      `<button type="button" class="puce" data-sug="${k}">${tex(LIB[k].tex)}<span>${LIB[k].nom}</span></button>`).join("")}</div>` : ""}
    <div class="champs">
      <label class="champ"><span class="etiquette">Nom</span><input name="nom" required value="${esc(first?.nom ?? "")}" placeholder="ex. Pollution"></label>
      <label class="champ champ-sym"><span class="etiquette">Symbole</span>
        <span class="sym-saisie"><input name="tex" required value="${esc(first?.tex ?? "")}" placeholder="ex. P" spellcheck="false"><span class="apercu" aria-hidden="true"></span></span></label>
    </div>
    <fieldset class="types"><legend class="etiquette">Type</legend>
      ${Object.entries(TYPES).map(([k, T]) => `<label class="type-carte">
        <input type="radio" name="kind" value="${k}" ${(first?.kind ?? "var") === k ? "checked" : ""}>
        <span class="type-ico ${k}">${icone(k)}</span><span class="type-nom">${T.nom}</span><span class="type-aide">${T.aide}</span></label>`).join("")}
    </fieldset>
    <p class="note" id="note-ajout"></p>
    <footer class="dialogue-pied">
      <button type="button" class="btn" data-close>Annuler</button>
      <button type="submit" class="btn principal">Ajouter</button>
    </footer></form>`);
  const form = $("#form-ajout", f);
  const nom = form.elements.nom, sym = form.elements.tex;
  const update = () => {
    const k = libMatch(nom.value, sym.value);
    $(".apercu", form).innerHTML = sym.value.trim() ? tex(normTex(sym.value)) : "";
    $$("[data-sug]", form).forEach((b) => b.setAttribute("aria-pressed", b.dataset.sug === k));
    $$('input[name="kind"]', form).forEach((r) => {
      if (k) r.checked = r.value === LIB[k].kind;
      r.disabled = !!k && r.value !== LIB[k].kind;
    });
    const note = $("#note-ajout");
    note.textContent = k ? `De la bibliothèque : ${LIB[k].desc.toLowerCase().replace(/\.$/, "")}.` : "";
    note.classList.remove("erreur");
  };
  $$("[data-sug]", form).forEach((b) => b.addEventListener("click", () => {
    nom.value = LIB[b.dataset.sug].nom;
    sym.value = LIB[b.dataset.sug].tex;
    update();
  }));
  nom.addEventListener("input", update);
  sym.addEventListener("input", update);
  update();
  setTimeout(() => { nom.focus(); nom.select(); }, 30);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const note = $("#note-ajout");
    const n = nom.value.trim(), t = normTex(sym.value);
    const fail = (msg) => { note.textContent = msg; note.classList.add("erreur"); };
    if (!n) return fail("Donnez un nom à la brique.");
    if (!t) return fail("Donnez-lui un symbole.");
    if (!/^(\\[a-zA-Z]+|[A-Za-z])(_(\{[A-Za-z0-9]+\}|[A-Za-z0-9]))?$/.test(t))
      return fail("Symbole : une lettre (ou \\alpha…), suivie si besoin d'un indice, ex. P ou E_{p}.");
    if (S.m.nodes.some((x) => sameTex(x.tex, t))) return fail("Ce symbole est déjà utilisé.");
    const k = libMatch(n, t);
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
  if (S.sel.type === "node") {
    const n = getNode(S.m, S.sel.id);
    return n && n.kind !== "param" ? n : null;
  }
  const L = getLink(S.m, S.sel.id);
  if (!L) return null;
  const n = getNode(S.m, L.toLink ? getLink(S.m, L.toLink)?.to : L.to);
  return n && n.kind !== "param" ? n : null;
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

// Petite courbe de réponse d'une flèche vers une variable : effet en fonction de source / valeur initiale.
function responseSvg(L) {
  const val = (id) => S.m.params[getNode(S.m, id).params.valeur].value;
  const mods = S.m.links.filter((M) => M.toLink === L.id);
  const e = mods.find((M) => M.form === "exposant"), s = mods.find((M) => M.form === "saturation");
  const f = (x) => {
    let r = x;
    if (e) r = FORMES.modulation.exposant.f(r, val(e.from));
    if (s) r = FORMES.modulation.saturation.f(r, val(s.from));
    return r;
  };
  const W = 300, H = 130, ml = 30, mb = 24, mt = 8, mr = 8;
  const xs = Array.from({ length: 81 }, (_, i) => (i / 80) * 2);
  const ys = xs.map(f);
  const yMax = Math.max(2, Math.ceil(Math.max(...ys.filter(Number.isFinite))));
  const X = (x) => ml + (x / 2) * (W - ml - mr), Y = (y) => mt + (1 - Math.min(y, yMax) / yMax) * (H - mt - mb);
  const d = (arr) => arr.map((y, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(y).toFixed(1)}`).join("");
  const A = getNode(S.m, L.from), B = getNode(S.m, L.to);
  let g = "";
  for (const v of [0, yMax / 2, yMax]) g += `<line class="grid" x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tick" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
  for (const v of [0, 1, 2]) g += `<text class="tick" x="${X(v)}" y="${H - 8}" text-anchor="middle">${v}</text>`;
  return `<figure class="reponse">
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Forme de la flèche">${g}
      <path class="ghost" d="${d(xs)}"/><path class="serie" d="${d(ys)}"/></svg>
    <figcaption>effet sur ${tex(B.tex)} selon ${tex(`${A.tex}/${A.tex}_0`)} <span class="tiret"></span> proportionnelle</figcaption>
  </figure>`;
}

function panelHtml() {
  if (S.err) return `<p class="note erreur">${S.err}</p>`;
  if (S.sel.type === "node") {
    const n = getNode(S.m, S.sel.id);
    let h = headerHtml(`${tex(n.tex)} <span class="nom">${esc(n.nom)}</span>`, TYPES[n.kind].nom);
    if (n.kind === "param") return h + eqBlock(n.id) + slider(n.params.valeur);
    return h + graphBlock() + eqBlock(n.id);
  }
  const L = getLink(S.m, S.sel.id);
  const kind = linkKind(S.m, L);
  const A = getNode(S.m, L.from);
  const B = getNode(S.m, L.toLink ? getLink(S.m, L.toLink).to : L.to);
  const titre = kind === "boucle" ? `Boucle sur ${tex(A.tex)}`
    : kind === "modulation" ? `${tex(A.tex)} sur la flèche vers ${tex(B.tex)}`
    : `${tex(A.tex)} → ${tex(B.tex)}`;
  let h = headerHtml(titre, KINDS[kind]);
  if (kind === "facteur") {
    const shapers = S.m.links.filter((M) => M.toLink === L.id && FORMES.modulation[M.form].forme)
      .map((M) => tex(getNode(S.m, M.from).tex));
    const note = shapers.length
      ? `Forme changée par ${shapers.join(" et ")}. Supprimez cette brique pour revenir à une flèche proportionnelle.`
      : `Proportionnelle. Pour changer sa forme, posez sur cette flèche un seuil de saturation ${tex("k")} ou un exposant ${tex("\\alpha")} (bouton +).`;
    h += section("Forme", responseSvg(L) + `<p class="note">${note}</p>`);
  }
  if (kind === "modulation") {
    const T = getLink(S.m, L.toLink);
    const P = tex(getNode(S.m, L.from).tex);
    const aide = {
      logistique: `Plafond : la croissance ralentit puis s'arrête quand on approche de ${P}.`,
      diviseur: `La flèche est divisée par ${P}.`,
      exposant: `La flèche devient une puissance ${P} de sa source.`,
      saturation: `La flèche sature : son effet plafonne quand la source est abondante.`,
    }[L.form];
    h += `<p class="note">${aide}</p>`;
    if (linkKind(S.m, T) === "facteur") h += section("Forme de la flèche", responseSvg(T));
  }
  if (kind === "terme") {
    h += section("Signe", `<div class="segments" role="radiogroup">
      <button role="radio" aria-checked="${L.sign > 0}" data-signe="1">+ entre dans le stock</button>
      <button role="radio" aria-checked="${L.sign < 0}" data-signe="-1">− sort du stock</button></div>`);
  }
  h += Object.values(L.params).map(slider).join("");
  if (B && B.kind !== "param") h += section(`Effet sur ${tex(B.tex)}`, graphBlock() + eqBlock(B.id));
  return h;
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
  const ids = Object.keys(S.m.params);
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
      // le même paramètre peut être affiché deux fois (détails et panneau du bas)
      $$(`input[data-p="${CSS.escape(pid)}"]`).forEach((o) => {
        if (o !== inp) o.value = p.value;
        o.style.setProperty("--p", `${((p.value - p.min) / (p.max - p.min || 1)) * 100}%`);
        o.previousElementSibling.textContent = fmtNum(p.value, p.pct);
      });
      recompute();
      drawCurrentChart();
      if (S.sel?.type === "node" && getNode(S.m, S.sel.id)?.kind === "param") {
        const eq = $("#inspecteur .equations");
        if (eq) eq.outerHTML = eqBlock(S.sel.id);
      }
    });
    inp.addEventListener("change", () => { touched = false; save(); });
  });
}

function bindPanel(panel) {
  bindSliders(panel);
  $$("[data-signe]", panel).forEach((b) => b.addEventListener("click", () => {
    snapshot();
    getLink(S.m, S.sel.id).sign = +b.dataset.signe;
    refresh();
  }));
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
S.m = load();
setMode(S.mode);
setTool("select");
refresh();
