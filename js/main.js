// World⅓ : assemblage de l'interface (exploration libre).

import { LIB } from "./library.js";
import { simulate, addNode, addLink, getNode, getLink, linkKind, setForm, removeNode, removeLink,
  equations, systemTex, FORMES, fmtNum, loopOf, initialModel } from "./model.js";
import { createCanvas } from "./canvas.js";
import { drawChart, headline } from "./chart.js";
import { shareUrl, readHash, latexDocument, download } from "./share.js";

const KEY = "world-tiers:modele:v2";
const $ = (s) => document.querySelector(s);
const S = { m: null, sel: null, log: false, res: null, ghost: null, err: null, hist: [] };

const tex = (s, display = false) =>
  window.katex ? window.katex.renderToString(s, { throwOnError: false, displayMode: display }) : `<code>${s}</code>`;

// ---------- état ----------

let statusTimer = null;
function status(msg) {
  const t = $("#statut");
  t.textContent = msg;
  t.classList.add("vu");
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => t.classList.remove("vu"), 4200);
}

function load() {
  try {
    const h = readHash();
    if (h) {
      history.replaceState(null, "", location.pathname);
      setTimeout(() => status("Modèle partagé chargé."), 300);
      return h;
    }
  } catch {
    setTimeout(() => status("Ce lien de partage est invalide : on repart de zéro."), 300);
  }
  try {
    const m = JSON.parse(localStorage.getItem(KEY));
    if (m?.v === 2 && Array.isArray(m.nodes)) return m;
  } catch { /* stockage indisponible */ }
  return initialModel();
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S.m)); } catch { /* rien */ } };
const snapshot = () => { S.hist.push(JSON.stringify(S.m)); if (S.hist.length > 60) S.hist.shift(); };
const kindsOf = (m) => Object.fromEntries(m.links.map((L) => [L.id, linkKind(m, L)]));

function recompute() {
  try { S.res = simulate(S.m); S.err = null; } catch (e) { S.res = null; S.err = e.message; }
}

function refresh() {
  if (S.sel?.type === "node" && !getNode(S.m, S.sel.id)) S.sel = null;
  if (S.sel?.type === "link" && !getLink(S.m, S.sel.id)) S.sel = null;
  recompute();
  cv.render(S.m, S.sel, kindsOf(S.m));
  renderPalette();
  renderPanel();
  $("#btn-annuler").disabled = !S.hist.length;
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
  S.m = JSON.parse(last);
  S.ghost = null;
  refresh();
}

// ---------- gestes ----------

function onLink(spec) {
  const before = JSON.stringify(S.m);
  const r = addLink(S.m, spec);
  if (r.err) { status(r.err); return; }
  S.hist.push(before);
  // on montre l'effet : la variable visée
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

const cv = createCanvas($("#canvas"), {
  onSelect: select,
  onLink,
  onMoved: () => save(),
  onHint: status,
});

// ---------- palette ----------

function freeSpot(x, y) {
  let k = 0;
  while (S.m.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 90) && k < 12) { x += 60; y += 40; k++; }
  return [x, y];
}

function renderPalette() {
  $("#palette").innerHTML = `<span class="palette-titre">ajouter</span>` + Object.entries(LIB).map(([k, L]) => {
    const present = !!getNode(S.m, k);
    return `<button data-ajout="${k}" ${present ? "disabled" : ""} title="${L.desc}">
      <span class="pal-sym ${L.kind}">${tex(L.tex)}</span><span class="pal-nom">${L.nom}</span></button>`;
  }).join("");
  document.querySelectorAll("[data-ajout]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.ajout;
    snapshot();
    const [x, y] = freeSpot(...LIB[k].pos);
    addNode(S.m, k, x, y);
    S.sel = { type: "node", id: k };
    refresh();
  }));
}

// ---------- panneau ----------

const TYPES = { var: "variable", stock: "stock", param: "paramètre (constant)" };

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
  return `<div class="curseur">
    <label for="p-${pid}"><span class="ctex">${tex(p.tex)}</span> ${p.label}</label>
    <input id="p-${pid}" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}" data-p="${pid}">
    <output>${fmtNum(p.value, p.pct)}</output>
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

const eqBlock = (id) => `<div class="equations">${equations(S.m, id).map((e) => `<div class="eq">${tex(e, true)}</div>`).join("")}</div>`;

function graphBlock() {
  return `<figure class="bloc-graphe">
    <figcaption class="titre-graphe" id="titre-graphe"></figcaption>
    <div class="graphe" id="graphe"></div>
    <div class="outils">
      <span class="legende-fantome"${S.ghost ? "" : " hidden"}>en pointillés : avant le changement</span>
      <button class="bascule" data-act="log" aria-pressed="${S.log}">échelle log</button>
    </div>
  </figure>`;
}

function panelHtml() {
  if (S.err) return `<p class="erreur">${S.err}</p>`;
  if (!S.sel) {
    const all = Object.keys(S.m.params);
    return `<section class="aide">
      <h2>Construire le modèle</h2>
      <p>Ajoutez des éléments avec la barre au-dessus du schéma, puis reliez-les.</p>
      <dl>
        <dt>glisser d'un élément à un autre</dt><dd>une influence</dd>
        <dt>glisser d'un élément et revenir dessus</dt><dd>une boucle : l'élément croît de lui-même</dd>
        <dt>glisser d'un paramètre vers une flèche</dt><dd>modifier la forme de cette flèche</dd>
        <dt>toucher</dt><dd>voir la courbe et l'équation</dd>
        <dt>appui long</dt><dd>déplacer</dd>
      </dl>
    </section>
    ${all.length ? `<h3 class="rubrique">Paramètres</h3>${all.map(slider).join("")}` : ""}`;
  }
  if (S.sel.type === "node") {
    const n = getNode(S.m, S.sel.id);
    let h = `<header class="tete"><h2>${n.nom} <span class="tete-sym">${tex(n.tex)}</span></h2><p class="type">${TYPES[n.kind]}</p></header>`;
    if (n.kind !== "param") h += graphBlock();
    h += eqBlock(n.id);
    const ps = paramsOfNode(n);
    if (ps.length) h += `<h3 class="rubrique">Paramètres</h3>${ps.map(slider).join("")}`;
    h += `<button class="supprimer" data-act="supprimer">supprimer ${n.nom.toLowerCase()}</button>`;
    return h;
  }
  const L = getLink(S.m, S.sel.id);
  const kind = linkKind(S.m, L);
  const A = getNode(S.m, L.from);
  const target = L.toLink ? getLink(S.m, L.toLink) : null;
  const B = getNode(S.m, L.toLink ? target.to : L.to);
  const titre = kind === "boucle" ? `Boucle de ${tex(A.tex)}`
    : kind === "modulation" ? `${tex(A.tex)} agit sur la flèche vers ${tex(B.tex)}`
    : `Flèche ${tex(A.tex)} → ${tex(B.tex)}`;
  const desc = {
    boucle: A.kind === "stock" ? "Le stock croît à un taux proportionnel à lui-même."
      : `La base de ${tex(A.tex)} croît chaque année d'un pourcentage fixe.`,
    terme: `Un terme du bilan du stock ${tex(B.tex)}.`,
    facteur: `${tex(B.tex)} est multipliée par une fonction de ${tex(A.tex)}.`,
    modulation: `${tex(A.tex)} change la forme de la flèche visée.`,
  }[kind];
  let h = `<header class="tete"><h2>${titre}</h2><p class="type">${desc}</p></header>`;
  const family = kind === "facteur" ? FORMES.facteur : kind === "modulation" ? FORMES.modulation : null;
  if (family) {
    h += `<h3 class="rubrique">Forme</h3><div class="choix" role="radiogroup">${Object.entries(family).map(([k, F]) =>
      `<button role="radio" aria-checked="${L.form === k}" data-forme="${k}"><span class="choix-nom">${F.label}</span><span class="choix-aide">${F.aide}</span></button>`).join("")}</div>`;
  }
  if (kind === "terme") {
    h += `<h3 class="rubrique">Signe</h3><div class="choix deux" role="radiogroup">
      <button role="radio" aria-checked="${L.sign < 0}" data-signe="-1"><span class="choix-nom">−</span><span class="choix-aide">sort du stock</span></button>
      <button role="radio" aria-checked="${L.sign > 0}" data-signe="1"><span class="choix-nom">+</span><span class="choix-aide">entre dans le stock</span></button></div>`;
  }
  const ps = paramsOfLink(L);
  if (ps.length) h += `<h3 class="rubrique">Paramètres</h3>${ps.map(slider).join("")}`;
  if (B && B.kind !== "param") h += `<h3 class="rubrique">Effet sur ${tex(B.tex)}</h3>` + eqBlock(B.id) + graphBlock();
  h += `<button class="supprimer" data-act="supprimer">supprimer la flèche</button>`;
  return h;
}

function drawCurrentChart() {
  const host = $("#graphe");
  const n = chartNode();
  if (!host || !n || !S.res) return;
  const y = S.res.series[n.id];
  drawChart(host, { t: S.res.t, y, ghost: S.ghost, log: S.log });
  $("#titre-graphe").textContent = headline(LIB[n.lib]?.sujet || n.nom, S.res.t, y);
  const lg = document.querySelector(".legende-fantome");
  if (lg) lg.hidden = !S.ghost;
}

function renderPanel() {
  const panel = $("#panneau");
  panel.innerHTML = panelHtml();
  bindPanel(panel);
  drawCurrentChart();
}

function bindPanel(panel) {
  panel.querySelectorAll("input[type=range]").forEach((inp) => {
    let touched = false;
    const grab = () => {
      if (touched) return;
      touched = true;
      snapshot();
      $("#btn-annuler").disabled = false;
      const n = chartNode();
      if (n && S.res && !S.ghost) S.ghost = Float64Array.from(S.res.series[n.id]);
    };
    inp.addEventListener("pointerdown", grab);
    inp.addEventListener("keydown", grab);
    inp.addEventListener("input", () => {
      grab();
      const p = S.m.params[inp.dataset.p];
      p.value = +inp.value;
      inp.nextElementSibling.textContent = fmtNum(p.value, p.pct);
      recompute();
      drawCurrentChart();
      if (S.sel?.type === "node" && getNode(S.m, S.sel.id)?.kind === "param") {
        const eq = panel.querySelector(".equations");
        if (eq) eq.outerHTML = eqBlock(S.sel.id);
      }
    });
    inp.addEventListener("change", () => { touched = false; save(); });
  });
  panel.querySelectorAll("[data-forme]").forEach((b) => b.addEventListener("click", () => {
    snapshot();
    const n = chartNode();
    S.ghost = n && S.res ? Float64Array.from(S.res.series[n.id]) : null;
    setForm(S.m, getLink(S.m, S.sel.id), b.dataset.forme);
    refresh();
  }));
  panel.querySelectorAll("[data-signe]").forEach((b) => b.addEventListener("click", () => {
    snapshot();
    getLink(S.m, S.sel.id).sign = +b.dataset.signe;
    refresh();
  }));
  panel.querySelector('[data-act="log"]')?.addEventListener("click", (e) => {
    S.log = !S.log;
    e.currentTarget.setAttribute("aria-pressed", S.log);
    drawCurrentChart();
  });
  panel.querySelector('[data-act="supprimer"]')?.addEventListener("click", deleteSelection);
}

// ---------- feuilles, barre ----------

function openSheet(html) {
  const f = $("#feuille");
  f.innerHTML = `<div class="feuille-fond" data-close></div><div class="feuille-carte" role="dialog" aria-modal="true">${html}</div>`;
  f.hidden = false;
  f.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeSheet));
  return f;
}
const closeSheet = () => { $("#feuille").hidden = true; };

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeSheet(); return; }
  if (document.activeElement?.tagName === "INPUT") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
  else if ((e.key === "Backspace" || e.key === "Delete") && S.sel) { e.preventDefault(); deleteSelection(); }
});

$("#btn-annuler").addEventListener("click", undo);

$("#btn-exporter").addEventListener("click", () => {
  const { lines, params } = systemTex(S.m);
  const doc = latexDocument(S.m);
  const f = openSheet(`<header class="feuille-tete"><h2>Équations du modèle</h2><button class="fermer" data-close aria-label="Fermer">fermer</button></header>
    <div class="equations">${lines.map((l) => `<div class="eq">${tex(l, true)}</div>`).join("") || "<p>Aucune équation pour l'instant.</p>"}</div>
    <h3 class="rubrique">Paramètres</h3><p class="params-liste">${params.map((p) => tex(p)).join(", ")}</p>
    <p class="feuille-actions"><button data-copier>copier le LaTeX</button> <button data-telecharger>télécharger le .tex</button></p>`);
  f.querySelector("[data-copier]").addEventListener("click", () =>
    navigator.clipboard.writeText(doc).then(() => status("LaTeX copié."), () => status("Copie impossible : utilisez le téléchargement.")));
  f.querySelector("[data-telecharger]").addEventListener("click", () => download("world-tiers-modele.tex", doc));
});

$("#btn-partager").addEventListener("click", () => {
  const url = shareUrl(S.m);
  navigator.clipboard.writeText(url).then(
    () => status("Lien copié : il contient tout le modèle."),
    () => window.prompt("Copiez ce lien pour partager le modèle :", url));
});

$("#btn-effacer").addEventListener("click", () => {
  if (!confirm("Tout effacer et repartir de la consommation seule ?")) return;
  snapshot();
  S.m = initialModel();
  S.sel = null; S.ghost = null; S.log = false;
  refresh();
  cv.recenter();
});

$("#btn-centrer").addEventListener("click", () => cv.recenter());
new ResizeObserver(() => drawCurrentChart()).observe($("#panneau"));

S.m = load();
refresh();
