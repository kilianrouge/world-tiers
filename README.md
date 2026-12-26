# World⅓

Construire librement un modèle ressource-consommation, le simuler et lire ses équations.
Pas de parcours imposé : les élèves explorent, l'enseignant donne des conseils.

Trois outils, dans la barre au-dessus du schéma :

- **flèche** (V) : sélectionner, déplacer une brique, déplacer la vue ;
- **crayon** (L) : tirer une flèche d'une brique A à une brique B : A devient disponible dans l'équation de B ;
  revenir sur la brique de départ trace une boucle : A devient disponible dans sa propre équation ;
- **+** (A) : ajouter une brique. En mode **guidé**, on choisit dans la bibliothèque (la brique suivante est proposée) ;
  en mode **libre**, on peut aussi créer sa brique (nom, symbole, type : stock ou variable).
  Dans les deux modes, on peut créer une **variable**. Deux types seulement : le **stock** s'accumule (dR/dt = …) ;
  la **variable** se calcule à chaque instant (P = C/(k R), la pression ; p = R_0/R, le prix), sauf si elle porte
  une boucle sur elle-même : elle évolue alors aussi (dC/dt = r C). La boucle fait la différence.

En bas à gauche, l'icône des curseurs (P) affiche ou masque tous les paramètres.

Il n'y a pas de brique « paramètre » : les paramètres naissent des équations (voir plus bas).

La page **enseignant** (`admin.html`, <https://kilianrouge.github.io/world-tiers/admin.html>) sert d'abord à voir
le travail des élèves. Chaque élève qui ouvre l'app sur le site a une **session**, visible 24 h : au centre, une carte
par session (en ligne ou non, étape, aperçu des courbes et des équations) ; un clic ouvre le modèle en grand, mis à jour
en direct, pour le projeter (bouton plein écran). Une croix retire une session de la liste (« les remettre » les rend).

Un seul lien, celui du site. Sans nom choisi, l'enseignant voit l'élève sous un nom tiré au hasard (« Héron 27 ») ;
l'élève, lui, voit « Partagé » sur le badge en haut, où il peut taper son nom ou refuser le partage de son modèle.

Le menu latéral (bouton en haut à gauche, s'ouvre et se ferme) :

- **Élèves** : **nom obligatoire** (chaque élève sans nom doit le taper avant de continuer) ;
- **Parcours** : cliquer sur une étape ouvre son modèle sur l'écran de l'enseignant, au **point de départ** ou à la
  **solution** (`js/etapes.js`) ; masquer ou remettre une étape ; **imposer** une étape à tous : chaque élève passe à cette
  étape avec son modèle de départ, son étape et son modèle sont gardés et un bouton l'y ramène quand il veut ; il peut aussi
  continuer le parcours. **Rendre la main** ramène à leur étape et à leur modèle les élèves restés sur l'étape imposée ;
- **mode** (guidé, libre ou au choix), **aides** (tableau ci-dessous), **Albert** (adresse du relais).

Ces réglages partent en direct vers toutes les sessions. Sans serveur, ils peuvent voyager dans le lien élève
(`?mode=guide&etape=3&aides=…&sans=pression`), et un modèle partagé par un élève garde les mêmes réglages.

Le serveur est un Cloudflare Worker avec un objet durable (`serveur/sessions.js`, WebSocket). Mise en ligne :
`cd serveur && npx wrangler deploy`. Pas de clé : le lien de la page enseignant suffit. Une session sans activité
depuis 24 h est effacée.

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
| `js/model.js` | grammaire (stocks, variables, flèches, équations, paramètres automatiques), simulation, signes, équations LaTeX |
| `js/library.js` | bibliothèque : briques et leur taux propre |
| `js/calibrage.js` | valeur, plage et légende d'un paramètre nouveau |
| `js/albert.js`, `serveur/albert.js` | Albert : client et relais (servi par le serveur de la classe) |
| `js/canvas.js` | schéma interactif : outils sélection et lien |
| `js/icones.js` | icônes de l'interface |
| `js/chart.js` | graphe temporel |
| `js/share.js` | partage par lien, export LaTeX |
| `js/main.js` | assemblage de l'interface |
| `js/objectifs.js` | étapes du parcours guidé, leurs critères et silhouettes |
| `js/aides.js` | aides réglables et lien élève |
| `admin.html`, `js/admin.js` | page enseignant |
| `js/session.js`, `serveur/sessions.js` | sessions des élèves : client et serveur (Cloudflare) |
| `js/etapes.js` | modèles de référence : départ et solution de chaque étape |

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
  de dépréciation (`-p R`, 3 %), au taux propre de la brique (C : 15 %, S : 8 %, A : 1 %) ;
- `-p C` dans dR/dt (un flux qui vide un stock) : prélèvement par unité de consommation, 1 ;
- `X/p` dans un frein `(1 - X/p)`, ou `(p - X)` : capacité du milieu (stock, = sa valeur intacte) ou niveau de saturation (variable, 30 ×) ;
- `X/(p Y)` dans un frein, ou formule d'une intermédiaire : part du stock extractible chaque année (5 % pour C et R) ;
- `X/(X + p)` : seuil de demi-saturation ; `X^p` : élasticité ; `X/p` seul : délai ; `p` seul : apport constant ;
- ailleurs, `X/p` ou `p/X` (`exp(-c/R)`, `-C/(e A)`) : une échelle, à la valeur de X ;
- à côté d'un stock dans la formule d'une autre brique (`e S`, `e S/m`, `K^alpha`) : la valeur du modèle visé ;
- sinon : la valeur qui donne au terme qui contient p, au départ, une ampleur de 5 % par an de la grandeur.

La plage contient toujours la valeur. Les formes reconnues sont dites sûres, les autres (`b C^2`, effet d'une brique
dans un terme composé, forme inconnue) non. Si l'enseignant a réglé un relais, chaque paramètre est ensuite soumis
à **Albert** (voir plus bas), les incertains d'abord.

Un clic sur la valeur d'un paramètre permet de la saisir (en % pour un taux) ; la plage s'élargit si besoin.
Si l'élève déplace un paramètre à une autre place, il est recalibré (une part de 10 % ne devient pas un taux de 10 %) ;
chaque place garde son réglage, qu'on retrouve en revenant à l'ancienne forme. Un paramètre qu'aucune équation
n'utilise plus quitte la barre, même réglé (sauf pendant la frappe d'une équation incomplète).

## Albert

Pour chaque paramètre nouveau, World⅓ demande à Albert (l'IA de l'État) une légende, une valeur et une plage.
L'estimation locale s'affiche aussitôt et lui sert de proposition (dite sûre ou non) ; pour une forme reconnue,
une valeur d'Albert à plus d'un facteur 10 de la valeur locale est écartée (sa légende et sa plage restent) ; celles du modèle visé ne changent jamais.
Trois questions au plus sont en cours à la fois.
L'API Albert n'accepte pas les appels directs d'une page web, et une clé écrite dans la page serait lisible
par les élèves : on passe par un relais, `serveur/albert.js`, servi par le serveur de la classe à `/albert`, qui garde
la clé, écrit lui-même la consigne et ne renvoie que `{ label, value, min, max, pct }`. L'app le connaît d'office ;
il est mis en ligne avec le serveur (`cd serveur && npx wrangler deploy`). La clé se donne une seule fois :
`npx wrangler secret put ALBERT_KEY`. Un autre relais peut être donné sur la page enseignant ou dans le lien (`?albert=…`).
Après trois échecs de suite (pas de clé, Albert absent), la page cesse de demander.
La réponse est vérifiée, appliquée tant que le paramètre n'a pas bougé de place ni été réglé, et gardée en mémoire :
la même question n'est posée qu'une fois par navigateur, et le relais garde 30 jours ses réponses pour toute la classe. Sans relais, ou si Albert ne répond pas, l'estimation locale reste.

## Parcours (mode guidé)

En mode guidé, une carte propose 18 étapes, un geste chacune, validées sur les courbes simulées et non sur le texte des
équations (`js/objectifs.js`) : plusieurs écritures conviennent (`tests/parcours.test.mjs` liste celles qui sont acceptées
et les contresens refusés). Quand le pas est difficile, la consigne pose la question qui y mène ; les indices, si
l'enseignant les active, se donnent un par un, du plus vague au plus précis.

Modèle visé :

```
dY/dt = r Y (1 - P)          P = Y/Q         I = i Y         C = Y - I
Q = min(A K^alpha (e S)^(1 - alpha), e S/m)  R = P e S
dS/dt = g (S_0 - S) - R      dK/dt = I - delta K             dA/dt = beta P A
```

r = 15 %, e = 5 %, i = 25 %, delta = 5 %, alpha = 0,6, beta = 3 %, m = 0,3 ; S₀ = 1000, Y₀ = 1, K₀ = 5, A₀ = 1.

| # | Étape | Ce que l'élève écrit |
|---|---|---|
| 1 | Faire croître la consommation | dC/dt = `b` |
| 2 | Croître d'un même pourcentage | dC/dt = `r C` |
| 3 | Puiser dans une ressource | dS/dt = `-C` |
| 4 | Mesurer ce que l'on peut produire | Q = `e S` |
| 5 | Mesurer la pression | P = `C/Q` |
| 6 | Freiner quand la pression monte | dC/dt = `r C (1 - P)` |
| 7 | Laisser la ressource se renouveler | dS/dt = `g S - C` |
| 8 | Donner un maximum à la ressource | dS/dt = `g (S_0 - S) - C` (ou la logistique) |
| 9 | Trouver trois avenirs possibles | rien : le curseur g |
| 10 | Faire plus avec moins | dA/dt = `a A`, R = `C/A`, R remplace C dans dS/dt |
| 11 | Produire plus avec la même ressource | Q = `A e S` |
| 12 | Mettre une part de côté | C devient Y toute seule ; I = `i Y`, C = `Y - I` |
| 13 | Accumuler du capital | dK/dt = `I - delta K` |
| 14 | Relier l'extraction à la pression | R = `P e S` |
| 15 | Remplacer la ressource par des machines | Q = `A K^alpha (e S)^(1 - alpha)` (formule donnée) |
| 16 | Innover sous la contrainte | dA/dt = `beta P A` |
| 17 | Exiger un minimum de ressource | Q = `min(…, e S/m)` |
| 18 | Choisir son avenir | rien : les curseurs g, beta, alpha, m |

- Étapes 9 et 18 : la carte retient chaque avenir retrouvé, là où l'élève relâche le curseur.
- Étape 10 à 17 : le récit suppose une ressource qui ne se renouvelle plus (g = 0) ; les critères acceptent tout g.
- a = 1 % et non 3 % : sous (1 − alpha) e = 2 %, la substitution seule repousse la chute sans l'éviter (étape 15) ;
  c'est l'innovation (beta = 3 %) qui fait durer la croissance (étape 16), jusqu'au minimum de ressource (étape 17).
- Les valeurs du modèle visé viennent de `js/library.js` : Albert en précise la légende et la plage, jamais la valeur.

L'enseignant choisit l'étape de départ sur la page enseignant (ou `?etape=5` dans le lien).

## Mise à jour du site

index.html et admin.html chargent chaque fichier avec un numéro de version (empreinte du contenu), pour qu'un navigateur
ne garde jamais un ancien fichier en cache à côté des nouveaux. Après toute modification de `js/` ou `css/` :
`node outils/version.mjs` (un test échoue tant que ce n'est pas fait).
