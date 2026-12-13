// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma).
// L'ordre est celui dans lequel le mode guidé propose les briques.
// Il n'y a pas de brique « paramètre » : les paramètres naissent des équations, et leur rôle
// (légende, valeur) se lit à leur place dans l'équation (calibrage.js), jamais à leur lettre.
// taux : le taux propre de la brique (p × X dans l'équation de X), quelle que soit la lettre choisie ;
// perte : son taux de perte (− p X), s'il a un sens propre (l'absorption de la pollution) ;
// ref : son niveau de référence, quand la valeur initiale est nulle (pour calibrer un seuil M/M_s).
// Aucune équation n'est écrite d'avance : l'élève l'écrit (« r C », « -C »…).
//
// Modèle visé (Hubbert de base) : dC/dt = r C (1 - C/(k A R)), dR/dt = -C/A [+ régénération],
// dA/dt = a A. La consommation croît, plafonnée par la part extractible du stock restant.
// Prolongement : dM/dt = e C - d M (pollution), et la pollution freine la consommation (1 - M/M_s).

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [210, 40],
    base: { tex: "C_0", label: "Consommation initiale", value: 1, min: 0, max: 5, step: 0.05 },
    taux: { value: 0.03, max: 0.1 },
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
    // moins vite que la consommation (3 %) : le pic recule. Au même rythme, plus de pic du tout (découplage).
    taux: { value: 0.01, max: 0.05, label: "Progrès technique (par an)" },
  },
  M: {
    kind: "stock", tex: "M", nom: "Pollution",
    desc: "La pollution accumulée : la consommation en rejette, le milieu en absorbe une part chaque année.",
    pos: [210, 250],
    init: { tex: "M_0", label: "Pollution initiale", value: 0, min: 0, max: 500, step: 5 },
    perte: { value: 0.05, max: 0.2, label: "Taux d'absorption (pollution)" },
    ref: 200,
  },
};
