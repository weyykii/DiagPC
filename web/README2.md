# Site vitrine diagPC

Landing page statique (HTML/CSS/JS, aucune dépendance, aucun framework) qui présente
l'application et permet de la télécharger.

## Aperçu en local

Depuis la racine du projet :

```bash
npx http-server -p 8123 .
```

Puis ouvrir <http://localhost:8123/web/>. Le bouton de téléchargement pointe alors sur
l'installateur réel présent dans `dist/`.

## Contenu

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure de la page (hero, fonctionnalités, rapport, estimation, confidentialité, FAQ, téléchargement) |
| `css/site.css` | Charte identique à l'application : clair, minimaliste, esprit macOS |
| `js/site.js` | Animations au scroll, scrollytelling, compteurs, FAQ, modales, téléchargement |
| `assets/fonts/` | Inter + JetBrains Mono en woff2 (auto-hébergées, aucun appel externe) |

## Animations

Toutes pilotées en JavaScript natif, sans bibliothèque :

- **apparition au scroll** — `IntersectionObserver`, fondu + translation + flou qui se lève ;
- **titre du hero** — mots révélés en cascade depuis le bas ;
- **halo réactif** — le dégradé du hero suit la souris avec une inertie douce ;
- **maquette** — léger basculement 3D selon la position de défilement ;
- **cartes** — reflet radial qui suit le curseur, plus une bascule 3D selon sa position ;
- **parallaxe de profondeur** — tout élément portant `data-px` (vitesse) et `data-pz`
  (position dans la scène) dérive au défilement et suit la souris avec inertie. Les plans
  lointains bougent moins que les proches : c'est ce décalage qui crée le relief. Utilisé
  pour le champ de composants flottants du hero, les colonnes de la grille de
  fonctionnalités (la colonne centrale dérive davantage), la carte d'estimation et les
  orbes lumineux de la section de téléchargement. Les vitesses de colonnes sont
  recalculées au redimensionnement et neutralisées sur une seule colonne, où le décalage
  n'apporterait aucune profondeur ;
- **bandeau des marques** — défilement continu, en pause au survol ;
- **défilement horizontal** (section « Couverture ») — la molette fait glisser les onze
  cartes latéralement ; la section est haute de `340vh` et son contenu reste collé, la
  progression verticale étant convertie en `translate3d` horizontal. Une jauge indique
  l'avancement, et la molette horizontale (trackpad, souris inclinable) est aussi captée ;
- **vue 3D éclatée** (section « Sous le capot ») — cinq couches en `transform-style:
  preserve-3d` se séparent en profondeur au scroll, puis la scène pivote sans jamais se
  mettre de face (sinon la profondeur cesse d'être lisible). Décalage en cascade pour que
  chaque étiquette reste visible, parallaxe légère à la souris, légende synchronisée ;
- **mise en avant au clic** — cliquer une pastille de la légende glisse la pile vers la
  gauche et amène la couche choisie à droite, **redressée face à l'écran**. Le redressement
  applique la rotation inverse exacte de la scène (`rotateZ(-b) rotateX(-a)`, l'inverse de
  `Rx(a)·Rz(b)`), ce qui rend la carte parfaitement lisible. Le décalage vertical est posé
  avant les rotations pour agir en coordonnées écran. Le défilement suivant, ou un second
  clic, rend la main à l'animation pilotée par le scroll ;
- **inclinaison 3D** au survol des cartes catégories, de la carte d'estimation et du visuel
  du rapport ;
- **scrollytelling** — les trois étapes du rapport pilotent le visuel collant ;
- **compteurs** — les montants de l'estimation s'incrémentent à l'entrée dans l'écran ;
- **barre de progression** de lecture en haut de page.

`prefers-reduced-motion` désactive l'ensemble : le contenu s'affiche immédiatement.

### Couches de fond du hero

Quatre plans superposés (`.sky-layer`) dérivent à des vitesses très écartées — 16, 38, 64
puis 96 — ce qui donne, sur 500 px de défilement, des déplacements de 9, 22, 37 et 56 px.
Le titre lui-même dérive légèrement (vitesse 14) pour la sensation d'apesanteur. C'est la
technique des décors multi-plans : le lointain bouge peu, le proche beaucoup.

### Performance : deux pièges rencontrés

**Ne pas flouter ce qui bouge.** Une première version utilisait `filter: blur(46px)` sur les
couches. Un flou doit être recalculé à chaque image dès que l'élément se déplace : le rendu
tombait à **4 images par seconde**. Les mêmes formes sont obtenues par `radial-gradient` avec
des arrêts progressifs, pour un coût de rendu négligeable.

**Ne pas mesurer et écrire dans la même boucle.** Lire `getBoundingClientRect()` puis écrire
un `transform`, élément par élément, force un recalcul de mise en page à chaque itération
(*layout thrashing*) — une image mettait jusqu'à **7,6 secondes**. Les positions de repos
sont donc mesurées une seule fois (`measureParallax`, rejouée au redimensionnement), et la
boucle ne fait plus qu'écrire des transformations. Résultat : **60 images par seconde
constantes pendant le défilement**, aucune image lente sur 115 mesurées.

### Boucle de rendu

Les effets liés à la position ne s'appuient **pas** sur l'événement `scroll` : certains
contextes (webviews, défilements programmatiques, navigation par ancre) ne l'émettent pas,
ce qui figerait les animations. Une boucle `requestAnimationFrame` continue lit `scrollY`
et ne recalcule que lorsque la valeur change réellement — coût négligeable, comportement
identique partout. Les apparitions restent gérées par `IntersectionObserver`, doublé d'un
balayage de sécurité pour les défilements très rapides.

## Mise en production

1. **Binaire** : placer l'installateur dans `web/downloads/diagPC-Setup-1.0.0.exe`, puis
   ajuster `DOWNLOAD_URL` en haut de `js/site.js` :

   ```js
   const DOWNLOAD_URL = '/downloads/diagPC-Setup-1.0.0.exe';
   ```

   Le bouton vérifie la présence du fichier (requête `HEAD`) avant de lancer le
   téléchargement ; s'il est absent, une modale « bientôt disponible » s'affiche à la place.

2. **Hébergement** : n'importe quel hébergeur statique convient (Netlify, Vercel, Cloudflare
   Pages, GitHub Pages, ou un simple Nginx). Aucun backend n'est requis.

3. **À brancher plus tard** — les éléments signalés comme simulation dans l'interface :
   - « État du service » : remplacer les valeurs figées par un vrai endpoint de statut ;
   - partage de rapports : `POST /api/reports` puis pages publiques `/r/<id>` ;
   - la signature de code de l'installateur supprimera l'avertissement SmartScreen
     mentionné dans la modale de téléchargement.
