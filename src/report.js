/*
 * Génère un rapport HTML autonome (aucune dépendance externe) :
 * toutes les données du diagnostic, thème Gamer/Pro commutable,
 * liens vers les sites des fabricants, imprimable.
 */
const Vendors = require('../renderer/js/vendors.js');
const Pricing = require('../renderer/js/pricing.js');

/*
 * Mode public : le rapport est destiné à être partagé en ligne. Les champs
 * retirés par src/sanitize.js valent alors `undefined` ; on masque simplement
 * leur ligne au lieu d'afficher « N/A », qui laisserait croire à une lecture
 * ratée. Drapeau de module, fixé au début de buildReportHtml (rendu synchrone).
 */
let PUBLIC_MODE = false;

function esc(s) {
  return String(s ?? 'N/A').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function row(label, value) {
  if (PUBLIC_MODE && value === undefined) return '';
  return `<div class="row"><span class="k">${esc(label)}</span><span class="v">${esc(value)}</span></div>`;
}

function grid(rows, single) {
  return `<div class="grid${single ? ' single' : ''}">${rows}</div>`;
}

function meter(pct, warn) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return `<div class="meter${warn ? ' warn' : ''}"><div class="meter-fill" style="width:${p}%"></div></div>` +
    (warn ? `<span class="alert">⚠ Espace faible</span>` : '');
}

function vendorLink(v, label) {
  if (!v || !v.url) return '';
  return `<a class="vlink" href="${esc(v.url)}" target="_blank" rel="noopener" title="${esc(label || 'Site du fabricant')}">${esc(v.name)} ↗</a>`;
}

/* Badge coloré aux couleurs de la marque + lien vers le fabricant */
function brandTag(vendorText, model, link) {
  const brand = Vendors.brandOf(vendorText, model);
  const target = link || (brand && brand.url ? brand : null) || Vendors.searchLink(model, 'Rechercher');
  if (!brand) return target ? vendorLink(target) : '';
  const style = brand.color ? ` style="background:${esc(brand.color)}"` : '';
  const badge = `<span class="btag"${style}>${esc(brand.name)}</span>`;
  return target
    ? `<a class="btag-link" href="${esc(target.url)}" target="_blank" rel="noopener" title="Site du fabricant">${badge}<span class="btag-ext">↗</span></a>`
    : badge;
}

function section(id, title, headExtra, body) {
  return `
  <section class="card" id="${id}">
    <div class="card-head">
      <h2>${esc(title)}</h2>
      ${headExtra || ''}
    </div>
    <div class="card-body">${body}</div>
  </section>`;
}

function sub(title, body, chip = '') {
  return `<div class="sub"><h3><span>${esc(title)}</span>${chip}</h3>${body}</div>`;
}

function details(label, body) {
  return `<details><summary>${esc(label)}</summary>${body}</details>`;
}

function buildReportHtml(meta, data, options = {}) {
  // Rétrocompatibilité : le 3e argument était autrefois le nom du thème
  const opts = (options && typeof options === 'object') ? options : {};
  PUBLIC_MODE = !!opts.isPublic;
  const d = data || {};
  const sys = d.system || {};
  const bat = sys.battery;
  const bios = d.bios || {};
  const win = d.windows || {};
  const cpu = d.cpu || {};
  const gfx = d.graphics || { gpus: [] };
  const mem = d.memory || { slots: [] };
  const sto = d.storage || { disks: [], volumes: [] };
  const dis = d.displays || { screens: [] };
  const ev = win.events || {};

  const date = new Date(meta.date);
  const dateStr = date.toLocaleDateString('fr-FR') + ' ' + date.toLocaleTimeString('fr-FR');

  let estimation = null;
  try { estimation = Pricing.estimate(d); } catch { /* non bloquant */ }

  const publicBanner = PUBLIC_MODE ? `
    <div class="pubnote">
      <div class="pubnote-head">
        <span class="pubnote-badge">Rapport partagé</span>
        <b>Configuration matérielle — sans données d'identification</b>
      </div>
      <p>Ce rapport décrit la configuration de la machine, mais toutes les
         informations permettant de l'identifier ou d'identifier son utilisateur
         en ont été retirées : numéros de série, identifiants uniques, nom
         d'utilisateur, logiciels installés et journaux d'événements.</p>
      <p class="pubnote-cta">Rapport complet disponible uniquement sur la machine analysée,
         avec l'application <b>diagPC</b>.</p>
    </div>` : '';

  const body = [
    publicBanner,
    section('diag', 'Diagnostic', '', grid([
      row('Type de diagnostic', meta.type || 'Config'),
      row('Effectué le', dateStr),
      row('Durée du diagnostic', meta.durationSec + 's'),
      row('ID du diagnostic', meta.id),
      row('Version app', meta.appVersion)
    ].join(''))),

    estimation ? section('pricing', 'Estimation de valeur', '',
      `<div class="pmode">${esc(estimation.modeLabel)}</div>
      <div class="pboxes">
        <div class="pbox"><span>Valeur à neuf estimée</span><b>${estimation.totalNew.toLocaleString('fr-FR')} €</b></div>
        <div class="pbox now"><span>Valeur actuelle estimée</span><b>${estimation.totalNow.toLocaleString('fr-FR')} €</b></div>
      </div>` +
      grid(estimation.items.map(i =>
        `<div class="row"><span class="k">${esc(i.label)}<em class="rdetail">${esc(i.detail)}</em></span>` +
        `<span class="v">${i.priceNow.toLocaleString('fr-FR')} €<em class="rnew">neuf : ${i.priceNew.toLocaleString('fr-FR')} €</em></span></div>`).join(''), true) +
      `<p class="pnote">${esc(estimation.note)}</p>`) : '',

    section('system', sys.type || 'PC',
      brandTag(sys.manufacturer, sys.model, Vendors.systemSupport(sys.manufacturer, sys.serial)),
      grid([
        row('Fabricant', sys.manufacturer),
        row('Modèle', sys.model),
        row('Carte mère', sys.motherboard),
        row('Numéro de série', sys.serial),
        row('SKU', sys.sku),
        row('Châssis', `${sys.chassis} (${sys.chassisManufacturer})`),
        row('Machine virtuelle', sys.virtual),
        row('UUID', sys.uuid)
      ].join('')) +
      (bat ? sub('Batterie', grid([
        row('Alimentation', bat.acConnected),
        row('Niveau', bat.percent),
        row('Capacité actuelle/nominale', bat.capacity),
        row('Santé batterie', bat.health),
        row('Cycles de charge', bat.cycleCount),
        row('Autonomie estimée', bat.estimatedRuntime),
        row('Tension', bat.voltage),
        row('État', bat.status)
      ].join(''))) : '')),

    section('bios', 'BIOS',
      brandTag(bios.vendor, bios.vendor),
      grid([
        row('Éditeur', bios.vendor),
        row('Version', `${bios.version} (${bios.releaseDate})`),
        row('Mode de démarrage', bios.bootMode),
        row('TPM', bios.tpm),
        row('Détail TPM', bios.tpmDetail),
        row('Secure Boot', bios.secureBoot)
      ].join(''))),

    section('windows', 'Windows',
      brandTag('Microsoft', 'Windows', { name: 'Microsoft', url: 'https://support.microsoft.com/fr-fr/windows' }),
      grid([
        row('Édition', win.edition),
        row('Version', `${win.displayVersion} (${win.build})`),
        row('Architecture', win.arch),
        row('Installé le', win.installDate),
        row('Dernier démarrage', win.lastBoot),
        row('Uptime', win.uptime),
        row('Démarrage rapide', win.fastStartup),
        row('Antivirus', win.antivirus),
        row('Pare-feu', win.firewall),
        row('Isolation virtuelle (VBS)', win.vbs),
        row('Intégrité mémoire (HVCI)', win.hvci),
        row('Utilisateur enregistré', win.registeredUser)
      ].join('')) +
      sub('Résumé des événements (30 derniers jours)', grid([
        row('BSOD', ev.bsod),
        row('Erreurs WHEA', ev.whea),
        row('Événements critiques', ev.critical),
        row('Erreurs système', ev.errors)
      ].join('')) +
        (ev.last?.length ? details(`Derniers événements (${ev.last.length})`,
          ev.last.map(e => row(`${e.time} — ${e.provider}`, e.message)).join('')) : '')) +
      (win.startup?.length ? sub(`Programmes au démarrage (${win.startup.length})`,
        win.startup.map(s => row(s.name, s.location)).join('')) : '') +
      (win.programs?.length ? sub('Logiciels installés récemment',
        details(`${win.programs.length} logiciels`,
          win.programs.map(p => row(`${p.name} ${p.version !== 'N/A' ? p.version : ''}`,
            `${p.publisher !== 'N/A' ? p.publisher + ' · ' : ''}${p.installedOn}`)).join(''))) : '') +
      (win.hotfixes?.length ? sub('Mises à jour Windows installées',
        details(`${win.hotfixes.length} mises à jour`,
          win.hotfixes.map(h => row(`${h.id} (${h.installedOn})`, h.description)).join(''))) : '')),

    section('cpu', 'Processeur',
      brandTag(cpu.brand, cpu.brand, Vendors.cpuLink(cpu.brand)),
      grid([
        row('Nom', cpu.brand),
        row('Cœurs / threads', cpu.cores),
        row('Fréquence de base', cpu.baseSpeed),
        row('Fréquence max', cpu.maxSpeed),
        row('Virtualisation', cpu.virtualization),
        row('Cache L2 / L3', `${cpu.cacheL2} / ${cpu.cacheL3}`),
        row('Socket', cpu.socket),
        row('Plan d\'alimentation', cpu.powerPlan),
        row('Charge au moment du scan', cpu.load),
        row('Température', cpu.temperature)
      ].join(''))),

    section('graphics', 'Cartes graphiques', '',
      grid(row('Planification GPU matérielle', gfx.hardwareScheduling), true) +
      gfx.gpus.map((g, i) => sub(`GPU ${i + 1} — ${g.model}`, grid([
        row('Fabricant', g.vendor),
        row('VRAM', `${g.vram} (${g.vramDynamic})`),
        row('Version pilote', g.driverVersion),
        row('Date pilote', g.driverDate),
        row('Mode actuel', g.currentMode),
        row('Statut', g.status)
      ].join('')), brandTag(g.vendor, g.model))).join('')),

    section('memory', 'Mémoire', '',
      grid([
        row('Taille totale', mem.total),
        row('Utilisation au moment du scan', mem.usage),
        row('Mémoire disponible', mem.free),
        row('Fichier d\'échange', mem.pagefile)
      ].join('')) +
      mem.slots.map(s => sub(s.slot, grid([
        row('Fabricant', s.manufacturer),
        row('Référence', s.partNum),
        row('Taille / fréquence', `${s.size} - ${s.clockSpeed}`),
        row('Type', `${s.type} ${s.formFactor}`),
        row('Tension', s.voltage),
        row('Numéro de série', s.serialNum)
      ].join('')), brandTag(s.manufacturer, s.partNum))).join('') +
      (mem.topProcesses?.length ? sub('Processus les plus gourmands en RAM',
        mem.topProcesses.map(p => row(`${p.name}${p.count > 1 ? ' ×' + p.count : ''}`, p.mb + ' Mo')).join('')) : '')),

    section('storage', 'Stockage', '',
      sto.disks.map((disk, i) => sub(`Stockage ${i + 1} — ${disk.name}`, grid([
        row('Type', disk.type),
        row('Capacité', disk.size),
        row('Bus', disk.busType),
        row('État SMART', disk.smartStatus),
        row('Température', disk.temperature),
        row('Temps allumé', disk.powerOnHours),
        row('Usure', disk.wear),
        row('Numéro de série', disk.serial)
      ].join('')) +
        (disk.partitions?.length ? `<div class="plegend">${disk.partitions.map(p =>
          `<span>${esc(p.label)} · ${esc(p.size)}</span>`).join('')}</div>` : ''),
        brandTag(disk.vendor, disk.name))).join('') +
      sub('Volumes', sto.volumes.map(v =>
        row(`${v.mount} (${v.fs})`, `${v.used} utilisés sur ${v.size} — ${v.free}`) + meter(v.usePctRaw, v.lowSpace)
      ).join(''))),

    section('displays', 'Écrans', '',
      dis.screens.map((s, i) => sub(`Écran ${i + 1}${s.main === 'Écran principal' ? ' — principal' : ''}`, grid([
        row('Modèle', s.model),
        row('Résolution', s.resolution),
        row('Fréquence', s.refreshRate),
        row('Connecté via', s.connection),
        row('Date de fabrication', s.year),
        row('Taille', s.size),
        row('Profondeur couleur', s.depth)
      ].join('')), brandTag(Vendors.monitorVendor(s.manufacturerCode, s.model)?.name, s.model))).join('') ||
      row('Écrans', 'Aucun écran détecté'))
  ].join('\n');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rapport diagPC — ${esc(sys.model || 'PC')} — ${esc(meta.id)}</title>
<style>
  :root {
    --bg: #f5f5f7; --card: #ffffff; --card2: #f7f8fa;
    --text: #1d1d1f; --text2: #6e6e73; --line: #e7e8ec; --line2: #d8dae0;
    --accent: #2456e0; --accent2: #0c8ce9;
    --warn-bg: #fdf3d7; --warn-text: #92610e;
    --meter-track: #e9ecf2;
  }
  * { box-sizing: border-box; margin: 0; }
  body {
    background: var(--bg); color: var(--text);
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 14px; line-height: 1.55; padding: 32px 16px 64px;
  }
  .wrap { max-width: 940px; margin: 0 auto; }
  header.hero {
    display: flex; justify-content: space-between; align-items: center;
    flex-wrap: wrap; gap: 16px; margin-bottom: 26px;
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-logo {
    font-family: Consolas, monospace; font-weight: 700; color: var(--accent2);
    border: 1px solid var(--line2); border-radius: 7px; padding: 6px 9px; background: var(--card2);
  }
  .brand-txt { font-size: 24px; font-weight: 800; letter-spacing: .3px; }
  .brand-txt em { color: var(--accent); font-style: normal; }
  .brand-sub { font-size: 12px; color: var(--text2); }
  .theme-btn {
    border: 1px solid var(--line2); background: var(--card); color: var(--text);
    padding: 9px 18px; border-radius: 999px; cursor: pointer; font-size: 13px; font-weight: 600;
  }
  .theme-btn:hover { border-color: var(--accent); }
  .card {
    background: var(--card); border: 1px solid var(--line);
    border-radius: 12px; margin-bottom: 16px; overflow: hidden;
  }
  .card-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 13px 22px; border-bottom: 1px solid var(--line); background: var(--card2);
  }
  h2 {
    font-family: Consolas, monospace; font-size: 13px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 2px; color: var(--text);
  }
  h2::before { content: '>_ '; color: var(--accent2); }
  .card-body { padding: 14px 22px 18px; }
  .vlink {
    font-size: 12px; font-weight: 600; color: var(--accent); text-decoration: none;
    border: 1px solid var(--line2); border-radius: 999px; padding: 4px 12px;
    background: var(--card); white-space: nowrap;
  }
  .vlink:hover { border-color: var(--accent); }
  .btag-link { display: inline-flex; align-items: center; gap: 5px; text-decoration: none; }
  .btag {
    display: inline-flex; align-items: center; color: #fff;
    font-size: 11px; font-weight: 800; letter-spacing: .4px; text-transform: uppercase;
    border-radius: 6px; padding: 4px 10px; background: var(--text2); white-space: nowrap;
  }
  .btag-ext { color: var(--text2); font-size: 12px; }
  .btag-link:hover .btag-ext { color: var(--accent); }
  .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 36px; }
  .grid.single { grid-template-columns: 1fr; }
  .sub .grid { grid-template-columns: 1fr 1fr; }
  .row {
    display: flex; justify-content: space-between; gap: 24px;
    padding: 6px 0; border-bottom: 1px solid var(--line); font-size: 13px; min-width: 0;
  }
  .k { color: var(--text2); flex-shrink: 0; }
  .v { font-family: Consolas, monospace; font-size: 12px; font-weight: 600; text-align: right; word-break: break-word; }
  .sub {
    background: var(--card2); border: 1px solid var(--line); border-radius: 9px;
    padding: 11px 16px 13px; margin-top: 12px;
  }
  .sub h3 {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    font-family: Consolas, monospace; font-size: 11px; font-weight: 700;
    letter-spacing: 1.2px; text-transform: uppercase; color: var(--accent2); margin-bottom: 7px;
  }
  .meter { height: 7px; background: var(--meter-track); border-radius: 4px; overflow: hidden; margin: 7px 0 4px; }
  .meter-fill { height: 100%; background: var(--accent); border-radius: 4px; }
  .meter.warn .meter-fill { background: var(--warn-text); }
  .alert { display: inline-block; font-size: 11.5px; font-weight: 700; color: var(--warn-text);
           background: var(--warn-bg); border-radius: 6px; padding: 2px 9px; margin: 2px 0 8px; }
  .plegend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 11.5px; color: var(--text2);
             font-family: Consolas, monospace; margin-top: 8px; }
  details summary { cursor: pointer; color: var(--accent2); font-size: 12.5px; padding: 7px 0 3px; }
  .pmode {
    display: inline-block; font-family: Consolas, monospace; font-size: 11.5px; font-weight: 700;
    background: color-mix(in srgb, var(--accent) 10%, transparent); color: var(--accent);
    border-radius: 999px; padding: 4px 12px; margin-bottom: 12px;
  }
  .pboxes { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
  .pbox {
    flex: 1; min-width: 170px; background: var(--card2); border: 1px solid var(--line);
    border-radius: 9px; padding: 12px 16px;
  }
  .pbox span { font-size: 11.5px; color: var(--text2); display: block; margin-bottom: 3px; }
  .pbox b { font-family: Consolas, monospace; font-size: 22px; color: var(--accent); }
  .pbox.now b { color: var(--accent2); }
  .pnote { font-size: 11.5px; color: var(--text2); margin-top: 10px; line-height: 1.5; }
  .pubnote {
    background: linear-gradient(150deg, #333b4f, #2a3142); color: #eef2f9;
    border-radius: 14px; padding: 22px 26px; margin-bottom: 18px;
    border: 1px solid rgba(255,255,255,.10);
  }
  .pubnote-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
  .pubnote-badge {
    font-family: Consolas, monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 1.2px;
    text-transform: uppercase; background: rgba(108,201,242,.16); color: #6cc9f2;
    border-radius: 999px; padding: 4px 12px;
  }
  .pubnote-head b { font-size: 15px; }
  .pubnote p { font-size: 12.5px; color: #a6b0c6; line-height: 1.65; }
  .pubnote-cta { margin-top: 8px; color: #6cc9f2 !important; }
  .rdetail { display: block; font-style: normal; font-size: 11.5px; color: var(--text2); margin-top: 2px; }
  .rnew { display: block; font-style: normal; font-family: "Segoe UI", sans-serif; font-size: 11px; font-weight: 400; color: var(--text2); margin-top: 2px; }
  .row .k { max-width: 62%; }
  footer { text-align: center; color: var(--text2); font-size: 12px; margin-top: 30px; font-family: Consolas, monospace; }
  @media (max-width: 720px) { .grid, .sub .grid { grid-template-columns: 1fr; } }
  @media print {
    body { background: #fff; color: #111; }
    .theme-btn { display: none; }
    .card { break-inside: avoid; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header class="hero">
    <div class="brand">
      <span class="brand-logo">&gt;_</span>
      <div>
        <div class="brand-txt">diag<em>PC</em></div>
        <div class="brand-sub">Rapport de configuration PC</div>
      </div>
    </div>
  </header>
  ${body}
  <footer>Généré par diagPC v${esc(meta.appVersion)} — ${dateStr} — ID ${esc(meta.id)}<br>© 2026 diagPC — Tous droits réservés. Estimations de valeur fournies à titre indicatif.</footer>
</div>
</body>
</html>`;
}

module.exports = { buildReportHtml };
