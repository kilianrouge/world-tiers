// Client du serveur des sessions (serveur/sessions.js), partagé par l'app élève et la page enseignant.
// ?serveur=… pour un autre serveur (essai local).

export const SERVEUR_DEFAUT = "https://world-tiers-salle.kilian-rouge.workers.dev";
export const SITE = "kilianrouge.github.io";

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

// Un nom par défaut, tiré de l'identifiant : « Héron 27 ». L'élève peut le remplacer par le sien.
const NOMS = ["Héron", "Loutre", "Lynx", "Castor", "Hibou", "Renard", "Blaireau", "Martre", "Chamois", "Bouquetin",
  "Marmotte", "Hermine", "Cigogne", "Grue", "Faucon", "Milan", "Pic", "Mésange", "Sittelle", "Bruant",
  "Saumon", "Brochet", "Truite", "Esturgeon", "Chêne", "Hêtre", "Frêne", "Tilleul", "Érable", "Saule",
  "Bouleau", "Mélèze", "Genêt", "Lavande", "Fougère", "Lichen", "Corail", "Phoque", "Dauphin", "Baleine"];
export function nomAuto(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${NOMS[h % NOMS.length]} ${10 + (Math.floor(h / NOMS.length) % 90)}`;
}

/**
 * Une connexion qui se rétablit seule. etat(e) : "ouvert", "coupe" (on réessaie), "refuse" (fermée par le
 * serveur avec le code 4003 : clé refusée ; ou jamais ouverte après plusieurs essais).
 * envoyer(msg) : envoie, ou garde le dernier message jusqu'à la reconnexion. auth : premier message à chaque ouverture.
 */
export function connecter(url, { message, etat = () => {}, auth = null }) {
  let ws = null, fini = false, delai = 1000, echecs = 0, ouvertUneFois = false, enAttente = null;
  const ouvrir = () => {
    ws = new WebSocket(url);
    ws.onopen = () => {
      delai = 1000; echecs = 0; ouvertUneFois = true;
      if (auth) ws.send(JSON.stringify(auth));
      etat("ouvert");
      if (enAttente) { ws.send(enAttente); enAttente = null; }
    };
    ws.onmessage = (e) => { try { message(JSON.parse(e.data)); } catch { /* message illisible */ } };
    ws.onclose = (e) => {
      if (fini) return;
      if (e.code === 4003 || (!ouvertUneFois && ++echecs >= 4)) { fini = true; etat("refuse"); return; }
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

export const urlWs = (serveur, chemin, params = {}) =>
  `${serveur.replace(/^http/, "ws")}/${chemin}?${new URLSearchParams(params)}`;
