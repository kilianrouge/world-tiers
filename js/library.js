// Bibliothèque de variables : tout ce qu'il faut pour qu'une variable
// ajoutée soit immédiatement fonctionnelle (symbole, plages des curseurs).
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
    pos: [-420, -190],
    valeur: { tex: "R_{max}", label: "Capacité de charge", value: 200, min: 20, max: 1000, step: 10 },
  },
  LR: {
    kind: "frein", tex: "L_R", nom: "Place qui reste",
    desc: "Un frein : la part de la capacité encore libre, 1 − R/R_max. Posé sur la boucle de R, il la ralentit.",
    pos: [-210, -200],
  },
  Cmax: {
    kind: "param", tex: "C_{max}", nom: "Besoins maximaux",
    desc: "Le niveau où les besoins de consommation saturent.",
    pos: [420, -190],
    valeur: { tex: "C_{max}", label: "Besoins maximaux", value: 2, min: 0.2, max: 10, step: 0.1 },
  },
  LC: {
    kind: "frein", tex: "L_C", nom: "Besoins non satisfaits",
    desc: "Un frein : 1 − C/C_max. Posé sur la boucle de C, il ralentit la croissance des besoins.",
    pos: [210, -200],
  },
};
