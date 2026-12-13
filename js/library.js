// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma).
// L'ordre est celui dans lequel le mode guidé propose les briques.
// Il n'y a pas de brique « paramètre » : les paramètres naissent des termes des flèches (voir PARAMS).
//
// Modèle visé (Hubbert de base) : dC/dt = r C (1 - C/(k A R)), dR/dt = -C/A [+ régénération],
// dA/dt = a A. La consommation croît, plafonnée par la part extractible du stock restant.

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [210, 40],
    base: { tex: "C_0", label: "Consommation initiale", value: 1, min: 0, max: 5, step: 0.05 },
  },
  R: {
    kind: "stock", tex: "R", nom: "Ressource",
    desc: "Un stock de ressource dans lequel la consommation puise.",
    pos: [-210, 40],
    init: { tex: "R_0", label: "Ressource initiale", value: 1000, min: 50, max: 3000, step: 10 },
  },
  A: {
    kind: "var", tex: "A", nom: "Efficacité",
    desc: "Le service tiré d'une unité de ressource : le progrès technique.",
    pos: [0, -200],
    base: { tex: "A_0", label: "Efficacité initiale", value: 1, min: 0.1, max: 5, step: 0.05 },
  },
};

// Terme proposé à la création d'une flèche entre deux briques de la bibliothèque (source>cible).
// Les autres flèches proposent « paramètre × source » (g_X X pour une boucle, a_XY X sinon).
// Rien de plus qu'un taux × la source : la forme (freins, rétroactions) reste à écrire par l'élève.
export const RELATIONS = {
  "C>C": "r C", // la demande croît
  "C>R": "-C", // on prélève ce qu'on consomme
  "R>R": "g R", // la ressource se reproduit (sans limite : à l'élève de trouver R_max)
  "A>A": "a A", // progrès technique
};

// Paramètres connus, par nom tapé. label(ctx) : ctx = { cible, source, boucle, stock } (noms en minuscules ;
// stock : la cible est un stock). Un nom inconnu est calibré d'après le terme où il apparaît (calibrage.js).
const pour = (quoi, cible) => `${quoi}${cible ? ` (${cible})` : ""}`;
// un taux sur un stock se lit comme une régénération, sur une variable comme une croissance
const taux = (value, max) => ({ value, min: 0, max, step: 0.001, pct: true,
  label: ({ cible, stock }) => pour(stock ? "Taux de régénération" : "Taux de croissance", cible) });
export const PARAMS = {
  r: taux(0.15, 0.3),
  g: taux(0.08, 0.2),
  a: { value: 0.03, min: 0, max: 0.1, step: 0.001, pct: true, label: () => "Progrès technique (par an)" },
  k: { value: 0.05, min: 0, max: 0.2, step: 0.001, pct: true, label: () => "Part du stock extractible chaque année" },
  delta: { value: 0.05, min: 0, max: 0.15, step: 0.001, pct: true, label: ({ cible }) => pour("Taux de dépréciation", cible) },
  d: { value: 0.05, min: 0, max: 0.15, step: 0.001, pct: true, label: ({ cible }) => pour("Taux de dépréciation", cible) },
  s: { value: 0.2, min: 0, max: 0.6, step: 0.01, pct: true, label: () => "Taux d'épargne" },
  eta: { value: 1, min: 0, max: 3, step: 0.05, label: ({ cible, source }) => `Élasticité (${source} → ${cible})` },
  gamma: { value: 2, min: 0, max: 5, step: 0.1, label: () => "Exposant" },
  alpha: { value: 0.3, min: 0, max: 1, step: 0.01, label: () => "Poids de la ressource" },
  sigma: { value: 1, min: 0, max: 2, step: 0.05, label: () => "Élasticité de substitution" },
  mu: { value: 0.5, min: 0, max: 2, step: 0.05, label: () => "Ressource contenue dans le capital" },
  tau: { value: 10, min: 1, max: 50, step: 1, label: () => "Délai (années)" },
  v: { value: 3, min: 0.5, max: 8, step: 0.1, label: () => "Ratio capital / production" },
};

// Indices reconnus après le nom d'une brique : R_max, C_sat, A_max. k : multiple de la valeur initiale
// de la bibliothèque (pas du curseur : une forêt « rasée » à R₀ = 100 garde un terrain de 1000).
export const SUFFIXES = {
  max: { k: (X) => (X.kind === "stock" ? 1 : 2),
    label: (x, X) => (X.kind === "stock" ? `Capacité du milieu (${x})` : `Niveau maximal (${x})`) },
  sat: { k: () => 30, label: (x) => `Saturation (${x})` },
  min: { k: () => 0.2, label: (x) => `Niveau minimal (${x})` },
  crit: { k: () => 0.5, label: (x) => `Seuil critique (${x})` },
  seuil: { k: () => 0.5, label: (x) => `Seuil (${x})` },
};
