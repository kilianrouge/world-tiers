# World⅓

Construire librement un modèle ressource-consommation, le simuler et lire ses équations.
Pas de parcours imposé : les élèves explorent, l'enseignant donne des conseils.

Trois outils, dans la barre au-dessus du schéma :

- **flèche** (V) : sélectionner, déplacer une brique, déplacer la vue ;
- **crayon** (L) : tirer un lien d'une brique à une autre (revenir sur la brique : boucle ; lâcher sur une flèche : son symbole devient disponible dans le terme de la flèche) ;
- **+** (A) : ajouter une brique. En mode **guidé**, on choisit dans la bibliothèque (la brique suivante est proposée) ;
  en mode **libre**, on peut aussi créer sa brique (nom, symbole, type : stock, variable ou paramètre).

En bas à gauche, l'icône des curseurs (P) affiche ou masque tous les paramètres.

L'enseignant peut imposer le mode dans le lien : `?mode=guide` ou `?mode=libre`.
Application statique (HTML, CSS, JavaScript sans compilation), pensée pour les master classes :
interface en français, utilisable sur téléphone comme sur ordinateur.

## Lancer en local

```bash
python3 -m http.server 8737 --directory .
```

puis ouvrir <http://127.0.0.1:8737>.

## Tests

Le moteur (grammaire + intégrateur de Dormand-Prince) est comparé au prototype Python (scipy RK45) :

```bash
npm test
```

(Node ≥ 20, aucune dépendance.)

## Organisation

| Fichier | Rôle |
|---|---|
| `js/solver.js` | intégrateur Dormand-Prince 5(4) à pas adaptatif |
| `js/model.js` | grammaire (stocks, variables, paramètres, flèches), simulation, équations LaTeX |
| `js/library.js` | bibliothèque de variables (symboles, valeurs par défaut, plages) |
| `js/canvas.js` | schéma interactif : outils sélection et lien |
| `js/icones.js` | icônes de l'interface |
| `js/chart.js` | graphe temporel |
| `js/share.js` | partage par lien, export LaTeX |
| `js/main.js` | assemblage de l'interface |

## Publier sur GitHub Pages

Pousser ce dossier dans le dépôt `world-tiers`, puis activer Pages (branche `main`, dossier racine) :
l'app sera servie à `https://kilianrouge.github.io/world-tiers/`.

KaTeX et la police Fira Sans sont chargés depuis jsDelivr.

## Terme d'une flèche

Chaque flèche apporte un terme à l'équation différentielle de sa cible (dX/dt = somme des termes).
On l'écrit au clavier dans le panneau de la flèche (« r R (1 - R/R_max) », « -C », « C/R dR/dt ») ;
l'autocomplétion propose les briques reliées à la flèche. Opérateurs : + - * / ^ ** . ( ) [ ],
multiplication implicite (espace), fonctions exp, ln, log10, sqrt, abs, sin, cos, tan, arcsin, arccos, arctan, sinh, cosh, tanh, floor, ceil, min(a, b, …), max(a, b, …), constante pi. La barre devient rouge si le terme est invalide.
