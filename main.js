const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, net } = require('electron');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const { collectAll, SECTIONS, analyzeStorage } = require('./src/collectors');
const { publicData, publicMeta } = require('./src/sanitize');
const { runOptimization, getOptimizationStates } = require('./src/optimizations');
const { buildReportHtml } = require('./src/report');
const Pricing = require('./renderer/js/pricing.js');

let win = null;

/*
 * Adresse du service de publication. Modifiable sans recompiler via la variable
 * d'environnement DIAGPC_API, ce qui permet de tester contre un serveur local.
 */
const API_BASE = process.env.DIAGPC_API || 'https://diagpc.weykiiifishyy.workers.dev';

function historyFile() {
  return path.join(app.getPath('userData'), 'diag-history.json');
}

function readHistory() {
  try {
    return JSON.parse(fs.readFileSync(historyFile(), 'utf8'));
  } catch {
    return [];
  }
}

function writeHistory(list) {
  try {
    fs.writeFileSync(historyFile(), JSON.stringify(list.slice(0, 50), null, 2));
  } catch { /* non-fatal */ }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#0a0e17',
    autoHideMenuBar: true,
    title: 'diagPC',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ---------- Publication en ligne ---------- */

/* Rapports publiés depuis cette session : { diagId -> { id, url, expiresAt } } */
const published = new Map();

/* Résumé public (sans donnée identifiante) affiché dans le fil du site */
function buildSummary(data) {
  let valueNow = null;
  try { valueNow = Pricing.estimate(data)?.totalNow ?? null; } catch { /* non bloquant */ }
  return {
    model: data.system?.model || null,
    cpu: data.cpu?.brand || null,
    ram: data.memory?.total || null,
    kind: data.system?.type || 'PC',
    valueNow
  };
}

/*
 * Publie la version expurgée du rapport et renvoie son adresse publique.
 * Utilisé automatiquement à la fin d'un scan, et en cas de nouvelle tentative.
 */
async function publishReport(meta, data) {
  const already = published.get(meta.id);
  if (already) return { ok: true, ...already, reused: true };

  try {
    const { data: safe, removed } = publicData(data);
    const html = buildReportHtml(publicMeta(meta), safe, { isPublic: true });

    // Un réseau lent ne doit jamais bloquer la fin du scan : on borne l'attente.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let res;
    try {
      res = await net.fetch(`${API_BASE}/api/reports`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ html, summary: buildSummary(data) }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      return { ok: false, message: detail.error || `Le service a répondu ${res.status}.` };
    }

    const out = await res.json();
    const entry = { id: out.id, url: out.url, expiresInDays: out.expiresInDays, expiresAt: out.expiresAt, removed };
    published.set(meta.id, entry);
    // On enregistre le lien dans l'historique du diagnostic correspondant
    const history = readHistory();
    const h = history.find(x => x.id === meta.id);
    if (h) { h.url = out.url; h.publicId = out.id; h.expiresAt = out.expiresAt; writeHistory(history); }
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

ipcMain.handle('scan:start', async (event) => {
  const started = Date.now();
  const data = await collectAll((progress) => {
    if (!event.sender.isDestroyed()) event.sender.send('scan:progress', progress);
  });
  const durationSec = Math.round((Date.now() - started) / 1000);
  const id = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6);

  const meta = {
    id,
    date: new Date().toISOString(),
    durationSec,
    appVersion: app.getVersion(),
    type: 'Config'
  };

  const history = readHistory();
  history.unshift({
    id,
    date: meta.date,
    durationSec,
    appVersion: meta.appVersion,
    summary: {
      model: data.system?.model || '?',
      cpu: data.cpu?.brand || '?',
      ramGb: data.memory?.totalGb || '?'
    }
  });
  writeHistory(history);

  // Publication automatique : le rapport expurgé part en ligne immédiatement.
  const share = await publishReport(meta, data);

  return { meta, data, share };
});

ipcMain.handle('scan:sections', () => SECTIONS.map(s => ({ key: s.key, label: s.label, icon: s.icon })));

/* ---------- IPC : historique ---------- */

ipcMain.handle('history:get', () => readHistory());

/* ---------- IPC : optimisations ---------- */

ipcMain.handle('optimize:states', () => getOptimizationStates());
ipcMain.handle('optimize:run', (_e, name) => runOptimization(name));

/* ---------- IPC : rapport ---------- */

ipcMain.handle('report:export', async (_e, payload) => {
  const { meta, data } = payload;
  const html = buildReportHtml(meta, data, { isPublic: false });
  const defaultName = `diagPC_${(data.system?.model || 'PC').replace(/[^\w-]+/g, '_')}_${meta.date.slice(0, 10)}.html`;
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Exporter le rapport HTML',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: 'Rapport HTML', extensions: ['html'] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  fs.writeFileSync(filePath, html, 'utf8');
  return { ok: true, filePath };
});

ipcMain.handle('report:open', async (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) await shell.openPath(filePath);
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

/* Nouvelle tentative de publication (ex. après une coupure réseau au scan) */
ipcMain.handle('share:publish', async (_e, payload) => {
  const { meta, data } = payload || {};
  if (!meta || !data) return { ok: false, message: 'Aucun diagnostic à publier.' };
  return publishReport(meta, data);
});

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

ipcMain.handle('storage:analyze', async (_e, drive) => {
  try {
    return { ok: true, data: await analyzeStorage(drive || 'C:') };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});