// Bibliothèque : tout ce qu'il faut pour qu'une brique ajoutée soit immédiatement
// utilisable (symbole, plages des curseurs). pos : position par défaut (unités du schéma) ;
// pos2 : la même, une fois la production Y sur le schéma (la consommation n'est plus au centre).
// L'ordre est celui dans lequel le mode guidé propose les briques.
// Il n'y a pas de brique « paramètre » : les paramètres naissent des équations, et leur rôle
// (légende, valeur) se lit à leur place dans l'équation (calibrage.js), jamais à leur lettre.
// taux : le taux propre de la brique (p × X dans l'équation de X), quelle que soit la lettre choisie ;
// perte : son taux de perte (− p X), s'il a un sens propre ;
// ref : son niveau de référence, quand la valeur initiale ne convient pas (pour calibrer un seuil X/X_s) ;
// apport : le paramètre de p × X dans son équation (le taux d'investissement i Y du capital) ;
// induit : le taux propre quand une autre grandeur le multiplie (beta P A) ;
// coef : le coefficient d'une variable calculée (i dans I = i Y).
// Et, pour un stock X, le paramètre p qui l'accompagne dans la formule d'une AUTRE brique :
//   rapport : X/p (le coefficient de capital K/v) ; part : p × X (e S, ce qu'on peut extraire chaque année) ;
//   delai : X/p seul (S/T, l'inverse de la part) ; minimum : p × X / m (e S/m, le minimum de ressource par unité produite) ; exposant : X^p (K^alpha).
// libre : son symbole n'est réservé que si la brique est dans le schéma (K, P restent des noms de paramètre avant).
// Aucune équation n'est écrite d'avance : l'élève l'écrit (« r C », « -C »…).
//
// Modèle visé (étape 17) :
//   dY/dt = r Y (1 - P)          P = Y/Q         I = i Y          C = Y - I
//   Q = min(A K^alpha (e S)^(1 - alpha), e S/m)  R = P e S
//   dS/dt = g (S_0 - S) - R      dK/dt = I - delta K              dA/dt = beta P A
// Avant l'étape 12, production et consommation ne font qu'un : C.

export const LIB = {
  C: {
    kind: "var", tex: "C", nom: "Consommation",
    desc: "Ce que la société consomme chaque année.",
    pos: [260, 60], pos2: [470, 190],
    base: { tex: "C_0", label: "Consommation initiale", value: 1, min: 0, max: 5, step: 0.05 },
    taux: { value: 0.15, max: 0.3 },
    coef: { value: 0.75, min: 0, max: 1, step: 0.01, pct: true, label: "Part consommée (de la production)" },
  },
  S: {
    kind: "stock", tex: "S", nom: "Ressource",
    desc: "Un stock de ressource dans lequel la consommation puise.",
    pos: [-260, 60],
    init: { tex: "S_0", label: "Ressource initiale", value: 1000, min: 50, max: 3000, step: 10 },
    taux: { value: 0.08, max: 0.3 },
    part: { value: 0.05, min: 0, max: 0.2, step: 0.001, pct: true, label: "Part du stock extractible chaque année (ressource)" },
    delai: { value: 20, min: 1, max: 100, step: 0.5, label: "Années pour extraire tout le stock restant (ressource)" },
    minimum: { value: 0.3, min: 0, max: 1, step: 0.01, label: "Minimum de ressource par unité produite" },
    exposant: { value: 0.4, min: 0.05, max: 1, step: 0.01, label: "Poids de la ressource dans la production" },
  },
  Q: {
    kind: "var", tex: "Q", nom: "Capacité", libre: true,
    desc: "Ce que l'on peut produire au plus cette année, avec les moyens disponibles.",
    pos: [-60, -120],
  },
  P: {
    kind: "var", tex: "P", nom: "Pression", libre: true,
    desc: "La part de la capacité déjà utilisée : la rareté telle qu'on la ressent.",
    pos: [130, -50],
  },
  A: {
    kind: "var", tex: "A", nom: "Technique",
    desc: "Ce qu'on tire d'une unité de ressource : elle monte avec le progrès technique.",
    pos: [-260, -190],
    base: { tex: "A_0", label: "Technique initiale", value: 1, min: 0.1, max: 5, step: 0.05 },
    // 1 % : moins que (1 - alpha) e = 2 %, le seuil au-delà duquel la croissance dure sans que la ressource se renouvelle
    taux: { value: 0.01, max: 0.1, label: "Progrès technique (par an)" },
    // beta P A : le progrès quand la pression est à 1
    induit: { value: 0.03, min: 0, max: 0.1, step: 0.001, pct: true, label: "Innovation sous la contrainte (par an, quand P = 1)" },
  },
  R: {
    kind: "var", tex: "R", nom: "Extraction", libre: true,
    desc: "La ressource prélevée dans l'année.",
    pos: [0, 210],
  },
  Y: {
    kind: "var", tex: "Y", nom: "Production", libre: true,
    desc: "Tout ce qui est produit dans l'année : une part est consommée, l'autre investie.",
    pos: [260, 60],
    base: { tex: "Y_0", label: "Production initiale", value: 1, min: 0, max: 5, step: 0.05 },
    taux: { value: 0.15, max: 0.3 },
  },
  I: {
    kind: "var", tex: "I", nom: "Investissement", libre: true,
    desc: "La part de la production qui n'est pas consommée : elle sert à construire des machines.",
    pos: [340, -210],
    coef: { value: 0.25, min: 0, max: 0.8, step: 0.01, pct: true, label: "Taux d'investissement (part de la production)" },
  },
  K: {
    kind: "stock", tex: "K", nom: "Capital", libre: true,
    desc: "Les machines et les infrastructures : l'investissement les accumule, l'usure les déprécie.",
    pos: [90, -300],
    init: { tex: "K_0", label: "Capital initial", value: 5, min: 0.1, max: 50, step: 0.1 },
    apport: { value: 0.25, min: 0, max: 0.8, step: 0.01, pct: true, label: "Taux d'investissement (capital)" },
    perte: { value: 0.05, max: 0.2, label: "Taux de dépréciation (capital)" },
    rapport: { value: 3, min: 0.5, max: 10, step: 0.1, label: "Coefficient de capital (années de production)" },
    exposant: { value: 0.6, min: 0, max: 0.95, step: 0.01, label: "Poids du capital dans la production" },
  },
};
