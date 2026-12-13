// Serveur des sessions de World⅓ : un Cloudflare Worker et un objet durable, la classe.
//
// Chaque élève qui ouvre l'app sur le site principal a une session (WebSocket /eleve?id=…&nom=…) :
// son modèle et son étape y arrivent à chaque changement. Une session sans activité depuis 24 h est effacée.
// L'enseignant (WebSocket /admin, puis message { t: "auth", cle }) voit les sessions des dernières 24 h,
// peut en retirer de la liste, et règle l'app pour tous : mode, aides, relais Albert, étapes masquées,
// étape imposée, nom obligatoire. La clé est un secret du Worker : npx wrangler secret put CLE_ENSEIGNANT --name world-tiers-salle
//
// Déploiement : cd serveur && npx wrangler deploy (voir wrangler.jsonc). Essai local : npx wrangler dev
// (clé d'essai dans serveur/.dev.vars, non publié).

const ORIGINES_DEFAUT = "https://kilianrouge.github.io,http://127.0.0.1:8737,http://127.0.0.1:8738,http://localhost:8737";
const VINGT_QUATRE_H = 24 * 3600 * 1000;
const HEURE = 3600 * 1000;
const TAILLE_MODELE = 300_000;
const MAX_SESSIONS = 400;
const AIDES = ["silhouette", "indices", "signes", "couleurs", "symboles", "completion", "explications", "legendes"];

// ---------- fonctions pures (testées sans Cloudflare) ----------

export const CONFIG_DEFAUT = { mode: "", aides: null, albert: "", masquees: [], imposee: null, nomExige: false };

/** Une configuration vérifiée : tout champ inattendu est ignoré. */
export function nettoyerConfig(c = {}) {
  const ident = (x) => typeof x === "string" && /^[a-z0-9-]{1,40}$/.test(x);
  return {
    mode: ["guide", "libre"].includes(c.mode) ? c.mode : "",
    aides: c.aides && typeof c.aides === "object"
      ? Object.fromEntries(AIDES.map((a) => [a, !!c.aides[a]])) : null,
    albert: typeof c.albert === "string" && /^https:\/\/[^\s"<>]{1,200}$/.test(c.albert) ? c.albert : "",
    masquees: Array.isArray(c.masquees) ? [...new Set(c.masquees.filter(ident))].slice(0, 40) : [],
    imposee: ident(c.imposee) ? c.imposee : null,
    nomExige: c.nomExige === true, // chaque élève doit taper son nom avant de commencer
  };
}

/** Ce que l'enseignant reçoit d'une session : tout, modèle compris (aperçus des courbes et équations). */
export function vue(s, enLigne) {
  return {
    id: s.id, nom: s.nom, nomChoisi: !!s.nomChoisi, enLigne: !!enLigne, cree: s.cree ?? 0, maj: s.maj ?? s.cree ?? 0,
    etape: s.parcours?.etape ?? null, faits: Array.isArray(s.parcours?.faits) ? s.parcours.faits : [],
    modele: s.modele ?? null,
  };
}

export const nomPropre = (p) => String(p ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 30);
export const idPropre = (x) => (typeof x === "string" && /^[A-Za-z0-9-]{8,40}$/.test(x) ? x : null);
export const recente = (s, maintenant) => maintenant - (s.maj ?? s.cree ?? 0) < VINGT_QUATRE_H;

async function empreinte(texte) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- le Worker : routes et CORS ----------

function entetes(req, env) {
  const origines = (env.ORIGINES ?? ORIGINES_DEFAUT).split(",").map((s) => s.trim());
  const o = req.headers.get("Origin") ?? "";
  return {
    permise: origines.includes(o),
    h: {
      "Access-Control-Allow-Origin": origines.includes(o) ? o : origines[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Vary": "Origin",
      "content-type": "application/json",
    },
  };
}

export default {
  async fetch(req, env) {
    const { permise, h } = entetes(req, env);
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: permise ? 204 : 403, headers: h });
    // un navigateur envoie toujours Origin : on refuse les autres sites (le WebSocket compris)
    if (!permise) return new Response(JSON.stringify({ erreur: "origine non autorisée" }), { status: 403, headers: h });
    if (!["/eleve", "/admin"].includes(url.pathname))
      return new Response(JSON.stringify({ erreur: "adresse inconnue" }), { status: 404, headers: h });
    const classe = env.CLASSE.get(env.CLASSE.idFromName("principale"));
    const r = await classe.fetch(new Request(`https://classe${url.pathname}${url.search}`, req));
    if (r.webSocket) return r;
    return new Response(r.body, { status: r.status, headers: h });
  },
};

// ---------- la classe : un objet durable ----------

export class Classe {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.echecs = new Map(); // essais de clé manqués, par adresse (perdu en hibernation : suffisant)
  }

  async config() { return (await this.ctx.storage.get("config")) ?? CONFIG_DEFAUT; }
  enLigne(id, sauf = null) { return this.ctx.getWebSockets(`e:${id}`).some((w) => w !== sauf); }
  envoyer(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch { /* fermé */ } }
  admins() { return this.ctx.getWebSockets("admin").filter((w) => w.deserializeAttachment()?.ok); }
  auxAdmins(msg) { for (const w of this.admins()) this.envoyer(w, msg); }

  async sessions() {
    const maintenant = Date.now();
    return [...(await this.ctx.storage.list({ prefix: "s:" })).values()].filter((s) => recente(s, maintenant));
  }
  async listeAdmin(sauf = null) {
    const toutes = await this.sessions();
    return { sessions: toutes.filter((s) => !s.retiree).map((s) => vue(s, this.enLigne(s.id, sauf))),
      retirees: toutes.filter((s) => s.retiree).length };
  }
  annoncer(s, enLigne) { if (!s.retiree) this.auxAdmins({ t: "session", session: vue(s, enLigne) }); }

  // toutes les heures : efface les sessions sans activité depuis 24 h
  async alarm() {
    const maintenant = Date.now();
    const toutes = await this.ctx.storage.list({ prefix: "s:" });
    const vieilles = [...toutes.entries()].filter(([, s]) => !recente(s, maintenant)).map(([k]) => k);
    for (let i = 0; i < vieilles.length; i += 128) await this.ctx.storage.delete(vieilles.slice(i, i + 128));
    if (toutes.size > vieilles.length) await this.ctx.storage.setAlarm(maintenant + HEURE);
  }
  async veiller() { if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + HEURE); }

  async fetch(req) {
    const url = new URL(req.url);
    if (req.headers.get("Upgrade") !== "websocket") return Response.json({ erreur: "WebSocket attendu" }, { status: 426 });
    const [client, serveur] = Object.values(new WebSocketPair());
    if (url.pathname === "/eleve") {
      const id = idPropre(url.searchParams.get("id"));
      if (!id) return Response.json({ erreur: "identifiant invalide" }, { status: 400 });
      const cle = `s:${id}`, maintenant = Date.now();
      let s = await this.ctx.storage.get(cle);
      if (!s || !recente(s, maintenant)) s = { id, cree: maintenant }; // une nouvelle session après 24 h
      s.nom = nomPropre(url.searchParams.get("nom")) || s.nom || "Anonyme";
      s.nomChoisi = url.searchParams.get("choisi") === "1";
      s.maj = maintenant;
      await this.ctx.storage.put(cle, s);
      await this.limiter();
      this.ctx.acceptWebSocket(serveur, ["eleve", `e:${id}`]);
      serveur.serializeAttachment({ role: "eleve", id });
      this.envoyer(serveur, { t: "config", config: await this.config() });
      this.annoncer(s, true);
      await this.veiller();
    } else {
      this.ctx.acceptWebSocket(serveur, ["admin"]);
      serveur.serializeAttachment({ role: "admin", ok: false, ip: req.headers.get("CF-Connecting-IP") ?? "" });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // au-delà de MAX_SESSIONS, les plus anciennes partent
  async limiter() {
    const toutes = [...(await this.ctx.storage.list({ prefix: "s:" })).values()];
    if (toutes.length <= MAX_SESSIONS) return;
    toutes.sort((a, b) => (a.maj ?? 0) - (b.maj ?? 0));
    await this.ctx.storage.delete(toutes.slice(0, toutes.length - MAX_SESSIONS).map((s) => `s:${s.id}`).slice(0, 128));
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > TAILLE_MODELE + 2000) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    const a = ws.deserializeAttachment() ?? {};

    if (a.role === "eleve") {
      const cle = `s:${a.id}`, s = await this.ctx.storage.get(cle);
      if (!s) return;
      if (msg.t === "modele" && msg.modele && typeof msg.modele === "object") {
        s.modele = msg.modele;
        const p = msg.parcours ?? {};
        s.parcours = { etape: typeof p.etape === "string" ? p.etape.slice(0, 40) : null,
          faits: Array.isArray(p.faits) ? p.faits.filter((x) => typeof x === "string").slice(0, 40) : [] };
      } else if (msg.t === "nom") {
        s.nom = nomPropre(msg.nom) || s.nom;
        s.nomChoisi = !!msg.choisi;
      } else return;
      s.maj = Date.now();
      await this.ctx.storage.put(cle, s);
      this.annoncer(s, true);
      return;
    }

    if (a.role !== "admin") return;
    if (!a.ok) {
      if (msg.t !== "auth") return;
      const attendue = this.env.CLE_ENSEIGNANT;
      if (!attendue) { this.envoyer(ws, { t: "erreur", code: "sans-cle" }); ws.close(4003, "clé non configurée"); return; }
      const n = this.echecs.get(a.ip) ?? 0;
      const bonne = n < 10 && typeof msg.cle === "string" && (await empreinte(msg.cle)) === (await empreinte(attendue));
      if (!bonne) {
        this.echecs.set(a.ip, n + 1);
        this.envoyer(ws, { t: "erreur", code: n >= 10 ? "trop" : "refusee" });
        ws.close(4003, "clé refusée");
        return;
      }
      this.echecs.delete(a.ip);
      ws.serializeAttachment({ ...a, ok: true });
      this.envoyer(ws, { t: "config", config: await this.config() });
      this.envoyer(ws, { t: "sessions", ...(await this.listeAdmin()) });
      return;
    }
    if (msg.t === "config") {
      const config = nettoyerConfig(msg.config);
      await this.ctx.storage.put("config", config);
      for (const w of this.ctx.getWebSockets("eleve")) this.envoyer(w, { t: "config", config });
      this.auxAdmins({ t: "config", config });
    } else if (msg.t === "retirer" || msg.t === "remettre") {
      const toutes = await this.sessions();
      const cibles = msg.t === "retirer" ? toutes.filter((s) => s.id === msg.id) : toutes.filter((s) => s.retiree);
      for (const s of cibles) { s.retiree = msg.t === "retirer"; await this.ctx.storage.put(`s:${s.id}`, s); }
      this.auxAdmins({ t: "sessions", ...(await this.listeAdmin()) });
    }
  }

  async webSocketClose(ws, code) {
    const a = ws.deserializeAttachment() ?? {};
    if (a.role === "eleve") {
      const s = await this.ctx.storage.get(`s:${a.id}`);
      if (s) this.annoncer(s, this.enLigne(a.id, ws));
    }
    try { ws.close(code === 1005 ? 1000 : code); } catch { /* déjà fermé */ }
  }
}
