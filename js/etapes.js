// Modèles de référence du parcours : ce qu'un élève a construit au début et à la fin de chaque étape.
// La page enseignant s'en sert pour ouvrir un modèle à une étape donnée (point de départ ou solution).
// Chaque geste est celui d'un élève (tests/etapes.test.mjs vérifie que la solution franchit l'étape).

import { addNode, addLink, removeLink, initialModel, setEquation, getNode } from "./model.js";
import { preparer } from "./objectifs.js";

const eq = (m, id, texte) => setEquation(m, getNode(m, id), texte);
const fleches = (m, to, ...from) => from.forEach((f) => addLink(m, { from: f, to }));
const sans = (m, from, to) => { const L = m.links.find((x) => x.from === from && x.to === to); if (L) removeLink(m, L.id); };

// GESTES[k] : ce qui fait passer de l'étape k (non franchie) à l'étape k franchie.
const GESTES = [
  // 1. croissance constante
  (m) => { fleches(m, "C", "C"); eq(m, "C", "b"); },
  // 2. croissance exponentielle
  (m) => { eq(m, "C", "r C"); },
  // 3. puiser
  (m) => { addNode(m, "S"); fleches(m, "S", "C"); eq(m, "S", "-C"); },
  // 4. capacité
  (m) => { addNode(m, "Q"); fleches(m, "Q", "S"); eq(m, "Q", "e S"); },
  // 5. pression
  (m) => { addNode(m, "P"); fleches(m, "P", "C", "Q"); eq(m, "P", "C/Q"); },
  // 6. freiner
  (m) => { fleches(m, "C", "P"); eq(m, "C", "r C (1 - P)"); },
  // 7. régénération sans limite
  (m) => { fleches(m, "S", "S"); eq(m, "S", "g S - C"); },
  // 8. plafond
  (m) => { eq(m, "S", "g (S_0 - S) - C"); },
  // 9. régimes : seulement le curseur g (on finit sur une ressource qui ne se renouvelle plus)
  (m) => { m.params["p:g"].value = 0; },
  // 10. technique et extraction
  (m) => {
    addNode(m, "A"); fleches(m, "A", "A"); eq(m, "A", "a A");
    addNode(m, "R"); fleches(m, "R", "C", "A"); eq(m, "R", "C/A");
    fleches(m, "S", "R"); eq(m, "S", "g (S_0 - S) - R"); sans(m, "C", "S");
  },
  // 11. la technique augmente aussi la capacité
  (m) => { fleches(m, "Q", "A"); eq(m, "Q", "A e S"); },
  // 12. investir (C est devenue Y en entrant dans l'étape)
  (m) => {
    addNode(m, "I"); fleches(m, "I", "Y"); eq(m, "I", "i Y");
    addNode(m, "C"); fleches(m, "C", "Y", "I"); eq(m, "C", "Y - I");
  },
  // 13. accumuler
  (m) => { addNode(m, "K"); fleches(m, "K", "I", "K"); eq(m, "K", "I - delta K"); },
  // 14. extraire selon la pression
  (m) => { fleches(m, "R", "P", "S"); eq(m, "R", "P e S"); sans(m, "Y", "R"); sans(m, "A", "R"); },
  // 15. substituer
  (m) => { fleches(m, "Q", "K"); eq(m, "Q", "A K^alpha (e S)^(1 - alpha)"); },
  // 16. innover sous la contrainte
  (m) => { fleches(m, "A", "P"); eq(m, "A", "beta P A"); },
  // 17. minimum de ressource
  (m) => { eq(m, "Q", "min(A K^alpha (e S)^(1 - alpha), e S/m)"); },
  // 18. bilan : seulement les curseurs (ici, une ressource qui se renouvelle lentement)
  (m) => { m.params["p:g"].value = 0.02; },
];

/** Le modèle au début de l'étape k (0 = première), ou à sa fin si solution. */
export function modeleEtape(k, solution = false) {
  const m = initialModel();
  const fin = Math.min(GESTES.length, k + (solution ? 1 : 0));
  for (let j = 0; j < fin; j++) { preparer(m, j); GESTES[j](m); }
  preparer(m, k);
  return m;
}
