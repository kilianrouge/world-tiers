// Repli sur Albert : le client (js/albert.js) et le relais (outils/relais-albert.js), Albert simulé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lireRelais, valider, demander, question } from "../js/albert.js";
import relais from "../serveur/albert.js";
import serveur from "../serveur/sessions.js";
import { initialModel, addLink, setEquation, getNode, paramsDe, estEtat, valeurInitiale } from "../js/model.js";

test("adresse du relais : https, ou http en local seulement", () => {
  assert.equal(lireRelais("?albert=https%3A%2F%2Fx.workers.dev"), "https://x.workers.dev/");
  assert.equal(lireRelais("?albert=http%3A%2F%2F127.0.0.1%3A8787"), "http://127.0.0.1:8787/");
  assert.equal(lireRelais("?albert=http%3A%2F%2Fexemple.org"), null);
  assert.equal(lireRelais("?albert=javascript%3Aalert(1)"), null);
  assert.equal(lireRelais(""), null);
});

test("réponse d'Albert : vérifiée et rangée", () => {
  assert.deepEqual(valider({ label: "coefficient d'encombrement (consommation)", value: 0.001, min: 0, max: 0.01, pct: false }),
    { label: "Coefficient d'encombrement (consommation)", value: 0.001, min: 0, max: 0.01, step: 0.000025, pct: false });
  const t = valider({ label: "taux de croissance (consommation)", value: 3, min: 0, max: 10, pct: true });
  assert.deepEqual([t.value, t.max, t.pct], [0.03, 0.1, true], "un taux donné en pourcent est ramené en part");
  assert.equal(valider({ label: "part extraite (ressource)", value: 0.5, min: 0, max: 5, pct: true }).max, 1, "pas plus de 100 %");
  assert.equal(valider({ label: "", value: 1 }), null);
  assert.equal(valider({ label: "x", value: "beaucoup" }), null);
  const r = valider({ label: "<b>Taux</b>", value: 5, min: 10, max: 2 });
  assert.ok(r.min <= r.value && r.value <= r.max && !r.label.includes("<"), "plage réparée, balises retirées");
});

test("question : le paramètre, son équation, le modèle", () => {
  const m = initialModel();
  addLink(m, { from: "C", to: "C" });
  setEquation(m, getNode(m, "C"), "r C - b C^2");
  const q = question(m, "p:b", { paramsDe, estEtat, valeurInitiale });
  assert.equal(q.parametre, "b");
  assert.equal(q.equation, "dC/dt = r C - b C^2");
  assert.deepEqual(q.briques, [{ nom: "Consommation", symbole: "C", type: "variable qui évolue (dX/dt)", initiale: 1, equation: "dC/dt = r C - b C^2" }]);
  assert.deepEqual(q.parametres, [{ symbole: "r", valeur: 0.03, legende: "Taux de croissance (consommation)" }], "la valeur de r aide à régler b");
  assert.equal(m.params["p:b"].sur, false, "b C² : le calibrage local n'est pas sûr, Albert sera consulté");
});

// Albert simulé : on vérifie ce que le relais lui envoie et ce qu'il renvoie à la page
async function viaRelais(corps, { origine = "https://kilianrouge.github.io", contenu, env = { ALBERT_KEY: "cle-test" } } = {}) {
  const vrai = globalThis.fetch;
  let envoye = null;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [
      { id: "deepseek-v4-flash", type: "text-generation", aliases: ["openweight-code"] },
      { id: "ministral-8b", type: "text-generation", aliases: ["openweight-small"] },
      { id: "gemma-4-31b-it", type: "text-generation", aliases: ["openweight-medium"] },
      { id: "BAAI/bge-m3", type: "text-embeddings-inference" }] }));
    envoye = { url, init: { ...init, body: JSON.parse(init.body) } };
    return new Response(JSON.stringify({ choices: [{ message: { content: contenu } }] }), { status: 200 });
  };
  try {
    const rep = await relais.fetch(new Request("https://relais.test/", {
      method: "POST", headers: { Origin: origine, "content-type": "application/json" }, body: JSON.stringify(corps) }), env);
    return { rep, json: await rep.json(), envoye };
  } finally { globalThis.fetch = vrai; }
}

test("relais : consigne écrite par le relais, clé gardée, réponse nettoyée", async () => {
  const q = { parametre: "b", equation: "dC/dt = r C - b C^2", briques: [{ nom: "Consommation", symbole: "C", type: "variable", initiale: 1 }] };
  const { rep, json, envoye } = await viaRelais(q, {
    contenu: 'Voici : {"label": "Coefficient d\'encombrement (consommation)", "value": 0.001, "min": 0, "max": 0.01, "pct": false}' });
  assert.equal(rep.status, 200);
  assert.equal(rep.headers.get("Access-Control-Allow-Origin"), "https://kilianrouge.github.io");
  assert.deepEqual(json, { label: "Coefficient d'encombrement (consommation)", value: 0.001, min: 0, max: 0.01, pct: false });
  assert.equal(envoye.url, "https://albert.api.etalab.gouv.fr/v1/chat/completions");
  assert.equal(envoye.init.headers.Authorization, "Bearer cle-test");
  assert.equal(envoye.init.body.model, "gemma-4-31b-it", "le modèle généraliste, lu dans la liste d'Albert (pas le modèle de code)");
  assert.match(envoye.init.body.messages[1].content, /dC\/dt = r C - b C\^2/);
});

test("relais : origine inconnue, question incomplète, réponse inutilisable refusées", async () => {
  const q = { parametre: "b", equation: "dC/dt = r C - b C^2" };
  assert.equal((await viaRelais(q, { origine: "https://ailleurs.example", contenu: "{}" })).rep.status, 403);
  assert.equal((await viaRelais({ parametre: "b" }, { contenu: "{}" })).rep.status, 400);
  assert.equal((await viaRelais(q, { contenu: "je ne sais pas" })).rep.status, 502);
  assert.equal((await viaRelais(q, { contenu: "{}", env: {} })).rep.status, 500, "sans clé");
});

test("client → relais → client, de bout en bout", async () => {
  const r = await demander("https://relais.test/", { parametre: "b", equation: "dC/dt = r C - b C^2", briques: [] }, {
    fetch: async (url, init) => {
      const vrai = globalThis.fetch;
      globalThis.fetch = async (u) => u.endsWith("/models") ? new Response(JSON.stringify({ data: [{ id: "albert-large", type: "text-generation" }] })) : new Response(JSON.stringify({ choices: [{ message: { content:
        '{"label": "Coefficient d\'encombrement (consommation)", "value": 0.001, "min": 0, "max": 0.01, "pct": false}' } }] }));
      try {
        return await relais.fetch(new Request(url, { ...init, headers: { ...init.headers, Origin: "https://kilianrouge.github.io" } }), { ALBERT_KEY: "k" });
      } finally { globalThis.fetch = vrai; }
    },
  });
  assert.equal(r.label, "Coefficient d'encombrement (consommation)");
  assert.equal(r.value, 0.001);
});

test("question : la proposition locale dit si elle est sûre", () => {
  const m = initialModel();
  addLink(m, { from: "C", to: "C" });
  setEquation(m, getNode(m, "C"), "r C - b C^2");
  assert.equal(question(m, "p:r", { paramsDe, estEtat, valeurInitiale }).proposition.fiable, true, "r C : un taux, forme reconnue");
  assert.equal(question(m, "p:b", { paramsDe, estEtat, valeurInitiale }).proposition.fiable, false);
});

test("relais : la consigne distingue proposition sûre et incertaine ; une réponse est gardée pour la classe", async () => {
  const base = { parametre: "r", equation: "dC/dt = r C", briques: [] };
  const contenu = '{"label": "Taux de croissance (consommation)", "value": 0.03, "min": 0, "max": 0.1, "pct": true}';
  const sure = await viaRelais({ ...base, proposition: { label: "Taux de croissance (consommation)", value: 0.03, min: 0, max: 0.1, fiable: true } }, { contenu });
  assert.match(sure.envoye.init.body.messages[1].content, /sans doute juste/);
  const incertaine = await viaRelais({ ...base, proposition: { label: "Échelle", value: 2, min: 0, max: 8, fiable: false } }, { contenu });
  assert.match(incertaine.envoye.init.body.messages[1].content, /peut-être fausse/);
  // un cache simulé (caches.default du Worker) : la deuxième question identique n'appelle pas Albert
  const memo = new Map();
  globalThis.caches = { default: { match: async (r) => memo.get(r.url)?.clone(), put: async (r, rep) => { memo.set(r.url, rep); } } };
  try {
    const q = { ...base, parametre: "g" };
    const a = await viaRelais(q, { contenu });
    assert.ok(a.envoye, "première fois : Albert est appelé");
    const b = await viaRelais(q, { contenu: "ne devrait pas servir" });
    assert.equal(b.envoye, null, "deuxième fois : réponse gardée");
    assert.deepEqual(b.json, a.json);
  } finally { delete globalThis.caches; }
});

test("le serveur de la classe sert le relais à /albert", async () => {
  const vrai = globalThis.fetch;
  globalThis.fetch = async (u) => u.endsWith("/models") ? new Response(JSON.stringify({ data: [{ id: "albert-large", type: "text-generation" }] }))
    : new Response(JSON.stringify({ choices: [{ message: { content: '{"label": "Taux (consommation)", "value": 0.03, "min": 0, "max": 0.1, "pct": true}' } }] }));
  try {
    const q = (origine, env) => serveur.fetch(new Request("https://salle.test/albert", { method: "POST",
      headers: { Origin: origine, "content-type": "application/json" }, body: JSON.stringify({ parametre: "r", equation: "dC/dt = r C" }) }), env);
    const ok = await q("http://127.0.0.1:8738", { ALBERT_KEY: "k" });
    assert.equal(ok.status, 200, "les sites du serveur sont admis (8738 compris)");
    assert.equal((await ok.json()).value, 0.03);
    assert.equal((await q("https://ailleurs.example", { ALBERT_KEY: "k" })).status, 403);
    assert.equal((await q("https://kilianrouge.github.io", {})).status, 500, "sans clé : refus net, la page cesse de demander");
  } finally { globalThis.fetch = vrai; }
});
