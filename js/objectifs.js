// Le parcours du mode guidé : 18 étapes, un geste chacune, validées sur les courbes simulées et non sur le texte
// des équations (plusieurs écritures conviennent). Le modèle visé est décrit dans library.js.
// Jusqu'à l'étape 11, production et consommation ne font qu'un (C) ; à l'étape 12, C devient la production Y.

import { simulate, setEquation, utilise, estEtat, renommerBrique, getNode } from "./model.js";

const i = (t) => Math.round(t / 0.5); // indice d'un instant (pas de sortie : 0,5 an)
const fin = (x) => x[x.length - 1];

/** Ce que les critères lisent : les séries, l'activité (Y, ou C avant l'étape 12), et qui agit sur qui. */
function lire(m, res) {
  const node = (lib) => m.nodes.find((n) => n.lib === lib);
  const serie = (n) => (n ? res.series[n.id] : null);
  const calculee = (x) => !!x && x.kind !== "stock" && !estEtat(x, m);
  // la brique src intervient-elle dans l'équation de cible, directement ou par des variables calculées ?
  const agit = (src, cible) => {
    if (!src || !cible) return false;
    const vus = new Set();
    const atteint = (n) => {
      if (vus.has(n.id)) return false;
      vus.add(n.id);
      if (utilise(m, n, src.id)) return true;
      return m.nodes.some((x) => calculee(x) && utilise(m, n, x.id) && atteint(x));
    };
    return atteint(cible);
  };
  const act = node("Y") ?? node("C"), S = node("S"), A = node("A"), K = node("K");
  const calculees = m.nodes.filter(calculee);
  // la capacité : une variable calculée d'après la ressource, sans l'activité ; Q d'abord, sinon celle que l'élève a créée
  const parmi = (lib, test) => [node(lib), ...calculees].find((x) => x && calculee(x) && test(x)) ?? null;
  const Q = parmi("Q", (x) => x !== act && agit(S, x) && !agit(act, x));
  // la pression : calculée d'après l'activité et la ressource (souvent par Q)
  const P = parmi("P", (x) => x !== act && x.lib !== "R" && agit(act, x) && agit(S, x) && !(S && utilise(m, S, x.id)));
  // l'extraction : la variable calculée que l'équation de la ressource utilise
  const R = S ? parmi("R", (x) => x !== act && utilise(m, S, x.id) && (agit(act, x) || agit(P, x))) : null;
  const y = serie(act);
  let ip = 0;
  if (y) for (let j = 0; j < y.length; j++) if (y[j] > y[ip]) ip = j;
  return { m, res, node, serie, agit, calculee, act, S, A, K, Q, P, R, y, ip, max: y ? y[ip] : 0,
    boucle: (n) => !!n && utilise(m, n, n.id) };
}

/** Le même modèle, une brique figée à sa valeur de départ (A, K) : ce que son évolution change. */
function fige(m, n) {
  const c = JSON.parse(JSON.stringify(m));
  setEquation(c, getNode(c, n.id), "0");
  return lire(c, simulate(c));
}
/** Le même modèle, partant d'autres valeurs (S₀, A₀… ne changent pas dans les équations) : depart = { S: 0.1 } en multiples. */
function partant(m, multiples, tEnd = undefined) {
  const depart = {};
  for (const [id, k] of Object.entries(multiples)) {
    const n = getNode(m, id), p = n && m.params[n.params.init ?? n.params.base];
    if (p) depart[id] = p.value * k;
  }
  return lire(m, simulate(m, { depart, tEnd }));
}
/** La ressource, sans consommation, en partant de k fois son niveau d'origine : monte-t-elle ? */
function remonte(x, k) {
  const s = partant(x.m, { [x.S.id]: k, [x.act.id]: 0 }), y = s.serie(s.S);
  return fin(y) > 1.05 * y[0];
}
/** La capacité au départ, quand on multiplie des grandeurs. */
const capacite = (x, multiples) => { const z = partant(x.m, multiples, 0.5); return z.serie(z.Q)[0]; };

/** Le régime de l'activité sur 200 ans : croissance, stabilisation, recul (pic puis plateau), effondrement, ou null. */
export function regime(y) {
  let max = 0;
  for (const v of y) if (v > max) max = v;
  const f = fin(y);
  if (!(max > 2 * y[0])) return null;
  if (f < 0.1 * max) return "effondrement";
  if (f > 0.98 * max && f > 1.15 * y[i(150)]) return "croissance";
  return f < 0.9 * max ? "recul" : "stabilisation";
}

// Une étape :
//   detail    ce qu'il faut obtenir et, quand le pas est difficile, la question qui y mène ;
//   indices   du plus vague au plus précis, montrés un par un si l'enseignant a activé les indices (admin.html) ;
//   ensuite   la question qui mène à l'étape suivante ;
//   regimes   (étapes 9 et 18) les comportements à retrouver aux curseurs, l'un après l'autre.
export const MISSIONS = [
  {
    id: "constante", titre: "Faire croître la consommation", forme: "droite",
    detail: "La consommation augmente chaque année d'une même quantité.",
    indices: ["Pour qu'une grandeur évolue, tracez une boucle d'elle vers elle-même : son équation devient dC/dt = …",
      "Une variation constante : un seul paramètre suffit, par exemple dC/dt = b."],
    ensuite: "Une économie croît-elle d'une même quantité, ou d'un même pourcentage ?",
    test: ({ y, act, m }) => estEtat(act, m) && y[i(50)] > 1.02 * y[0] && y[i(100)] > 1.01 * y[i(50)],
  },
  {
    id: "exponentielle", titre: "Croître d'un même pourcentage", forme: "expo",
    detail: "Plus on consomme, plus la consommation augmente : chaque année, elle gagne le même pourcentage.",
    indices: ["La variation dépend maintenant du niveau de C lui-même.", "Un taux r fois la consommation : dC/dt = r C."],
    ensuite: "Mais d'où vient ce que l'on consomme ?",
    test: ({ y, act, boucle }) => {
      const r1 = Math.log(y[i(10)] / y[0]) / 10, r2 = Math.log(y[i(20)] / y[i(10)]) / 10;
      return boucle(act) && r1 > 0.003 && r2 > 0.003 && Math.abs(r1 - r2) <= 0.25 * r1;
    },
  },
  {
    id: "puiser", titre: "Puiser dans une ressource", forme: "declin",
    detail: "Ajoutez une ressource. Chaque unité consommée lui est retirée.",
    indices: ["Ajoutez la ressource S, puis une flèche de C vers S.", "Ce qui est consommé sort du stock : dS/dt = −C."],
    ensuite: "Regardez C une fois la ressource vide : la consommation continue de croître. Que manque-t-il ?",
    test: ({ S, act, serie, agit }) => agit(act, S) && fin(serie(S)) < 0.05 * serie(S)[0],
  },
  {
    id: "capacite", titre: "Mesurer ce que l'on peut produire", forme: "capacite",
    detail: "Chaque année, on ne peut extraire qu'une petite part de ce qui reste. Ajoutez la capacité Q : le maximum possible cette année-là. Puis comparez-la à C.",
    indices: ["Ajoutez la capacité Q et une flèche de S vers Q. Sans boucle, elle se calcule : Q = …",
      "Une part e du stock restant : Q = e S. Le graphique de Q montre aussi C."],
    ensuite: "La consommation finit par dépasser la capacité, ce qui est impossible. Comment mesurer que l'on s'en approche ?",
    test: ({ S, Q, act, y, serie }) => {
      if (!Q || !S || !act) return false;
      const q = serie(Q), s = serie(S);
      return q[0] > y[0] && q[0] < 0.6 * s[0] && fin(q) < 0.1 * q[0] && y.some((v, j) => v > q[j]);
    },
  },
  {
    id: "pression", titre: "Mesurer la pression", forme: "pression",
    detail: "Ajoutez la pression P : la part de la capacité déjà utilisée. Elle vaut presque 0 quand tout est disponible, et 1 quand on est au maximum.",
    indices: ["P compare C à Q : il lui faut une flèche de chacune.", "La part de Q utilisée par C : P = C/Q."],
    ensuite: "À partir de P = 1, on consomme plus que possible. La consommation devrait ralentir avant.",
    test: ({ P, y, Q, serie }) => {
      if (!P) return false;
      const p = serie(P), q = Q ? serie(Q) : null, j = i(10);
      if (!(p[0] < 0.8 && p[j] > p[0] && p.some((v) => v > 1))) return false;
      return !q || Math.abs(p[j] * q[j] - y[j]) < 0.05 * y[j]; // P est bien C/Q
    },
  },
  {
    id: "freiner", titre: "Freiner quand la pression monte", forme: "effondrement",
    detail: "Par quoi multiplier r pour obtenir r tout entier quand P = 0, et zéro quand P = 1 ?",
    indices: ["Tracez une flèche de P vers C, pour que l'équation de C puisse utiliser P.",
      "Cherchez un facteur qui vaut 1 quand P = 0, 0,5 quand P = 0,5 et 0 quand P = 1.",
      "Ce facteur est 1 − P : dC/dt = r C (1 − P)."],
    ensuite: "La consommation passe par un pic, puis décline avec la ressource : c'est le pic de Hubbert. Et si la ressource se renouvelait ?",
    test: ({ S, P, Q, act, agit, serie, y, ip, max }) =>
      agit(S, act) && (agit(P, act) || agit(Q, act)) && (!P || serie(P).every((v) => v < 3)) && ip < y.length - 20 && max > 1.5 * y[0] && fin(y) < 0.5 * max,
  },
  {
    id: "regeneration", titre: "Laisser la ressource se renouveler", forme: "explosion",
    detail: "Une forêt repousse, des poissons se reproduisent : la ressource croît d'elle-même. Commencez par la règle la plus simple, un même pourcentage chaque année.",
    indices: ["Tracez une boucle sur S : la ressource devient disponible dans sa propre équation.",
      "Le même raisonnement qu'à l'étape 2, sans oublier ce qui est prélevé : dS/dt = g S − C."],
    ensuite: "Regardez S : la ressource peut dépasser de très loin son niveau d'origine. Une forêt grandit-elle sans limite ?",
    test: (x) => !!x.S && x.boucle(x.S) && x.agit(x.act, x.S) && remonte(x, 0.1),
  },
  {
    id: "plafond", titre: "Donner un maximum à la ressource", forme: "plateau",
    detail: "Intacte, la ressource ne pousse plus ; entamée, elle se reconstitue. Par quoi remplacer S dans g S pour obtenir zéro quand S = S₀ ?",
    indices: ["Ce qui se reconstitue dépend de ce qui manque : l'écart entre le niveau d'origine S₀ et le niveau actuel S.",
      "Cet écart est S₀ − S : dS/dt = g (S₀ − S) − C. On écrit S_0 au clavier."],
    ensuite: "La consommation peut maintenant durer. Mais est-ce toujours le cas ?",
    test: (x) => !!x.S && x.boucle(x.S) && x.agit(x.act, x.S) && remonte(x, 0.1) && !remonte(x, 100),
  },
  {
    id: "regimes", titre: "Trouver trois avenirs possibles", forme: "regimes",
    detail: "Sans toucher aux équations, changez seulement la vitesse de renouvellement g (panneau des paramètres) et retrouvez les trois avenirs de la consommation. Cliquez sur C pour voir sa courbe.",
    indices: ["Comparez une ressource qui se renouvelle vite (g = 30 %), lentement (g = 2 %) et pas du tout (g = 0)."],
    ensuite: "Tout dépend de la vitesse à laquelle la ressource se renouvelle. Et si l'on apprenait à mieux l'utiliser ?",
    regimes: [
      { id: "stabilisation", nom: "stabilisation", de: ["stabilisation"] },
      { id: "recul", nom: "pic puis plateau", de: ["recul"] },
      { id: "effondrement", nom: "effondrement", de: ["effondrement"] },
    ],
    pret: ({ S, act, agit, boucle }) => boucle(S) && agit(S, act),
  },
  {
    id: "efficacite", titre: "Faire plus avec moins", forme: "epargne",
    detail: "Gardez une ressource qui ne se renouvelle plus (g = 0). Ajoutez la technique A, qui progresse un peu chaque année, et l'extraction R : ce que l'on prélève vraiment. Avec une meilleure technique, une même consommation demande moins de ressource.",
    indices: ["A croît d'un même pourcentage chaque année, comme C à l'étape 2 : une boucle, et dA/dt = a A.",
      "L'extraction dépend de C et de A : si A double, on prélève deux fois moins. Quelle opération choisir ?",
      "R = C/A, avec des flèches de C et de A vers R. Puis une flèche de R vers S, et R remplace C dans dS/dt."],
    ensuite: "La ressource s'use moins vite. Mais une meilleure technique permet aussi de produire davantage.",
    test: (x) => {
      const { S, A, R, serie, agit, boucle } = x;
      if (!S || !A || !R || !boucle(A) || !agit(A, R) || !(fin(serie(A)) > 1.2 * serie(A)[0])) return false;
      const moy = (z) => z.serie(z.S).reduce((a, v) => a + v, 0);
      return moy(x) > 1.005 * moy(fige(x.m, A)); // la ressource est en partie épargnée
    },
  },
  {
    id: "rebond", titre: "Produire plus avec la même ressource", forme: "progres",
    detail: "La même ressource donne maintenant plus : la capacité Q augmente avec la technique A. Que devient la ressource épargnée ?",
    indices: ["Tracez une flèche de A vers Q.", "Si A double, la capacité double : Q = A e S."],
    ensuite: "L'épargne a été consommée : c'est l'effet rebond. Jusqu'ici, on consomme tout ce que l'on produit. Est-ce réaliste ?",
    test: (x) => {
      const { A, Q, agit, y } = x;
      if (!A || !Q || !agit(A, Q) || !(capacite(x, { [A.id]: 2 }) > 1.05 * capacite(x, {}))) return false;
      return fin(y) > 1.2 * fin(fige(x.m, A).y);
    },
  },
  {
    id: "investir", titre: "Mettre une part de côté", forme: "partage",
    detail: "C s'appelle maintenant Y, la production. Une part i de Y est investie ; le reste est consommé. Ajoutez l'investissement I et la consommation C, sans boucle.",
    indices: ["Deux variables calculées, I et C, avec une flèche de Y vers chacune.",
      "I est une part de Y : I = i Y. La consommation est ce qui reste : C = Y − I (avec une flèche de I vers C)."],
    ensuite: "Pour l'instant, cet investissement ne sert à rien. Que construit-on avec ?",
    test: ({ node, y, serie, calculee, agit, act }) => {
      const I = node("I"), C = node("C");
      if (!node("Y") || !calculee(I) || !calculee(C) || !agit(act, I) || !agit(act, C)) return false;
      const a = serie(I), c = serie(C);
      return [0, i(20), i(60)].every((j) => a[j] > 0 && c[j] > 0 && Math.abs(a[j] + c[j] - y[j]) < 1e-6 * y[j]);
    },
  },
  {
    id: "accumuler", titre: "Accumuler du capital", forme: "logistique",
    detail: "Les machines s'accumulent grâce à l'investissement, et s'usent : chaque année, une petite part disparaît. Ajoutez le capital K.",
    indices: ["K est un stock, comme la ressource : ce qui entre, moins ce qui sort.",
      "L'investissement entre (flèche de I vers K) ; une part delta du capital s'use (boucle sur K).", "dK/dt = I − delta K."],
    ensuite: "Avant d'utiliser ces machines, revenons un instant à l'extraction.",
    test: (x) => {
      const { K, act, agit, boucle } = x;
      if (!K || K.kind !== "stock" || !agit(act, K) || !boucle(K)) return false;
      const bas = partant(x.m, { [K.id]: 0.01 }, 20), haut = partant(x.m, { [K.id]: 1000 }, 20);
      return fin(bas.serie(bas.K)) > bas.serie(bas.K)[0] && fin(haut.serie(haut.K)) < haut.serie(haut.K)[0];
    },
  },
  {
    id: "extraire", titre: "Relier l'extraction à la pression", forme: "effondrement",
    detail: "On peut extraire au plus e S par an, et P dit quelle part de la capacité est utilisée. Récrivez l'extraction R avec P et S, sans Y ni A. Les courbes ne changent pas : c'est la même chose, dite autrement.",
    indices: ["Si P = 0, on n'extrait rien ; si P = 1, on extrait le maximum, e S.",
      "R = P e S, avec des flèches de P et de S vers R. Retirez celles de Y et de A."],
    ensuite: "Il reste à produire avec les machines. Peuvent-elles remplacer la ressource ?",
    test: ({ m, R, P, S, act, A }) => !!R && !!P && !!S && utilise(m, S, R.id) && utilise(m, R, P.id) && utilise(m, R, S.id)
      && !utilise(m, R, act.id) && !(A && utilise(m, R, A.id)),
  },
  {
    id: "substituer", titre: "Remplacer la ressource par des machines", forme: "substitution",
    detail: "Avec plus de machines, on peut produire autant avec moins de ressource, mais jamais sans ressource. L'économiste écrit alors la capacité Q = A K^alpha (e S)^(1 − alpha), où alpha est le poids des machines.",
    indices: ["Tracez une flèche de K vers Q, puis récrivez la formule de Q.",
      "Au clavier : Q = A K^alpha (e S)^(1 - alpha). Vérifiez : avec alpha = 0, on retrouve Q = A e S."],
    ensuite: "Les machines repoussent la limite. Et si l'on innovait davantage quand la ressource se fait rare ?",
    test: (x) => {
      const { K, S, Q, agit } = x;
      if (!K || !Q || !agit(K, Q) || !agit(S, Q)) return false;
      const q = capacite(x, {}), moins = capacite(x, { [S.id]: 0.25 }) / q;
      // plus de machines : plus de capacité ; quatre fois moins de ressource : on perd moins des trois quarts ; sans ressource : rien
      return capacite(x, { [K.id]: 4 }) > 1.05 * q && moins > 0.27 && moins < 1 && capacite(x, { [K.id]: 10, [S.id]: 1e-9 }) < 0.05 * q;
    },
  },
  {
    id: "innover", titre: "Innover sous la contrainte", forme: "innovation",
    detail: "Jusqu'ici, la technique progresse toute seule, au taux a. Faites dépendre ce taux de la pression P : nul quand rien ne manque, le plus fort quand P = 1.",
    indices: ["Tracez une flèche de P vers A.", "Le taux a devient beta P : dA/dt = beta P A."],
    ensuite: "Avec assez d'innovation, la croissance ne s'arrête plus. Peut-on vraiment produire avec presque rien ?",
    test: ({ A, P, agit, boucle, serie }) => {
      if (!A || !P || !agit(P, A) || !boucle(A)) return false;
      const a = serie(A), t = (j) => Math.log(a[j + 4] / a[j]) / 2; // le taux de progrès, au fil du temps
      let max = 0;
      for (let j = 0; j < a.length - 5; j++) max = Math.max(max, t(j));
      return fin(a) > 1.1 * a[0] && max > 1.5 * t(0);
    },
  },
  {
    id: "minimum", titre: "Exiger un minimum de ressource", forme: "minimum",
    detail: "Chaque unité produite demande au moins m unités de ressource, quelles que soient les machines et la technique : avec e S, on produit au plus e S/m. La capacité est la plus petite des deux limites.",
    indices: ["La fonction min garde la plus petite de deux valeurs : min(première limite, seconde limite).",
      "Au clavier : Q = min(A K^alpha (e S)^(1 - alpha), e S/m)."],
    ensuite: "Ni les machines ni la technique ne lèvent cette limite. À quelles conditions évite-t-on l'effondrement ?",
    test: (x) => {
      const { Q, S, K, A } = x;
      if (!Q || !S || !K || !A) return false;
      // machines et technique immenses : la capacité ne monte plus, et suit la ressource
      const q = (k, s = 1) => capacite(x, { [K.id]: k, [A.id]: k, [S.id]: s });
      const q6 = q(1e6), q9 = q(1e9);
      return capacite(x, { [K.id]: 2 }) > 1.05 * capacite(x, {}) && q6 > 0 && Math.abs(q9 / q6 - 1) < 0.01
        && Math.abs(q(1e9, 0.5) / q9 - 0.5) < 0.05;
    },
  },
  {
    id: "bilan", titre: "Choisir son avenir", forme: "regimes",
    detail: "Le modèle est complet. Avec les curseurs g, beta, alpha et m, retrouvez les trois avenirs de la production Y. Que faut-il supposer pour croître sans fin ?",
    indices: ["Regardez d'abord g : que se passe-t-il quand la ressource ne se renouvelle plus ?",
      "Pour croître sans fin, il faut lever la limite de l'étape précédente : que veut dire m = 0 ?"],
    ensuite: "Vous avez parcouru tout le modèle. En mode libre, vous pouvez le modifier et créer vos propres briques.",
    regimes: [
      { id: "effondrement", nom: "effondrement", de: ["effondrement"] },
      { id: "plateau", nom: "plateau", de: ["stabilisation", "recul"] },
      { id: "croissance", nom: "croissance sans fin", de: ["croissance"] },
    ],
    pret: ({ S, Q, act, agit }) => agit(S, act) && !!Q,
  },
];

/** L'étape à partir de laquelle la consommation C devient la production Y. */
export const ETAPE_Y = MISSIONS.findIndex((M) => M.id === "investir");

/**
 * En entrant dans l'étape n : à partir de « Mettre une part de côté », la brique C (qui évolue) devient Y.
 * Rien si c'est déjà fait. Renvoie true si le modèle a changé.
 */
export function preparer(m, n) {
  const C = m.nodes.find((x) => x.lib === "C");
  if (n < ETAPE_Y || !C || !estEtat(C, m) || getNode(m, "Y")) return false;
  return !renommerBrique(m, C.id, "Y").err;
}

/** L'avenir que montre le modèle, pour une étape à régimes : l'identifiant du régime demandé, ou null. */
export function regimeVu(m, res, n) {
  const M = MISSIONS[n];
  if (!res || !M?.regimes) return null;
  try {
    const x = lire(m, res);
    if (!x.y || !M.pret(x)) return null;
    const r = regime(x.y);
    return M.regimes.find((R) => R.de.includes(r))?.id ?? null;
  } catch { return null; }
}

/** Évalue l'étape n sur un modèle simulé : l'étape est-elle franchie ? (vus : les régimes déjà retrouvés) */
export function evaluer(m, res, n, vus = []) {
  const M = MISSIONS[n];
  if (!res || !M) return false;
  if (M.regimes) return M.regimes.every((R) => vus.includes(R.id));
  try { const x = lire(m, res); return !!x.y && !!M.test(x); } catch { return false; }
}

// Silhouettes des courbes visées (x et y dans [0, 1]) ; fantome : la courbe à comparer, en pointillé.
const bosse = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const monte = (x, c, k) => 1 / (1 + Math.exp(-k * (x - c)));
export const FORMES = {
  droite: { y: (x) => 0.08 + 0.85 * x },
  expo: { y: (x) => 0.04 + (0.92 * (Math.exp(3.5 * x) - 1)) / (Math.exp(3.5) - 1) },
  declin: { y: (x) => Math.max(0, 1 - (x / 0.75) ** 2.4) },
  capacite: { y: (x) => 0.75 * Math.max(0, 1 - (x / 0.85) ** 3), fantome: (x) => 0.04 + (0.96 * (Math.exp(4 * x) - 1)) / (Math.exp(3.4) - 1) },
  pression: { y: (x) => 0.02 + 0.98 * x ** 5, fantome: () => 0.45 },
  effondrement: { y: (x) => 0.02 + 0.95 * bosse(x, 0.33, 0.15) },
  explosion: { y: (x) => (x < 0.25 ? 0.12 - 0.2 * x : 0.07 + (0.93 * (Math.exp(6 * (x - 0.25)) - 1)) / (Math.exp(4.5) - 1)) },
  plateau: { y: (x) => 0.02 + 0.6 * monte(x, 0.2, 25) + 0.3 * bosse(x, 0.32, 0.12) },
  regimes: { y: (x) => 0.02 + 0.8 * monte(x, 0.25, 20), fantome: (x) => 0.02 + 0.9 * bosse(x, 0.33, 0.13) },
  epargne: { y: (x) => 0.35 + 0.6 * Math.exp(-4 * x), fantome: (x) => 0.04 + 0.92 * Math.exp(-5 * x) },
  progres: { y: (x) => 0.02 + 0.95 * bosse(x, 0.48, 0.24), fantome: (x) => 0.02 + 0.5 * bosse(x, 0.33, 0.14) },
  partage: { y: (x) => 0.02 + 0.9 * bosse(x, 0.42, 0.22), fantome: (x) => 0.02 + 0.3 * bosse(x, 0.42, 0.22) },
  logistique: { y: (x) => 0.08 + 0.86 * monte(x, 0.38, 11) },
  substitution: { y: (x) => 0.02 + 0.9 * bosse(x, 0.6, x < 0.6 ? 0.25 : 0.35), fantome: (x) => 0.02 + 0.5 * bosse(x, 0.36, 0.17) },
  innovation: { y: (x) => 0.04 + 0.92 * x ** 2.2, fantome: (x) => 0.04 + 0.45 * bosse(x, 0.5, 0.25) },
  minimum: { y: (x) => 0.04 + 0.5 * monte(x, 0.3, 18) + 0.2 * bosse(x, 0.42, 0.1), fantome: (x) => 0.04 + 0.92 * x ** 2.2 },
};

export function silhouette(nom) {
  const F = FORMES[nom];
  if (!F) return "";
  const path = (f) => "M" + Array.from({ length: 41 }, (_, k) => {
    const x = k / 40;
    return `${(4 + x * 88).toFixed(1)},${(32 - Math.max(0, Math.min(1, f(x))) * 26).toFixed(1)}`;
  }).join(" L");
  return `<svg class="silhouette" viewBox="0 0 96 36" aria-hidden="true">
    <path d="M4 32.5 H92" class="axe"/>
    ${F.fantome ? `<path d="${path(F.fantome)}" class="fantome"/>` : ""}
    <path d="${path(F.y)}" class="courbe"/></svg>`;
}
