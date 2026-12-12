// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma).
// L'ordre est celui dans lequel le mode guidé propose les briques.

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
  g: {
    kind: "param", tex: "g", nom: "Croissance des besoins",
    desc: "Le taux auquel la consommation croît d'elle-même. À relier à une boucle sur C.",
    pos: [420, -150],
    valeur: { tex: "g", label: "Croissance des besoins", value: 0.03, min: 0, max: 0.08, step: 0.001, pct: true },
  },
  r: {
    kind: "param", tex: "r", nom: "Taux de régénération",
    desc: "Le taux auquel la ressource se renouvelle. À relier à une boucle sur R.",
    pos: [-420, -150],
    valeur: { tex: "r", label: "Taux de régénération", value: 0.05, min: 0, max: 0.15, step: 0.001, pct: true },
  },
  Rmax: {
    kind: "param", tex: "R_{max}", nom: "Capacité de charge",
    desc: "Le niveau maximal que la ressource peut atteindre.",
    pos: [-210, -230],
    valeur: { tex: "R_{max}", label: "Capacité de charge", value: 200, min: 20, max: 1000, step: 10 },
  },
  Cmax: {
    kind: "param", tex: "C_{max}", nom: "Besoins maximaux",
    desc: "Le niveau où les besoins de consommation saturent.",
    pos: [210, -230],
    valeur: { tex: "C_{max}", label: "Besoins maximaux", value: 2, min: 0.2, max: 10, step: 0.1 },
  },
};
