// Modèles de référence du parcours : ce qu'un élève a construit au début et à la fin de chaque étape.
// La page enseignant s'en sert pour ouvrir un modèle à une étape donnée (point de départ ou solution).
// Chaque geste est celui d'un élève (tests/etapes.test.mjs vérifie que la solution franchit l'étape).

import { addNode, addLink, removeLink, initialModel, setEquation, getNode } from "./model.js";

const eq = (m, id, texte) => setEquation(m, getNode(m, id), texte);
const fleche = (m, from, to) => addLink(m, { from, to });

// GESTES[k] : ce qui fait passer de l'étape k (non franchie) à l'étape k franchie.
const GESTES = [
  // 1. croissance : la boucle de C, et r C
  (m) => { fleche(m, "C", "C"); eq(m, "C", "r C"); },
  // 2. ressource : R, C → R, -C
  (m) => { addNode(m, "R"); fleche(m, "C", "R"); eq(m, "R", "-C"); },
  // 3. pic : R → C, plafond k R
  (m) => { fleche(m, "R", "C"); eq(m, "C", "r C (1 - C/(k R))"); },
  // 4. renouvelable : sans consommation, ressource réduite, régénération logistique
  (m) => {
    m.params["C.base"].value = 0;
    m.params["R.init"].value = 100;
    fleche(m, "R", "R");
    eq(m, "R", "g R (1 - R/R_max) - C");
  },
  // 5. stabiliser : la consommation revient, la ressource part intacte
  (m) => { m.params["C.base"].value = 1; m.params["R.init"].value = 1000; },
  // 6. progrès : ressource non renouvelable, efficacité A qui croît et agit sur C et R
  (m) => {
    eq(m, "R", "-C");
    const boucle = m.links.find((L) => L.from === "R" && L.to === "R");
    if (boucle) removeLink(m, boucle.id);
    addNode(m, "A");
    fleche(m, "A", "A");
    eq(m, "A", "a A");
    fleche(m, "A", "C");
    fleche(m, "A", "R");
    eq(m, "C", "r C (1 - C/(k A R))");
    eq(m, "R", "-C/A");
  },
  // 7. pression : P = C/(k A R), utilisée par C
  (m) => {
    const P = addNode(m, null, 0, 190, { nom: "Pression", tex: "P", kind: "var" });
    for (const s of ["C", "A", "R"]) fleche(m, s, P.id);
    setEquation(m, P, "C/(k A R)");
    fleche(m, P.id, "C");
    eq(m, "C", "r C (1 - P)");
  },
  // 8. prix : p = R_0/R, la demande ralentit quand le prix monte
  (m) => { addNode(m, "p"); fleche(m, "R", "p"); eq(m, "p", "R_0/R"); fleche(m, "p", "C"); eq(m, "C", "r C (1 - P) - e (p - 1) C"); },
  // 9. capital : l'épargne l'accumule ; on produit avec, dans la limite de la ressource (plus de taux r donné)
  (m) => {
    addNode(m, "K"); fleche(m, "C", "K"); fleche(m, "K", "K"); eq(m, "K", "s C - d K");
    fleche(m, "K", "C"); eq(m, "C", "(min(K/v, k A R) - C)/T - e (p - 1) C");
  },
  // 10. coût d'extraction : c_R = c_0 R_0/R, l'épargne porte sur la production nette
  (m) => { addNode(m, "c_R"); fleche(m, "R", "c_R"); eq(m, "c_R", "c_0 R_0/R"); fleche(m, "c_R", "K"); eq(m, "K", "s C/(1 + c_R) - d K"); },
  // 11. substitution : la ressource par unité produite baisse quand le prix monte
  (m) => { fleche(m, "p", "R"); eq(m, "R", "-C/(A p^sigma)"); eq(m, "C", "(min(K/v, k A R p^sigma) - C)/T - e (p - 1) C"); },
];

/** Le modèle au début de l'étape k (0 = première), ou à sa fin si solution. */
export function modeleEtape(k, solution = false) {
  const m = initialModel();
  const fin = Math.min(GESTES.length, k + (solution ? 1 : 0));
  for (let j = 0; j < fin; j++) GESTES[j](m);
  return m;
}
