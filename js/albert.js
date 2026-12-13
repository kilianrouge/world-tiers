// Albert (l'IA de l'État) donne la légende, la valeur et la plage de chaque paramètre nouveau. Le calibrage
// local (calibrage.js) répond tout de suite et sert de proposition ; il dit si elle est sûre (sur : true, une forme
// reconnue : taux, plafond…) ou non (sur : false : b C², exp(-c/R), effet d'une brique dans un terme composé…).
//
// Albert n'accepte pas les appels directs d'une page web : on passe par un relais (serveur/albert.js, servi par
// le serveur de la classe à /albert) qui garde la clé et écrit lui-même la consigne. L'app le connaît d'office ;
// un autre relais peut être donné dans le lien (?albert=https://…) ou sur la page enseignant.

const texte = (tex) => String(tex ?? "").replace(/\\mathit\{([^}]*)\}/g, "$1").replace(/\\([A-Za-z]+)\s*/g, "$1").replace(/[{}]/g, "");

/** Le relais par défaut : celui du serveur de la classe. */
export const relaisDe = (serveur) => `${serveur}/albert`;

/** L'adresse du relais lue dans le lien : https (ou http en local), sinon null. */
export function lireRelais(search) {
  const u = new URLSearchParams(search).get("albert");
  if (!u) return null;
  try {
    const url = new URL(u);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "https:" || (local && url.protocol === "http:") ? url.href : null;
  } catch { return null; }
}

/** Ce qu'on envoie au relais : le paramètre, l'équation où il figure, le modèle, la proposition locale. */
export function question(m, pid, { paramsDe, estEtat, valeurInitiale }) {
  const P = m.params[pid];
  const B = m.nodes.find((n) => paramsDe(m, n).includes(pid));
  const membre = (n) => (estEtat(n, m) ? `d${texte(n.tex)}/dt` : texte(n.tex));
  return {
    parametre: texte(P.tex),
    brique: B ? { nom: B.nom, symbole: texte(B.tex) } : null,
    equation: B ? `${membre(B)} = ${B.expr}` : "",
    briques: m.nodes.map((n) => ({
      nom: n.nom, symbole: texte(n.tex),
      type: n.kind === "stock" ? "stock" : estEtat(n, m) ? "variable qui évolue (dX/dt)" : "variable calculée à chaque instant",
      initiale: estEtat(n, m) ? valeurInitiale(m, n) : null,
      equation: n.expr ? `${membre(n)} = ${n.expr}` : "",
    })),
    // les autres paramètres de la même équation : leur valeur compte pour régler celui-ci (r pour b dans r C - b C²)
    parametres: B ? [...new Set(paramsDe(m, B))].filter((k) => k !== pid && m.params[k]).map((k) => ({
      symbole: texte(m.params[k].tex), valeur: m.params[k].value, legende: m.params[k].label })) : [],
    proposition: { label: P.label, value: P.value, min: P.min, max: P.max, pct: !!P.pct, fiable: P.sur !== false },
  };
}

const rond = (x) => {
  if (!(x > 0) || !isFinite(x)) return 1;
  const e = 10 ** Math.floor(Math.log10(x)), f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};

/** Vérifie et range la réponse : { label, value, min, max, step, pct }, ou null si elle est inutilisable. */
export function valider(r) {
  if (!r || typeof r !== "object") return null;
  const label = String(r.label ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 90);
  let value = Number(r.value), min = Number(r.min), max = Number(r.max);
  if (!label || !isFinite(value) || Math.abs(value) > 1e9) return null;
  let pct = !!r.pct;
  // un taux donné en pourcent (3 pour 3 %) : ramené en part (0,03) ; un taux ne dépasse pas 100 %
  if (pct && Math.abs(value) > 1) {
    if (Math.abs(value) <= 100) { value /= 100; min /= 100; max /= 100; } else pct = false;
  }
  if (pct && max > 1) max = 1;
  if (!isFinite(min) || min > value) min = value >= 0 ? 0 : -rond(4 * -value);
  if (!isFinite(max) || max <= value) max = rond(Math.max(4 * Math.abs(value), 1e-9));
  if (max <= min) return null;
  return { label: label[0].toUpperCase() + label.slice(1), value, min, max, step: rond((max - min) / 400), pct };
}

/** Demande au relais ; renvoie la réponse validée, ou lève une erreur. */
export async function demander(relais, q, { delai = 15000, fetch: f = globalThis.fetch } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), delai);
  try {
    const rep = await f(relais, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(q), signal: ctrl.signal });
    if (!rep.ok) throw new Error(`Albert indisponible (${rep.status})`);
    const v = valider(await rep.json());
    if (!v) throw new Error("Réponse d'Albert inutilisable");
    return v;
  } finally { clearTimeout(t); }
}
