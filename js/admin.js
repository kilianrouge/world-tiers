// Page enseignant. Au centre : les sessions des élèves des dernières 24 h, chacune avec l'aperçu de ses
// courbes et de ses équations ; un clic l'ouvre en grand pour la projeter. Dans le menu latéral : l'accès
// (clé enseignant), les liens élèves, le parcours (ouvrir un modèle à une étape, masquer, imposer, rendre
// la main), le mode, les aides, Albert. Les réglages partent en direct vers toutes les sessions.

import { AIDES } from "./aides.js";
import { MISSIONS } from "./objectifs.js";
import { lireRelais, demander } from "./albert.js";
import { connecter, urlWs, serveurDe, nomAuto, SERVEUR_DEFAUT } from "./session.js";
import { simulate, systemTex, enCouleur, estEtat } from "./model.js";
import { modeleEtape } from "./etapes.js";
import { poserIcones } from "./icones.js";

const KEY = "world-tiers:admin", KEY_CLE = "world-tiers:admin:cle", KEY_TIROIR = "world-tiers:admin:tiroir";
const SERVEUR = serveurDe(location.search);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const base = new URL("./", location.href).href;
const lire = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* rien */ } };
const tex = (s) => (window.katex ? window.katex.renderToString(s, { throwOnError: false, strict: false }) : `<code>${esc(s)}</code>`);

let toastTimer = null;
function toast(msg, duree = 2600) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("vu");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("vu"), duree);
}

// ---------- réglages ----------

const aidesDefaut = () => Object.fromEntries(AIDES.map((a) => [a.id, a.defaut]));
let R = { mode: "", albert: "", masquees: [], imposee: null, ...(lire(KEY) ?? {}) };
R.aides = { ...aidesDefaut(), ...R.aides };

let cle = lire(KEY_CLE);
let lien = null, etat = "", erreur = "";
const sessions = new Map();
let retirees = 0;
let vu = null; // { id } : une session ; { etape, solution } : un modèle d'étape

const connecte = () => etat === "ouvert" && !erreur;
const relais = () => (R.albert ? lireRelais(`?albert=${encodeURIComponent(R.albert)}`) : null);
const configDe = () => ({ mode: R.mode, aides: R.aides, albert: relais()?.replace(/\/$/, "") ?? "", masquees: R.masquees, imposee: R.imposee });
const suffixe = SERVEUR !== SERVEUR_DEFAUT ? `serveur=${encodeURIComponent(SERVEUR)}` : "";
const liens = () => ({
  principal: `${base}${suffixe ? `?${suffixe}` : ""}`,
  nom: `${base}?nom${suffixe ? `&${suffixe}` : ""}`,
});

/** Un changement de réglage : gardé ici, et envoyé à toutes les sessions. */
function changer(maj) {
  Object.assign(R, maj);
  ecrire(KEY, R);
  if (connecte()) lien.envoyer({ t: "config", config: configDe() });
  afficher();
}

// ---------- le menu latéral ----------

const groupes = [...new Set(AIDES.map((a) => a.groupe))];
$("#aides").innerHTML = groupes.map((g) => `<fieldset class="admin-groupe"><legend>${g}</legend>
  ${AIDES.filter((a) => a.groupe === g).map((a) => `<label class="admin-aide">
    <input type="checkbox" name="aide" value="${a.id}"><span class="interrupteur" aria-hidden="true"></span>
    <span><b>${esc(a.nom)}</b><span>${esc(a.detail)}</span></span></label>`).join("")}</fieldset>`).join("");

function blocAcces() {
  const b = $("#bloc-acces");
  if (connecte()) {
    b.innerHTML = `<h2>Accès</h2><div class="acces-ok"><i class="point" aria-hidden="true"></i>Connecté : sessions et réglages en direct
      <button class="btn lien" type="button" data-oublier>Changer de clé</button></div>`;
  } else {
    const msg = { "sans-cle": `Le serveur n'a pas encore de clé enseignant. Choisissez-en une et enregistrez-la depuis le dossier
        world-tiers : <code>npx wrangler secret put CLE_ENSEIGNANT --name world-tiers-salle</code>`,
      refusee: "Clé refusée.", trop: "Trop d'essais : réessayez dans quelques minutes." }[erreur]
      ?? (cle && etat === "coupe" ? "Serveur injoignable : nouvel essai en cours…" : "");
    b.innerHTML = `<h2>Accès</h2>
      <p class="tiroir-note">La clé enseignant donne accès aux sessions des élèves et aux réglages en direct.</p>
      <div class="lien-ligne"><input type="password" name="cle" placeholder="Clé enseignant" autocomplete="current-password" aria-label="Clé enseignant">
        <button class="btn principal" type="button" data-connecter>Se connecter</button></div>
      ${msg ? `<p class="tiroir-note acces-erreur">${msg}</p>` : ""}`;
  }
  $("[data-connecter]", b)?.addEventListener("click", () => seConnecter($('input[name="cle"]', b).value.trim()));
  $('input[name="cle"]', b)?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); seConnecter(e.target.value.trim()); } });
  $("[data-oublier]", b)?.addEventListener("click", () => {
    lien?.fermer(); lien = null; cle = null; etat = ""; erreur = "";
    localStorage.removeItem(KEY_CLE);
    sessions.clear();
    afficher();
  });
}

function blocLiens() {
  const l = liens();
  $("#liens").innerHTML = `
    <p class="lien-titre">Lien principal</p>
    <div class="lien-ligne"><input readonly value="${esc(l.principal)}" aria-label="Lien principal"><button class="btn" type="button" data-copier="${esc(l.principal)}">Copier</button></div>
    <p class="lien-titre">Lien bis : nom obligatoire</p>
    <div class="lien-ligne"><input readonly value="${esc(l.nom)}" aria-label="Lien avec nom obligatoire"><button class="btn" type="button" data-copier="${esc(l.nom)}">Copier</button></div>`;
  $$("[data-copier]", $("#liens")).forEach((x) => x.addEventListener("click", () =>
    navigator.clipboard.writeText(x.dataset.copier).then(() => toast("Lien copié."), () => toast("Copie impossible : sélectionnez le lien."))));
  $$("input[readonly]", $("#liens")).forEach((x) => x.addEventListener("focus", () => x.select()));
}

function blocParcours() {
  const imp = MISSIONS.find((M) => M.id === R.imposee), ok = connecte();
  $("#rendre").innerHTML = imp ? `<div class="tiroir-impose">
      <span>Étape imposée : <b>${esc(imp.titre)}</b>.</span>
      <button class="btn principal" type="button" data-rendre ${ok ? "" : "disabled"}>Rendre la main</button>
      <span class="tiroir-note">Chaque élève resté sur cette étape revient à son étape et à son modèle.</span></div>` : "";
  $("#etapes").innerHTML = MISSIONS.map((M, i) => {
    const masquee = R.masquees.includes(M.id), imposee = R.imposee === M.id;
    const ouverte = vu && vu.etape === i;
    return `<li class="${masquee ? "masquee" : ""}${imposee ? " imposee" : ""}${ouverte ? " ouverte" : ""}">
      <label class="bascule" title="${masquee ? "Remettre" : "Masquer"} l'étape"><input type="checkbox" data-visible="${M.id}" ${masquee ? "" : "checked"}
        ${imposee || !ok ? "disabled" : ""} aria-label="Étape ${i + 1} visible"><span class="interrupteur" aria-hidden="true"></span></label>
      <button class="etape-ouvrir" type="button" data-etape="${i}" title="Ouvrir un modèle à cette étape">${i + 1}. ${esc(M.titre)}</button>
      <button class="btn petit${imposee ? " actif" : ""}" type="button" data-imposer="${M.id}" ${masquee || !ok ? "disabled" : ""}
        aria-pressed="${imposee}">${imposee ? "Imposée" : "Imposer"}</button></li>`;
  }).join("");
  $$("[data-visible]").forEach((c) => c.addEventListener("change", () => {
    const m = new Set(R.masquees);
    if (c.checked) m.delete(c.dataset.visible); else m.add(c.dataset.visible);
    changer({ masquees: MISSIONS.map((M) => M.id).filter((id) => m.has(id)) });
  }));
  $$("[data-etape]").forEach((b) => b.addEventListener("click", () => ouvrirEtape(+b.dataset.etape, false)));
  $$("[data-imposer]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.imposer;
    changer({ imposee: R.imposee === id ? null : id });
    toast(R.imposee ? `Toute la classe passe à l'étape « ${MISSIONS.find((M) => M.id === id).titre} ».` : "Main rendue aux élèves.");
  }));
  $("[data-rendre]")?.addEventListener("click", () => { changer({ imposee: null }); toast("Main rendue aux élèves."); });
}

function afficher() {
  const f = $("#reglages"), ok = connecte();
  $$('input[name="mode"]', f).forEach((r) => { r.checked = r.value === (R.mode ?? ""); r.disabled = !ok; });
  $$('input[name="aide"]', f).forEach((c) => { c.checked = !!R.aides[c.value]; c.disabled = !ok; });
  $("#defaut").disabled = !ok;
  f.elements.albert.disabled = !ok;
  if (document.activeElement !== f.elements.albert) f.elements.albert.value = R.albert ?? "";
  blocAcces();
  blocLiens();
  blocParcours();
  afficherSessions();
}

$("#reglages").addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "mode") changer({ mode: t.value });
  else if (t.name === "aide") changer({ aides: { ...R.aides, [t.value]: t.checked } });
  else if (t.name === "albert") changer({ albert: t.value.trim() });
});
$("#reglages").addEventListener("submit", (e) => e.preventDefault());
$("#reglages").elements.albert.addEventListener("input", (e) => { R.albert = e.target.value.trim(); $("#statut-albert").textContent = ""; });
$("#defaut").addEventListener("click", () => { changer({ aides: aidesDefaut() }); toast("Aides remises par défaut."); });
$("#tester").addEventListener("click", async () => {
  const st = $("#statut-albert");
  const url = relais();
  if (!url) { st.textContent = R.albert ? "Adresse invalide : elle doit commencer par https://." : "Donnez d'abord l'adresse du relais."; return; }
  st.textContent = "Question envoyée à Albert…";
  try {
    const r = await demander(url, {
      parametre: "b", equation: "dC/dt = r C - b C^2", brique: { nom: "Consommation", symbole: "C" },
      briques: [{ nom: "Consommation", symbole: "C", type: "variable", initiale: 1, equation: "dC/dt = r C - b C^2" }],
      parametres: [{ symbole: "r", valeur: 0.03, legende: "Taux de croissance (consommation)" }],
    });
    st.textContent = `Albert répond : b, « ${r.label} », valeur ${r.value} (plage ${r.min} à ${r.max}).`;
  } catch (e) {
    st.textContent = `Échec : ${e.name === "AbortError" ? "pas de réponse en 15 s" : e.message}.`;
  }
});

// le menu latéral s'ouvre et se ferme
function tiroir(ouvert) {
  document.body.classList.toggle("tiroir-ferme", !ouvert);
  $("#btn-tiroir").setAttribute("aria-expanded", ouvert);
  ecrire(KEY_TIROIR, ouvert);
}
$("#btn-tiroir").addEventListener("click", () => tiroir(document.body.classList.contains("tiroir-ferme")));

// ---------- connexion ----------

function seConnecter(nouvelle) {
  if (!nouvelle) return;
  cle = nouvelle;
  ecrire(KEY_CLE, cle);
  erreur = "";
  connecterServeur();
}

function connecterServeur() {
  lien?.fermer();
  etat = "";
  lien = connecter(urlWs(SERVEUR, "admin"), {
    auth: { t: "auth", cle },
    etat: (e) => {
      etat = e;
      if (e === "refuse" && erreur !== "sans-cle") { localStorage.removeItem(KEY_CLE); cle = null; }
      afficher();
    },
    message: (m) => {
      if (m.t === "erreur") { erreur = m.code; afficher(); }
      else if (m.t === "config") {
        const c = m.config;
        Object.assign(R, { mode: c.mode, aides: c.aides ? { ...aidesDefaut(), ...c.aides } : R.aides,
          albert: c.albert || R.albert, masquees: c.masquees ?? [], imposee: c.imposee ?? null });
        ecrire(KEY, R);
        afficher();
      } else if (m.t === "sessions") {
        sessions.clear();
        for (const s of m.sessions) sessions.set(s.id, s);
        retirees = m.retirees ?? 0;
        afficherSessions();
      } else if (m.t === "session") {
        sessions.set(m.session.id, m.session);
        afficherSessions();
        if (vu?.id === m.session.id) { envoyerAuCadre(); titreProjection(); }
      }
    },
  });
}

// ---------- aperçus : courbes et équations ----------

// une couleur par brique de la bibliothèque, les briques libres en gris (pointillés pour les distinguer)
const TEINTES = { C: "var(--petrole)", R: "var(--brique)", A: "var(--ocre)" };
const caches = new Map();

function apercu(s) {
  const c = caches.get(s.id);
  if (c && c.maj === s.maj) return c.html;
  const m = s.modele;
  let html;
  if (!m || !Array.isArray(m.nodes) || !m.nodes.length) html = `<span class="apercu-vide">Modèle vide</span>`;
  else {
    let res = null, err = null;
    try { res = simulate(m); } catch (e) { err = e.message; }
    const etats = m.nodes.filter(estEtat);
    let courbes = "";
    if (res) {
      const W = 300, H = 74, n = res.t.length;
      const traits = etats.map((x, j) => {
        const y = res.series[x.id];
        if (!y) return "";
        const hi = Math.max(...y.map((v) => (Number.isFinite(v) ? Math.abs(v) : 0))) || 1;
        let d = "";
        for (let i = 0; i < n; i += 2) {
          if (!Number.isFinite(y[i])) continue;
          d += `${d ? "L" : "M"}${((i / (n - 1)) * W).toFixed(1)},${(H - 3 - (Math.max(-1, y[i] / hi)) * (H - 6)).toFixed(1)}`;
        }
        const teinte = TEINTES[x.lib] ?? "var(--texte-2)";
        return `<path d="${d}" style="stroke:${teinte}"${TEINTES[x.lib] ? "" : ` stroke-dasharray="${3 + j} 2"`}/>`;
      }).join("");
      courbes = `<svg class="apercu-svg" viewBox="0 0 300 74" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" x2="300" y1="71" y2="71"/>${traits}</svg>
        <span class="apercu-legende">${etats.map((x) => `<span><i style="background:${TEINTES[x.lib] ?? "var(--texte-2)"}"></i>${esc(x.nom)}</span>`).join("")}
          <span class="apercu-note">chacune à son échelle, 200 ans</span></span>`;
    } else courbes = `<span class="apercu-vide">Simulation impossible${err ? ` : ${esc(err)}` : ""}</span>`;
    let eqs = "";
    // dX/dt écrit Ẋ : la fraction, en ligne, serait illisible à cette taille
    const point = (l) => {
      const k = l.indexOf("}{dt} = ");
      return l.startsWith("\\frac{d") && k > 0 ? `\\dot{${l.slice(7, k)}} = ${l.slice(k + 8)}` : l;
    };
    try { eqs = systemTex(m, enCouleur).lines.map((l) => `<span class="apercu-ligne">${tex(point(l))}</span>`).join(""); } catch { /* rien */ }
    html = `<span class="apercu-courbes">${courbes}</span><span class="apercu-eq">${eqs || `<span class="apercu-vide">Pas encore d'équation</span>`}</span>`;
  }
  caches.set(s.id, { maj: s.maj, html });
  return html;
}

// ---------- les sessions ----------

const titreEtape = (id) => { const i = MISSIONS.findIndex((M) => M.id === id); return i < 0 ? "" : `${i + 1}. ${MISSIONS[i].titre}`; };
function ilYa(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? "à l'instant" : s < 3600 ? `il y a ${Math.floor(s / 60)} min` : `il y a ${Math.floor(s / 3600)} h`;
}

function afficherSessions() {
  const c = $("#classe");
  if (!connecte()) {
    c.innerHTML = `<div class="classe-vide"><h2>Les sessions des élèves</h2>
      <p>Connectez-vous avec la clé enseignant pour voir les modèles des élèves des dernières 24 heures.</p>
      <p>Sans connexion, vous pouvez déjà ouvrir le modèle d'une étape : cliquez sur l'étape dans le parcours.</p>
      <button class="btn principal" type="button" data-acces>Se connecter</button></div>`;
    $("[data-acces]", c).addEventListener("click", () => { tiroir(true); $('#bloc-acces input[name="cle"]')?.focus(); });
    return;
  }
  const liste = [...sessions.values()].sort((a, b) => (b.enLigne - a.enLigne) || (b.maj - a.maj));
  const enLigne = liste.filter((s) => s.enLigne).length;
  c.innerHTML = `<header class="classe-tete">
      <h2>Sessions des dernières 24 h</h2>
      <span class="classe-compte">${liste.length} session${liste.length > 1 ? "s" : ""} · ${enLigne} en ligne</span>
      ${retirees ? `<button class="btn lien" type="button" data-remettre>${retirees} retirée${retirees > 1 ? "s" : ""} · les remettre</button>` : ""}
    </header>
    ${liste.length ? `<div class="classe-grille">${liste.map((s) => `<div class="carte-eleve${s.enLigne ? "" : " hors-ligne"}">
        <button class="carte-ouvrir" type="button" data-voir="${esc(s.id)}">
          <span class="carte-tete"><i class="point" aria-hidden="true"></i><b${s.nomChoisi ? "" : ' class="nom-auto"'}>${esc(s.nom || nomAuto(s.id))}</b>
            <span class="carte-quand">${s.maj ? ilYa(s.maj) : ""}</span></span>
          <span class="carte-etape">${esc(titreEtape(s.etape)) || "Mode libre"}${s.faits.length ? ` · ${s.faits.length} franchie${s.faits.length > 1 ? "s" : ""}` : ""}</span>
          ${apercu(s)}
        </button>
        <button class="carte-retirer icone-btn" type="button" data-retirer="${esc(s.id)}" title="Retirer de la liste" aria-label="Retirer ${esc(s.nom)} de la liste">×</button>
      </div>`).join("")}</div>`
    : `<div class="classe-vide"><p>Aucune session depuis 24 h. Donnez aux élèves le lien principal, ou le lien bis pour qu'ils tapent leur nom (menu de gauche).</p></div>`}`;
  $$("[data-voir]", c).forEach((b) => b.addEventListener("click", () => ouvrirSession(b.dataset.voir)));
  $$("[data-retirer]", c).forEach((b) => b.addEventListener("click", () => {
    lien.envoyer({ t: "retirer", id: b.dataset.retirer });
    toast("Session retirée de la liste.");
  }));
  $("[data-remettre]", c)?.addEventListener("click", () => lien.envoyer({ t: "remettre" }));
}
setInterval(() => { if (!vu) afficherSessions(); }, 30000);

// ---------- projection : une session, ou le modèle d'une étape ----------

const cadre = $("#cadre");
let cadrePret = false;
function envoyerAuCadre(recentrer = false) {
  if (!cadrePret || !vu) return;
  if (vu.id) {
    const s = sessions.get(vu.id);
    if (s?.modele) cadre.contentWindow.postMessage({ t: "modele", modele: s.modele, recentrer }, location.origin);
  } else {
    cadre.contentWindow.postMessage({ t: "modele", modele: modeleEtape(vu.etape, vu.solution), etape: vu.etape, recentrer }, location.origin);
  }
}
window.addEventListener("message", (e) => {
  if (e.origin === location.origin && e.source === cadre.contentWindow && e.data?.t === "pret") { cadrePret = true; envoyerAuCadre(true); }
});

function titreProjection() {
  const t = $("#projection-titre");
  if (vu?.id) {
    const s = sessions.get(vu.id);
    t.innerHTML = s ? `<b>${esc(s.nom || nomAuto(s.id))}</b><span>${esc(titreEtape(s.etape))}</span>
      <span class="carte-quand">${s.enLigne ? "en direct" : "hors ligne"}${s.maj ? ` · modifié ${ilYa(s.maj)}` : ""}</span>` : "";
  } else if (vu) {
    t.innerHTML = `<b>Étape ${vu.etape + 1}</b><span>${esc(MISSIONS[vu.etape].titre)}</span>
      <span class="segmente" role="radiogroup" aria-label="Modèle montré">
        <button type="button" role="radio" aria-checked="${!vu.solution}" data-sol="0">Point de départ</button>
        <button type="button" role="radio" aria-checked="${vu.solution}" data-sol="1">Solution</button></span>`;
    $$("[data-sol]", t).forEach((b) => b.addEventListener("click", () => {
      vu.solution = b.dataset.sol === "1";
      envoyerAuCadre(true);
      titreProjection();
    }));
  }
}
function ouvrir(cible) {
  vu = cible;
  $("#classe").hidden = true;
  $("#projection").hidden = false;
  // un cadre neuf à chaque ouverture : la vue repart cadrée sur le modèle
  cadrePret = false;
  cadre.src = `./?projection=1&v=${Date.now()}`;
  titreProjection();
  blocParcours();
}
const ouvrirSession = (id) => ouvrir({ id });
const ouvrirEtape = (etape, solution) => ouvrir({ etape, solution });
function fermerProjection() {
  vu = null;
  cadre.src = "about:blank";
  $("#projection").hidden = true;
  $("#classe").hidden = false;
  if (document.fullscreenElement) document.exitFullscreen();
  afficherSessions();
  blocParcours();
}
$("#retour").addEventListener("click", fermerProjection);
$("#plein-ecran").addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen(); else $("#projection").requestFullscreen?.();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && vu && !document.fullscreenElement && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? "")) fermerProjection();
});

// ---------- départ ----------

poserIcones();
tiroir(lire(KEY_TIROIR) ?? true);
afficher();
if (cle) connecterServeur();
