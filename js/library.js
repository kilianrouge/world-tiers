// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma).
// L'ordre est celui dans lequel le mode guidé propose les briques.
// Il n'y a pas de brique « paramètre » : les paramètres naissent des termes des flèches (voir PARAMS).

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [210, 40],
    base: { tex: "C_0", label: "Consommation initiale", value: 1, min: 0.1, max: 5, step: 0.05 },
  },
  R: {
    kind: "stock", tex: "R", nom: "Ressource",
    desc: "Un stock de ressource dans lequel la consommation puise.",
    pos: [-210, 40],
    init: { tex: "R_0", label: "Ressource initiale", value: 200, min: 20, max: 1000, step: 10 },
  },
};

// Terme proposé à la création d'une flèche entre deux briques de la bibliothèque (source>cible).
// Les autres flèches proposent « paramètre × source » (g_X X pour une boucle, a_XY X sinon).
export const RELATIONS = {
  "C>C": "g C", // les besoins croissent
  "C>R": "-C", // on prélève ce qu'on consomme
  "R>C": "-eta C^2/R", // C suit R : C ∝ R^η, soit dC/dt = … + η (C/R) dR/dt avec dR/dt = −C
  "R>R": "r R (1 - R/R_max)", // régénération logistique
};

// Paramètres connus, par nom tapé. label(ctx) : ctx = { cible, source, boucle } (noms en minuscules).
// Un nom inconnu est calibré d'après le terme où il apparaît (voir calibrage.js).
const taux = (quoi, value, max) => ({ value, min: 0, max, step: 0.001, pct: true,
  label: ({ cible }) => `${quoi}${cible ? ` (${cible})` : ""}` });
export const PARAMS = {
  g: taux("Taux de croissance", 0.03, 0.08),
  r: taux("Taux de régénération", 0.05, 0.15),
  delta: taux("Taux de dépréciation", 0.05, 0.15),
  d: taux("Taux de dépréciation", 0.05, 0.15),
  n: taux("Taux de croissance démographique", 0.01, 0.05),
  s: { value: 0.25, min: 0, max: 0.6, step: 0.01, pct: true, label: () => "Taux d'épargne" },
  eta: { value: 1, min: 0, max: 3, step: 0.05,
    label: ({ cible, source }) => `Élasticité à la rareté (${source} → ${cible})` },
  gamma: { value: 2, min: 0, max: 5, step: 0.1, label: () => "Exposant de rareté" },
  alpha: { value: 0.3, min: 0, max: 1, step: 0.01, label: () => "Élasticité" },
  sigma: { value: 0.5, min: 0, max: 2, step: 0.05, label: () => "Élasticité de substitution" },
  tau: { value: 10, min: 1, max: 50, step: 1, label: () => "Délai (années)" },
  v: { value: 3, min: 0.5, max: 8, step: 0.1, label: () => "Ratio capital / production" },
};

// Indices reconnus après le nom d'une brique : R_max, C_min, P_crit. k : multiple de la valeur initiale.
export const SUFFIXES = {
  max: { k: (X) => (X.kind === "stock" ? 1 : 2), label: (x) => `Niveau maximal (${x})` },
  min: { k: () => 0.2, label: (x) => `Niveau minimal (${x})` },
  crit: { k: () => 0.5, label: (x) => `Seuil critique (${x})` },
  c: { k: () => 0.5, label: (x) => `Seuil critique (${x})` },
  seuil: { k: () => 0.5, label: (x) => `Seuil (${x})` },
};
