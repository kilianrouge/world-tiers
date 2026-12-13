// Le parcours du mode guidé : des étapes, chacune validée sur les courbes simulées.
// L'élève voit l'étape et, selon les aides choisies par l'enseignant, la silhouette visée et un indice.
// Modèle visé (Hubbert de base) :
//   dC/dt = r C (1 - C/(k A R)),  dR/dt = -C/A + régénération,  dA/dt = a A.
// Puis les briques économiques : prix p = R_0/R, capital dK/dt = s C - d K (production min(K/v, k A R)),
// coût d'extraction c_R = c_0 R_0/R (l'épargne porte sur s C/(1 + c_R)), substitution (-C/(A p^σ)).

import { simulate, setEquation, utilise, estEtat } from "./model.js";

const i = (t) => Math.round(t / 0.5); // indice d'un instant (pas de sortie : 0,5 an)

/** Ce que les critères lisent : séries par brique de la bibliothèque, pic de C, structure. */
function lire(m, res) {
  const node = (lib) => m.nodes.find((n) => n.lib === lib);
  const serie = (lib) => (node(lib) ? res.series[node(lib).id] : null);
  const C = serie("C"), R = serie("R"), A = serie("A");
  const pic = (x) => { let ip = 0; if (x) for (let j = 0; j < x.length; j++) if (x[j] > x[ip]) ip = j; return ip; };
  const ip = pic(C);
  // une brique intervient-elle dans l'équation d'une autre, directement ou par une variable calculée (sans boucle) ?
  const calculee = (x) => x.kind !== "stock" && !estEtat(x, m);
  const agitSur = (src, cible) => {
    const s = node(src)?.id, c = m.nodes.find((n) => n.lib === cible);
    if (!s || !c) return false;
    const vus = new Set();
    const atteint = (n) => {
      if (vus.has(n.id)) return false;
      vus.add(n.id);
      if (utilise(m, n, s)) return true;
      return m.nodes.some((x) => calculee(x) && utilise(m, n, x.id) && atteint(x));
    };
    return atteint(c);
  };
  // une grandeur figure-t-elle dans sa propre équation (croissance, régénération) ?
  const boucle = (lib) => !!node(lib) && agitSur(lib, lib);
  return { m, res, calculee, t: res.t, C, R, A, p: serie("p"), K: serie("K"), ip, tp: res.t[ip], Cmax: C ? C[ip] : 0, pic, agitSur, boucle, node };
}

const fin = (x) => x[x.length - 1];
const stable = (x, tol = 0.05) => Math.abs(fin(x) - x[i(150)]) <= tol * Math.abs(fin(x));

/** Le même modèle où la variable calculée lib reste à sa valeur de départ (un prix, un coût qui ne bougent pas). */
function fige(m, res, lib) {
  const c = JSON.parse(JSON.stringify(m));
  const n = c.nodes.find((x) => x.lib === lib);
  if (!n) return null;
  setEquation(c, n, String(Number(res.series[n.id][0].toPrecision(12))));
  return lire(c, simulate(c));
}
/** Le même modèle avec un capital qui ne bouge plus. */
function capitalFige(m) {
  const c = JSON.parse(JSON.stringify(m));
  const K = c.nodes.find((x) => x.lib === "K");
  if (K) setEquation(c, K, "0");
  return lire(c, simulate(c));
}

/** Le pic de C sans progrès technique (même modèle, A constante). */
function sansProgres(m) {
  const c = JSON.parse(JSON.stringify(m));
  const A = c.nodes.find((n) => n.lib === "A");
  if (A) setEquation(c, A, "0");
  return lire(c, simulate(c));
}

/**
 * La ressource se reconstitue-t-elle seule ? Le même modèle, sans consommation (C₀ = 0) et avec une
 * ressource entamée (un dixième de R₀) : R doit remonter et se stabiliser. L'élève n'a donc pas besoin
 * de régler lui-même C₀ et R₀ pour franchir l'étape (il peut le faire pour voir la courbe).
 */
function seRegenere(m) {
  const c = JSON.parse(JSON.stringify(m));
  const C = c.nodes.find((n) => n.lib === "C"), R = c.nodes.find((n) => n.lib === "R");
  if (!C || !R) return false;
  const pc = c.params[C.params.base], pr = c.params[R.params.init];
  if (!pc || !pr) return false;
  pc.value = 0;
  pr.value = pr.value / 10;
  const r = simulate(c).series[R.id];
  return r[0] > 0 && fin(r) > 1.5 * r[0] && stable(r) && Number.isFinite(fin(r));
}

// Une étape = un comportement à obtenir (titre, detail, silhouette), jamais l'équation à écrire.
// indice : le geste à essayer, montré seulement si l'enseignant a activé les indices (admin.html).
// ensuite : la question qui mène à l'étape suivante.
export const MISSIONS = [
  {
    id: "croissance",
    titre: "Faire croître la consommation",
    detail: "La consommation augmente chaque année d'un même pourcentage.",
    indice: "Tracez une boucle sur la consommation (crayon, de C vers C) : C devient disponible dans sa propre équation, qui s'écrit alors dC/dt = ….",
    forme: "expo",
    ensuite: "Mais d'où vient ce qu'on consomme ?",
    test: ({ C, boucle }) => {
      if (!C || !(C[0] > 0) || !boucle("C")) return false;
      const r1 = Math.log(C[i(10)] / C[0]) / 10, r2 = Math.log(C[i(20)] / C[i(10)]) / 10;
      return r1 > 0.005 && r2 > 0.005 && Math.abs(r1 - r2) <= 0.25 * r1;
    },
  },
  {
    id: "ressource",
    titre: "Puiser dans une ressource",
    detail: "Chaque unité consommée est prélevée sur un stock, qui s'épuise.",
    indice: "Ajoutez la ressource, puis tracez une flèche de C vers R : la consommation devient disponible dans l'équation de la ressource.",
    forme: "declin",
    ensuite: "La ressource est vide, et pourtant la consommation continue de croître. Est-ce possible ?",
    test: ({ C, R, agitSur }) => !!R && !!C && agitSur("C", "R") && fin(R) < 0.05 * R[0],
  },
  {
    id: "pic",
    titre: "Faire culminer la consommation",
    detail: "On ne peut pas extraire chaque année plus qu'une part du stock restant : la consommation passe par un pic, puis retombe sous la moitié de son maximum.",
    indice: "Tracez une flèche de R vers C, puis comparez la consommation à une part k du stock (k R) dans son équation.",
    forme: "effondrement",
    ensuite: "Et si la ressource se renouvelait ?",
    test: ({ C, R, ip, Cmax, agitSur }) =>
      !!R && agitSur("R", "C") && ip < C.length - 20 && Cmax > 1.5 * C[0] && fin(C) < 0.5 * Cmax,
  },
  {
    id: "renouvelable",
    titre: "Rendre la ressource renouvelable",
    detail: "Sans consommation, une ressource entamée se reconstitue d'elle-même jusqu'à un niveau maximal. Pour le voir : C₀ = 0 et R₀ = 100.",
    indice: "Tracez une boucle sur R et écrivez sa régénération, qui ralentit près d'un maximum. Un nom nouveau tapé dans l'équation, comme R_max, devient un paramètre.",
    forme: "logistique",
    ensuite: "Remettez de la consommation : une ressource intacte part de son niveau maximal.",
    test: ({ m, C, R, boucle }) => !!R && !!C && boucle("R") && seRegenere(m),
  },
  {
    id: "stabiliser",
    titre: "Stabiliser la consommation",
    detail: "Avec de la consommation, celle-ci se maintient à un niveau constant.",
    indice: "Remettez C₀ à 1 et R₀ au niveau maximal de la ressource, dans les paramètres.",
    forme: "plateau",
    ensuite: "Et sans ressource renouvelable, le progrès technique peut-il prendre le relais ?",
    test: ({ C, R, boucle, Cmax }) =>
      // avec un taux de croissance modeste (3 %), la consommation s'approche lentement de son niveau : on tolère 25 %
      !!R && C[0] > 0 && boucle("R") && fin(C) > 0.5 * Cmax && fin(C) > C[0] && stable(C, 0.25),
  },
  {
    id: "progres",
    titre: "Ajouter le progrès technique",
    detail: "Avec une ressource qui ne se renouvelle plus, on tire chaque année plus de service d'une même quantité de ressource : le pic recule.",
    indice: "Remettez dR/dt = −C (sans la boucle sur R). Ajoutez l'efficacité A et sa boucle, puis une flèche de A vers R : chaque unité consommée prélève moins de ressource.",
    forme: "progres",
    ensuite: "Avant d'aller plus loin : rendre le modèle plus facile à lire.",
    test: (x) => {
      const { C, A, boucle, agitSur } = x;
      if (!A || !C || !boucle("A") || fin(A) < 1.2 * A[0] || !(agitSur("A", "C") || agitSur("A", "R"))) return false;
      const sans = sansProgres(x.m);
      return x.tp - sans.tp >= 10 || fin(C) > 1.5 * fin(sans.C);
    },
  },
  {
    id: "pression",
    titre: "Nommer la pression sur la ressource",
    detail: "Une variable, calculée à chaque instant, rapporte la consommation à ce que le stock permet d'extraire ; l'équation de la consommation l'utilise.",
    indice: "Le + propose « Ou créer une variable… ». Tracez vers elle des flèches depuis C et R (sans boucle : elle se calcule, P = …), puis une flèche d'elle vers C.",
    forme: "pression",
    ensuite: "Et si la rareté passait par un prix ?",
    test: ({ m, C, R, node, calculee }) => {
      const c = node("C"), r = node("R");
      if (!C || !R || !c || !r) return false;
      // une variable calculée que l'équation de C utilise, et qui dépend de C et de R
      const depend = (x, id, vus = new Set()) => {
        if (vus.has(x.id)) return false;
        vus.add(x.id);
        return utilise(m, x, id) || m.nodes.some((y) => calculee(y) && utilise(m, x, y.id) && depend(y, id, vus));
      };
      return m.nodes.some((p) => calculee(p) && utilise(m, c, p.id) && depend(p, r.id) && depend(p, c.id));
    },
  },
  {
    id: "prix",
    titre: "Faire monter le prix",
    detail: "Le prix de la ressource monte quand elle se raréfie, et la demande ralentit : la ressource dure plus longtemps.",
    indice: "Ajoutez le prix p, une flèche de R vers p (p = R₀/R), puis une flèche de p vers C : la croissance de C baisse quand le prix monte, par exemple − e (p − 1) C.",
    forme: "prix",
    ensuite: "Mais d'où vient la croissance ? Jusqu'ici, son taux r est donné d'avance.",
    test: (x) => {
      const { p, R, agitSur } = x;
      if (!p || !R || !agitSur("R", "p") || !agitSur("p", "C") || !(fin(p) > 2 * p[0])) return false;
      const sans = fige(x.m, x.res, "p");
      return fin(R) > 1.5 * fin(sans.R) + 0.01 * R[0];
    },
  },
  {
    id: "capital",
    titre: "Produire avec du capital",
    detail: "La croissance ne tombe plus du ciel : on épargne une part de la production pour accumuler du capital, et on produit avec ce capital, tant que la ressource le permet.",
    indice: "Ajoutez le capital K : flèche de C vers K, boucle sur K (dK/dt = s C − d K), puis flèche de K vers C. La production rejoint min(K/v, k A R) : le plus contraignant du capital et de la ressource.",
    forme: "capital",
    ensuite: "Et si extraire coûtait de plus en plus cher ?",
    test: (x) => {
      const { C, K, agitSur, Cmax } = x;
      if (!C || !K || !agitSur("C", "K") || !agitSur("K", "C") || !(Cmax > 3 * C[0])) return false;
      return capitalFige(x.m).Cmax < 1.5 * C[0]; // sans capital qui s'accumule, plus de croissance
    },
  },
  {
    id: "cout",
    titre: "Faire payer l'extraction",
    detail: "Plus le stock baisse, plus une part de la production sert à extraire : l'investissement ralentit, la ressource s'épuise moins vite et la chute est plus douce.",
    indice: "Ajoutez le coût d'extraction c_R, avec une flèche de R vers c_R (c_R = c₀ R₀/R), puis une flèche de c_R vers K : on n'épargne plus que sur la production nette, s C/(1 + c_R).",
    forme: "cout",
    ensuite: "Et si l'on remplaçait la ressource quand elle devient chère ?",
    test: (x) => {
      const { R, C, node, agitSur } = x;
      if (!R || !C || !node("c_R") || !agitSur("R", "c_R") || !(agitSur("c_R", "K") || agitSur("c_R", "C"))) return false;
      const sans = fige(x.m, x.res, "c_R");
      return fin(R) > 1.3 * fin(sans.R) + 0.01 * R[0] || fin(C) > 1.5 * fin(sans.C);
    },
  },
  {
    id: "substitution",
    titre: "Substituer à la ressource",
    detail: "Quand le prix monte, on remplace la ressource par du capital ou du travail : chaque unité produite en demande moins, et l'économie va plus loin.",
    indice: "Tracez une flèche de p vers R : dR/dt = −C/(A p^σ). Pour produire davantage avec la même ressource, faites aussi apparaître p^σ dans la limite de production : k A R p^σ.",
    forme: "substitution",
    ensuite: "Parcours terminé. En mode libre, vous pouvez créer vos propres briques.",
    test: ({ R, C, A, t, agitSur }) => {
      if (!R || !C || !agitSur("p", "R")) return false;
      // la ressource utilisée par unité produite (A compris), au départ et à la fin
      const intensite = (j) => {
        const dR = (R[j - 1] - R[j + 1]) / (t[j + 1] - t[j - 1]);
        return (dR * (A ? A[j] : 1)) / Math.max(C[j], 1e-9);
      };
      const n = R.length - 2, i0 = intensite(1);
      return i0 > 0 && C[n] > 0.05 * C[0] && intensite(n) < 0.6 * i0;
    },
  },
];

/** Évalue l'étape n sur un modèle simulé : l'étape est-elle franchie ? */
export function evaluer(m, res, n) {
  if (!res || !MISSIONS[n]) return false;
  try { return !!MISSIONS[n].test(lire(m, res)); } catch { return false; }
}

// Silhouettes des courbes visées (x et y dans [0, 1]) ; fantome : la courbe d'avant, en pointillé.
const bosse = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
export const FORMES = {
  expo: { y: (x) => (Math.exp(3 * x) - 1) / (Math.exp(3) - 1) },
  declin: { y: (x) => Math.max(0, 1 - (x / 0.75) ** 1.6) },
  pic: { y: (x) => (x < 0.35 ? bosse(x, 0.35, 0.16) : 0.55 + 0.45 * bosse(x, 0.35, 0.2)) },
  effondrement: { y: (x) => bosse(x, 0.33, 0.14) },
  logistique: { y: (x) => 0.08 + 0.92 / (1 + Math.exp(-11 * (x - 0.38))) },
  plateau: { y: (x) => Math.min(1, 0.62 * (1 - Math.exp(-9 * x)) + 0.38 * bosse(x, 0.22, 0.1) + (x > 0.22 ? 0.0 : 0)) },
  progres: { y: (x) => bosse(x, 0.5, 0.17), fantome: (x) => 0.45 * bosse(x, 0.3, 0.12) },
  pression: { y: (x) => 0.04 + 0.86 * (1 - Math.exp(-7 * x)) },
  prix: { y: (x) => 0.04 + 0.8 * bosse(x, 0.62, 0.22), fantome: (x) => 0.04 + 0.92 * bosse(x, 0.55, 0.15) },
  capital: { y: (x) => 0.04 + 0.9 * (x < 0.55 ? Math.exp(-(((x - 0.55) / 0.2) ** 2)) : Math.exp(-(((x - 0.55) / 0.09) ** 2))) },
  cout: { y: (x) => 0.04 + 0.85 * (x < 0.62 ? bosse(x, 0.62, 0.22) : 0.35 + 0.65 * bosse(x, 0.62, 0.15)), fantome: (x) => 0.04 + 0.9 * bosse(x, 0.52, 0.1) },
  substitution: { y: (x) => 0.04 + 0.9 * x ** 1.6, fantome: (x) => 0.04 + 0.5 * bosse(x, 0.55, 0.12) },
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
