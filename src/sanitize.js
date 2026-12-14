/*
 * diagPC — préparation d'un rapport public.
 *
 * Le rapport consulté en local contient tout ce que diagPC sait de la machine,
 * y compris des identifiants uniques. Un rapport publié sur Internet ne doit
 * jamais les exposer : ce module produit une copie expurgée, qui conserve la
 * configuration matérielle (utile à partager) et supprime tout ce qui permet
 * d'identifier la machine, son propriétaire ou son usage.
 *
 * Règle de conception : on retire par défaut. Toute donnée nouvelle ajoutée aux
 * collecteurs doit être explicitement autorisée ici pour apparaître en public.
 */

const REDACTED = 'Masqué';

/* Champs supprimés du rapport public, par section, avec la raison. */
const REMOVED = {
  system: ['serial', 'uuid', 'motherboardSerial', 'sku'],       // identifiants machine (service tag…)
  cpu: ['processorId'],                                          // identifiant processeur
  memory: ['topProcesses'],                                      // révèle les logiciels utilisés
  storage: ['serial'],                                           // numéro de série disque
  displays: ['serial'],                                          // numéro de série écran
  windows: ['registeredUser', 'startup', 'programs', 'events']   // identité, logiciels, journaux
};

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/* Retire les champs listés d'un objet (copie déjà clonée) */
function strip(target, fields) {
  if (!target) return target;
  for (const f of fields) delete target[f];
  return target;
}

/*
 * Produit la version publiable des données du diagnostic.
 * Retourne { data, removed } — `removed` sert à informer l'utilisateur.
 */
function publicData(source) {
  const d = clone(source) || {};

  /* --- Machine : on garde marque et modèle, on retire les identifiants --- */
  if (d.system) {
    strip(d.system, REMOVED.system);
    if (d.system.battery) {
      // Le modèle de batterie contient parfois un numéro de lot
      d.system.battery.model = REDACTED;
    }
  }

  /* --- BIOS : version et sécurité sont publiables telles quelles --- */

  /* --- Windows : édition et sécurité oui ; identité et logiciels non --- */
  if (d.windows) {
    strip(d.windows, REMOVED.windows);
    // Le décompte d'incidents reste utile et n'identifie personne
    d.windows.events = source.windows?.events
      ? {
          bsod: source.windows.events.bsod,
          whea: source.windows.events.whea,
          critical: source.windows.events.critical,
          errors: source.windows.events.errors,
          last: []
        }
      : undefined;
    // Nombre de correctifs sans le détail des KB installés
    if (Array.isArray(source.windows?.hotfixes)) {
      d.windows.hotfixCount = source.windows.hotfixes.length;
    }
    delete d.windows.hotfixes;
  }

  if (d.cpu) strip(d.cpu, REMOVED.cpu);
  if (d.memory) {
    strip(d.memory, REMOVED.memory);
    (d.memory.slots || []).forEach(s => { s.serialNum = REDACTED; });
    // Le chemin du fichier d'échange révèle la lettre de volume et l'arborescence
    d.memory.pagefileDetail = REDACTED;
  }

  if (d.storage) {
    (d.storage.disks || []).forEach(disk => strip(disk, REMOVED.storage));
  }

  if (d.displays) {
    (d.displays.screens || []).forEach(s => strip(s, REMOVED.displays));
  }

  return {
    data: d,
    removed: [
      'Numéros de série (machine, carte mère, disques, écrans, mémoire)',
      'Identifiants uniques (UUID, SKU, identifiant processeur)',
      'Nom d\'utilisateur Windows',
      'Logiciels installés et programmes au démarrage',
      'Journal détaillé des événements Windows',
      'Processus en cours d\'exécution'
    ]
  };
}

/* Métadonnées publiables du diagnostic (l'identifiant public est fourni par le serveur) */
function publicMeta(meta, publicId) {
  return {
    id: publicId || meta.id,
    date: meta.date,
    durationSec: meta.durationSec,
    appVersion: meta.appVersion,
    type: meta.type,
    isPublic: true
  };
}

module.exports = { publicData, publicMeta, REMOVED, REDACTED };
