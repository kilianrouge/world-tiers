// Partage par lien (le modèle est encodé dans l'URL, sans serveur)
// et export des équations en LaTeX.

import { systemTex, VERSION, migrer } from "./model.js";

const toB64url = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodeModel(m) {
  return toB64url(JSON.stringify(m));
}

export function decodeModel(s) {
  let m = JSON.parse(fromB64url(s));
  if (m?.v === 5) m = migrer(m); // lien partagé avant la version 6 : termes des flèches → équations
  if (!m || m.v !== VERSION || !Array.isArray(m.nodes) || !Array.isArray(m.links) || typeof m.params !== "object") {
    throw new Error("Lien invalide");
  }
  return m;
}

export function shareUrl(m) {
  // on garde ?mode=…&aides=… : le modèle partagé s'ouvre avec les mêmes réglages de l'enseignant
  return `${location.origin}${location.pathname}${location.search}#m=${encodeModel(m)}`;
}

export function readHash() {
  const h = location.hash.match(/^#m=(.+)$/);
  return h ? decodeModel(h[1]) : null;
}

export function latexDocument(m) {
  const { lines, params } = systemTex(m);
  const date = new Date().toLocaleDateString("fr-FR");
  return [
    `% Modèle construit avec World⅓ (kilianrouge.github.io/world-tiers), le ${date}`,
    "% Unités stylisées, temps en années.",
    "\\begin{align*}",
    lines.map((l) => `  ${l}`).join(" \\\\\n"),
    "\\end{align*}",
    "",
    "% Valeurs des paramètres",
    "\\begin{align*}",
    params.map((l) => `  ${l}`).join(" \\\\\n"),
    "\\end{align*}",
    "",
  ].join("\n");
}

export function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
