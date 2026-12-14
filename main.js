const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, net, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const { collectAll, SECTIONS, analyzeStorage } = require('./src/collectors');
const { publicData, publicMeta } = require('./src/sanitize');
const { runOptimization, getOptimizationStates } = require('./src/optimizations');
const { buildReportHtml } = require('./src/report');
const { randomUUID } = require('node:crypto');
const { runEngine } = require('./src/engine');
const { openHistory } = require('./src/history');

// The portable launcher extracts into a unique directory and removes it on exit.
if (app.isPackaged && process.env.PORTABLE_EXECUTABLE_FILE) {
  const profile = path.join(path.dirname(process.execPath), 'session');
  fs.mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  app.setPath('crashDumps', profile);
}

let current;
let history;
let scan;
let busy = false;
const exportsByPath = new Set();

async function exclusive(action) {
  if (busy) throw new Error('Une opération est déjà en cours.');
  busy = true;
  try { return await action(); }
  finally { busy = false; }
}


let win = null;

/*
 * Adresse du service de publication. Modifiable sans recompiler via la variable
 * d'environnement DIAGPC_API, ce qui permet de tester contre un serveur local.
 */
const API_BASE = process.env.DIAGPC_API || 'https://diagpc.weykiiifishyy.workers.dev';

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#f5f5f7',
    autoHideMenuBar: true,
    title: 'diagPC',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.on('closed', () => scan?.abort());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  try { history = openHistory(app.getPath('userData'), safeStorage); }
  catch (error) { console.error('Historique indisponible', error.name); }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => history?.close());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ---------- Publication en ligne ---------- */

/* Rapports publiés depuis cette session : { diagId -> { id, url, expiresAt } } */
const published = new Map();

/* Résumé public (sans donnée identifiante) affiché dans le fil du site */
function buildSummary(data) {
  return {
    model: data.system?.model || null,
    cpu: data.cpu?.brand || null,
    ram: data.memory?.total || null,
    kind: data.system?.type || 'PC',
  };
}

/*
 * Publie la version expurgée du rapport et renvoie son adresse publique.
 * Déclenché uniquement après confirmation.
 */
async function publishReport(meta, data) {
  const already = published.get(meta.id);
  if (already?.expiresAt > Date.now()) return { ok: true, ...already, reused: true };

  const { data: safe } = publicData(data);
  const html = buildReportHtml(publicMeta(meta), safe, { isPublic: true });
  const confirmation = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Garder en local', 'Publier et ouvrir'], cancelId: 0, defaultId: 0,
    message: 'Publier dans le fil public de diagPC pendant 90 jours ?',
    detail: 'Le rapport contient le matériel, les relevés, les pilotes, la configuration Windows et les compteurs d’incidents. Toute personne pourra le lire. Les numéros de série, comptes et logiciels installés sont exclus.'
  });
  if (confirmation.response !== 1) return { canceled: true };
  try {
    const res = await net.fetch(API_BASE + '/api/reports', {
      method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ html, summary: buildSummary(safe) }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      return { ok: false, message: detail.error || `Le service a répondu ${res.status}.` };
    }

    const out = await res.json();
    if (!/^https:\/\//i.test(out.url)) return { ok: false, message: 'Adresse de rapport invalide.' };
    const entry = { publicId: out.id, url: out.url, expiresInDays: out.expiresInDays, expiresAt: out.expiresAt };
    published.set(meta.id, entry);
    try { history?.link(meta.id, entry); }
    catch { console.warn('Lien non enregistré'); }
    return { ok: true, ...entry };
  } catch (err) {
    return {
      ok: false,
      offline: true,
      message: 'Service de publication injoignable. Vérifiez votre connexion — vous pourrez réessayer.'
    };
  }
}

/* ---------- IPC : scan ---------- */

ipcMain.handle('scan:start', (event, settings) => exclusive(async () => {
  const started = Date.now();
  scan = new AbortController();
  try {
    const { data, notes, issues } = await collectAll(progress => {
      if (!event.sender.isDestroyed()) event.sender.send('scan:progress', progress);
    }, scan.signal, settings?.sensors === true, settings?.admin === true);
    data.maintenance = await getOptimizationStates().catch(() => null);
    scan.signal.throwIfAborted();
    const meta = {
      id: randomUUID(), date: new Date().toISOString(),
      durationSec: Math.round((Date.now() - started) / 1000),
      appVersion: app.getVersion(), type: data.bios.adminVerified ? 'Approfondi' : 'Rapide', notes, issues
    };
    current = { meta, data };
    try { history.save(current); }
    catch { current.historyError = true; }
    return current;
  } catch (error) {
    if (scan.signal.aborted) return { canceled: true };
    throw error;
  } finally { scan = null; }
}));
ipcMain.handle('scan:cancel', () => scan?.abort());

ipcMain.handle('benchmark:run', (_event, key) => exclusive(async () => {
  if (!['cpu', 'ram', 'disk'].includes(key)) throw new Error('Test inconnu');
  return runEngine(key);
}));

ipcMain.handle('scan:sections', () => SECTIONS.map(s => ({ key: s.key, label: s.label, icon: s.icon })));

/* ---------- IPC : historique ---------- */

ipcMain.handle('history:get', () => history?.list() || []);
ipcMain.handle('history:read', (_, id) => {
  if (busy) throw new Error('Une opération est déjà en cours.');
  const record = history?.read(id);
  if (!record) throw new Error('Diagnostic indisponible');
  current = record;
  return record;
});
ipcMain.handle('history:delete', (_, id) => history?.remove(id));

/* ---------- IPC : optimisations ---------- */

ipcMain.handle('optimize:states', () => getOptimizationStates());
ipcMain.handle('optimize:run', (_e, name) => exclusive(async () => {
  const warnings = {
    repair: 'Réparer l’image Windows avec DISM en utilisant les sources locales ? Une demande administrateur suivra. L’opération peut durer plusieurs minutes.',
    emptyRecycleBin: 'Supprimer définitivement tout le contenu de la corbeille ?'
  };
  if (Object.hasOwn(warnings, name)) {
    const result = await dialog.showMessageBox(win, {
      type: 'warning', message: warnings[name], buttons: ['Annuler', 'Continuer'], defaultId: 0, cancelId: 0
    });
    if (result.response !== 1) return { ok: false, message: 'Opération annulée.' };
  }
  return runOptimization(name);
}));

/* ---------- IPC : rapport ---------- */

ipcMain.handle('report:export', async (_e, payload) => {
  if (!current || payload !== current.meta.id) throw new Error('Diagnostic indisponible');
  const { meta, data } = current;
  const html = buildReportHtml(meta, data, { isPublic: false });
  const defaultName = `diagPC_${(data.system?.model || 'PC').replace(/[^\w-]+/g, '_')}_${meta.date.slice(0, 10)}.html`;
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Exporter le rapport HTML',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: 'Rapport HTML', extensions: ['html'] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  if (!/\.html$/i.test(filePath)) throw new Error('Extension .html requise');
  fs.writeFileSync(filePath, html, 'utf8');
  exportsByPath.add(filePath);
  return { ok: true, filePath };
});

ipcMain.handle('report:open', async (_e, filePath) => {
  if (exportsByPath.has(filePath) && fs.existsSync(filePath)) await shell.openPath(filePath);
  return { ok: true };
});

ipcMain.handle('app:openExternal', (_e, url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  return { ok: true };
});

ipcMain.handle('app:version', () => app.getVersion());

/* ---------- IPC : publication en ligne ---------- */

ipcMain.handle('share:copyText', (_e, text) => {
  clipboard.writeText(String(text ?? ''));
  return { ok: true };
});

ipcMain.handle('share:publish', (_, id) => exclusive(async () => {
  if (!current || id !== current.meta.id) return { ok: false, message: 'Diagnostic indisponible.' };
  return publishReport(current.meta, current.data);
}));

ipcMain.handle('share:copyLink', async (_e, url) => {
  clipboard.writeText(String(url ?? ''));
  return { ok: true };
});

/* QR code d'une adresse déjà publiée (ou d'un fichier local exporté) */
ipcMain.handle('share:qrcode', async (_e, payload) => {
  const { url, filePath } = payload || {};
  const target = url || (filePath ? `file:///${String(filePath).replace(/\\/g, '/')}` : null);
  if (!target) return { ok: false, message: 'Aucune adresse à encoder.' };

  const dataUrl = await QRCode.toDataURL(target, {
    width: 320, margin: 1,
    color: { dark: '#1d1d1f', light: '#ffffff' }
  });
  return { ok: true, dataUrl, url: target, isLocal: !url };
});

/* ---------- IPC : analyse d'occupation disque ---------- */

ipcMain.handle('storage:analyze', async () => {
  try {
    return { ok: true, data: await analyzeStorage(process.env.SystemDrive?.match(/^[a-z]:$/i)?.[0] || 'C:') };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});