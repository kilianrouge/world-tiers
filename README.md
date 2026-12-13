# World⅓

Construire librement un modèle ressource-consommation, le simuler et lire ses équations.
Pas de parcours imposé : les élèves explorent, l'enseignant donne des conseils.

Trois outils, dans la barre au-dessus du schéma :

- **flèche** (V) : sélectionner, déplacer une brique, déplacer la vue ;
- **crayon** (L) : tirer une flèche d'une brique A à une brique B : A devient disponible dans l'équation de B ;
  revenir sur la brique de départ trace une boucle : A devient disponible dans sa propre équation ;
- **+** (A) : ajouter une brique. En mode **guidé**, on choisit dans la bibliothèque (la brique suivante est proposée) ;
  en mode **libre**, on peut aussi créer sa brique (nom, symbole, type : stock, variable ou variable intermédiaire).
  Dans les deux modes, on peut créer une **variable intermédiaire** (P = C/(k R), « la pression sur la ressource ») :
  une formule recalculée à chaque instant, qui aide à lire le modèle sans rien ajouter à sa dynamique.

En bas à gauche, l'icône des curseurs (P) affiche ou masque tous les paramètres.

Il n'y a pas de brique « paramètre » : les paramètres naissent des équations (voir plus bas).

L'enseignant règle la séance sur la page **enseignant** (`admin.html`, <https://kilianrouge.github.io/world-tiers/admin.html>) :
mode (guidé, libre ou au choix), étape de départ, aides actives. La page fabrique le lien à donner aux élèves ;
sans serveur, le réglage voyage dans ce lien (`?mode=guide&etape=3&aides=silhouette,couleurs,…`),
et un modèle partagé par un élève garde les mêmes réglages.

| Aide | Par défaut | Effet |
|---|---|---|
| Courbe visée | oui | silhouette de la courbe à obtenir, dans la carte de l'étape |
| Indices | non | bouton « Indice » : le geste à essayer pour l'étape |
| Signes des flèches | oui | + / − lus dans les équations, pointillé si la flèche ne sert pas encore |
| Couleurs | oui | grandeurs et paramètres en deux couleurs dans l'équation |
| Symboles disponibles | oui | grandeurs et paramètres utilisables, à cliquer sous l'équation |
| Autocomplétion | oui | noms proposés pendant la frappe |
| Flèche à tracer | oui | un nom non disponible : le message dit quelle flèche ou boucle tracer (sinon seulement « n'est pas relié ») |
| Rôle des paramètres | oui | légende lue dans l'équation (« Taux de croissance »…) |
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
| `js/model.js` | grammaire (stocks, variables, intermédiaires, flèches, équations, paramètres automatiques), simulation, signes, équations LaTeX |
| `js/library.js` | bibliothèque : briques et leur taux propre |
| `js/calibrage.js` | valeur, plage et légende d'un paramètre nouveau |
| `js/canvas.js` | schéma interactif : outils sélection et lien |
| `js/icones.js` | icônes de l'interface |
| `js/chart.js` | graphe temporel |
| `js/share.js` | partage par lien, export LaTeX |
| `js/main.js` | assemblage de l'interface |
| `js/objectifs.js` | étapes du parcours guidé, leurs critères et silhouettes |
| `js/aides.js` | aides réglables et lien élève |
| `admin.html`, `js/admin.js` | page enseignant |

## Publier sur GitHub Pages

Pousser ce dossier dans le dépôt `world-tiers`, puis activer Pages (branche `main`, dossier racine) :
l'app sera servie à `https://kilianrouge.github.io/world-tiers/`.

KaTeX et la police Fira Sans sont chargés depuis jsDelivr.

## Équation d'une brique

Les flèches ne portent rien : elles disent qui est disponible où. L'équation s'écrit au niveau de la brique,
dans son panneau : « dC/dt = r C (1 - C/(k R)) » pour un stock ou une variable, « P = C/(k R) » pour une
variable intermédiaire. Elle s'affiche mise en forme (grandeurs en pétrole, paramètres en ocre) ; un clic
la remet en texte, Entrée ou un clic ailleurs la remet en forme.

On peut taper en texte simple ou en LaTeX (`r C \left(1 - \dfrac{C}{k R}\right) + \frac{C}{R}\frac{dR}{dt}`,
`\cdot`, `R_{max}`, `\eta`, `\sqrt{…}`, `0{,}05`). Opérateurs : + - * / ^ ** . ( ) [ ],
multiplication implicite (espace), fonctions exp, ln, log10, sqrt, abs, sin, cos, tan, arcsin, arccos, arctan, sinh, cosh, tanh, floor, ceil, min(a, b, …), max(a, b, …), constante pi.
L'autocomplétion et les pastilles proposent les grandeurs disponibles (les briques d'où part une flèche vers
celle-ci, elle-même si elle a sa boucle, leurs valeurs initiales X_0 et leurs dérivées dX/dt) et les paramètres.
Le nom d'une brique non reliée est refusé, avec le geste à faire (« tracez une flèche de ressource vers consommation »).

Les signes des flèches et des boucles sont lus dans les équations : celui de l'effet de la source sur
l'équation de la cible au départ (pour `C/R dR/dt`, celui du coefficient de dR/dt). Une flèche dont la cible
n'utilise pas encore la source est en pointillé ; une brique dont l'équation est incorrecte est en rouge.
Les modèles et liens enregistrés avant (un terme par flèche) sont repris : les termes forment les équations.

## Paramètres automatiques

Aucune équation n'est écrite d'avance : l'élève tape `r C`, `-C`…
Tout nom nouveau tapé dans une équation (une lettre ou un mot grec, avec un indice éventuel : `k`, `R_max`, `Rmax`, `gamma`, `η`)
devient un paramètre, ajouté à la barre des curseurs avec une valeur, une plage et une légende déduites de sa
**place dans l'équation**, jamais de sa lettre (`js/calibrage.js`) :
- facteur de la grandeur elle-même, `p C` dans dC/dt : taux de croissance (variable), de régénération (stock),
  de dépréciation (`-p R`), au taux propre de la brique (C : 15 %, R : 8 %, A : 3 %) ;
  facteur d'une autre grandeur, `p R` dans dC/dt : effet de R sur C (dans une intermédiaire : coefficient) ;
- `X/p` dans un frein, ou `(p - X)` : capacité du milieu (stock, = sa valeur intacte) ou niveau de saturation (variable, 30 ×) ;
- `X/(p Y)` : plafond de X en part de Y (part du stock extractible chaque année, 5 % pour C et R) ;
- `X/(X + p)` : seuil de demi-saturation ; `X^p` : élasticité ; `X/p` seul : délai ; `p` seul : apport constant ;
- sinon : la valeur qui donne au terme, au départ, une ampleur de 5 % par an de la grandeur.

Si l'élève déplace un paramètre dans l'équation, sa légende suit ; sa valeur aussi, tant qu'il n'a pas bougé son curseur.
Un paramètre qu'aucune équation n'utilise plus disparaît, sauf si on a bougé son curseur.

## Parcours (mode guidé)

En mode guidé, une carte propose une suite d'étapes, validées automatiquement sur les courbes simulées
(`js/objectifs.js`). Chaque étape décrit un comportement à obtenir, jamais l'équation à écrire ;
selon les aides, l'élève voit aussi la silhouette de la courbe visée et un indice (le geste à essayer).
Modèle visé (Hubbert de base) : dC/dt = r C (1 − C/(k A R)), dR/dt = −C/A + régénération, dA/dt = a A.

1. Faire croître la consommation (boucle sur C, dC/dt = `r C`)
2. Puiser dans une ressource (C → R, dR/dt = `-C`)
3. Faire culminer la consommation : pic puis déclin sous la moitié du maximum (R → C, dC/dt = `r C (1 - C/(k R))`)
4. Rendre la ressource renouvelable (boucle sur R ; C₀ = 0, R₀ = 100 : `g R - C` s'emballe, l'élève introduit `R_max`)
5. Stabiliser la consommation (C₀ = 1, R₀ = R_max)
6. Ajouter le progrès technique (efficacité A et sa boucle : capacité `k A R`, ressource utilisée `C/A`)
7. Nommer la pression sur la ressource (variable intermédiaire P = `C/(k A R)`, utilisée par C : `r C (1 - P)`)

L'enseignant choisit l'étape de départ sur la page enseignant (ou `?etape=5` dans le lien).

## Mise à jour du site

index.html et admin.html chargent chaque fichier avec un numéro de version (empreinte du contenu), pour qu'un navigateur
ne garde jamais un ancien fichier en cache à côté des nouveaux. Après toute modification de `js/` ou `css/` :
`node outils/version.mjs` (un test échoue tant que ce n'est pas fait).
