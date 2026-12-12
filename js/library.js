// Bibliothèque de variables : tout ce qu'il faut pour qu'une variable
// ajoutée soit immédiatement fonctionnelle (symbole, forme, plages des curseurs).
// pos : position par défaut sur le schéma (unités du schéma).

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation", sujet: "la consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [210, 40],
    base: { tex: "\\bar{C}", label: "Consommation de base (à t = 0)", value: 1, min: 0.1, max: 5, step: 0.05 },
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
};
