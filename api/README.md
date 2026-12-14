# diagPC — API de partage

Worker Cloudflare qui sert le site statique (`../web`) **et** expose trois routes :

| Route | Méthode | Rôle |
| --- | --- | --- |
| `/api/reports` | POST | Dépose un rapport public, renvoie `{ id, url, expiresInDays }` |
| `/r/:id` | GET | Sert le rapport partagé |
| `/api/stats` | GET | Compteurs publics `{ downloads, reports }` |

Tout le reste est renvoyé au site statique.

## Essayer en local

```bash
npm install
npx wrangler d1 execute diagpc --local --file=schema.sql
npx wrangler dev --port 8787
```

Le site est alors sur <http://127.0.0.1:8787>, avec R2 et D1 simulés sur votre disque.

Pour que l'application vise ce serveur au lieu de la production :

```bash
$env:DIAGPC_API = "http://127.0.0.1:8787"   # PowerShell
npm start
```

## Mise en production

Voir le guide complet : [`../DEPLOIEMENT.md`](../DEPLOIEMENT.md).

## Choix de conception

**Identifiants.** 16 caractères tirés de `crypto.getRandomValues`, dans un alphabet sans
caractères ambigus (`0/O`, `1/l`). Devinable seulement au prix de 56¹⁶ essais.

**Confidentialité.** Le Worker n'accepte que des documents portant les marqueurs du rapport
public de diagPC. Il ne peut donc pas servir d'hébergeur de fichiers arbitraires. Les
réponses portent `x-robots-tag: noindex` et `referrer-policy: no-referrer`.

**Expiration.** Chaque objet stocke sa date limite en métadonnée ; passé le délai, la lecture
renvoie 410 et supprime l'objet. Doubler d'une règle de cycle de vie R2 à 90 jours pour le
ménage côté stockage.

**Limitation de débit.** 20 dépôts par heure et par adresse IP, comptés dans D1. Une requête
sans adresse identifiable tombe dans un seau commun plutôt que d'être exemptée.

**Compteurs.** D1 plutôt que KV : l'offre gratuite de KV plafonne à 1 000 écritures par jour,
ce qui bloquerait dès 1 000 partages quotidiens. D1 en autorise 100 000.

**Téléchargements.** Le total est agrégé depuis l'API GitHub Releases et mis en cache
10 minutes côté Worker, afin de ne pas épuiser le quota de 60 requêtes/heure de GitHub.
