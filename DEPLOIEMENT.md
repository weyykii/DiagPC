# Mettre diagPC en ligne — guide pas à pas

Ce document liste **tout** ce que vous avez à faire, dans l'ordre. Aucune étape ne demande
de connaissances en programmation : il s'agit de créer deux comptes gratuits, d'acheter un
nom de domaine et de lancer quelques commandes que vous n'avez qu'à copier-coller.

**Coût total : le prix du domaine, environ 10 € par an.** Tout le reste tient dans les
offres gratuites.

---

## Ce que vous allez obtenir

| Adresse | Contenu |
| --- | --- |
| `diagpc.fr` | Le site de présentation |
| `diagpc.fr/r/K7mR2xQp9Lw4Nb3T` | Un rapport partagé (lien du QR code) |
| `diagpc.fr/api/stats` | Les compteurs affichés sur le site |
| GitHub Releases | L'installateur téléchargé par vos visiteurs |

---

## Étape 1 — Créer les comptes (10 minutes)

1. **Cloudflare** — <https://dash.cloudflare.com/sign-up>. Gratuit, aucune carte bancaire
   demandée pour les offres utilisées ici.
2. **GitHub** — <https://github.com/signup>. Gratuit. Il hébergera l'installateur : c'est
   ce qui vous évite de payer la bande passante des téléchargements.

## Étape 2 — Acheter le nom de domaine (5 minutes)

Chez OVH, Gandi, ou directement chez **Cloudflare Registrar** (le plus simple : le domaine
est déjà au bon endroit, et il est vendu au prix coûtant, sans marge).

Comptez 8 à 12 € par an pour un `.fr` ou un `.com`.

> **Pour tester sans domaine :** sautez cette étape. Cloudflare vous fournira une adresse
> gratuite du type `diagpc.workers.dev`. Vous brancherez un vrai domaine plus tard, sans
> casser les liens déjà partagés.

## Étape 3 — Publier l'installateur sur GitHub (10 minutes)

1. Créez un dépôt sur GitHub, par exemple `diagpc`.
2. Dans l'onglet **Releases**, cliquez sur *Create a new release*.
3. Tag : `v1.0.0`. Titre : `diagPC 1.0.0`.
4. Glissez le fichier `dist/diagPC Setup 1.0.0.exe` dans la zone des pièces jointes.
5. Publiez.

Ouvrez ensuite `web/js/site.js` et remplacez **deux** constantes en haut du fichier :

```js
const DOWNLOAD_URL = 'https://github.com/VOTRE-COMPTE/diagpc/releases/download/v1.0.0/diagPC.Setup.1.0.0.exe';
const GITHUB_REPO  = 'VOTRE-COMPTE/diagpc';   // active le compteur de téléchargements
```

Le compteur de téléchargements est alors lu **directement depuis l'API GitHub**, côté
navigateur : il fonctionne même sans le Worker (donc dès un simple hébergement statique).

Indiquez aussi le dépôt dans `api/src/worker.js` si vous déployez le Worker (il agrège et
met en cache le même chiffre, en évitant la limite de 60 requêtes/heure de GitHub) :

```js
const GITHUB_REPO = 'VOTRE-COMPTE/diagpc';
```

## Étape 4 — Créer le stockage et la base (5 minutes)

Ouvrez un terminal dans le dossier `api/` du projet et lancez ces commandes une par une.

```bash
cd api
npm install
npx wrangler login
```

La dernière ouvre votre navigateur pour autoriser l'accès à votre compte Cloudflare.

Créez le stockage des rapports :

```bash
npx wrangler r2 bucket create diagpc-reports
```

Créez la base des compteurs :

```bash
npx wrangler d1 create diagpc
```

Cette commande affiche un identifiant du type `database_id = "a1b2c3d4-..."`.
**Copiez-le dans `api/wrangler.toml`**, à la place de la valeur qui s'y trouve.

Créez enfin les tables :

```bash
npx wrangler d1 execute diagpc --remote --file=schema.sql
```

## Étape 5 — Mettre en ligne (2 minutes)

```bash
npx wrangler deploy
```

C'est tout. Le site et l'API sont en ligne, à l'adresse affichée par la commande
(`https://diagpc.VOTRE-COMPTE.workers.dev`).

Testez : ouvrez cette adresse, puis `…/api/stats` — vous devez voir les compteurs.

## Étape 6 — Brancher votre domaine (5 minutes)

1. Dans le tableau de bord Cloudflare, ajoutez votre domaine (menu *Websites → Add a site*).
   Si vous l'avez acheté ailleurs, Cloudflare vous indiquera les deux serveurs DNS à
   renseigner chez votre vendeur. Comptez quelques heures de propagation.
2. Décommentez les trois dernières lignes de `api/wrangler.toml` en remplaçant le domaine :

   ```toml
   [[routes]]
   pattern = "diagpc.fr/*"
   zone_name = "diagpc.fr"
   ```

3. Relancez `npx wrangler deploy`.

Le HTTPS est automatique, il n'y a rien à installer.

## Étape 7 — Pointer l'application vers votre domaine

Dans `main.js`, ligne du haut de la section partage :

```js
const API_BASE = process.env.DIAGPC_API || 'https://diagpc.fr';
```

Remplacez `https://diagpc.fr` par votre adresse réelle, puis régénérez l'installateur :

```bash
npm run pack
```

Publiez ce nouvel installateur sur GitHub (nouvelle release `v1.0.1`) et mettez à jour
`DOWNLOAD_URL` dans `web/js/site.js`.

## Étape 8 — Activer la suppression automatique (2 minutes, recommandé)

Dans Cloudflare : **R2 → diagpc-reports → Settings → Object lifecycle rules → Add rule**.
Créez une règle qui supprime les objets après **90 jours**.

Le code marque déjà chaque rapport comme expiré au bout de 90 jours et refuse de le servir ;
cette règle fait le ménage côté stockage pour que vous ne saturiez jamais les 10 Go gratuits.

---

## Vérifier que tout fonctionne

1. Ouvrez votre site : les animations et la 3D doivent défiler normalement.
2. Cliquez sur **Télécharger** : le fichier doit venir de GitHub.
3. Lancez diagPC, faites un diagnostic, puis **Partager le rapport via QR code**.
4. L'écran de consentement s'affiche, vous publiez, un lien apparaît.
5. Scannez le QR code avec votre téléphone : le rapport doit s'ouvrir, **sans** numéro de
   série ni adresse réseau.
6. Rechargez votre site : le compteur « rapports partagés » a augmenté.

---

## Les limites gratuites, en clair

| Ressource | Offert | Ce que ça représente |
| --- | --- | --- |
| Requêtes Workers | 100 000 / jour | ~100 000 visites quotidiennes |
| Stockage R2 | 10 Go | ~280 000 rapports (25 Ko pièce) |
| Sortie de données R2 | illimitée | aucune facture même en cas de succès |
| Écritures D1 | 100 000 / jour | 100 000 partages quotidiens |
| GitHub Releases | illimité | aucune limite de téléchargements |

Vous serez rentable bien avant d'atteindre ces plafonds.

---

## Publier une mise à jour plus tard

```bash
npm run pack                       # nouvel installateur
cd api && npx wrangler deploy      # nouveau site + API
```

Puis créez une release GitHub avec le nouvel exécutable et mettez à jour `DOWNLOAD_URL`.

> **Mise à jour du site sur Netlify** : `wrangler deploy` ne met à jour que la copie servie
> par le Worker (`*.workers.dev`). Si vous hébergez aussi le site sur Netlify, redéployez le
> dossier `web/` de votre côté (push Git ou glisser-déposer).

---

## Migration base de données (publication automatique + fil des diagnostics)

La refonte « publication automatique » ajoute à la base D1 la table `reports_meta` (aperçu
public des rapports) et le compteur `downloads`. Le schéma est **idempotent**
(`CREATE TABLE IF NOT EXISTS`, `INSERT OR IGNORE`) : rejouez-le sans risque sur la base
distante avant de redéployer le Worker.

```bash
cd api
npx wrangler d1 execute diagpc --remote --file=schema.sql   # crée reports_meta + compteur downloads
npx wrangler deploy                                         # nouvelles routes /api/recent et /dl
```

Nouvelles routes du Worker : `GET /api/recent` (fil public) et `GET /dl` (compte un
téléchargement puis redirige vers l'installateur). Le site appelle le Worker en **URL absolue**
(`API_BASE` dans `web/js/site.js`), donc les compteurs et le fil fonctionnent depuis Netlify
comme depuis le domaine du Worker.

---

## Liens de rapport sous le domaine de marque (diagpc.netlify.app)

Les rapports sont stockés dans Cloudflare R2 et servis par le Worker (`/r/<id>`). Pour que le
lien du QR code et du bouton « Copier » s'affiche en `diagpc.netlify.app/r/<id>` plutôt qu'en
`*.workers.dev` :

1. Le Worker renvoie déjà des liens `https://diagpc.netlify.app/r/<id>` (constante `SITE_BASE`
   dans `api/src/worker.js` — à changer si vous branchez un vrai domaine).
2. Netlify **proxifie** `/r/*` vers le Worker : le fichier `web/_redirects` s'en charge. Il doit
   se trouver à la racine du dossier publié par Netlify (ici `web/`). Vérifiez, après déploiement,
   qu'ouvrir `https://diagpc.netlify.app/r/<un-id-valide>` affiche bien le rapport.

Aucune reconstruction de l'application n'est nécessaire pour ce changement : l'app utilise
simplement le lien que le Worker lui renvoie. Il suffit de redéployer le Worker **et** le site
Netlify (pour embarquer `web/_redirects`).

---

## Ce qui reste à faire un jour

**La signature de code.** Sans certificat, Windows SmartScreen affiche un avertissement au
premier lancement — beaucoup d'utilisateurs abandonnent à ce moment-là. Comptez environ
120 €/an avec Azure Trusted Signing (le moins cher, mais il faut une entité juridique) ou
250 à 400 €/an pour un certificat classique. À budgéter dès que le volume de téléchargements
le justifie.

**Une page de politique de confidentialité dédiée.** Les conditions générales de l'app et du
site couvrent déjà le partage de rapports, mais une page distincte est plus lisible si vous
visez une clientèle professionnelle.
