// Les aides que l'enseignant peut activer ou retirer (page admin.html).
// Sans serveur, le réglage voyage dans le lien donné aux élèves : ?aides=signes,couleurs,…
// (la liste des aides actives ; sans ce paramètre, les aides par défaut).

export const AIDES = [
  { id: "silhouette", groupe: "Parcours", nom: "Courbe visée", detail: "La silhouette de la courbe à obtenir, à côté de l'étape.", defaut: true },
  { id: "indices", groupe: "Parcours", nom: "Indices", detail: "Un bouton « Indice » qui dit quel geste essayer pour l'étape.", defaut: false },
  { id: "signes", groupe: "Schéma", nom: "Signes des flèches", detail: "+ ou − sur chaque flèche, lu dans les équations ; pointillé si la flèche ne sert pas encore.", defaut: true },
  { id: "couleurs", groupe: "Équation", nom: "Couleurs", detail: "Grandeurs et paramètres en deux couleurs dans l'équation.", defaut: true },
  { id: "symboles", groupe: "Équation", nom: "Symboles disponibles", detail: "Les grandeurs et paramètres utilisables, sous l'équation, à cliquer.", defaut: true },
  { id: "completion", groupe: "Équation", nom: "Autocomplétion", detail: "Les noms proposés pendant la frappe.", defaut: true },
  { id: "explications", groupe: "Équation", nom: "Flèche à tracer", detail: "Quand un nom n'est pas disponible, le message dit quelle flèche ou boucle tracer.", defaut: true },
  { id: "legendes", groupe: "Paramètres", nom: "Rôle des paramètres", detail: "Une légende lue dans l'équation : « Taux de croissance », « Capacité du milieu »…", defaut: true },
];

export const MODES = { guide: "Guidé", libre: "Libre" };

/** Les aides actives, d'après les paramètres d'un lien : { silhouette: true, indices: false, … }. */
export function lireAides(search) {
  const q = new URLSearchParams(search).get("aides");
  const actives = q === null ? null : new Set(q.split(",").map((s) => s.trim()).filter(Boolean));
  return Object.fromEntries(AIDES.map((a) => [a.id, actives ? actives.has(a.id) : a.defaut]));
}

/** Le lien élève sans serveur : mode imposé (ou au choix), étape de départ, aides actives, relais Albert, étapes masquées. */
export function lienEleve(base, { mode = null, etape = 1, aides = {}, albert = "", masquees = [] } = {}) {
  const p = new URLSearchParams();
  if (MODES[mode]) p.set("mode", mode);
  if (mode !== "libre" && etape > 1) p.set("etape", String(etape));
  const actives = AIDES.filter((a) => aides[a.id] ?? a.defaut).map((a) => a.id);
  // les aides par défaut n'ont pas besoin d'être écrites
  if (AIDES.some((a) => (aides[a.id] ?? a.defaut) !== a.defaut)) p.set("aides", actives.join(","));
  if (albert) p.set("albert", albert);
  if (masquees.length) p.set("sans", masquees.join(","));
  const s = p.toString().replace(/%2C/g, ",");
  return s ? `${base}?${s}` : base;
}
