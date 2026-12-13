// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma).
// L'ordre est celui dans lequel le mode guidé propose les briques.
// Il n'y a pas de brique « paramètre » : les paramètres naissent des équations, et leur rôle
// (légende, valeur) se lit à leur place dans l'équation (calibrage.js), jamais à leur lettre.
// taux : le taux propre de la brique (p × X dans l'équation de X), quelle que soit la lettre choisie ;
// perte : son taux de perte (− p X), s'il a un sens propre ;
// ref : son niveau de référence, quand la valeur initiale ne convient pas (pour calibrer un seuil X/X_s) ;
// apport : le paramètre de p × S dans son équation (le taux d'épargne s C du capital) ;
// rapport : le paramètre de X/p ailleurs (le coefficient de capital K/v) ;
// coef : le coefficient d'une variable intermédiaire (c_0 dans c_R = c_0 R_0/R) ;
// libre : son symbole n'est réservé que si la brique est dans le schéma (K, p restent des noms de paramètre avant).
// Aucune équation n'est écrite d'avance : l'élève l'écrit (« r C », « -C »…).
//
// Modèle visé (Hubbert de base) : dC/dt = r C (1 - C/(k A R)), dR/dt = -C/A [+ régénération],
// dA/dt = a A. La consommation croît, plafonnée par la part extractible du stock restant.
// Briques économiques : prix p = R_0/R (la demande ralentit), capital dK/dt = s C - d K avec une production
// min(K/v, k A R) (le plus contraignant du capital et de la ressource), coût d'extraction c_R = c_0 R_0/R
// (une part de la production sert à extraire), substitution (la ressource utilisée baisse quand le prix monte).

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
  p: {
    kind: "aux", tex: "p", nom: "Prix", libre: true,
    desc: "Le prix de la ressource : il monte quand elle se raréfie.",
    pos: [-210, 260],
    ref: 10, // un prix qui décuple : l'ordre de grandeur de ses effets
    coef: { value: 1, min: 0, max: 5, step: 0.05, label: "Prix initial (prix)" },
  },
  K: {
    kind: "stock", tex: "K", nom: "Capital", libre: true,
    desc: "Les machines et les infrastructures : l'épargne les accumule, l'usure les déprécie.",
    pos: [440, 200],
    init: { tex: "K_0", label: "Capital initial", value: 3, min: 0, max: 30, step: 0.1 },
    apport: { value: 0.3, min: 0, max: 0.6, step: 0.01, pct: true, label: "Taux d'épargne (capital)" },
    perte: { value: 0.05, max: 0.2, label: "Taux de dépréciation (capital)" },
    rapport: { value: 3, min: 0.5, max: 10, step: 0.1, label: "Coefficient de capital (années de production)" },
  },
  c_R: {
    kind: "aux", tex: "c_R", nom: "Coût d'extraction", libre: true,
    desc: "La part de la production qui sert à extraire : elle croît quand le stock baisse.",
    pos: [120, 330],
    ref: 1,
    coef: { value: 0.1, min: 0, max: 1, step: 0.01, label: "Coût d'extraction initial (part)" },
  },
};
