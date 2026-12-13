// Client du serveur de salle (serveur/salle.js), partagé par l'app élève et la page enseignant.
// Lien élève : ?salle=CODE ; ?serveur=… pour un autre serveur (essai local).

export const SERVEUR_DEFAUT = "https://world-tiers-salle.kilian-rouge.workers.dev";

/** Le code de salle du lien (6 caractères, sans I, O, 0, 1), sinon null. */
export function codeDe(search) {
  const c = (new URLSearchParams(search).get("salle") ?? "").trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null;
}

/** Le serveur : celui du lien s'il est sûr (https, ou http en local), sinon le serveur par défaut. */
export function serveurDe(search) {
  const s = new URLSearchParams(search).get("serveur");
  if (s) {
    try {
      const u = new URL(s);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
      if (u.protocol === "https:" || (local && u.protocol === "http:")) return u.origin;
    } catch { /* défaut */ }
  }
  return SERVEUR_DEFAUT;
}

/** Ouvre une salle : { code, cle }. La clé d'enseignant n'est donnée qu'une fois. */
export async function creerSalle(serveur) {
  const r = await fetch(`${serveur}/salles`, { method: "POST" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.code || !j.cle) throw new Error(j.erreur ?? `serveur indisponible (${r.status})`);
  return j;
}

/**
 * Une connexion qui se rétablit seule. etat(e) : "ouvert", "coupe" (on réessaie), "refuse" (jamais ouvert
 * après plusieurs essais : salle inconnue, clé refusée), "retire" (l'enseignant a retiré la session).
 * envoyer(msg) : envoie, ou garde le dernier message jusqu'à la reconnexion.
 */
export function connecter(url, { message, etat = () => {} }) {
  let ws = null, fini = false, delai = 1000, echecs = 0, ouvertUneFois = false, enAttente = null;
  const ouvrir = () => {
    ws = new WebSocket(url);
    ws.onopen = () => {
      delai = 1000; echecs = 0; ouvertUneFois = true;
      etat("ouvert");
      if (enAttente) { ws.send(enAttente); enAttente = null; }
    };
    ws.onmessage = (e) => { try { message(JSON.parse(e.data)); } catch { /* message illisible */ } };
    ws.onclose = (e) => {
      if (fini) return;
      if (e.code === 4001) { etat("retire"); return; }
      if (!ouvertUneFois && ++echecs >= 3) { etat("refuse"); return; }
      etat("coupe");
      setTimeout(ouvrir, delai);
      delai = Math.min(delai * 2, 30000);
    };
  };
  ouvrir();
  return {
    envoyer(msg) {
      const s = JSON.stringify(msg);
      if (ws?.readyState === 1) ws.send(s); else enAttente = s;
    },
    fermer() { fini = true; ws?.close(); },
  };
}

export const urlWs = (serveur, code, chemin, params) =>
  `${serveur.replace(/^http/, "ws")}/salles/${code}/${chemin}?${new URLSearchParams(params)}`;
