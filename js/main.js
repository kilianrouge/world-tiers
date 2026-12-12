// World⅓ : assemblage de l'interface.

import { LIB } from "./library.js";
import { simulate, addNode, addLink, getNode, getLink, linkKind, setForm, removeNode, removeLink,
  equations, systemTex, FORMES, fmtNum, loopOf, initialModel, sujetOf } from "./model.js";
import { createCanvas } from "./canvas.js";
import { drawChart, headline } from "./chart.js";
import { shareUrl, readHash, latexDocument, download } from "./share.js";
import { icone, poserIcones } from "./icones.js";

const KEY = "world-tiers:modele:v2";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const S = { m: null, sel: null, log: false, res: null, ghost: null, err: null, hist: [], fut: [], tool: "select", deplie: false };
const mobile = () => matchMedia("(max-width: 860px)").matches;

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
  toastTimer = setTimeout(() => t.classList.remove("vu"), 3800);
}

function load() {
  try {
    const h = readHash();
    if (h) {
      history.replaceState(null, "", location.pathname);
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
  $("#btn-annuler").disabled = !S.hist.length;
  $("#btn-retablir").disabled = !S.fut.length;
  save();
}

function select(sel) {
  S.sel = sel;
  S.ghost = null;
  if (sel) S.deplie = true;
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

// ---------- outils ----------

const CONSIGNES = {
  select: "",
  link: "Tirez d'une brique à une autre · revenez sur la brique pour une boucle · lâchez sur une flèche pour la moduler",
};
function setTool(t) {
  S.tool = t;
  cv.setTool(t);
  $$(".outil[data-outil]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.outil === t));
  const c = $("#consigne-outil");
  if (CONSIGNES[t]) c.textContent = CONSIGNES[t];
  c.classList.toggle("vu", !!CONSIGNES[t]);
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
  S.deplie = true;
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
  if (mobile()) {
    const h = $("#inspecteur").getBoundingClientRect().height;
    return { top: 64, right: 12, bottom: h + 12, left: 12 };
  }
  const w = $("#inspecteur").getBoundingClientRect().width;
  return { top: 76, right: w + 40, bottom: 60, left: 24 };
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

function openAddDialog(at = null) {
  const sug = suggestions();
  const first = sug[0] ? LIB[sug[0]] : null;
  const f = openSheet(`<form class="dialogue" id="form-ajout" autocomplete="off" novalidate>
    <header class="dialogue-tete"><h2>Nouvelle brique</h2>
      <button type="button" class="icone-btn" data-close aria-label="Fermer">${icone("croix")}</button></header>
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
      <button type="button" class="btn fantome" data-close>Annuler</button>
      <button type="submit" class="btn plein">Ajouter la brique</button>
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
    $("#note-ajout").textContent = k ? `Brique de la bibliothèque : ${LIB[k].desc.toLowerCase().replace(/\.$/, "")}. Valeurs calibrées.` : "";
    $("#note-ajout").classList.remove("erreur");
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
    snapshot();
    const pref = at ?? (k && LIB[k].pos);
    const [x, y] = cv.freeSpot(pref);
    const node = k ? addNode(S.m, k, x, y)
      : addNode(S.m, null, x, y, { nom: n, tex: t, kind: form.elements.kind.value });
    closeSheet();
    S.sel = { type: "node", id: node.id };
    S.deplie = true;
    refresh();
    toast(`${node.nom} ajoutée. Prenez le crayon pour la relier.`);
  });
}

// ---------- panneau ----------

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

function paramsOfNode(n) {
  const ids = [n.params.base, n.params.init, n.params.valeur].filter(Boolean);
  const loop = loopOf(S.m, n.id);
  if (loop) ids.push(loop.params.taux);
  for (const L of S.m.links) {
    if (loop && L.toLink === loop.id) ids.push(getNode(S.m, L.from).params.valeur);
    if (!L.toLink && L.to === n.id && L.from !== n.id) {
      ids.push(...Object.values(L.params));
      for (const M of S.m.links) if (M.toLink === L.id) ids.push(getNode(S.m, M.from).params.valeur);
    }
  }
  return [...new Set(ids.filter(Boolean))];
}
function paramsOfLink(L) {
  const ids = Object.values(L.params);
  for (const M of S.m.links) if (M.toLink === L.id) ids.push(getNode(S.m, M.from).params.valeur);
  if (L.toLink) ids.push(getNode(S.m, L.from).params.valeur);
  return [...new Set(ids.filter(Boolean))];
}

const eqCard = (id) => `<section class="carte eq-carte">${equations(S.m, id).map((e) => `<div class="eq">${tex(e, true)}</div>`).join("")}</section>`;
const section = (titre, html) => (html ? `<section class="bloc"><h3>${titre}</h3>${html}</section>` : "");

function graphCard() {
  return `<section class="carte graphe-carte">
    <p class="titre-graphe" id="titre-graphe"></p>
    <div class="graphe" id="graphe"></div>
    <footer class="graphe-pied">
      <span class="legende-fantome"${S.ghost ? "" : " hidden"}><i class="tiret"></i>avant le changement</span>
      <label class="interrupteur"><input type="checkbox" data-act="log" ${S.log ? "checked" : ""}><span class="piste"></span>Échelle log</label>
    </footer>
  </section>`;
}

function headerHtml({ ico, titre, sous, suppr }) {
  return `<header class="tete">
    ${ico}
    <div class="tete-texte"><h2>${titre}</h2><p>${sous}</p></div>
    ${suppr ? `<button class="icone-btn danger" data-act="supprimer" title="${suppr}" aria-label="${suppr}">${icone("corbeille")}</button>` : ""}
  </header>`;
}

function panelHtml() {
  if (S.err) return `<p class="note erreur">${S.err}</p>`;
  if (!S.sel) {
    const nb = S.m.nodes.length, nl = S.m.links.length;
    const all = Object.keys(S.m.params);
    return `<header class="tete"><div class="tete-texte"><h2>Votre modèle</h2>
      <p>${nb} brique${nb > 1 ? "s" : ""} · ${nl} lien${nl > 1 ? "s" : ""}</p></div></header>
      <ul class="astuces">
        <li>${icone("fleche")}<span><b>Sélection</b> : touchez une brique pour voir sa courbe, glissez-la pour la déplacer.</span></li>
        <li>${icone("crayon")}<span><b>Crayon</b> : tirez un lien d'une brique à une autre ; revenez sur la brique pour une boucle ; lâchez sur une flèche pour la moduler.</span></li>
        <li>${icone("plus")}<span><b>Ajouter</b> une brique, ou double-touchez le fond du schéma.</span></li>
      </ul>
      ${section("Paramètres", all.map(slider).join(""))}`;
  }
  if (S.sel.type === "node") {
    const n = getNode(S.m, S.sel.id);
    let h = headerHtml({
      ico: `<span class="pastille ${n.kind}">${tex(n.tex)}</span>`,
      titre: esc(n.nom), sous: TYPES[n.kind].nom, suppr: "Supprimer la brique",
    });
    if (n.kind !== "param") h += graphCard();
    h += eqCard(n.id);
    h += section("Paramètres", paramsOfNode(n).map(slider).join(""));
    return h;
  }
  const L = getLink(S.m, S.sel.id);
  const kind = linkKind(S.m, L);
  const A = getNode(S.m, L.from);
  const B = getNode(S.m, L.toLink ? getLink(S.m, L.toLink).to : L.to);
  const titre = kind === "boucle" ? `Boucle sur ${tex(A.tex)}`
    : kind === "modulation" ? `${tex(A.tex)} module la flèche vers ${tex(B.tex)}`
    : `${tex(A.tex)} → ${tex(B.tex)}`;
  const desc = {
    boucle: A.kind === "stock" ? "le stock croît en proportion de lui-même" : `la base de ${tex(A.tex)} croît d'un pourcentage fixe par an`,
    terme: `un terme du bilan de ${tex(B.tex)}`,
    facteur: `${tex(B.tex)} est multipliée par une fonction de ${tex(A.tex)}`,
    modulation: `${tex(A.tex)} change la forme de la flèche`,
  }[kind];
  let h = headerHtml({
    ico: `<span class="pastille lien ${L.sign < 0 ? "neg" : ""}">${icone("crayon")}</span>`,
    titre, sous: `${KINDS[kind]} : ${desc}`, suppr: "Supprimer le lien",
  });
  const family = kind === "facteur" ? FORMES.facteur : kind === "modulation" ? FORMES.modulation : null;
  if (family) {
    h += section("Forme", `<div class="choix" role="radiogroup">${Object.entries(family).map(([k, F]) =>
      `<button role="radio" aria-checked="${L.form === k}" data-forme="${k}"><span class="choix-nom">${F.label}</span><span class="choix-aide">${F.aide}</span></button>`).join("")}</div>`);
  }
  if (kind === "terme") {
    h += section("Signe", `<div class="segments" role="radiogroup">
      <button role="radio" aria-checked="${L.sign > 0}" data-signe="1"><b>+</b> entre dans le stock</button>
      <button role="radio" aria-checked="${L.sign < 0}" data-signe="-1"><b>−</b> sort du stock</button></div>`);
  }
  h += section("Paramètres", paramsOfLink(L).map(slider).join(""));
  if (B && B.kind !== "param") h += section(`Effet sur ${esc(B.nom.toLowerCase())}`, graphCard() + eqCard(B.id));
  return h;
}

function drawCurrentChart() {
  const host = $("#graphe");
  const n = chartNode();
  if (!host || !n || !S.res) return;
  const y = S.res.series[n.id];
  drawChart(host, { t: S.res.t, y, ghost: S.ghost, log: S.log });
  $("#titre-graphe").textContent = headline(sujetOf(n), S.res.t, y);
  const lg = $(".legende-fantome");
  if (lg) lg.hidden = !S.ghost;
}

let ajustTimer = null;
function setReplie(v) {
  const el = $("#inspecteur");
  if (el.classList.contains("replie") === v) return;
  el.classList.toggle("replie", v);
  clearTimeout(ajustTimer);
  ajustTimer = setTimeout(() => cv.ajuster(), 280); // après l'animation du panneau
}

function renderPanel() {
  const panel = $("#panneau");
  panel.innerHTML = panelHtml();
  setReplie(mobile() && !S.deplie);
  bindPanel(panel);
  drawCurrentChart();
}

function bindPanel(panel) {
  $$("input[type=range]", panel).forEach((inp) => {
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
      const p = S.m.params[inp.dataset.p];
      p.value = +inp.value;
      inp.style.setProperty("--p", `${((p.value - p.min) / (p.max - p.min || 1)) * 100}%`);
      inp.previousElementSibling.textContent = fmtNum(p.value, p.pct);
      recompute();
      drawCurrentChart();
      const eq = $(".eq-carte", panel);
      if (eq && S.sel?.type === "node" && getNode(S.m, S.sel.id)?.kind === "param") eq.outerHTML = eqCard(S.sel.id);
    });
    inp.addEventListener("change", () => { touched = false; save(); });
  });
  $$("[data-forme]", panel).forEach((b) => b.addEventListener("click", () => {
    snapshot();
    const n = chartNode();
    S.ghost = n && S.res ? Float64Array.from(S.res.series[n.id]) : null;
    setForm(S.m, getLink(S.m, S.sel.id), b.dataset.forme);
    const g = S.ghost;
    refresh();
    S.ghost = g;
    drawCurrentChart();
  }));
  $$("[data-signe]", panel).forEach((b) => b.addEventListener("click", () => {
    snapshot();
    getLink(S.m, S.sel.id).sign = +b.dataset.signe;
    refresh();
  }));
  $('[data-act="log"]', panel)?.addEventListener("change", (e) => { S.log = e.target.checked; drawCurrentChart(); });
  $('[data-act="supprimer"]', panel)?.addEventListener("click", deleteSelection);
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
    <header class="dialogue-tete"><h2>Équations du modèle</h2>
      <button type="button" class="icone-btn" data-close aria-label="Fermer">${icone("croix")}</button></header>
    <section class="carte eq-carte">${lines.map((l) => `<div class="eq">${tex(l, true)}</div>`).join("") || "<p>Aucune équation pour l'instant.</p>"}</section>
    <h3 class="etiquette">Paramètres</h3>
    <p class="params-liste">${params.map((p) => `<span>${tex(p)}</span>`).join("")}</p>
    <footer class="dialogue-pied">
      <button class="btn fantome" data-copier>${icone("copier")}Copier le LaTeX</button>
      <button class="btn plein" data-telecharger>${icone("telecharger")}Télécharger le .tex</button>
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
  else if (k === "l" || k === "p") setTool("link");
  else if (k === "a" || k === "+") { e.preventDefault(); openAddDialog(); }
  else if ((k === "backspace" || k === "delete") && S.sel) { e.preventDefault(); deleteSelection(); }
});

$$(".outil[data-outil]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.outil)));
$("#btn-ajouter").addEventListener("click", () => openAddDialog());
$("#btn-annuler").addEventListener("click", undo);
$("#btn-retablir").addEventListener("click", redo);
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
  S.sel = null; S.ghost = null; S.log = false;
  refresh();
  cv.recenter();
});
$("#btn-centrer").addEventListener("click", () => cv.recenter());
$("#btn-zoom-plus").addEventListener("click", () => cv.zoom(1 / 1.25));
$("#btn-zoom-moins").addEventListener("click", () => cv.zoom(1.25));
$("#poignee").addEventListener("click", () => {
  S.deplie = !S.deplie;
  setReplie(mobile() && !S.deplie);
});
new ResizeObserver(() => drawCurrentChart()).observe($("#panneau"));

poserIcones();
S.m = load();
setTool("select");
refresh();
