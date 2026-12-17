const { windowsWarnings } = require('./windows-checks');
const lists = {
  system: [], bios: ['securityNotes'], cpu: ['coreLoads'], graphics: ['gpus'],
  memory: ['slots', 'topProcesses'], storage: ['disks', 'volumes'],
  displays: ['screens'], windows: ['programs', 'startup', 'hotfixes']
};

function normalize(data = {}) {
  const result = {};
  for (const [key, fields] of Object.entries(lists)) {
    const section = { ...data[key] };
    for (const field of fields) {
      section[field] = Array.isArray(section[field]) ? section[field].filter(x => x != null) : [];
    }
    result[key] = section;
  }
  return result;
}

function available(key, section) {
  const primary = {
    system: 'model', bios: 'version', cpu: 'brand', memory: 'total',
    graphics: 'gpus', storage: 'disks', displays: 'screens', windows: 'edition'
  };
  const value = section?.[primary[key]];
  return Array.isArray(value) ? value.length > 0 : Boolean(value && value !== 'N/A');
}

function findings(data) {
  const notes = windowsWarnings(data.windows.audit);
  if (data.windows.firewall?.includes('Inactif')) notes.push('Pare-feu désactivé sur au moins un profil. Consultez la fiche Windows pour identifier le réseau concerné.');
  if (data.windows.defenderRealtime === 'Inactif' && /Defender/i.test(data.windows.antivirus) && !data.windows.antivirus.includes(','))
    notes.push('Protection en temps réel de Defender inactive. Vérifiez quel antivirus protège ce PC.');
  if (parseInt(data.system.battery?.health) < 70) notes.push('Batterie sous 70 % de sa capacité initiale. Vérifiez son autonomie.');
  for (const volume of data.storage.volumes) {
    if (volume.lowSpace) notes.push(volume.mount + ' — Moins de 10 % libres. Examinez les dossiers volumineux.');
  }
  for (const disk of data.storage.disks) {
    if (/bad|fail|unhealthy|critical|warning/i.test(disk.smartStatus)) {
      notes.push(disk.name + ' — Alerte de stockage. Sauvegardez vos fichiers et vérifiez le disque.');
    }
  }
  if (data.windows.events?.whea > 0) notes.push('Événements matériels WHEA détectés. Consultez le journal système.');
  if (data.windows.events?.bsod > 0) notes.push('Arrêts inattendus détectés. Vérifiez les événements Windows.');
  return notes.concat(data.bios.securityNotes);
}

function matchDisk(disk, physical, drives) {
  const clean = s => String(s ?? '').trim().toUpperCase();
  const serial = clean(disk.serialNum);
  if (!serial || /^(UNKNOWN|N\/A|0+)$/.test(serial)) return {};
  const matches = physical.filter(p => clean(p.SerialNumber) === serial);
  const windows = drives.filter(d => clean(d.SerialNumber) === serial);
  return {
    physical: matches.length === 1 ? matches[0] : undefined,
    number: windows.length === 1 ? windows[0].Index : undefined
  };
}

module.exports = { normalize, available, findings, matchDisk };
