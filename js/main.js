// World⅓ : assemblage de l'interface.

import { LIB } from "./library.js";
import { simulate, addNode, addLink, getNode, getLink, removeNode, removeLink, equations, systemTex, fmtNum,
  initialModel, VERSION, parseNode, setEquation, nodeVocabulary, usedParams, syncParams, polarites, enCouleur,
  reserves, estEtat, utilise, migrer, paramsDe, valeurInitiale, posDe } from "./model.js";
import { plage } from "./calibrage.js";
import { lireRelais, relaisDe, question, demander } from "./albert.js";
import { serveurDe, connecter, urlWs, nomAuto, SITE } from "./session.js";
import { modeleEtape } from "./etapes.js";
import { NOMS_FONCTIONS, surligner, toTex } from "./expr.js";
import { MISSIONS, evaluer, regimeVu, preparer, silhouette } from "./objectifs.js";
import { lireAides } from "./aides.js";
import { createCanvas } from "./canvas.js";
import { drawChart, horizon } from "./chart.js";
import { shareUrl, readHash, latexDocument, download } from "./share.js";
import { icone, poserIcones } from "./icones.js";

const KEY = `world-tiers:modele:v${VERSION}`;
const KEY_MODE = "world-tiers:mode";
const KEY_PARCOURS = "world-tiers:parcours:v3"; // v3 : les 18 étapes
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mobile = () => matchMedia("(max-width: 860px)").matches;

const URLQ = new URLSearchParams(location.search);
// Projection (page enseignant) : un modèle reçu par message (celui d'un élève, ou celui d'une étape),
// jamais enregistré ici.
const PROJECTION = URLQ.has("projection");

// Réglages de l'enseignant : ils arrivent du serveur et changent en direct (page admin.html).
// Le lien peut aussi les porter, pour un usage sans serveur : ?mode=guide, ?aides=…, ?albert=…, ?sans=…
const LIEN = {
  mode: ["guide", "libre"].includes(URLQ.get("mode")) ? URLQ.get("mode") : null,
  aides: lireAides(location.search),
  relais: lireRelais(location.search),
  masquees: (URLQ.get("sans") ?? "").split(",").filter(Boolean),
};
let modeImpose = PROJECTION ? "libre" : LIEN.mode;
const AIDE = { ...LIEN.aides };
// sans l'aide « explications », le message dit ce qui ne va pas, pas quelle flèche tracer
const message = (err) => (err && !AIDE.explications ? err.replace(/ : tracez .*$/, ".") : err);
const couleur = (x) => (AIDE.couleurs ? enCouleur(x) : x.tex);
// le relais Albert, consulté pour chaque paramètre nouveau : celui du serveur de la classe, sauf si le lien
// ou l'enseignant en donne un autre
const RELAIS_DEFAUT = LIEN.relais ?? relaisDe(serveurDe(location.search));
let RELAIS = PROJECTION ? null : RELAIS_DEFAUT;

const S = {
  m: null, sel: null, res: null, ghost: null, err: null, hist: [], fut: [],
  tool: "select", params: false,
  // la classe : étapes masquées et étape imposée par l'enseignant
  classe: { masquees: new Set(LIEN.masquees), imposee: null },
  mode: modeImpose ?? (localStorage.getItem(KEY_MODE) === "libre" ? "libre" : "guide"),
};

const tex = (s, display = false) =>
  window.katex ? window.katex.renderToString(s, { throwOnError: false, displayMode: display, strict: false,
    trust: (c) => c.command === "\\htmlData" }) : `<code>${s}</code>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const TYPES = {
  stock: { nom: "Stock", aide: "S'accumule au fil du temps : une ressource, un capital." },
  var: { nom: "Variable", aide: "Se calcule à chaque instant (un prix, une pression) ; avec une boucle sur elle-même, elle évolue (une consommation)." },
};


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
    // un modèle d'une version précédente est repris, avec les noms d'aujourd'hui (la ressource s'appelle S)
    for (const v of [7, 6]) {
      const repris = migrer(JSON.parse(localStorage.getItem(`world-tiers:modele:v${v}`)));
      if (!repris) continue;
      if (parcoursVisible()) setTimeout(() => toast("Le parcours a changé : votre modèle est repris. « Recommencer » repart de l'étape 1.", 6000), 300);
      return repris;
    }
    // version 5 (un terme par flèche) : ses termes deviennent des équations
    const ancien = migrer(JSON.parse(localStorage.getItem("world-tiers:modele:v5")));
    if (ancien) { setTimeout(() => toast("Votre modèle a été repris : les termes des flèches forment maintenant l'équation de chaque brique.", 5000), 300); return ancien; }
  } catch { /* stockage indisponible */ }
  return S.parcours && S.mode === "guide" ? modeleEtape(S.parcours.n) : initialModel(); // ?etape=5 : le modèle de départ de l'étape
}
const save = () => {
  if (PROJECTION) return;
  try { localStorage.setItem(KEY, JSON.stringify(S.m)); } catch { /* rien */ }
  envoyerModele();
};
const snapshot = () => {
  S.hist.push(JSON.stringify(S.m));
  if (S.hist.length > 80) S.hist.shift();
  S.fut = [];
};
const renderCanvas = () => {
  const pol = polarites(S.m);
  cv.render(S.m, S.sel, { ...(AIDE.signes ? pol : { boucles: pol.boucles }), bad: new Set(S.res?.bad ?? []) });
};

function recompute() {
  try { S.res = simulate(S.m); S.err = null; } catch (e) { S.res = null; S.err = e.message; }
  verifierMission();
}

// ---------- parcours (mode guidé) ----------

// Progression : étape courante, étapes accomplies.
// L'enseignant peut faire commencer à une étape : ?etape=5.
function chargerParcours() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY_PARCOURS)); } catch { /* rien */ }
  p = { n: 0, faits: [], regimes: {}, replie: false, ...(p ?? {}) };
  const url = new URLSearchParams(location.search);
  const q = +(url.get("etape") ?? url.get("mission"));
  if (q >= 1 && q <= MISSIONS.length) p.n = q - 1;
  p.n = Math.min(Math.max(0, p.n), MISSIONS.length - 1);
  return p;
}
const sauverParcours = () => {
  if (PROJECTION) return;
  try { localStorage.setItem(KEY_PARCOURS, JSON.stringify(S.parcours)); } catch { /* rien */ }
  envoyerModele();
};

// Les étapes visibles (l'enseignant peut en masquer), et l'étape imposée à toute la classe.
const visibles = () => MISSIONS.map((_, i) => i).filter((i) => !S.classe.masquees.has(MISSIONS[i].id));
const indexEtape = (id) => { const i = MISSIONS.findIndex((M) => M.id === id); return i < 0 ? null : i; };
const imposee = () => indexEtape(S.classe.imposee);

/**
 * Applique l'étape imposée par l'enseignant, une fois par nouvelle étape imposée : l'élève passe à cette
 * étape, avec son modèle de départ ; son étape et son modèle sont gardés (P.avant) pour qu'il y revienne
 * quand il veut. Il peut aussi continuer le parcours depuis l'étape imposée. Quand l'enseignant rend la
 * main, l'élève resté sur l'étape imposée revient à la sienne ; celui qui a avancé garde sa place.
 * Renvoie "impose", "rendu" ou null (pour le message).
 */
function calerParcours() {
  const P = S.parcours;
  if (!P) return null;
  const id = S.classe.imposee ?? null;
  let quoi = null;
  if (id !== (P.imposeeVue ?? null)) {
    const imp = imposee(), avant = indexEtape(P.imposeeVue);
    if (imp !== null) {
      if (!P.avant) P.avant = { n: P.n, m: S.m ? JSON.stringify(S.m) : null };
      P.n = imp;
      remplacerModele(modeleEtape(imp));
      quoi = "impose";
    } else if (P.avant && P.n === avant) {
      revenir();
      quoi = "rendu";
    }
    P.imposeeVue = id;
  }
  const v = visibles();
  if (v.length && !v.includes(P.n) && P.n !== imposee()) P.n = v.find((i) => i > P.n) ?? v.at(-1);
  sauverParcours();
  return quoi;
}
function remplacerModele(m) {
  if (!S.m) return; // au chargement, load() lit le modèle enregistré, déjà remplacé
  S.m = m;
  S.res = null; // l'ancienne simulation ne doit pas valider l'étape du nouveau modèle
  S.hist = []; S.fut = []; S.ghost = null; S.sel = null;
  save();
}
/** Retour à l'étape et au modèle d'avant l'étape imposée. */
function revenir() {
  const P = S.parcours, a = P.avant;
  if (!a) return;
  delete P.avant;
  P.n = a.n;
  let m = null;
  try { m = a.m ? JSON.parse(a.m) : null; } catch { /* rien */ }
  if (m && m.v !== VERSION) m = migrer(m);
  if (m?.v === VERSION) { syncParams(m); remplacerModele(m); }
}
const parcoursVisible = () => !!S.parcours && (S.mode === "guide" || imposee() !== null);

// glisse : un curseur est en train de bouger ; un avenir ne compte que là où l'élève s'arrête
let reussite = false, glisse = false, indices = { id: null, n: 0 };
function verifierMission() {
  if (!parcoursVisible()) return;
  const P = S.parcours, M = MISSIONS[P.n], vus = (P.regimes ??= {})[M.id] ?? [];
  if (M.regimes && !glisse) {
    const r = regimeVu(S.m, S.res, P.n);
    if (r && !vus.includes(r)) { P.regimes[M.id] = [...vus, r]; sauverParcours(); }
  }
  if (!P.faits.includes(M.id) && evaluer(S.m, S.res, P.n, P.regimes[M.id])) { P.faits.push(M.id); reussite = true; sauverParcours(); }
  renderMission();
}

function renderMission() {
  const box = $("#mission");
  const P = S.parcours;
  box.hidden = !parcoursVisible();
  if (box.hidden) return;
  const M = MISSIONS[P.n], fait = P.faits.includes(M.id), vus = P.regimes?.[M.id] ?? [];
  if (indices.id !== M.id) indices = { id: M.id, n: 0 };
  const v = visibles(), k = v.indexOf(P.n), impose = imposee() !== null, suivante = v.find((i) => i > P.n);
  box.classList.toggle("accomplie", fait);
  box.innerHTML = `<header class="mission-tete">
      <span class="mission-num">${k >= 0 ? `Étape ${k + 1} / ${v.length}` : "Étape"}${impose && P.n === imposee() ? " · choisie par l'enseignant" : ""}</span>
      <button class="icone-btn" data-replier aria-label="${P.replie ? "Déplier" : "Replier"} l'étape">${icone(P.replie ? "deplier" : "replier")}</button>
    </header>
    ${P.replie ? "" : `<div class="mission-corps${AIDE.silhouette ? "" : " sans-silhouette"}">${AIDE.silhouette ? silhouette(M.forme) : ""}
      <div><p class="mission-titre">${esc(M.titre)}</p><p class="mission-detail">${esc(M.detail)}</p>
      ${M.regimes ? `<ul class="mission-regimes">${M.regimes.map((r) => `<li class="${vus.includes(r.id) ? "vu" : ""}">${
        vus.includes(r.id) ? icone("coche") : `<i aria-hidden="true"></i>`}${esc(r.nom)}</li>`).join("")}</ul>` : ""}
      ${AIDE.indices && !fait ? M.indices.slice(0, indices.n).map((t) => `<p class="mission-indice">${esc(t)}</p>`).join("")
        + (indices.n < M.indices.length ? `<button class="btn lien" data-indice>${indices.n ? "Indice suivant" : "Indice"}</button>` : "") : ""}</div></div>
    <footer class="mission-pied">${fait
      ? `<span class="mission-ok">${icone("coche")}Étape franchie</span><p class="mission-ensuite">${esc(M.ensuite)}</p>
         ${suivante !== undefined ? `<button class="btn principal" data-suivante>Étape suivante</button>`
           : `<button class="btn" data-recommencer>Reprendre le parcours au début</button>`}`
      : ""}
      ${P.avant && P.avant.n !== undefined ? `<button class="btn lien mission-retour" data-revenir>Revenir à mon étape${
        MISSIONS[P.avant.n] ? ` (${esc(MISSIONS[P.avant.n].titre.toLowerCase())})` : ""} et à mon modèle</button>` : ""}
    </footer>`}`;
  if (reussite) { box.classList.remove("reussie"); void box.offsetWidth; box.classList.add("reussie"); reussite = false; }
  const aller = (k) => {
    P.n = k;
    const avant = JSON.stringify(S.m);
    if (preparer(S.m, k)) { // la consommation C devient la production Y
      S.hist.push(avant); S.fut = [];
      S.sel = null; S.ghost = null;
      refresh();
      toast("La brique C s'appelle maintenant Y : la production.", 5000);
    }
    sauverParcours();
    verifierMission();
  };
  $("[data-replier]", box).addEventListener("click", () => { P.replie = !P.replie; sauverParcours(); renderMission(); });
  $("[data-suivante]", box)?.addEventListener("click", () => aller(suivante));
  $("[data-indice]", box)?.addEventListener("click", () => { indices.n++; renderMission(); });
  $("[data-revenir]", box)?.addEventListener("click", () => { revenir(); sauverParcours(); refresh(); cv.recenter(); });
  $("[data-recommencer]", box)?.addEventListener("click", () => recommencer(false));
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
  consulterAlbert();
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
  if (!modeImpose && !PROJECTION) localStorage.setItem(KEY_MODE, mode);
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
  link: "Tirez d'une brique A vers une brique B : A devient disponible dans l'équation de B · revenez sur A : une boucle, A dans sa propre équation",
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
  toast(neufs.length === 1 ? `Nouveau paramètre ${p.tex.replace(/[\\{}]/g, "")}${AIDE.legendes ? ` : ${p.label.toLowerCase()}` : ", réglable en bas."}`
    : `${neufs.length} nouveaux paramètres, réglables en bas.`);
  return true;
}

function onLink(spec) {
  const before = JSON.stringify(S.m);
  const r = addLink(S.m, spec);
  if (r.err) { toast(r.err, 3500); return; }
  S.hist.push(before);
  S.fut = [];
  const A = getNode(S.m, spec.from), B = getNode(S.m, spec.to);
  // on ouvre l'équation de la cible : c'est là que la source sert
  S.sel = { type: "node", id: B.id };
  toast(A.id === B.id ? `${A.nom} est disponible dans sa propre équation.` : `${A.nom} est disponible dans l'équation de ${B.nom.toLowerCase()}.`, 3000);
  S.ghost = null;
  refresh();
  setTimeout(ouvrirSaisie, 30);
}

function deleteSelection() {
  if (!S.sel) return;
  snapshot();
  let retires = [];
  const L = S.sel.type === "link" ? getLink(S.m, S.sel.id) : null;
  if (S.sel.type === "node") removeNode(S.m, S.sel.id); else retires = removeLink(S.m, S.sel.id);
  S.sel = null;
  refresh();
  if (retires.length && L) toast(`Retiré de l'équation de ${getNode(S.m, L.to)?.nom.toLowerCase() ?? "la brique"} : ${retires.join(" ")}`, 4000);
}

function insets() {
  const insp = $("#inspecteur");
  const open = !insp.hidden;
  if (mobile()) return { top: 60, right: 12, bottom: (open ? insp.getBoundingClientRect().height : 0) + 60, left: 12 };
  const right = (open ? insp.getBoundingClientRect().width + 28 : 0) + 20;
  // le schéma se cadre à droite de la carte de l'étape, s'il reste assez de place
  const carte = $("#mission"), bord = !carte.hidden && !S.parcours?.replie ? carte.getBoundingClientRect().right + 16 : 20;
  return { top: 70, right, bottom: 64, left: innerWidth - right - bord > 560 ? bord : 20 };
}

const cv = createCanvas($("#canvas"), {
  onSelect: select,
  onLink,
  onMoved: () => save(),
  onHint: toast,
  onAddAt: (p) => openAddDialog(p),
  insets,
});

// ---------- session (site principal) ----------

// Sur le site principal, chaque élève a une session : son modèle et son étape partent vers la page
// enseignant (visibles 24 h) ; les réglages de l'enseignant arrivent en direct. Nom par défaut « Héron 27 »,
// que l'élève peut changer (badge en haut). Si l'enseignant l'exige (page enseignant, « Nom obligatoire »),
// l'élève doit taper son nom avant de continuer. L'élève peut aussi refuser le partage.
const KEY_SESSION = "world-tiers:session";
const SESSION = !PROJECTION && (location.hostname === SITE || URLQ.has("serveur"));
const SERVEUR = serveurDe(location.search);
let lien = null, envoiTimer = null, etatSession = "";
const MOI = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY_SESSION)) ?? {}; } catch { /* rien */ }
  if (!s.id) s.id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return s;
})();
const ecrireMoi = () => { try { localStorage.setItem(KEY_SESSION, JSON.stringify(MOI)); } catch { /* rien */ } };
const monNom = () => MOI.nom || nomAuto(MOI.id);

function envoyerModele(maintenant = false) {
  if (!lien || !S.parcours) return;
  clearTimeout(envoiTimer);
  envoiTimer = setTimeout(() => lien?.envoyer({ t: "modele", modele: S.m,
    parcours: { etape: MISSIONS[S.parcours.n]?.id ?? null, faits: S.parcours.faits } }), maintenant ? 0 : 1000);
}

function appliquerConfig(c) {
  modeImpose = c.mode || LIEN.mode;
  Object.assign(AIDE, c.aides ?? LIEN.aides);
  RELAIS = c.albert ? lireRelais(`?albert=${encodeURIComponent(c.albert)}`) : RELAIS_DEFAUT;
  S.classe = { masquees: new Set(c.masquees ?? []), imposee: c.imposee ?? null };
  demanderNomSiExige(!!c.nomExige);
  const quoi = calerParcours();
  if (quoi === "impose") toast(`L'enseignant propose à toute la classe l'étape « ${MISSIONS[S.parcours.n].titre} ». Votre modèle est gardé : vous pouvez y revenir.`, 6000);
  if (quoi === "rendu") toast("Vous reprenez votre étape et votre modèle.", 4000);
  setMode(modeImpose ?? S.mode);
  refresh();
  if (quoi) cv.recenter();
}

function badgeSession() {
  const b = $("#session-badge");
  b.hidden = !SESSION;
  if (!SESSION) return;
  b.dataset.etat = MOI.refus ? "refus" : etatSession;
  // le nom tiré au hasard (« Héron 27 ») n'est montré qu'à l'enseignant : l'élève voit le sien, ou « Partagé »
  b.innerHTML = `<i class="point" aria-hidden="true"></i><span>${MOI.refus ? "Non partagé" : MOI.nomChoisi ? esc(MOI.nom) : "Partagé"}</span>`;
  b.title = MOI.refus ? "Votre modèle n'est pas partagé avec l'enseignant"
    : { ouvert: "Votre modèle est visible par l'enseignant", coupe: "Connexion perdue : nouvel essai en cours",
      refuse: "Serveur indisponible" }[etatSession] ?? "Connexion…";
}

// Nom obligatoire : la fenêtre du nom s'ouvre (et ne se ferme qu'une fois le nom tapé) ; si l'enseignant
// retire l'obligation, elle se ferme.
function demanderNomSiExige(exige) {
  const bloque = !$("#feuille").hidden && $("#feuille").dataset.bloque;
  if (exige && !MOI.nomChoisi && !bloque) dialogueNom(true);
  else if (!exige && bloque) closeSheet();
}

function demarrer() {
  if (!SESSION || MOI.refus) return;
  lien?.fermer();
  lien = connecter(urlWs(SERVEUR, "eleve", { id: MOI.id, nom: monNom(), choisi: MOI.nomChoisi ? 1 : 0 }), {
    message: (m) => { if (m.t === "config") appliquerConfig(m.config); },
    etat: (e) => { etatSession = e; badgeSession(); if (e === "ouvert") envoyerModele(true); },
  });
}

function dialogueNom(force = false) {
  const f = openSheet(`<form class="dialogue" id="form-nom" autocomplete="off">
    ${force ? `<header class="dialogue-tete"><h2>Votre nom</h2></header>` : dialogHead("Partage avec l'enseignant")}
    <label class="champ"><span class="etiquette">${force ? "Tapez votre nom pour commencer" : "Votre nom"}</span>
      <input name="nom" maxlength="30" ${force ? "required" : ""} value="${esc(MOI.nomChoisi ? MOI.nom : "")}"
        placeholder="${force ? "Prénom et nom" : "Prénom ou surnom"}"></label>
    <p class="note">${MOI.refus ? "Votre modèle n'est pas partagé." : "Votre modèle et votre progression sont visibles par l'enseignant pendant 24 h."}
      ${force ? "" : " Sans nom, l'enseignant voit un nom tiré au hasard."}</p>
    <footer class="dialogue-pied">
      ${force ? "" : `<button type="button" class="btn" data-partage>${MOI.refus ? "Partager à nouveau" : "Ne pas partager mon modèle"}</button>`}
      <button type="submit" class="btn principal">${force ? "Commencer" : "Enregistrer"}</button>
    </footer></form>`, { bloquant: force });
  const form = $("#form-nom", f);
  setTimeout(() => form.elements.nom.focus(), 30);
  $("[data-partage]", f)?.addEventListener("click", () => {
    MOI.refus = !MOI.refus;
    ecrireMoi();
    closeSheet();
    if (MOI.refus) { lien?.fermer(); lien = null; toast("Votre modèle n'est plus partagé avec l'enseignant."); }
    else { demarrer(); toast("Votre modèle est de nouveau visible par l'enseignant."); }
    badgeSession();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const nom = form.elements.nom.value.replace(/\s+/g, " ").trim().slice(0, 30);
    if (force && !nom) return;
    MOI.nom = nom;
    MOI.nomChoisi = !!nom;
    ecrireMoi();
    closeSheet();
    badgeSession();
    if (lien) lien.envoyer({ t: "nom", nom: monNom(), choisi: MOI.nomChoisi });
    else demarrer();
  });
}

// ---------- projection (page enseignant) ----------

let premiereProjection = true;
function recevoirProjection(e) {
  if (e.origin !== location.origin || e.data?.t !== "modele") return;
  // une étape (page enseignant, « ouvrir à cette étape ») : mode guidé, la carte de l'étape
  const k = e.data.etape;
  if (Number.isInteger(k) && MISSIONS[k]) {
    modeImpose = "guide";
    S.parcours = { n: k, faits: [], regimes: {}, replie: false };
  } else {
    modeImpose = "libre";
    S.parcours = null;
  }
  S.res = null; // la simulation du modèle précédent ne doit pas valider l'étape
  setMode(modeImpose);
  if (e.data.recentrer) premiereProjection = true;
  let m = e.data.modele;
  if (m?.v >= 5 && m.v < VERSION) m = migrer(m);
  if (!m || m.v !== VERSION || !Array.isArray(m.nodes)) { S.m = initialModel(); S.m.nodes = []; }
  else { S.m = m; syncParams(S.m); }
  S.hist = []; S.fut = []; S.ghost = null;
  refresh();
  if (premiereProjection) { cv.recenter(); premiereProjection = false; }
}

// ---------- Albert ----------

// Chaque paramètre nouveau est soumis à Albert, par le relais : le calibrage local répond d'abord (la page
// n'attend pas), Albert précise ensuite légende, valeur et plage. Les paramètres incertains passent en premier.
// La réponse s'applique tant que le paramètre est à la même place et que l'élève n'y a pas touché.
// Les réponses sont gardées : la même question n'est posée qu'une fois (et le relais les garde pour la classe).
const KEY_ALBERT = "world-tiers:albert:v1";
const EN_VOL = 3; // questions en cours à la fois, au plus : une étape entière ne part pas d'un bloc
const enCours = new Set(), echecs = new Set();
let albertTimer = null, pannes = 0; // trois échecs de suite (relais sans clé, Albert absent) : on n'insiste plus

const memoire = () => { try { return JSON.parse(localStorage.getItem(KEY_ALBERT)) ?? {}; } catch { return {}; } };
function consulterAlbert() {
  if (!RELAIS || pannes >= 3) return;
  clearTimeout(albertTimer);
  albertTimer = setTimeout(() => {
    const attente = Object.entries(S.m.params)
      .filter(([pid, P]) => pid.startsWith("p:") && P.albert !== P.role && !P.touche)
      .sort(([, a], [, b]) => (a.sur !== false) - (b.sur !== false));
    for (const [pid, P] of attente) {
      if (enCours.size >= EN_VOL) break; // la suite partira quand une réponse arrive
      const q = question(S.m, pid, { paramsDe, estEtat, valeurInitiale });
      const cle = JSON.stringify([q.equation, q.parametre, P.role]);
      if (enCours.has(cle) || echecs.has(cle)) continue;
      const deja = memoire()[cle];
      if (deja) { appliquerAlbert(pid, P.role, deja, false); continue; }
      enCours.add(cle);
      demander(RELAIS, q).then((r) => {
        try { localStorage.setItem(KEY_ALBERT, JSON.stringify({ ...memoire(), [cle]: r })); } catch { /* rien */ }
        pannes = 0;
        appliquerAlbert(pid, P.role, r, true);
      }, () => { echecs.add(cle); pannes++; }).finally(() => { enCours.delete(cle); consulterAlbert(); });
    }
  }, 1200);
}
function appliquerAlbert(pid, role, r, annoncer) {
  const P = S.m.params[pid];
  if (!P || P.role !== role || P.touche) return; // déplacé ou réglé entre-temps
  // garde-fou : une forme reconnue (taux, plafond…) a une valeur sûre ; si Albert s'en écarte de plus d'un
  // facteur 10, ou si la valeur est celle du modèle visé (fixe), on garde la valeur locale (et la légende d'Albert), dans une plage qui la contient
  if (P.sur !== false && P.value && !(!P.fixe && Math.abs(r.value / P.value) <= 10 && Math.abs(r.value / P.value) >= 0.1)) {
    r = { ...r, value: P.value, pct: P.pct, min: Math.min(P.min, r.min), max: Math.max(P.max, r.max), step: P.step };
    if (r.pct && r.max > 1) r.max = Math.max(1, P.value);
  }
  Object.assign(P, r, { albert: role });
  recompute();
  renderCanvas();
  renderParams();
  drawCurrentChart();
  save();
  if (annoncer && AIDE.legendes) toast(`Albert : ${P.tex.replace(/[\\{}]/g, "")}, ${P.label.toLowerCase()}.`, 3500);
}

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
// la production Y n'est pas proposée tant que C en tient lieu : C devient Y d'elle-même à l'étape 12
const suggestions = () => Object.keys(LIB).filter((k) => !getNode(S.m, k)
  && !(k === "Y" && S.mode === "guide" && S.m.nodes.some((n) => n.lib === "C" && estEtat(n, S.m))));

function placeNode(k, custom, at) {
  snapshot();
  const [x, y] = cv.freeSpot(at ?? (k && posDe(S.m, LIB[k])));
  const node = k ? addNode(S.m, k, x, y) : addNode(S.m, null, x, y, custom);
  closeSheet();
  S.sel = { type: "node", id: node.id };
  refresh();
  toast(`${node.nom} ajoutée.`);
}

const dialogHead = (titre) => `<header class="dialogue-tete"><h2>${titre}</h2>
  <button type="button" class="icone-btn" data-close aria-label="Fermer">${icone("croix")}</button></header>`;

// inter : seulement une variable libre (proposée aussi en mode guidé)
function openAddDialog(at = null, inter = false) {
  if (S.mode === "guide" && !inter) return openLibraryDialog(at);
  const sug = inter ? [] : suggestions();
  const types = inter ? { var: TYPES.var } : TYPES;
  const f = openSheet(`<form class="dialogue" id="form-ajout" autocomplete="off" novalidate>
    ${dialogHead(inter ? "Nouvelle variable" : "Nouvelle brique")}
    ${sug.length ? `<div class="suggestions"><span class="etiquette">Bibliothèque</span>${sug.map((k) =>
      `<button type="button" class="puce" data-sug="${k}">${tex(LIB[k].tex)}<span>${LIB[k].nom}</span></button>`).join("")}</div>` : ""}
    <div class="champs">
      <label class="champ"><span class="etiquette">Nom</span><input name="nom" required placeholder="${inter ? "ex. Pression sur la ressource" : "ex. Population"}"></label>
      <label class="champ champ-sym"><span class="etiquette">Symbole</span>
        <span class="sym-saisie"><input name="tex" required placeholder="ex. P, Pop, η" spellcheck="false"><span class="apercu" aria-hidden="true"></span></span></label>
    </div>
    <fieldset class="types"${inter ? " hidden" : ""}><legend class="etiquette">Type</legend>
      ${Object.entries(types).map(([k, T]) => `<label class="type-carte">
        <input type="radio" name="kind" value="${k}" ${k === (inter ? "var" : "stock") ? "checked" : ""}>
        <span class="type-ico ${k}">${icone(k)}</span><span class="type-nom">${T.nom}</span><span class="type-aide">${T.aide}</span></label>`).join("")}
    </fieldset>
    <p class="note" id="note-ajout">${inter ? TYPES.var.aide : ""}</p>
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
    note.textContent = k ? `De la bibliothèque : ${LIB[k].desc.toLowerCase().replace(/\.$/, "")}.` : inter ? TYPES.var.aide : "";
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
      return fail("Ce symbole est déjà un paramètre.");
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
    <button type="button" class="btn lien" data-inter>Ou créer une variable…</button>
    <footer class="dialogue-pied">
      <button type="button" class="btn" data-close>Annuler</button>
      ${sug.length ? `<button type="submit" class="btn principal">Ajouter</button>` : ""}
    </footer></form>`);
  const form = $("#form-ajout", f);
  $("[data-inter]", form).addEventListener("click", () => openAddDialog(at, true));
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
  return L ? getNode(S.m, L.to) ?? null : null;
}

function slider(pid) {
  const p = S.m.params[pid];
  if (!p) return "";
  const pc = ((p.value - p.min) / (p.max - p.min || 1)) * 100;
  return `<div class="curseur">
    <label for="p-${pid}"><span class="ctex">${tex(p.tex)}</span><span class="clab">${AIDE.legendes || !pid.startsWith("p:") ? p.label : ""}${
      p.albert && AIDE.legendes ? ` <span class="par-albert" title="Légende et plage proposées par Albert">Albert</span>` : ""}</span></label>
    <button type="button" class="valeur" data-fixer="${pid}" title="Saisir une valeur">${fmtNum(p.value, p.pct)}</button>
    <input id="p-${pid}" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}" data-p="${pid}" style="--p:${pc}%">
  </div>`;
}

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
  // une erreur de tout le modèle (intermédiaires en cercle, calcul qui diverge) : on la montre,
  // l'équation reste à corriger ; la note suit la saisie (voir alerteModele)
  const alerte = `<p class="note erreur" id="alerte-modele">${esc(S.err ?? "")}</p>`;
  if (S.sel.type === "node") {
    const n = getNode(S.m, S.sel.id);
    const h = headerHtml(`${tex(n.tex)} <span class="nom">${esc(n.nom)}</span>`, TYPES[n.kind]?.nom ?? "");
    return h + alerte + graphBlock() + editorHtml(n);
  }
  if (S.err) return alerte;
  const L = getLink(S.m, S.sel.id);
  const A = getNode(S.m, L.from), B = getNode(S.m, L.to);
  const sert = utilise(S.m, B, A.id);
  const dans = A.id === B.id ? "sa propre équation" : `l'équation de ${esc(B.nom.toLowerCase())}`;
  return headerHtml(A.id === B.id ? `${tex(A.tex)} ↻` : `${tex(A.tex)} → ${tex(B.tex)}`, A.id === B.id ? "Boucle" : "Flèche")
    + `<p class="note">${sert ? `${tex(A.tex)} intervient dans ${dans}.`
      : `${tex(A.tex)} est disponible dans ${dans}, mais n'y figure pas encore.`}</p>
      <button class="btn" data-ouvrir="${B.id}">Écrire l'équation de ${esc(B.nom.toLowerCase())}</button>`;
}

// ---------- éditeur de l'équation d'une brique ----------

// Le membre de gauche : dC/dt = pour ce qui évolue (stock, variable avec sa boucle), P = pour une variable calculée.
const gauche = (n) => tex(estEtat(n, S.m) ? `\\dfrac{d${couleur({ tex: n.tex, ref: { id: n.id } })}}{dt} =` : `${couleur({ tex: n.tex, ref: { id: n.id } })} =`);
const calque = (n, texte) => surligner(texte, nodeVocabulary(S.m, n), { reserves: reserves(S.m) })
  .map((x) => (x.classe && (AIDE.couleurs || !/grandeur|param/.test(x.classe)) ? `<span class="${x.classe}">${esc(x.texte)}</span>` : esc(x.texte))).join("");

// L'équation mise en forme, si elle est correcte et non vide (sinon on reste en texte).
const rendu = (n) => { const { e, err } = parseNode(S.m, n); return !err && e ? tex(toTex(e, AIDE.couleurs ? enCouleur : undefined)) : ""; };

function editorHtml(n) {
  const voc = nodeVocabulary(S.m, n).filter((v) => !v.cache && !v.discret);
  const err = message(parseNode(S.m, n).err);
  const r = rendu(n);
  const puces = (liste, cls) => liste.map((v) => `<button type="button" class="puce-sym${AIDE.couleurs ? ` ${cls}` : ""}" data-nom="${esc(v.nom)}">${esc(v.nom)}</button>`).join("");
  const grandeurs = voc.filter((v) => v.ref.id && !v.ref.pid), params = voc.filter((v) => v.ref.pid);
  return `<section class="bloc editeur">
    <div class="eq-ligne"><span class="eq-tete">${gauche(n)}</span>
    <div class="saisie-boite${r ? " rendue" : ""}">
      <button type="button" class="eq-rendu" aria-label="Modifier l'équation" title="Cliquer pour modifier">${r}</button>
      <input id="saisie" class="saisie${err ? " invalide" : ""}" value="${esc(n.expr ?? "")}" spellcheck="false" autocomplete="off"
        aria-label="${estEtat(n, S.m) ? `Équation de ${esc(n.nom)}` : `Formule de ${esc(n.nom)}`}" aria-invalid="${!!err}">
      <div class="saisie-calque" aria-hidden="true">${calque(n, n.expr ?? "")}</div>
      <ul class="completion" id="completion" role="listbox" hidden></ul>
    </div></div>
    <p class="note erreur" id="saisie-note">${esc(err ?? "")}</p>
    ${AIDE.symboles ? `<div class="symboles">
      <span class="etiquette">Grandeurs${entreesNote(n)}</span>${puces(grandeurs, "grandeur")}
      ${params.length ? `<span class="etiquette">Paramètres</span>${puces(params, "param")}` : ""}
    </div>` : ""}
    <p class="note">Un nom nouveau (k, R_max, η…) devient un paramètre, réglable en bas.</p>
  </section>`;
}
// l'équation de la brique sélectionnée, prête à être modifiée
const ouvrirSaisie = () => { const r = $(".saisie-boite.rendue .eq-rendu"); if (r) r.click(); else $("#saisie")?.focus(); };
// pour en avoir d'autres, une flèche
const entreesNote = (n) => ` <span class="sous">· une flèche ou une boucle vers ${esc(n.nom.toLowerCase())} en ajoute${
  n.kind === "var" && !estEtat(n, S.m) ? " (avec une boucle, elle évolue : dX/dt)" : ""}</span>`;

let annonceTimer = null, avantFrappe = null;
function bindEditor(panel) {
  const inp = $("#saisie", panel);
  if (!inp) return;
  const n = getNode(S.m, S.sel.id);
  const voc = nodeVocabulary(S.m, n);
  const liste = $("#completion", panel), cq = $(".saisie-calque", panel);
  const boite = $(".saisie-boite", panel), affiche = $(".eq-rendu", panel);
  let touched = false, choix = 0;
  const caler = () => { cq.scrollLeft = inp.scrollLeft; };
  // mise en forme <-> texte : un clic sur l'équation la rend modifiable ; on la quitte, elle se remet en forme
  const enTexte = () => { boite.classList.toggle("rendue", false); inp.focus(); caler(); };
  const enForme = () => {
    const r = rendu(n);
    if (!r) return;
    affiche.innerHTML = r;
    boite.classList.toggle("rendue", true);
  };
  affiche.addEventListener("click", () => { enTexte(); inp.setSelectionRange(inp.value.length, inp.value.length); });

  const appliquer = () => {
    if (!touched) { snapshot(); touched = true; }
    const avant = autoKeys();
    setEquation(S.m, n, inp.value);
    cq.innerHTML = calque(n, inp.value);
    caler();
    const apres = autoKeys();
    if (apres.length !== avant.length || apres.some((k) => !avant.includes(k))) {
      clearTimeout(annonceTimer);
      // annoncé quand la frappe s'arrête (pas pour chaque lettre de « R_max »)
      annonceTimer = setTimeout(() => { annoncerParams(avantFrappe ?? avant); avantFrappe = null; renderParams(); }, 700);
      avantFrappe ??= avant;
      renderParams();
    }
    const err = message(parseNode(S.m, n).err);
    inp.classList.toggle("invalide", !!err);
    inp.setAttribute("aria-invalid", !!err);
    $("#saisie-note", panel).textContent = err ?? "";
    recompute();
    renderCanvas();
    alerteModele();
    drawCurrentChart();
    $("#btn-annuler").disabled = false;
    save();
    consulterAlbert();
  };
  const inserer = (texte) => {
    boite.classList.toggle("rendue", false);
    const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
    const avant = inp.value.slice(0, a), apres = inp.value.slice(b);
    const sep = avant && !/[\s(]$/.test(avant) ? " " : "";
    inp.value = avant + sep + texte + apres;
    const pos = (avant + sep + texte).length;
    inp.focus();
    inp.setSelectionRange(pos, pos);
    appliquer();
  };

  // autocomplétion des symboles de l'équation
  const motCourant = () => {
    const a = inp.selectionStart ?? inp.value.length;
    const avant = inp.value.slice(0, a);
    // une dérivée en cours de frappe (« dR/d ») ou un nom (« Rm »)
    return avant.match(/(?<![\p{L}\d_])d[\p{L}\d_]+\/d?t?$/u)?.[0] ?? avant.match(/[\p{L}_][\p{L}\d_]*$/u)?.[0] ?? "";
  };
  const propositions = () => {
    const w = motCourant();
    if (!w || !AIDE.completion) return [];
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
  // navigue : l'élève a choisi une proposition avec les flèches ; sinon Entrée valide un nom déjà complet (« g C » reste « g C »)
  let navigue = false;
  inp.addEventListener("input", () => { choix = 0; navigue = false; montrer(); appliquer(); });
  inp.addEventListener("scroll", caler);
  inp.addEventListener("keyup", caler);
  inp.addEventListener("blur", () => setTimeout(() => {
    liste.hidden = true;
    if (document.activeElement !== inp) enForme();
  }, 100));
  inp.addEventListener("keydown", (e) => {
    const complet = () => { const w = motCourant(); return voc.some((v) => v.nom === w || v.alias.includes(w)); };
    if (liste.hidden || (e.key === "Enter" && !navigue && complet())) {
      if (e.key === "Enter") { e.preventDefault(); liste.hidden = true; inp.blur(); }
      return;
    }
    const p = propositions();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      navigue = true;
      choix = (choix + (e.key === "ArrowDown" ? 1 : p.length - 1)) % p.length;
      montrer();
    } else if ((e.key === "Enter" || e.key === "Tab") && p[choix]) { e.preventDefault(); accepter(p[choix]); }
    else if (e.key === "Escape") { e.stopPropagation(); liste.hidden = true; }
  });
  $$(".puce-sym", panel).forEach((b) => {
    b.addEventListener("mousedown", (e) => e.preventDefault()); // la saisie garde le focus
    b.addEventListener("click", () => inserer(b.dataset.nom));
  });
}

// la note d'erreur du modèle et le graphique, qui s'excluent
function alerteModele() {
  const a = $("#alerte-modele"), g = $("#graphe");
  if (a) a.textContent = S.err ?? "";
  if (g) g.hidden = !!S.err;
}

function drawCurrentChart() {
  const host = $("#graphe");
  const n = chartNode();
  alerteModele();
  if (!host || !n || !S.res) return;
  // la capacité se lit à côté de ce que l'on consomme (ou produit) ; la pression, par rapport à 1
  const act = n.lib === "Q" && (getNode(S.m, "Y") ?? getNode(S.m, "C"));
  drawChart(host, { t: S.res.t, y: S.res.series[n.id], ghost: S.ghost, log: false,
    fin: horizon(S.res.t, S.m.nodes.filter((x) => estEtat(x, S.m)).map((x) => S.res.series[x.id])),
    avec: act ? { y: S.res.series[act.id], nom: act.nom } : null, seuil: n.lib === "P" ? 1 : null });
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
  // la valeur initiale d'une variable qui se calcule (P = …) ne sert à rien : on ne la montre pas
  const inits = S.m.nodes.filter((n) => estEtat(n, S.m) || !n.expr?.trim())
    .map((n) => n.params.init ?? n.params.base).filter((k) => S.m.params[k]);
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

// Saisir une valeur exacte : un clic sur la valeur la rend modifiable (en % pour un taux).
function fixerValeur(b) {
  const pid = b.dataset.fixer, p = S.m.params[pid];
  if (!p) return;
  const champ = document.createElement("input");
  champ.className = "valeur-saisie";
  champ.inputMode = "decimal";
  champ.setAttribute("aria-label", `Valeur de ${p.tex.replace(/[\\{}]/g, "")}${p.pct ? " (en %)" : ""}`);
  champ.value = String(Number((p.pct ? p.value * 100 : p.value).toPrecision(6))).replace(".", ",");
  b.replaceWith(champ);
  champ.focus();
  champ.select();
  let fini = false;
  const finir = (garder) => {
    if (fini) return;
    fini = true;
    const v = Number(champ.value.replace(/\s/g, "").replace(",", ".").replace(/%$/, "")) / (p.pct ? 100 : 1);
    if (garder && champ.value.trim() && isFinite(v) && v !== p.value) {
      snapshot();
      const n = chartNode();
      if (n && S.res) S.ghost = Float64Array.from(S.res.series[n.id]);
      Object.assign(p, plage({ ...p, value: v }), { touche: true });
      recompute();
      renderCanvas();
      drawCurrentChart();
      $("#btn-annuler").disabled = false;
      save();
    }
    renderParams();
  };
  champ.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); finir(true); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finir(false); }
  });
  champ.addEventListener("blur", () => finir(true));
}

function bindSliders(root) {
  $$("[data-fixer]", root).forEach((b) => b.addEventListener("click", () => fixerValeur(b)));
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
      glisse = true;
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
    inp.addEventListener("change", () => { touched = false; glisse = false; verifierMission(); save(); });
  });
}

function bindPanel(panel) {
  bindSliders(panel);
  bindEditor(panel);
  $$("[data-ouvrir]", panel).forEach((b) => b.addEventListener("click", () => { select({ type: "node", id: b.dataset.ouvrir }); ouvrirSaisie(); }));
  $('[data-act="supprimer"]', panel)?.addEventListener("click", deleteSelection);
  $('[data-act="fermer"]', panel)?.addEventListener("click", () => select(null));
}

// ---------- feuilles ----------

// bloquant : ni le fond ni Échap ne ferment la feuille (nom exigé)
function openSheet(html, { bloquant = false } = {}) {
  const f = $("#feuille");
  f.dataset.bloque = bloquant ? "1" : "";
  f.innerHTML = `<div class="feuille-fond"${bloquant ? "" : " data-close"}></div><div class="feuille-carte" role="dialog" aria-modal="true">${html}</div>`;
  f.hidden = false;
  $$("[data-close]", f).forEach((b) => b.addEventListener("click", closeSheet));
  return f;
}
const closeSheet = () => { $("#feuille").hidden = true; $("#feuille").innerHTML = ""; };

function openEquations() {
  const { lines, params } = systemTex(S.m, AIDE.couleurs ? enCouleur : undefined);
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
    if (open && $("#feuille").dataset.bloque) return;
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
// Recommencer : la consommation seule et, en mode guidé, l'étape 1 (première étape visible), rien de franchi
function recommencer(demander = true) {
  const guide = parcoursVisible();
  if (demander && !confirm(guide ? "Recommencer à l'étape 1, avec la consommation seule ? (Annuler rend le modèle.)"
    : "Repartir de la consommation seule ? (Annuler reste possible.)")) return;
  snapshot();
  S.m = initialModel();
  S.sel = null; S.ghost = null; S.res = null;
  S.parcours.faits = [];
  S.parcours.regimes = {};
  S.parcours.n = visibles()[0] ?? 0;
  sauverParcours();
  refresh();
  cv.recenter();
}
$("#btn-effacer").addEventListener("click", () => recommencer());
$("#btn-centrer").addEventListener("click", () => cv.recenter());
$("#btn-zoom-plus").addEventListener("click", () => cv.zoom(1 / 1.25));
$("#btn-zoom-moins").addEventListener("click", () => cv.zoom(1.25));
new ResizeObserver(() => drawCurrentChart()).observe($("#inspecteur"));

poserIcones();
if (PROJECTION) {
  document.body.classList.add("projection");
  S.parcours = null;
  S.m = initialModel();
  S.m.nodes = [];
  window.addEventListener("message", recevoirProjection);
  parent.postMessage({ t: "pret" }, location.origin);
} else {
  S.parcours = chargerParcours();
  S.m = load();
  if (!SESSION) calerParcours(); // les étapes masquées du lien ; en session, la configuration arrive du serveur
}
setMode(S.mode);
setTool("select");
refresh();
if (SESSION) {
  $("#session-badge").addEventListener("click", () => dialogueNom(false));
  badgeSession();
  demarrer();
}
