// Serveur de salle de World⅓ : un Cloudflare Worker et un objet durable par salle.
//
// Une salle réunit les sessions des élèves et l'enseignant :
//   - chaque élève envoie son modèle et son étape (WebSocket /salles/CODE/eleve?id=…&pseudo=…) ;
//   - l'enseignant (WebSocket /salles/CODE/admin?cle=…) voit la liste, ouvre un modèle pour le projeter,
//     et règle la salle : mode, aides, relais Albert, étapes masquées, étape imposée à tous.
// La clé d'enseignant est donnée une seule fois, à la création (POST /salles) ; seule son empreinte est gardée.
// Pas de compte : un pseudo. Une salle sans activité pendant 30 jours est effacée, avec ses modèles.
//
// Déploiement : cd serveur && npx wrangler deploy (voir wrangler.jsonc). Essai local : npx wrangler dev.

const ORIGINES_DEFAUT = "https://kilianrouge.github.io,http://127.0.0.1:8737,http://127.0.0.1:8738,http://localhost:8737";
const TRENTE_JOURS = 30 * 24 * 3600 * 1000;
const LETTRES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans I, O, 0, 1 : un code qu'on dicte sans erreur
const TAILLE_MODELE = 300_000;
const AIDES = ["silhouette", "indices", "signes", "couleurs", "symboles", "completion", "explications", "legendes"];

// ---------- fonctions pures (testées sans Cloudflare) ----------

export function nouveauCode(hasard = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return [...hasard(6)].map((b) => LETTRES[b % LETTRES.length]).join("");
}

export const CONFIG_DEFAUT = { mode: "", aides: null, albert: "", masquees: [], imposee: null };

/** Une configuration de salle vérifiée : tout champ inattendu est ignoré. */
export function nettoyerConfig(c = {}) {
  const ident = (x) => typeof x === "string" && /^[a-z0-9-]{1,40}$/.test(x);
  return {
    mode: ["guide", "libre"].includes(c.mode) ? c.mode : "",
    aides: c.aides && typeof c.aides === "object"
      ? Object.fromEntries(AIDES.map((a) => [a, !!c.aides[a]])) : null,
    albert: typeof c.albert === "string" && /^https:\/\/[^\s"<>]{1,200}$/.test(c.albert) ? c.albert : "",
    masquees: Array.isArray(c.masquees) ? [...new Set(c.masquees.filter(ident))].slice(0, 40) : [],
    imposee: ident(c.imposee) ? c.imposee : null,
  };
}

/** Ce que l'enseignant voit d'une session dans la liste (sans le modèle). */
export function resume(s, enLigne) {
  const m = s.modele;
  return {
    id: s.id, pseudo: s.pseudo, enLigne: !!enLigne, maj: s.maj ?? s.cree ?? 0,
    etape: s.parcours?.etape ?? null, faits: Array.isArray(s.parcours?.faits) ? s.parcours.faits.length : 0,
    briques: Array.isArray(m?.nodes) ? m.nodes.length : 0, fleches: Array.isArray(m?.links) ? m.links.length : 0,
  };
}

export const pseudoPropre = (p) => String(p ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24) || "Anonyme";
export const idPropre = (x) => (typeof x === "string" && /^[A-Za-z0-9-]{8,40}$/.test(x) ? x : null);

async function empreinte(texte) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const aleatoire = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---------- le Worker : routes et CORS ----------

function entetes(req, env) {
  const origines = (env.ORIGINES ?? ORIGINES_DEFAUT).split(",").map((s) => s.trim());
  const o = req.headers.get("Origin") ?? "";
  return {
    permise: origines.includes(o),
    h: {
      "Access-Control-Allow-Origin": origines.includes(o) ? o : origines[0],
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Vary": "Origin",
      "content-type": "application/json",
    },
  };
}
const json = (corps, statut, h) => new Response(JSON.stringify(corps), { status: statut, headers: h });

export default {
  async fetch(req, env) {
    const { permise, h } = entetes(req, env);
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: permise ? 204 : 403, headers: h });
    // un navigateur envoie toujours Origin : on refuse les autres sites (le WebSocket compris)
    if (!permise) return json({ erreur: "origine non autorisée" }, 403, h);

    if (url.pathname === "/salles" && req.method === "POST") {
      for (let essai = 0; essai < 5; essai++) {
        const code = nouveauCode();
        const r = await env.SALLE.get(env.SALLE.idFromName(code)).fetch("https://salle/init", { method: "POST", body: JSON.stringify({ code }) });
        if (r.status === 409) continue; // code déjà pris : un autre
        return json(await r.json(), r.status, h);
      }
      return json({ erreur: "pas de code libre, réessayez" }, 503, h);
    }
    const m = url.pathname.match(/^\/salles\/([A-Z2-9]{6})\/(eleve|admin|etat)$/);
    if (!m) return json({ erreur: "adresse inconnue" }, 404, h);
    const r = await env.SALLE.get(env.SALLE.idFromName(m[1])).fetch(new Request(`https://salle/${m[2]}${url.search}`, req));
    if (r.webSocket) return r;
    return new Response(r.body, { status: r.status, headers: h });
  },
};

// ---------- la salle : un objet durable ----------

export class Salle {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async garder() { await this.ctx.storage.setAlarm(Date.now() + TRENTE_JOURS); }
  async alarm() { await this.ctx.storage.deleteAll(); }

  async config() { return (await this.ctx.storage.get("config")) ?? CONFIG_DEFAUT; }
  async sessions() { return [...(await this.ctx.storage.list({ prefix: "s:" })).values()]; }
  enLigne(id, sauf = null) { return this.ctx.getWebSockets(`e:${id}`).some((w) => w !== sauf); }
  envoyer(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch { /* fermé */ } }
  aTous(tag, msg) { for (const w of this.ctx.getWebSockets(tag)) this.envoyer(w, msg); }
  async liste(sauf = null) { return (await this.sessions()).map((s) => resume(s, this.enLigne(s.id, sauf))); }

  async fetch(req) {
    const url = new URL(req.url);
    const route = url.pathname.slice(1);
    if (route === "init") {
      if (await this.ctx.storage.get("code")) return new Response("{}", { status: 409 });
      const { code } = await req.json(), cle = aleatoire(24);
      await this.ctx.storage.put({ code, cle: await empreinte(cle), config: CONFIG_DEFAUT, cree: Date.now() });
      await this.garder();
      return Response.json({ code, cle });
    }
    if (!(await this.ctx.storage.get("code"))) return Response.json({ erreur: "salle inconnue ou effacée" }, { status: 404 });
    if (route === "etat") return Response.json({ config: await this.config() });
    if (req.headers.get("Upgrade") !== "websocket") return Response.json({ erreur: "WebSocket attendu" }, { status: 426 });

    const q = url.searchParams;
    const [client, serveur] = Object.values(new WebSocketPair());
    if (route === "eleve") {
      const id = idPropre(q.get("id"));
      if (!id) return Response.json({ erreur: "identifiant invalide" }, { status: 400 });
      const cle = `s:${id}`, s = (await this.ctx.storage.get(cle)) ?? { id, cree: Date.now() };
      s.pseudo = pseudoPropre(q.get("pseudo"));
      await this.ctx.storage.put(cle, s);
      this.ctx.acceptWebSocket(serveur, ["eleve", `e:${id}`]);
      serveur.serializeAttachment({ role: "eleve", id });
      this.envoyer(serveur, { t: "config", config: await this.config() });
      this.aTous("admin", { t: "session", session: resume(s, true) });
    } else {
      const attendue = await this.ctx.storage.get("cle");
      if (!q.get("cle") || (await empreinte(q.get("cle"))) !== attendue) return Response.json({ erreur: "clé d'enseignant refusée" }, { status: 403 });
      this.ctx.acceptWebSocket(serveur, ["admin"]);
      serveur.serializeAttachment({ role: "admin", voit: null });
      this.envoyer(serveur, { t: "config", config: await this.config() });
      this.envoyer(serveur, { t: "sessions", sessions: await this.liste() });
    }
    await this.garder();
    return new Response(null, { status: 101, webSocket: client });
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
        s.parcours = { etape: typeof p.etape === "string" ? p.etape.slice(0, 40) : null, faits: Array.isArray(p.faits) ? p.faits.slice(0, 40) : [] };
        s.maj = Date.now();
        await this.ctx.storage.put(cle, s);
        this.aTous("admin", { t: "session", session: resume(s, true) });
        for (const w of this.ctx.getWebSockets("admin")) {
          if (w.deserializeAttachment()?.voit === a.id) this.envoyer(w, { t: "modele", id: a.id, pseudo: s.pseudo, modele: s.modele, parcours: s.parcours });
        }
      } else if (msg.t === "pseudo") {
        s.pseudo = pseudoPropre(msg.pseudo);
        await this.ctx.storage.put(cle, s);
        this.aTous("admin", { t: "session", session: resume(s, true) });
      }
    } else if (a.role === "admin") {
      if (msg.t === "config") {
        const config = nettoyerConfig(msg.config);
        await this.ctx.storage.put("config", config);
        this.aTous("eleve", { t: "config", config });
        this.aTous("admin", { t: "config", config });
      } else if (msg.t === "voir") {
        const s = idPropre(msg.id) && (await this.ctx.storage.get(`s:${msg.id}`));
        ws.serializeAttachment({ ...a, voit: s ? s.id : null });
        if (s) this.envoyer(ws, { t: "modele", id: s.id, pseudo: s.pseudo, modele: s.modele ?? null, parcours: s.parcours ?? null });
      } else if (msg.t === "retirer" && idPropre(msg.id)) {
        await this.ctx.storage.delete(`s:${msg.id}`);
        for (const w of this.ctx.getWebSockets(`e:${msg.id}`)) w.close(4001, "retiré par l'enseignant");
        this.aTous("admin", { t: "sessions", sessions: await this.liste() });
      }
    }
    await this.garder();
  }

  async webSocketClose(ws, code) {
    const a = ws.deserializeAttachment() ?? {};
    if (a.role === "eleve") {
      const s = await this.ctx.storage.get(`s:${a.id}`);
      if (s) this.aTous("admin", { t: "session", session: resume(s, this.enLigne(a.id, ws)) });
    }
    try { ws.close(code === 1005 ? 1000 : code); } catch { /* déjà fermé */ }
  }
}
