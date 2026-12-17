# diagPC

Application portable pour Windows 10 et 11 x64. Le diagnostic s’effectue localement.
Le mode simple résume les composants. Le mode expert ajoute les relevés détaillés, les
volumes et la lecture facultative de CPU Package via un fournisseur WMI LibreHardwareMonitor
déjà actif. Le terminal suit les collecteurs et permet d’interrompre l’analyse.

## Fonctionnalités

- **Diagnostic** du système, de la batterie, du BIOS, du CPU, des GPU, de la RAM,
  du stockage, des écrans et de Windows. Les données manquantes sont signalées.
- **Historique local** des 50 derniers scans de la session. Le lanceur efface le profil temporaire à la fermeture normale. SQLite conserve les rapports chiffrés via
  Electron safeStorage et les résumés en clair. Exportez les diagnostics à conserver avant de quitter.
- **Rapport** en tuiles avec fiches détaillées. L’estimation financière est désactivée
  en l’absence de données de marché en temps réel.
- **Logos de marque vectoriels** (`renderer/js/brand-logos.js`) : Intel, AMD, NVIDIA, MSI,
  ASUS, Gigabyte, Dell, HP, Lenovo, Acer, Razer, Microsoft, Apple, Samsung, Corsair,
  Kingston, Crucial, WD, Seagate, SK Hynix, Realtek, LG… + **monogramme automatique** pour
  toute marque non répertoriée : l'affichage fonctionne sur n'importe quelle machine.
- **Liens constructeurs** : fiche support Dell via service tag, fiche Intel ARK du CPU,
  pilotes GPU, sites RAM/SSD/écrans (codes EDID). Marque inconnue => recherche automatique.
- **Bouton copier** sur chaque référence de composant (tuile, fiche, tableau disques).
- **Panneau stockage pleine largeur** : barres de remplissage par volume, tableau des
  disques (type, capacité, SMART, température), et analyse à la demande de l'occupation —
  répartition colorée du disque, dossiers personnels et applications les plus lourds.
- **Rapport HTML local** complet à conserver en lieu sûr. La publication sur le fil
  public demande une confirmation et utilise une liste de champs autorisés.
- **Benchmarks facultatifs** de débit SHA-256, copie mémoire, rendu WebGL 2 et
  écriture de 128 Mio dans le dossier temporaire Windows.
- **Maintenance** du mode Jeu, du plan d’alimentation, des fichiers temporaires,
  du cache DNS et de la corbeille. La réparation du magasin de composants via
  DISM demande confirmation et utilise les sources locales.

## Lancer en développement

Sous Windows x64, installer Node.js 24 et le SDK .NET 10 sur le poste de développement.
Le moteur publié inclut son runtime pour le poste utilisateur.

```sh
npm ci
npm test
npm start
```

Pour l’aperçu avec données de démonstration, lancer `npm run preview:desktop` puis
ouvrir `dev/preview.html` dans un navigateur. Les opérations système nécessitent Electron.

## Créer l’exécutable portable Windows

Sur le poste de développement Windows, `npm run pack` compile le moteur autonome,
puis génère un fichier `DiagPC-Portable-<version>-x64.exe` dans `dist/`.
Le lanceur portable demande les droits administrateur dès l’ouverture. Un refus empêche le démarrage.
Le diagnostic approfondi ajoute les contrôles du TPM et du démarrage sécurisé.
Les deux modes examinent les signatures de sept fichiers Windows et certaines stratégies de sécurité.
Une alerte ne permet pas de désigner l’auteur d’une modification. Les réparations restent soumises à confirmation.
Les refroidisseurs USB identifiés sont affichés dans la fiche CPU.
La publication sur le fil public est proposée à la fin de chaque analyse.

## Architecture

| Fichier | Rôle |
| --- | --- |
| `main.js` | Processus principal Electron : fenêtre, IPC, export du rapport, historique |
| `preload.js` | Pont sécurisé (contextBridge) entre l'UI et le système |
| `src/collectors.js` | Collecte hardware : `systeminformation` + PowerShell/WMI |
| `src/optimizations.js` | Maintenance contrôlée (GameBar, powercfg, DISM…) |
| `src/report.js` | Générateur du rapport HTML autonome (mode local ou public) |
| `src/sanitize.js` | Expurge le rapport avant publication en ligne |
| `api/` | Worker Cloudflare : partage de rapports, compteurs (voir `api/README.md`) |
| `web/` | Site vitrine (voir `web/README2.md`) |
| `renderer/js/vendors.js` | Marques, couleurs officielles + liens constructeurs (partagé UI/rapport) |
| `renderer/js/brand-logos.js` | Logos SVG des marques + monogramme de secours |
| `renderer/js/machine-art.js` | Illustration vectorielle de la machine selon son type |
| `engine/Program.cs` | Moteur .NET, WMI, mesures CPU, RAM, disque et lancement de DISM |
| `src/diagnostic.js` | Normalisation, recommandations et correspondance des disques |
| `src/history.js` | Historique SQLite et import des résumés JSON |
| `renderer/` | Interface, terminal de diagnostic et benchmark WebGL 2 |
| `dev/make-preview.js` | Génère l'aperçu navigateur avec API Electron simulée |

## Services associés

La procédure de déploiement des services figure dans [DEPLOIEMENT.md](DEPLOIEMENT.md).
