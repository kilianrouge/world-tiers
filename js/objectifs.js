// Le parcours du mode guidé : des missions, chacune validée sur les courbes simulées.
// L'élève ne voit que la mission, la silhouette de la courbe visée et, s'il le demande, des indices.
// Modèle visé (Hubbert de base) :
//   dC/dt = r C (1 - C/(k A R)),  dR/dt = -C/A + régénération,  dA/dt = a A.

import { simulate, parseLink, setExpr, loopOf } from "./model.js";
import { refs } from "./expr.js";

const i = (t) => Math.round(t / 0.5); // indice d'un instant (pas de sortie : 0,5 an)

/** Ce que les critères lisent : séries par brique de la bibliothèque, pic de C, structure. */
function lire(m, res) {
  const node = (lib) => m.nodes.find((n) => n.lib === lib);
  const serie = (lib) => (node(lib) ? res.series[node(lib).id] : null);
  const C = serie("C"), R = serie("R"), A = serie("A");
  let ip = 0;
  if (C) for (let j = 0; j < C.length; j++) if (C[j] > C[ip]) ip = j;
  // une brique intervient-elle dans l'équation d'une autre (directement ou reliée à une flèche) ?
  const agitSur = (src, cible) => {
    const s = node(src)?.id, c = node(cible)?.id;
    if (!s || !c) return false;
    return m.links.some((L) => !L.toLink && L.to === c && refs(parseLink(m, L).e).some((r) => r.id === s));
  };
  const boucle = (lib) => {
    const n = node(lib), L = n && loopOf(m, n.id);
    return !!L && !!parseLink(m, L).e && !parseLink(m, L).err;
  };
  return { m, t: res.t, C, R, A, ip, tp: res.t[ip], Cmax: C ? C[ip] : 0, agitSur, boucle, node };
}

const fin = (x) => x[x.length - 1];
const stable = (x) => Math.abs(fin(x) - x[i(150)]) <= 0.05 * Math.abs(fin(x));

/** Le pic de C sans progrès technique (même modèle, boucle de A annulée). */
function sansProgres(m) {
  const c = JSON.parse(JSON.stringify(m));
  const A = c.nodes.find((n) => n.lib === "A");
  const L = A && loopOf(c, A.id);
  if (L) setExpr(c, L, "0");
  return lire(c, simulate(c));
}

export const MISSIONS = [
  {
    id: "croissance",
    titre: "Faire croître la consommation",
    detail: "La consommation augmente chaque année d'un même pourcentage.",
    forme: "expo",
    indices: [
      "Qu'est-ce qui fait croître la consommation ? Elle-même.",
      "Tracez une boucle sur C.",
      "r C : chaque année, C augmente de r % de sa valeur.",
    ],
    ensuite: "Mais d'où vient ce qu'on consomme ?",
    test: ({ C }) => {
      if (!C || !(C[0] > 0)) return false;
      const r1 = Math.log(C[i(10)] / C[0]) / 10, r2 = Math.log(C[i(20)] / C[i(10)]) / 10;
      return r1 > 0.005 && r2 > 0.005 && Math.abs(r1 - r2) <= 0.25 * r1;
    },
  },
  {
    id: "ressource",
    titre: "Faire puiser la consommation dans une ressource",
    detail: "Chaque unité consommée est prélevée sur un stock.",
    forme: "declin",
    indices: [
      "Ajoutez la ressource R avec le +.",
      "Tracez une flèche de C vers R.",
      "-C : chaque année, on retire du stock ce qu'on consomme.",
    ],
    ensuite: "La ressource est vide, et pourtant la consommation continue de croître. Est-ce possible ?",
    test: ({ C, R, agitSur }) => !!R && !!C && agitSur("C", "R") && fin(R) < 0.05 * R[0],
  },
  {
    id: "limite",
    titre: "Limiter l'extraction à ce que permet le stock",
    detail: "On ne peut pas extraire chaque année plus qu'une part du stock restant.",
    forme: "pic",
    indices: [
      "Peut-on extraire en un an tout ce qui reste sous terre ?",
      "Avec le crayon, tirez un lien de R et lâchez-le sur la boucle de C : R devient disponible dans le terme de la boucle.",
      "r C (1 - C/(k R)) : la croissance s'arrête quand C atteint k R, la part extractible du stock.",
    ],
    ensuite: "La consommation culmine. Et ensuite ?",
    test: ({ C, R, ip, Cmax, agitSur }) =>
      !!R && agitSur("R", "C") && ip < C.length - 20 && fin(C) < 0.9 * Cmax && Cmax > 1.5 * C[0],
  },
  {
    id: "effondrement",
    titre: "Obtenir un pic puis un effondrement",
    detail: "Après son pic, la consommation retombe à moins d'un dixième de son maximum.",
    forme: "effondrement",
    indices: [
      "Avec une ressource qui ne se renouvelle pas, que devient k R au fil du temps ?",
      "Pas de nouvelle flèche : si la consommation culmine déjà, jouez sur k, r et R₀.",
      "Sans renouvellement, k R tend vers zéro : la consommation aussi.",
    ],
    ensuite: "Et si la ressource se renouvelait ?",
    test: ({ C, R, agitSur, Cmax }) => !!R && agitSur("R", "C") && Cmax > 2 * C[0] && fin(C) < 0.1 * Cmax,
  },
  {
    id: "renouvelable",
    titre: "Rendre la ressource renouvelable",
    detail: "Sans consommation (C₀ = 0), une ressource réduite (R₀ = 100) se reconstitue jusqu'à un niveau maximal.",
    forme: "logistique",
    indices: [
      "Une forêt repousse d'elle-même : tracez une boucle sur R.",
      "Une forêt peut-elle dépasser la surface de son terrain ? Donnez un nom à cette limite : tapez R_max.",
      "La reconstitution doit s'annuler quand R atteint R_max : g R (1 - R/R_max), ou g (R_max - R).",
    ],
    ensuite: "Remettez de la consommation : une ressource intacte part de son niveau maximal.",
    test: ({ C, R, boucle }) =>
      !!R && !!C && C[0] === 0 && boucle("R") && fin(R) > 1.5 * R[0] && stable(R),
  },
  {
    id: "stabiliser",
    titre: "Stabiliser la consommation",
    detail: "Avec de la consommation, celle-ci se maintient à un niveau constant.",
    forme: "plateau",
    indices: [
      "Remettez C₀ à 1 et R₀ à son niveau maximal.",
      "La ressource ne se reconstitue que si on y prélève : la consommation se règle sur ce rythme.",
      "Si la consommation s'effondre quand même, augmentez g ou réduisez k.",
    ],
    ensuite: "Et sans ressource renouvelable, le progrès technique peut-il prendre le relais ?",
    test: ({ C, R, boucle, Cmax }) =>
      !!R && C[0] > 0 && boucle("R") && fin(C) > 0.2 * Cmax && fin(C) > C[0] && stable(C),
  },
  {
    id: "progres",
    titre: "Ajouter le progrès technique",
    detail: "On tire chaque année plus de service d'une même quantité de ressource : le pic recule.",
    forme: "progres",
    indices: [
      "Ajoutez l'efficacité A avec le + : le service tiré d'une unité de ressource.",
      "Boucle sur A (a A), puis reliez A à la boucle de C et à la flèche C → R.",
      "Capacité k A R dans la boucle de C ; ressource utilisée C/A sur la flèche C → R.",
    ],
    ensuite: "Parcours terminé. Les étoiles restent à trouver.",
    test: (x) => {
      const { C, A, boucle, agitSur } = x;
      if (!A || !C || !boucle("A") || fin(A) < 1.2 * A[0] || !(agitSur("A", "C") || agitSur("A", "R"))) return false;
      const sans = sansProgres(x.m);
      return x.tp - sans.tp >= 10 || fin(C) > 1.5 * fin(sans.C);
    },
  },
];

// Étoiles : jamais annoncées à l'avance, découvertes en explorant. Elles portent sur le progrès technique,
// dans un monde où la ressource ne se renouvelle pas et où le stock freine vraiment la consommation
// (sans cela, une flèche R → C de signe + suffit à faire croître C sans fin).
const avecProgres = ({ C, R, A, boucle, agitSur, m, node }) => {
  if (!C || !R || !A || boucle("R") || !boucle("A") || !agitSur("C", "R") || !(agitSur("A", "C") || agitSur("A", "R"))) return false;
  // le stock freine : sans progrès, la consommation culmine puis retombe
  const sans = sansProgres(m);
  return sans.ip < sans.C.length - 20 && fin(sans.C) < 0.5 * sans.Cmax;
};
export const ETOILES = [
  {
    id: "sans-fin",
    titre: "Croître sans fin avec une ressource qui ne se renouvelle pas",
    test: (x) => avecProgres(x) && fin(x.C) >= 0.99 * x.Cmax && fin(x.C) > 10 * x.C[0],
  },
  {
    id: "preserver",
    titre: "Laisser une bonne part du stock en terre, sans effondrement",
    test: (x) => avecProgres(x) && fin(x.R) > 0.4 * x.R[0] && x.Cmax > 2 * x.C[0] && fin(x.C) > 0.5 * x.Cmax,
  },
];

/** Évalue la mission n et les étoiles sur un modèle simulé. */
export function evaluer(m, res, n) {
  if (!res) return { mission: false, etoiles: [] };
  let x;
  try { x = lire(m, res); } catch { return { mission: false, etoiles: [] }; }
  const ok = (f) => { try { return !!f(x); } catch { return false; } };
  return { mission: MISSIONS[n] ? ok(MISSIONS[n].test) : false, etoiles: ETOILES.filter((e) => ok(e.test)).map((e) => e.id) };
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
