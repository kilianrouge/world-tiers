// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma).
// L'ordre est celui dans lequel le mode guidé propose les briques.
// Il n'y a pas de brique « paramètre » : les paramètres naissent des termes des flèches, et leur rôle
// (légende, valeur) se lit à leur place dans le terme (calibrage.js), jamais à leur lettre.
// taux : le taux de la boucle de la brique (p × X dans sa boucle), quelle que soit la lettre choisie.
//
// Modèle visé (Hubbert de base) : dC/dt = r C (1 - C/(k A R)), dR/dt = -C/A [+ régénération],
// dA/dt = a A. La consommation croît, plafonnée par la part extractible du stock restant.

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [210, 40],
    base: { tex: "C_0", label: "Consommation initiale", value: 1, min: 0, max: 5, step: 0.05 },
    taux: { value: 0.15, max: 0.3 },
  },
  R: {
    kind: "stock", tex: "R", nom: "Ressource",
    desc: "Un stock de ressource dans lequel la consommation puise.",
    pos: [-210, 40],
    init: { tex: "R_0", label: "Ressource initiale", value: 1000, min: 50, max: 3000, step: 10 },
    taux: { value: 0.08, max: 0.2 },
  },
  A: {
    kind: "var", tex: "A", nom: "Efficacité",
    desc: "Le service tiré d'une unité de ressource : le progrès technique.",
    pos: [0, -200],
    base: { tex: "A_0", label: "Efficacité initiale", value: 1, min: 0.1, max: 5, step: 0.05 },
    taux: { value: 0.03, max: 0.1, label: "Progrès technique (par an)" },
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
