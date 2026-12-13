# World⅓

Construire librement un modèle ressource-consommation, le simuler et lire ses équations.
Pas de parcours imposé : les élèves explorent, l'enseignant donne des conseils.

Trois outils, dans la barre au-dessus du schéma :

- **flèche** (V) : sélectionner, déplacer une brique, déplacer la vue ;
- **crayon** (L) : tirer un lien d'une brique à une autre (revenir sur la brique : boucle ; lâcher sur une flèche : son symbole devient disponible dans le terme de la flèche) ;
- **+** (A) : ajouter une brique. En mode **guidé**, on choisit dans la bibliothèque (la brique suivante est proposée) ;
  en mode **libre**, on peut aussi créer sa brique (nom, symbole, type : stock ou variable).

En bas à gauche, l'icône des curseurs (P) affiche ou masque tous les paramètres.

Il n'y a pas de brique « paramètre » : les paramètres naissent des termes des flèches (voir plus bas).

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
| `js/model.js` | grammaire (stocks, variables, flèches, paramètres automatiques), simulation, équations LaTeX |
| `js/library.js` | bibliothèque : briques, relations usuelles entre elles, paramètres connus |
| `js/calibrage.js` | valeur, plage et légende d'un paramètre nouveau |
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
On l'écrit au clavier dans le panneau de la flèche (« r R (1 - R/R_max) », « -C », « R ») ;
l'autocomplétion propose les briques reliées à la flèche. Opérateurs : + - * / ^ ** . ( ) [ ],
multiplication implicite (espace), fonctions exp, ln, log10, sqrt, abs, sin, cos, tan, arcsin, arccos, arctan, sinh, cosh, tanh, floor, ceil, min(a, b, …), max(a, b, …), constante pi. La barre devient rouge si le terme est invalide.

## Paramètres automatiques

Tracer une flèche propose un terme « paramètre × source », et crée le paramètre :
- entre briques de la bibliothèque, la relation usuelle : C → R : `-C`, boucle sur C : `r C`,
  boucle sur R : `g R` ; aucune forme toute faite (freins, rétroactions) : l'élève les écrit ;
- sinon `g_X X` pour une boucle, `a_XY X` pour une flèche X → Y.

Tout nom nouveau tapé dans un terme (une lettre ou un mot grec, avec un indice éventuel : `k`, `R_max`, `Rmax`, `gamma`, `η`)
devient un paramètre, ajouté à la barre des curseurs avec une valeur, une plage et une légende déduites de sa
**place dans le terme**, jamais de sa lettre (`js/calibrage.js`) :
- facteur du terme, `p C` : taux de croissance (variable), de régénération (stock), de dépréciation (`-p R`),
  au taux propre de la brique pour sa boucle (C : 15 %, R : 8 %, A : 3 %) ; sur une flèche A → B : effet de A sur B ;
- `X/p` dans un frein, ou `(p - X)` : capacité du milieu (stock, = sa valeur intacte) ou niveau de saturation (variable, 30 ×) ;
- `X/(p Y)` : plafond de X en part de Y (part du stock extractible chaque année, 5 % pour C et R) ;
- `X/(X + p)` : seuil de demi-saturation ; `X^p` : élasticité ; `X/p` seul : délai ; `p` seul : apport constant ;
- sinon : la valeur qui donne au terme, au départ, une ampleur de 5 % par an de sa cible.

Si l'élève déplace un paramètre dans le terme, sa légende suit ; sa valeur aussi, tant qu'il n'a pas bougé son curseur.
Un paramètre qu'aucun terme n'utilise plus disparaît, sauf si on a bougé son curseur.
Le nom d'une brique non reliée à la flèche reste refusé (« C n'est pas relié à cette flèche »).

## Parcours (mode guidé)

En mode guidé, une carte propose une suite d'étapes, validées automatiquement sur les courbes simulées
(`js/objectifs.js`). L'élève voit l'étape et la silhouette de la courbe visée, sans indice.
Modèle visé (Hubbert de base) : dC/dt = r C (1 − C/(k A R)), dR/dt = −C/A + régénération, dA/dt = a A.

1. Faire croître la consommation (boucle sur C : `r C`)
2. Faire puiser la consommation dans une ressource (C → R : `-C`)
3. Limiter l'extraction à ce que permet le stock (R reliée à la boucle de C : `r C (1 - C/(k R))`)
4. Obtenir un pic puis un effondrement
5. Rendre la ressource renouvelable (C₀ = 0, R₀ = 100 : `g R` s'emballe, l'élève introduit `R_max`)
6. Stabiliser la consommation
7. Ajouter le progrès technique (efficacité A : capacité `k A R`, ressource utilisée `C/A`)

Deux étoiles restent à découvrir sans consigne (croître sans fin sur une ressource épuisable ; laisser une bonne part du stock en terre).
L'enseignant peut faire commencer à une étape : `?etape=5`.

## Mise à jour du site

index.html charge chaque fichier avec un numéro de version (empreinte du contenu), pour qu'un navigateur
ne garde jamais un ancien fichier en cache à côté des nouveaux. Après toute modification de `js/` ou `css/` :
`node outils/version.mjs` (un test échoue tant que ce n'est pas fait).
