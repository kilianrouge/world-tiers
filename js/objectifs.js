// Le parcours du mode guidé : des étapes, chacune validée sur les courbes simulées.
// L'élève voit l'étape et, selon les aides choisies par l'enseignant, la silhouette visée et un indice.
// Modèle visé (Hubbert de base) :
//   dC/dt = r C (1 - C/(k A R)),  dR/dt = -C/A + régénération,  dA/dt = a A.
// Prolongement : la pollution, dM/dt = e C - d M, qui freine la consommation (1 - M/M_s).

import { simulate, setEquation, utilise } from "./model.js";

const i = (t) => Math.round(t / 0.5); // indice d'un instant (pas de sortie : 0,5 an)

/** Ce que les critères lisent : séries par brique de la bibliothèque, pic de C, structure. */
function lire(m, res) {
  const node = (lib) => m.nodes.find((n) => n.lib === lib);
  const serie = (lib) => (node(lib) ? res.series[node(lib).id] : null);
  const C = serie("C"), R = serie("R"), A = serie("A"), M = serie("M");
  const pic = (x) => { let ip = 0; if (x) for (let j = 0; j < x.length; j++) if (x[j] > x[ip]) ip = j; return ip; };
  const ip = pic(C);
  // une brique intervient-elle dans l'équation d'une autre, directement ou par une variable intermédiaire ?
  const agitSur = (src, cible) => {
    const s = node(src)?.id, c = m.nodes.find((n) => n.lib === cible);
    if (!s || !c) return false;
    const vus = new Set();
    const atteint = (n) => {
      if (vus.has(n.id)) return false;
      vus.add(n.id);
      if (utilise(m, n, s)) return true;
      return m.nodes.some((x) => x.kind === "aux" && utilise(m, n, x.id) && atteint(x));
    };
    return atteint(c);
  };
  // une grandeur figure-t-elle dans sa propre équation (croissance, régénération) ?
  const boucle = (lib) => !!node(lib) && agitSur(lib, lib);
  return { m, t: res.t, C, R, A, M, ip, tp: res.t[ip], Cmax: C ? C[ip] : 0, ipM: pic(M), agitSur, boucle, node };
}

const fin = (x) => x[x.length - 1];
const stable = (x, tol = 0.05) => Math.abs(fin(x) - x[i(150)]) <= tol * Math.abs(fin(x));

/** Le même modèle, sans pollution (M nulle, rien ne l'alimente) : ce que serait la consommation. */
function sansPollution(m) {
  const c = JSON.parse(JSON.stringify(m));
  const M = c.nodes.find((n) => n.lib === "M");
  if (M) { setEquation(c, M, "0"); if (c.params[M.params.init]) c.params[M.params.init].value = 0; }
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
    indice: "Tracez une boucle sur la consommation (crayon, de C vers C) : C devient disponible dans sa propre équation.",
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
    detail: "Une variable intermédiaire rapporte la consommation à ce que le stock permet d'extraire ; l'équation de la consommation l'utilise.",
    indice: "Le + propose « Ou créer une variable intermédiaire… ». Tracez vers elle des flèches depuis C et R, puis une flèche d'elle vers C.",
    forme: "pression",
    ensuite: "Et ce que la consommation rejette ?",
    test: ({ m, C, R, node }) => {
      const c = node("C"), r = node("R");
      if (!C || !R || !c || !r) return false;
      // une variable intermédiaire que l'équation de C utilise, et qui dépend de C et de R
      const depend = (x, id, vus = new Set()) => {
        if (vus.has(x.id)) return false;
        vus.add(x.id);
        return utilise(m, x, id) || m.nodes.some((y) => y.kind === "aux" && utilise(m, x, y.id) && depend(y, id, vus));
      };
      return m.nodes.some((p) => p.kind === "aux" && utilise(m, c, p.id) && depend(p, r.id) && depend(p, c.id));
    },
  },
  {
    id: "pollution",
    titre: "Accumuler la pollution",
    detail: "La consommation rejette une pollution, dont le milieu absorbe chaque année une part : la pollution culmine après la consommation, puis redescend.",
    indice: "Ajoutez la pollution M, une flèche de C vers M et une boucle sur M : ce qui entre (une part de C), moins ce que le milieu absorbe (une part de M).",
    forme: "retard",
    ensuite: "Et si la pollution freinait à son tour la consommation ?",
    test: ({ C, M, t, tp, ipM, agitSur, boucle }) =>
      !!M && !!C && agitSur("C", "M") && boucle("M") && t[ipM] > tp && ipM < M.length - 4 && fin(M) < 0.9 * M[ipM],
  },
  {
    id: "dommages",
    titre: "Faire peser la pollution",
    detail: "La pollution freine la consommation : celle-ci plafonne bien plus bas que si la pollution était sans effet.",
    indice: "Tracez une flèche de M vers C. Dans l'équation de C, la croissance s'annule quand la pollution atteint un seuil M_s, par exemple avec (1 − M/M_s).",
    forme: "dommages",
    ensuite: "Parcours terminé. En mode libre, vous pouvez créer vos propres briques.",
    test: (x) => {
      if (!x.M || !x.C || !x.agitSur("M", "C") || !x.agitSur("C", "M")) return false;
      return x.Cmax < 0.7 * sansPollution(x.m).Cmax && x.Cmax > 1.2 * x.C[0];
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
  retard: { y: (x) => 0.9 * bosse(x, 0.62, 0.2), fantome: (x) => 0.55 * bosse(x, 0.42, 0.13) },
  dommages: { y: (x) => 0.04 + 0.3 / (1 + Math.exp(-14 * (x - 0.4))), fantome: (x) => 0.9 * bosse(x, 0.6, 0.16) },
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
