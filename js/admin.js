// Page enseignant. Au centre : la classe, les modèles des élèves, à ouvrir et projeter.
// Dans le menu latéral : la salle, le parcours (masquer, remettre, imposer une étape, rendre la main),
// le mode, les aides, Albert. Dans une salle, chaque réglage part en direct vers toutes les sessions ;
// sans salle, il voyage dans le lien élève.

import { AIDES, lienEleve } from "./aides.js";
import { MISSIONS } from "./objectifs.js";
import { lireRelais, demander } from "./albert.js";
import { creerSalle, connecter, urlWs, serveurDe, SERVEUR_DEFAUT } from "./salle.js";
import { poserIcones } from "./icones.js";

const KEY = "world-tiers:admin", KEY_SALLE = "world-tiers:admin:salle", KEY_TIROIR = "world-tiers:admin:tiroir";
const SERVEUR = serveurDe(location.search);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const base = new URL("./", location.href).href;
const lire = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* rien */ } };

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
const defaut = () => ({ mode: "", etape: 1, albert: "", masquees: [], imposee: null, aides: aidesDefaut() });
let R = { ...defaut(), ...(lire(KEY) ?? {}) };
R.aides = { ...aidesDefaut(), ...R.aides };

let salle = lire(KEY_SALLE);
if (salle && salle.serveur !== SERVEUR) salle = null; // une salle d'un autre serveur (essai local)
let lien = null, etat = "", configAEnvoyer = false;
const sessions = new Map();
let vu = null, modeleVu = null;

const relais = () => (R.albert ? lireRelais(`?albert=${encodeURIComponent(R.albert)}`) : null);
const configDe = () => ({ mode: R.mode, aides: R.aides, albert: relais()?.replace(/\/$/, "") ?? "", masquees: R.masquees, imposee: R.imposee });
const lienSalle = () => `${base}?salle=${salle.code}${SERVEUR !== SERVEUR_DEFAUT ? `&serveur=${encodeURIComponent(SERVEUR)}` : ""}`;
const lienSolo = () => lienEleve(base, { mode: R.mode || null, etape: R.etape, aides: R.aides, albert: relais() ?? "", masquees: R.masquees });

/** Un changement de réglage : gardé ici, et envoyé à toute la salle. */
function changer(maj) {
  Object.assign(R, maj);
  ecrire(KEY, R);
  if (salle && lien && etat === "ouvert") lien.envoyer({ t: "config", config: configDe() });
  afficher();
}

// ---------- le menu latéral ----------

const groupes = [...new Set(AIDES.map((a) => a.groupe))];
$("#aides").innerHTML = groupes.map((g) => `<fieldset class="admin-groupe"><legend>${g}</legend>
  ${AIDES.filter((a) => a.groupe === g).map((a) => `<label class="admin-aide">
    <input type="checkbox" name="aide" value="${a.id}"><span class="interrupteur" aria-hidden="true"></span>
    <span><b>${esc(a.nom)}</b><span>${esc(a.detail)}</span></span></label>`).join("")}</fieldset>`).join("");
$("#etape").innerHTML = MISSIONS.map((M, i) => `<option value="${i + 1}">${i + 1}. ${esc(M.titre)}</option>`).join("");

function blocSalle() {
  const b = $("#bloc-salle");
  if (!salle) {
    b.innerHTML = `<h2>Salle</h2>
      <p class="tiroir-note">Ouvrez une salle : les élèves la rejoignent avec un lien et un pseudo. Vous voyez leurs modèles,
        vous pouvez les projeter, et les réglages ci-dessous s'appliquent en direct à toute la classe.</p>
      <button class="btn principal" type="button" data-ouvrir-salle>Ouvrir une salle</button>
      <p class="tiroir-note tiroir-sans">Sans salle, chaque élève travaille seul ; ses réglages voyagent dans ce lien :</p>
      <div class="lien-ligne"><input readonly value="${esc(lienSolo())}" aria-label="Lien élève sans salle">
        <button class="btn" type="button" data-copier="${esc(lienSolo())}">Copier</button></div>`;
  } else {
    b.innerHTML = `<h2>Salle</h2>
      <div class="salle-code" data-etat="${etat}"><i class="point" aria-hidden="true"></i><span>${salle.code}</span></div>
      <p class="tiroir-note">Lien à donner aux élèves :</p>
      <div class="lien-ligne"><input readonly value="${esc(lienSalle())}" aria-label="Lien élève">
        <button class="btn principal" type="button" data-copier="${esc(lienSalle())}">Copier</button></div>
      <div class="admin-actions">
        <a class="btn" href="${esc(lienSalle())}" target="_blank" rel="noopener">Ouvrir comme un élève</a>
        <button class="btn" type="button" data-ouvrir-salle>Nouvelle salle</button>
      </div>
      <p class="tiroir-note">Une salle sans activité pendant 30 jours est effacée, avec les modèles des élèves.</p>`;
  }
  $$("[data-copier]", b).forEach((x) => x.addEventListener("click", () =>
    navigator.clipboard.writeText(x.dataset.copier).then(() => toast("Lien copié."), () => toast("Copie impossible : sélectionnez le lien."))));
  $$("[data-ouvrir-salle]", b).forEach((x) => x.addEventListener("click", ouvrirSalle));
  $$("input[readonly]", b).forEach((x) => x.addEventListener("focus", () => x.select()));
}

function blocParcours() {
  const imp = MISSIONS.find((M) => M.id === R.imposee);
  $("#note-parcours").textContent = salle
    ? "Masquer une étape la retire du parcours de toute la classe. « Imposer » place tous les élèves sur une étape."
    : "Sans salle, les étapes masquées et l'étape de départ voyagent dans le lien.";
  $("#rendre").innerHTML = salle && imp ? `<div class="tiroir-impose">
      <span>Toute la classe est sur <b>${esc(imp.titre)}</b>.</span>
      <button class="btn principal" type="button" data-rendre>Rendre la main</button>
      <span class="tiroir-note">Chaque élève revient à l'étape où il en était.</span></div>` : "";
  $("#etapes").innerHTML = MISSIONS.map((M, i) => {
    const masquee = R.masquees.includes(M.id), imposee = R.imposee === M.id;
    return `<li class="${masquee ? "masquee" : ""}${imposee ? " imposee" : ""}" title="${esc(M.detail)}">
      <label class="admin-aide etape-ligne"><input type="checkbox" data-visible="${M.id}" ${masquee ? "" : "checked"} ${imposee ? "disabled" : ""}>
        <span class="interrupteur" aria-hidden="true"></span><span><b>${i + 1}. ${esc(M.titre)}</b></span></label>
      ${salle ? `<button class="btn petit${imposee ? " actif" : ""}" type="button" data-imposer="${M.id}" ${masquee ? "disabled" : ""}
        aria-pressed="${imposee}">${imposee ? "Imposée" : "Imposer"}</button>` : ""}</li>`;
  }).join("");
  $("#depart").hidden = !!salle || R.mode === "libre";
  $$("[data-visible]").forEach((c) => c.addEventListener("change", () => {
    const m = new Set(R.masquees);
    if (c.checked) m.delete(c.dataset.visible); else m.add(c.dataset.visible);
    changer({ masquees: MISSIONS.map((M) => M.id).filter((id) => m.has(id)) });
  }));
  $$("[data-imposer]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.imposer;
    changer({ imposee: R.imposee === id ? null : id });
    toast(R.imposee ? `Toute la classe passe à l'étape « ${MISSIONS.find((M) => M.id === id).titre} ».` : "Chaque élève reprend là où il en était.");
  }));
  $("[data-rendre]")?.addEventListener("click", () => { changer({ imposee: null }); toast("Chaque élève reprend là où il en était."); });
}

function afficher() {
  const f = $("#reglages");
  $$('input[name="mode"]', f).forEach((r) => { r.checked = r.value === (R.mode ?? ""); });
  f.elements.etape.value = String(R.etape);
  $$('input[name="aide"]', f).forEach((c) => { c.checked = !!R.aides[c.value]; });
  if (document.activeElement !== f.elements.albert) f.elements.albert.value = R.albert ?? "";
  blocSalle();
  blocParcours();
  afficherClasse();
  $("#salle-info").textContent = salle ? `Salle ${salle.code}` : "";
}

$("#reglages").addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "mode") changer({ mode: t.value });
  else if (t.name === "etape") changer({ etape: +t.value });
  else if (t.name === "aide") changer({ aides: { ...R.aides, [t.value]: t.checked } });
  else if (t.name === "albert") changer({ albert: t.value.trim() });
});
$("#reglages").addEventListener("submit", (e) => e.preventDefault());
$("#reglages").elements.albert.addEventListener("input", (e) => { R.albert = e.target.value.trim(); ecrire(KEY, R); $("#statut-albert").textContent = ""; });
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

// ---------- la salle ----------

async function ouvrirSalle() {
  if (salle && !confirm(`Ouvrir une nouvelle salle ? La salle ${salle.code} reste accessible aux élèves, mais vous ne la verrez plus ici.`)) return;
  try {
    const { code, cle } = await creerSalle(SERVEUR);
    salle = { code, cle, serveur: SERVEUR };
    ecrire(KEY_SALLE, salle);
    sessions.clear();
    fermerProjection();
    configAEnvoyer = true; // la nouvelle salle prend les réglages de cette page
    connecterSalle();
    afficher();
    toast(`Salle ${code} ouverte.`);
  } catch (e) {
    toast(`Impossible d'ouvrir une salle : ${e.message}.`, 5000);
  }
}

function connecterSalle() {
  lien?.fermer();
  lien = connecter(urlWs(SERVEUR, salle.code, "admin", { cle: salle.cle }), {
    etat: (e) => {
      etat = e;
      if (e === "ouvert" && configAEnvoyer) { configAEnvoyer = false; lien.envoyer({ t: "config", config: configDe() }); }
      if (e === "refuse") toast(`La salle ${salle.code} n'existe plus (effacée après 30 jours sans activité ?). Ouvrez-en une nouvelle.`, 6000);
      afficher();
    },
    message: (m) => {
      if (m.t === "config") {
        const c = m.config;
        Object.assign(R, { mode: c.mode, aides: c.aides ? { ...aidesDefaut(), ...c.aides } : R.aides,
          albert: c.albert || R.albert, masquees: c.masquees ?? [], imposee: c.imposee ?? null });
        ecrire(KEY, R);
        afficher();
      } else if (m.t === "sessions") {
        sessions.clear();
        for (const s of m.sessions) sessions.set(s.id, s);
        afficherClasse();
      } else if (m.t === "session") {
        sessions.set(m.session.id, m.session);
        afficherClasse();
        if (m.session.id === vu) titreProjection();
      } else if (m.t === "modele" && m.id === vu) {
        modeleVu = m;
        envoyerAuCadre();
        titreProjection();
      }
    },
  });
}

// ---------- la classe ----------

const titreEtape = (id) => { const i = MISSIONS.findIndex((M) => M.id === id); return i < 0 ? "" : `${i + 1}. ${MISSIONS[i].titre}`; };
function ilYa(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? "à l'instant" : s < 3600 ? `il y a ${Math.floor(s / 60)} min` : s < 86400 ? `il y a ${Math.floor(s / 3600)} h` : `il y a ${Math.floor(s / 86400)} j`;
}

function afficherClasse() {
  const c = $("#classe");
  if (!salle) {
    c.innerHTML = `<div class="classe-vide">
      <h2>Voir les modèles des élèves</h2>
      <p>Ouvrez une salle et donnez le lien aux élèves. Leurs modèles apparaissent ici au fil de leur travail ;
        un clic en ouvre un, en grand, pour le montrer à la classe.</p>
      <button class="btn principal" type="button" data-ouvrir-salle>Ouvrir une salle</button></div>`;
    $("[data-ouvrir-salle]", c).addEventListener("click", ouvrirSalle);
    return;
  }
  const liste = [...sessions.values()].sort((a, b) => (b.enLigne - a.enLigne) || a.pseudo.localeCompare(b.pseudo, "fr"));
  const enLigne = liste.filter((s) => s.enLigne).length;
  c.innerHTML = `<header class="classe-tete">
      <h2>La classe</h2>
      <span class="classe-compte">${liste.length} élève${liste.length > 1 ? "s" : ""} · ${enLigne} en ligne</span>
      ${etat && etat !== "ouvert" ? `<span class="classe-etat">${etat === "coupe" ? "Connexion perdue, nouvel essai…" : "Salle introuvable"}</span>` : ""}
    </header>
    ${liste.length ? `<div class="classe-grille">${liste.map((s) => `<div class="carte-eleve${s.enLigne ? "" : " hors-ligne"}">
        <button class="carte-ouvrir" type="button" data-voir="${esc(s.id)}">
          <span class="carte-tete"><i class="point" aria-hidden="true"></i><b>${esc(s.pseudo)}</b><span class="carte-quand">${s.maj ? ilYa(s.maj) : ""}</span></span>
          <span class="carte-etape">${esc(titreEtape(s.etape)) || "Pas encore commencé"}</span>
          <span class="carte-stats">${s.faits} étape${s.faits > 1 ? "s" : ""} franchie${s.faits > 1 ? "s" : ""} · ${s.briques} brique${s.briques > 1 ? "s" : ""} · ${s.fleches} flèche${s.fleches > 1 ? "s" : ""}</span>
        </button>
        <button class="carte-retirer icone-btn" type="button" data-retirer="${esc(s.id)}" title="Retirer de la salle" aria-label="Retirer ${esc(s.pseudo)} de la salle">×</button>
      </div>`).join("")}</div>`
    : `<div class="classe-vide"><p>En attente des élèves. Donnez-leur le lien de la salle <b>${salle.code}</b> (menu de gauche).</p></div>`}`;
  $$("[data-voir]", c).forEach((b) => b.addEventListener("click", () => ouvrirProjection(b.dataset.voir)));
  $$("[data-retirer]", c).forEach((b) => b.addEventListener("click", () => {
    const s = sessions.get(b.dataset.retirer);
    if (!confirm(`Retirer ${s?.pseudo ?? "cet élève"} de la salle ? Son modèle n'y sera plus visible.`)) return;
    lien.envoyer({ t: "retirer", id: b.dataset.retirer });
  }));
}
setInterval(() => { if (salle && !vu) afficherClasse(); }, 30000);

// ---------- projection ----------

const cadre = $("#cadre");
let cadrePret = false;
function envoyerAuCadre() {
  if (cadrePret && modeleVu?.modele) cadre.contentWindow.postMessage({ t: "modele", modele: modeleVu.modele }, location.origin);
}
window.addEventListener("message", (e) => {
  if (e.origin === location.origin && e.source === cadre.contentWindow && e.data?.t === "pret") { cadrePret = true; envoyerAuCadre(); }
});
function titreProjection() {
  const s = sessions.get(vu);
  $("#projection-titre").innerHTML = s ? `<b>${esc(s.pseudo)}</b><span>${esc(titreEtape(s.etape))}</span>
    <span class="carte-quand">${s.enLigne ? "en direct" : "hors ligne"}${s.maj ? ` · modifié ${ilYa(s.maj)}` : ""}</span>` : "";
}
function ouvrirProjection(id) {
  vu = id;
  modeleVu = null;
  lien.envoyer({ t: "voir", id });
  $("#classe").hidden = true;
  $("#projection").hidden = false;
  // un cadre neuf pour chaque élève : sa vue repart cadrée sur son modèle
  cadrePret = false;
  cadre.src = `./?projection=1&v=${Date.now()}`;
  titreProjection();
}
function fermerProjection() {
  if (vu && lien) lien.envoyer({ t: "voir", id: null });
  vu = null;
  modeleVu = null;
  $("#projection").hidden = true;
  $("#classe").hidden = false;
  if (document.fullscreenElement) document.exitFullscreen();
  afficherClasse();
}
$("#retour").addEventListener("click", fermerProjection);
$("#plein-ecran").addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen(); else $("#projection").requestFullscreen?.();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && vu && !document.fullscreenElement) fermerProjection(); });

// ---------- départ ----------

poserIcones();
tiroir(lire(KEY_TIROIR) ?? true);
afficher();
if (salle) connecterSalle();
