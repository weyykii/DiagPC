# diagPC

Application de diagnostic PC pour gamers et professionnels : analyse complète du matériel,
de Windows et de la sécurité, **estimation de la valeur du PC**, rapport HTML exportable,
optimisations en un clic. Interface claire et minimaliste (esprit macOS), rapport présenté
en **grille de tuiles** avec badges de marque et fiche détaillée au clic.

## Fonctionnalités

- **Diagnostic complet** en ~25 s : système/batterie (santé, capacité), BIOS (UEFI, TPM via
  `tpmtool`, Secure Boot), Windows (édition, build, antivirus, pare-feu, VBS/HVCI, mises à jour,
  programmes au démarrage, logiciels récents, événements/BSOD/WHEA), CPU (charge par cœur,
  température ACPI), GPU (pilotes, VRAM), RAM (slots, top processus), stockage (SMART,
  partitions, volumes), écrans (EDID), réseau (physique/virtuel, DNS), audio.
- **Rapport en tuiles** : une tuile par composant (type galerie produits) avec son logo de
  marque, 3-4 relevés clés et son prix estimé — tout visible sans défiler. Un clic ouvre la
  fiche détaillée complète en modale.
- **Carte CONFIG** : identité du diagnostic (type, nombre, version, ancienneté, durée, ID)
  et actions rapides — historique, copie du lien, QR code, export, site du constructeur.
- **Visuel de la machine** : illustration vectorielle générée selon le type détecté
  (portable, portable gamer, tour gamer avec RGB, tour bureautique, mini-PC) — voir
  `renderer/js/machine-art.js`. Le champ `photoUrl` est prévu pour brancher la vraie photo
  produit quand le backend existera.
- **Logos de marque vectoriels** (`renderer/js/brand-logos.js`) : Intel, AMD, NVIDIA, MSI,
  ASUS, Gigabyte, Dell, HP, Lenovo, Acer, Razer, Microsoft, Apple, Samsung, Corsair,
  Kingston, Crucial, WD, Seagate, SK Hynix, Realtek, LG… + **monogramme automatique** pour
  toute marque non répertoriée : l'affichage fonctionne sur n'importe quelle machine.
- **Liens constructeurs** : fiche support Dell via service tag, fiche Intel ARK du CPU,
  pilotes GPU, sites RAM/SSD/écrans (codes EDID). Marque inconnue => recherche automatique.
- **Bouton copier** sur chaque référence de composant (tuile, fiche, tableau disques).
- **QR code** du rapport (généré localement via `qrcode`), lien de partage copiable.
- **Verdict BIOS** : ancienneté du firmware, recommandation de mise à jour, alertes de
  sécurité (Secure Boot inactif, TPM absent, mode Legacy) et lien direct vers la page
  pilotes du constructeur.
- **Panneau stockage pleine largeur** : barres de remplissage par volume, tableau des
  disques (type, capacité, SMART, température), et analyse à la demande de l'occupation —
  répartition colorée du disque, dossiers personnels et applications les plus lourds.
- **Estimation de valeur** (`renderer/js/pricing.js`) : PC de marque → prix machine constructeur ;
  PC assemblé → prix composant par composant. Valeur à neuf + valeur actuelle (dépréciation
  ~16 %/an, plancher 25 %). Indicatif uniquement.
- **Mini-jeux pendant le scan** : Dino runner et Snake, proposés (jamais lancés d'office) —
  bouton Jouer, réduction en vignette flottante, ou mise de côté : la progression du
  diagnostic reprend alors toute la largeur avec une transition fluide.
- **Rapport HTML autonome** exportable (badges de marque + liens + estimation inclus).
- **Partage en ligne** : sur action explicite, une version **expurgée** du rapport est publiée
  et accessible par lien ou QR code pendant 90 jours. `src/sanitize.js` retire numéros de série,
  identifiants uniques, adresses réseau, nom d'utilisateur, logiciels installés et journaux
  d'événements. Le rapport complet ne quitte jamais la machine.
- **Optimisations** : libérer la RAM, Mode Jeu, plans d'alimentation, fichiers temporaires,
  cache DNS, corbeille (confirmation).
- **Pages produit** : état du service (simulation type status page), FAQ, documentation,
  conditions générales/mentions légales, bloc téléchargement (simulation) — accessibles
  depuis le pied de page.
- **Design** : thème clair unique (blanc, esprit macOS), Inter + JetBrains Mono embarquées,
  icônes SVG au trait, terminal macOS animé sur l'accueil, animations de révélation sobres
  (fondu + flou au scroll, désactivées si `prefers-reduced-motion`).

## Lancer en développement

```
npm install
npm start
```

Aperçu navigateur sans Electron (API simulée + vraies données de scan) :

```
node dev/make-preview.js [chemin-vers-scan.json]   # régénère dev/preview.html
npx http-server -p 8123 .
# puis http://localhost:8123/dev/preview.html
```

## Créer l'installateur Windows

```
npm run pack        # → dist/diagPC Setup 1.0.0.exe
```

Note : si l'extraction de `winCodeSign` échoue (liens symboliques macOS), pré-extraire
l'archive dans `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`
en ignorant les erreurs de symlink (voir historique du projet).

## Architecture

| Fichier | Rôle |
| --- | --- |
| `main.js` | Processus principal Electron : fenêtre, IPC, export du rapport, historique |
| `preload.js` | Pont sécurisé (contextBridge) entre l'UI et le système |
| `src/collectors.js` | Collecte hardware : `systeminformation` + PowerShell/WMI |
| `src/optimizations.js` | Actions d'optimisation (EmptyWorkingSet, GameBar, powercfg…) |
| `src/report.js` | Générateur du rapport HTML autonome (mode local ou public) |
| `src/sanitize.js` | Expurge le rapport avant publication en ligne |
| `api/` | Worker Cloudflare : partage de rapports, compteurs (voir `api/README.md`) |
| `web/` | Site vitrine (voir `web/README.md`) |
| `renderer/js/vendors.js` | Marques, couleurs officielles + liens constructeurs (partagé UI/rapport) |
| `renderer/js/brand-logos.js` | Logos SVG des marques + monogramme de secours |
| `renderer/js/machine-art.js` | Illustration vectorielle de la machine selon son type |
| `renderer/js/pricing.js` | Moteur d'estimation de valeur (partagé UI/rapport) |
| `renderer/` | Interface : pages, thèmes, mini-jeux, animations |
| `dev/make-preview.js` | Génère l'aperçu navigateur avec API Electron simulée |

Notes techniques :

- Lectures système tolérantes aux pannes : valeur inaccessible => `N/A`, jamais de crash.
- SMART détaillé/températures : lancer en administrateur pour en obtenir davantage.
- TPM lu via `tpmtool` (fonctionne sans admin, contrairement à `Get-Tpm`).
- L'analyse d'occupation disque parcourt l'arborescence : compter 1 à 2 minutes. Elle n'est
  donc jamais lancée automatiquement, uniquement via son bouton.
- Les logos de marque et l'illustration machine sont **dessinés en SVG dans le code** : pas
  de fichier image sous licence, aucun accès réseau, rendu net à toute résolution.
- Le lien de partage et son QR code utilisent le schéma `https://diagpc.app/r/<id>` prévu
  pour le futur backend ; l'interface les signale explicitement comme simulation tant que
  le service n'est pas en ligne. Après export, le QR pointe sur le fichier HTML local.

## Mise en ligne

Tout est prêt et testé en local. La procédure complète, pas à pas, est dans
**[DEPLOIEMENT.md](DEPLOIEMENT.md)** — comptez une trentaine de minutes et ~10 €/an
(le nom de domaine ; l'hébergement, le stockage et le trafic tiennent dans les offres
gratuites de Cloudflare et GitHub).

Reste à prévoir plus tard : la **signature de code** (~120 à 400 €/an) pour supprimer
l'avertissement SmartScreen au premier lancement, et les mises à jour automatiques via
`electron-updater`.
