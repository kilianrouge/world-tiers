// Page enseignant : régler le mode, l'étape de départ et les aides, et obtenir le lien élève.

import { AIDES, lienEleve } from "./aides.js";
import { MISSIONS, silhouette } from "./objectifs.js";
import { lireRelais, demander } from "./albert.js";

const KEY = "world-tiers:admin";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const base = new URL("./", location.href).href;

const defaut = () => ({ mode: "", etape: 1, albert: "", aides: Object.fromEntries(AIDES.map((a) => [a.id, a.defaut])) });
let R = defaut();
try {
  const r = JSON.parse(localStorage.getItem(KEY));
  if (r) R = { ...R, ...r, aides: { ...R.aides, ...r.aides } };
} catch { /* rien */ }

// les aides, par groupe
const groupes = [...new Set(AIDES.map((a) => a.groupe))];
$("#aides").innerHTML = groupes.map((g) => `<fieldset class="admin-groupe"><legend>${g}</legend>
  ${AIDES.filter((a) => a.groupe === g).map((a) => `<label class="admin-aide">
    <input type="checkbox" name="aide" value="${a.id}"><span class="interrupteur" aria-hidden="true"></span>
    <span><b>${esc(a.nom)}</b><span>${esc(a.detail)}</span></span></label>`).join("")}</fieldset>`).join("");
$("#etape").innerHTML = MISSIONS.map((M, i) => `<option value="${i + 1}">${i + 1}. ${esc(M.titre)}</option>`).join("");
$("#parcours").innerHTML = MISSIONS.map((M) => `<li>
  ${silhouette(M.forme)}
  <div><b>${esc(M.titre)}</b><p>${esc(M.detail)}</p><p class="admin-indice">Indice : ${esc(M.indice)}</p></div></li>`).join("");

function afficher() {
  const f = $("#reglages");
  $$('input[name="mode"]', f).forEach((r) => { r.checked = r.value === (R.mode ?? ""); });
  f.elements.etape.value = String(R.etape);
  f.elements.etape.disabled = R.mode === "libre";
  $$('input[name="aide"]', f).forEach((c) => { c.checked = !!R.aides[c.value]; });
  if (document.activeElement !== f.elements.albert) f.elements.albert.value = R.albert ?? "";
  const lien = lienEleve(base, { mode: R.mode || null, etape: R.etape, aides: R.aides, albert: relais() ?? "" });
  $("#lien").value = lien;
  $("#ouvrir").href = lien;
  try { localStorage.setItem(KEY, JSON.stringify(R)); } catch { /* rien */ }
}

$("#reglages").addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "mode") R.mode = t.value;
  if (t.name === "etape") R.etape = +t.value;
  if (t.name === "aide") R.aides[t.value] = t.checked;
  $("#statut").textContent = "";
  afficher();
});
$("#defaut").addEventListener("click", () => { R.aides = defaut().aides; afficher(); $("#statut").textContent = "Aides remises par défaut."; });
$("#copier").addEventListener("click", () => {
  navigator.clipboard.writeText($("#lien").value).then(
    () => { $("#statut").textContent = "Lien copié."; },
    () => { $("#lien").select(); $("#statut").textContent = "Copie impossible : sélectionnez le lien à la main."; });
});
$("#lien").addEventListener("focus", (e) => e.target.select());

// le relais : une adresse https (http seulement en local)
const relais = () => (R.albert ? lireRelais(`?albert=${encodeURIComponent(R.albert)}`) : null);
$("#reglages").elements.albert.addEventListener("input", (e) => { R.albert = e.target.value.trim(); afficher(); $("#statut-albert").textContent = ""; });
$("#tester").addEventListener("click", async () => {
  const st = $("#statut-albert");
  const url = relais();
  if (!url) { st.textContent = R.albert ? "Adresse invalide : elle doit commencer par https://." : "Donnez d'abord l'adresse du relais."; return; }
  st.textContent = "Question envoyée à Albert…";
  try {
    const r = await demander(url, {
      parametre: "b", equation: "dC/dt = r C - b C^2", brique: { nom: "Consommation", symbole: "C" },
      briques: [{ nom: "Consommation", symbole: "C", type: "variable", initiale: 1, equation: "dC/dt = r C - b C^2" }],
    });
    st.textContent = `Albert répond : b, « ${r.label} », valeur ${r.value} (plage ${r.min} à ${r.max}).`;
  } catch (e) {
    st.textContent = `Échec : ${e.name === "AbortError" ? "pas de réponse en 15 s" : e.message}. Vérifiez l'adresse, la clé (ALBERT_KEY) et ORIGINES dans le relais.`;
  }
});

afficher();
