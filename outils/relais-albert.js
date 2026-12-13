// Relais Albert pour World⅓ : un Cloudflare Worker (gratuit) qui garde la clé de l'enseignant.
//
// Pourquoi un relais : l'API Albert n'accepte pas les appels directs d'une page web (pas de CORS),
// et une clé écrite dans la page serait lisible par tous les élèves.
// Le relais n'est pas un accès libre à Albert : il n'accepte que des questions de calibrage
// (champs courts, vérifiés), écrit lui-même la consigne, et ne renvoie que { label, value, min, max, pct }.
//
// Mise en place (une fois) :
//   1. dash.cloudflare.com → Workers & Pages → Créer → Worker ; coller ce fichier ; déployer.
//   2. Réglages du Worker → Variables :
//        ALBERT_KEY  (secret)  la clé de l'API Albert
//        ORIGINES    (texte, facultatif)  sites autorisés, séparés par des virgules
//                    par défaut : https://kilianrouge.github.io,http://127.0.0.1:8737
//        MODELE      (texte, facultatif)  par défaut : choisi dans la liste d'Albert (openweight-medium de
//                    préférence) ; https://….workers.dev/modeles montre la liste et le modèle choisi
//   3. Copier l'adresse du Worker (https://….workers.dev) dans la page enseignant, rubrique Albert.
//
// Tester sans navigateur :
//   curl -X POST https://….workers.dev -H 'Origin: https://kilianrouge.github.io' \
//     -H 'content-type: application/json' -d '{"parametre":"b","equation":"dC/dt = r C - b C^2","briques":[]}'

const BASE = "https://albert.api.etalab.gouv.fr/v1";
const API = `${BASE}/chat/completions`;
// par ordre de préférence (alias d'Albert, stables quand les modèles changent) : un modèle généraliste
// qui répond sans long raisonnement préalable, puis les autres tailles
const PREFERES = ["openweight-medium", "openweight-large", "openweight-small", "albert-large", "albert-small"];
const ECARTES = /ocr|code|embed|rerank|whisper/i;
let candidats = null; // gardés par l'instance : la liste n'est demandée qu'une fois

// les modèles à essayer, dans l'ordre : MODELE s'il est réglé, sinon les modèles de texte de la clé,
// les préférés d'abord. Si l'un refuse (quota du jour, modèle retiré), le relais passe au suivant.
async function modeles(env, cle) {
  if (env.MODELE) return [env.MODELE];
  if (candidats) return candidats;
  const rep = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${cle}` } });
  if (!rep.ok) throw new Error(`liste des modèles : Albert a répondu ${rep.status}`);
  const liste = (await rep.json())?.data ?? [];
  const texte = liste.filter((m) => (!m.type || /text-generation|image-text-to-text/.test(m.type))
    && ![m.id, ...(m.aliases ?? [])].some((x) => ECARTES.test(x)));
  const rang = (m) => { const i = PREFERES.findIndex((n) => m.id === n || (m.aliases ?? []).includes(n)); return i < 0 ? 99 : i; };
  candidats = texte.sort((a, b) => rang(a) - rang(b)).map((m) => m.id);
  if (!candidats.length) throw new Error("aucun modèle de texte disponible pour cette clé");
  return candidats;
}
// questions par adresse IP et par minute (au mieux : compteur propre à chaque instance). Une classe partage
// souvent une seule adresse : les réponses gardées (plus bas) ne comptent pas.
const PAR_MINUTE = 120;
const GARDE = 30 * 24 * 3600; // une réponse est gardée 30 jours : la même question, pour toute la classe, ne coûte qu'un appel
const vus = new Map();

const court = (s, n = 200) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);

function consigne(q) {
  const briques = (Array.isArray(q.briques) ? q.briques : []).slice(0, 12).map((b) =>
    `- ${court(b.nom, 40)} (${court(b.symbole, 12)}, ${court(b.type, 24)}${b.initiale != null ? `, valeur initiale ${Number(b.initiale)}` : ""})` +
    (b.equation ? ` : ${court(b.equation)}` : "")).join("\n");
  const autres = (Array.isArray(q.parametres) ? q.parametres : []).slice(0, 12).map((x) =>
    `- ${court(x.symbole, 12)} = ${Number(x.valeur)}${x.legende ? ` (${court(x.legende, 60)})` : ""}`).join("\n");
  const p = q.proposition ?? {};
  return [
    "Tu aides des étudiants de master qui construisent un petit modèle de dynamique des systèmes",
    "(ressource et consommation, unités stylisées, temps en années, simulation sur 200 ans).",
    `Le paramètre « ${court(q.parametre, 20)} » apparaît dans l'équation : ${court(q.equation)}`,
    "Les briques du modèle :",
    briques || "(aucune)",
    autres ? `Les autres paramètres de cette équation :\n${autres}` : "",
    "Choisis la valeur pour que, avec ces valeurs, chaque terme de l'équation compte sans écraser les autres,",
    "et que la dynamique reste visible sur 200 ans : une valeur qui fige la grandeur à sa valeur initiale",
    "(équilibre atteint dès le départ) ou qui la fait exploser en quelques années est mauvaise.",
    "Raisonne sur l'équilibre ou l'ordre de grandeur des termes avant de répondre.",
    p.label ? (p.fiable
      ? `Proposition automatique, tirée d'une forme reconnue et sans doute juste : « ${court(p.label, 90)} », valeur ${Number(p.value)}, plage [${Number(p.min)} ; ${Number(p.max)}]. Garde cette valeur si elle convient ; précise surtout la légende et la plage.`
      : `Proposition automatique, peut-être fausse : « ${court(p.label, 90)} », valeur ${Number(p.value)}, plage [${Number(p.min)} ; ${Number(p.max)}].`) : "",
    "Donne : une légende courte en français qui dit le rôle du paramètre à sa place dans l'équation",
    "(au plus 8 mots, suivie entre parenthèses du nom en minuscules de la brique concernée),",
    "une valeur par défaut qui donne une dynamique lisible avec les valeurs initiales indiquées,",
    "et une plage de curseur [min ; max] qui contient la valeur.",
    "pct vaut true si c'est un taux annuel ou une part (affiché en %) ; value, min et max restent alors en fraction",
    "(0.03 pour 3 %, jamais 3), et max ne dépasse pas 1.",
    'Réponds uniquement par un objet JSON : {"label": "...", "value": 0, "min": 0, "max": 0, "pct": false}',
  ].filter(Boolean).join("\n");
}

// le dernier objet JSON du texte qui porte une légende (le modèle peut raisonner avant, ou entourer de ```json)
function lireJson(texte) {
  const t = String(texte ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  const objets = t.match(/\{[^{}]*\}/g) ?? [];
  for (const o of objets.reverse()) {
    try { const r = JSON.parse(o); if (r && "label" in r) return r; } catch { /* suivant */ }
  }
  return null;
}

const nombre = (x) => Number(String(x ?? "").replace(",", ".").replace(/[%\s]/g, ""));
function propre(r) {
  if (!r) return null;
  const label = court(r.label, 90).replace(/[<>]/g, "").trim();
  let [value, min, max] = [r.value, r.min, r.max].map(nombre);
  if (!label || !isFinite(value)) return null;
  // une plage incohérente se répare : elle doit contenir la valeur
  if (!isFinite(min) || min > value) min = value >= 0 ? 0 : 4 * value;
  if (!isFinite(max) || max <= value) max = value > 0 ? 4 * value : Math.max(1, -value);
  if (max <= min) return null;
  return { label, value, min, max, pct: r.pct === true || r.pct === "true" };
}

export default {
  async fetch(req, env) {
    const origines = (env.ORIGINES ?? "https://kilianrouge.github.io,http://127.0.0.1:8737").split(",").map((s) => s.trim());
    const origine = req.headers.get("Origin") ?? "";
    const permise = origines.includes(origine);
    const entetes = {
      "Access-Control-Allow-Origin": permise ? origine : origines[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Vary": "Origin",
      "content-type": "application/json",
    };
    const repondre = (corps, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: entetes });

    if (req.method === "OPTIONS") return new Response(null, { status: permise ? 204 : 403, headers: entetes });
    // GET /modeles : les modèles de texte que la clé peut utiliser, et celui qui est choisi (pour régler MODELE)
    if (req.method === "GET" && new URL(req.url).pathname === "/modeles") {
      if (!env.ALBERT_KEY) return repondre({ erreur: "clé Albert absente (variable ALBERT_KEY)" }, 500);
      const r = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${env.ALBERT_KEY}` } });
      if (!r.ok) return repondre({ erreur: `Albert a répondu ${r.status}` }, 502);
      const liste = ((await r.json())?.data ?? []).map((m) => ({ id: m.id, type: m.type, aliases: m.aliases }));
      let ordre = [];
      try { ordre = await modeles(env, env.ALBERT_KEY); } catch { /* rien */ }
      return repondre({ ordre, modeles: liste });
    }
    if (!permise) return repondre({ erreur: "origine non autorisée" }, 403);
    if (req.method !== "POST") return repondre({ erreur: "POST seulement" }, 405);
    if (!env.ALBERT_KEY) return repondre({ erreur: "clé Albert absente (variable ALBERT_KEY)" }, 500);

    const brut = await req.text();
    if (brut.length > 8000) return repondre({ erreur: "question trop longue" }, 413);
    let q;
    try { q = JSON.parse(brut); } catch { return repondre({ erreur: "JSON invalide" }, 400); }
    if (!q?.parametre || !q?.equation) return repondre({ erreur: "parametre et equation requis" }, 400);

    // la même question (même consigne) a-t-elle déjà reçu une réponse ? Les élèves d'une classe écrivent
    // souvent les mêmes équations : on ne paie qu'une fois.
    const empreinte = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(consigne(q))))]
      .map((x) => x.toString(16).padStart(2, "0")).join("");
    const cleCache = new Request(`https://relais-albert.cache/${empreinte}`);
    const cache = globalThis.caches?.default;
    const gardee = cache && await cache.match(cleCache);
    if (gardee) return repondre(await gardee.json());

    // limite de débit, au mieux (seulement pour les questions nouvelles)
    const ip = req.headers.get("CF-Connecting-IP") ?? "?";
    const now = Date.now(), t = (vus.get(ip) ?? []).filter((x) => now - x < 60000);
    if (t.length >= PAR_MINUTE) return repondre({ erreur: "trop de questions, réessayez dans une minute" }, 429);
    vus.set(ip, [...t, now]);

    let ordre;
    try { ordre = await modeles(env, env.ALBERT_KEY); } catch (e) { return repondre({ erreur: e.message }, 502); }
    const echecs = [];
    for (const nom of ordre.slice(0, 3)) {
      const rep = await fetch(API, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.ALBERT_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: nom,
          temperature: 0.2,
          max_tokens: 1200, // un modèle qui raisonne d'abord a besoin de place
          messages: [
            { role: "system", content: "Tu es un modélisateur rigoureux. Tu réponds uniquement en JSON valide." },
            { role: "user", content: consigne(q) },
          ],
        }),
      });
      if (rep.status === 401 || rep.status === 403) return repondre({ erreur: `clé refusée par Albert (${rep.status})` }, 502);
      if (!rep.ok) { echecs.push(`${nom} : ${rep.status} ${court(await rep.text(), 120)}`); continue; }
      const contenu = (await rep.json())?.choices?.[0]?.message?.content;
      const r = propre(lireJson(contenu));
      if (r) {
        if (cache) await cache.put(cleCache, new Response(JSON.stringify(r), { headers: { "Cache-Control": `max-age=${GARDE}` } }));
        return repondre(r);
      }
      echecs.push(`${nom} : réponse inutilisable ${court(contenu, 120)}`);
    }
    candidats = null; // relire la liste la prochaine fois
    return repondre({ erreur: `Albert n'a pas pu répondre. ${echecs.join(" · ")}` }, 502);
  },
};
