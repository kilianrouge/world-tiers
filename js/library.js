// Bibliothèque de variables : tout ce qu'il faut pour qu'une variable
// ajoutée soit immédiatement fonctionnelle (symbole, forme, plages des curseurs).
// pos : position par défaut sur le schéma (unités du schéma).

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation", sujet: "la consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [210, 40],
    base: { tex: "C_0", label: "Consommation initiale", value: 1, min: 0.1, max: 5, step: 0.05 },
    boucle: { tex: "g", label: "Croissance de la consommation", value: 0.03, min: 0, max: 0.08, step: 0.001, pct: true },
  },
  R: {
    kind: "stock", tex: "R", nom: "Ressource", sujet: "la ressource",
    desc: "Un stock de ressource dans lequel la consommation puise.",
    pos: [-210, 40],
    init: { tex: "R_0", label: "Ressource initiale", value: 200, min: 20, max: 1000, step: 10 },
    boucle: { tex: "r", label: "Taux de régénération", value: 0.05, min: 0, max: 0.15, step: 0.001, pct: true },
  },
  Rmax: {
    kind: "param", tex: "R_{max}", nom: "Capacité de charge",
    desc: "Le niveau maximal que la ressource peut atteindre.",
    pos: [-210, -210],
    valeur: { tex: "R_{max}", label: "Capacité de charge", value: 200, min: 20, max: 1000, step: 10 },
  },
  Cmax: {
    kind: "param", tex: "C_{max}", nom: "Besoins maximaux",
    desc: "Le niveau où les besoins de consommation saturent.",
    pos: [210, -210],
    valeur: { tex: "C_{max}", label: "Besoins maximaux", value: 5, min: 0.5, max: 20, step: 0.1 },
  },
  k: {
    kind: "param", tex: "k", nom: "Seuil de saturation", role: "saturation",
    desc: "Posé sur une flèche vers une variable, il la rend saturante : l'effet plafonne quand la source est abondante.",
    pos: [0, -240],
    valeur: { tex: "k", label: "Seuil de saturation", value: 0.3, min: 0.02, max: 2, step: 0.01 },
  },
  alpha: {
    kind: "param", tex: "\\alpha", nom: "Exposant", role: "exposant",
    desc: "Posé sur une flèche vers une variable, il la rend plus (α > 1) ou moins (α < 1) que proportionnelle.",
    pos: [0, 240],
    valeur: { tex: "\\alpha", label: "Exposant", value: 2, min: 0, max: 4, step: 0.05 },
  },
};
