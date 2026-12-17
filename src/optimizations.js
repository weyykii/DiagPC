/*
 * Optimisations exécutables depuis l'application.
 * Chaque action est déclenchée par un clic utilisateur dans l'UI
 * et retourne { ok, message } affiché en notification.
 */
const si = require('systeminformation');
const { execFile } = require('child_process');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const { runEngine } = require('./engine');

function ps(command, timeout = 60000) {
  return new Promise((resolve, reject) => {
    const full = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; ${command}`;
    const encoded = Buffer.from(full, 'utf16le').toString('base64');
    execFile(require('node:path').join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout, maxBuffer: 1024 * 1024 * 8, windowsHide: true },
      (err, stdout, stderr) => err ? reject(new Error(stderr || err.message)) : resolve(stdout.trim()));
  });
}

const HIGH_PERF_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const BALANCED_GUID = '381b4222-f694-41f0-9685-ff5bb260df2e';

async function getGameModeState() {
  try {
    const out = await ps(`
      $key = 'HKCU:\\Software\\Microsoft\\GameBar'
      if (Test-Path $key) { (Get-ItemProperty -Path $key).AutoGameModeEnabled }
    `);
    // En l'absence de préférence explicite, Windows active le Mode Jeu.
    return out === '0' ? false : out === '1' || out === '' ? true : null;
  } catch { return null; }
}

async function enableGameMode() {
  const current = await getGameModeState();
  if (current == null) throw new Error('Mode Jeu inaccessible');
  if (current) return { ok: true, message: 'Mode Jeu déjà activé' };
  await ps(`
    if (-not (Test-Path 'HKCU:\\Software\\Microsoft\\GameBar')) { New-Item -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Force | Out-Null }
    Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AutoGameModeEnabled' -Value 1 -Type DWord
    Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AllowAutoGameMode' -Value 1 -Type DWord
  `);
  if (await getGameModeState() !== true) throw new Error('Mode Jeu non confirmé');
  return { ok: true, newState: true, message: 'Mode Jeu Windows activé' };
}

async function getPowerPlan() {
  try {
    const out = await ps('powercfg /getactivescheme');
    const m = out.match(/\b([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\s+\((.+)\)/i);
    return m ? { guid: m[1], name: m[2] } : null;
  } catch { return null; }
}

async function setPowerPlan(mode) {
  const guid = mode === 'high' ? HIGH_PERF_GUID : BALANCED_GUID;
  const label = mode === 'high' ? 'Performances élevées' : 'Utilisation normale';
  await ps(`powercfg /setactive ${guid}`);
  const active = await getPowerPlan();
  if (active?.guid.toLowerCase() !== guid) throw new Error('Plan indisponible ou changement non confirmé');
  return { ok: true, message: `Plan d'alimentation « ${label} » activé ⚡` };
}

async function cleanTemp() {
  const { dialog } = require('electron');
  const directory = os.tmpdir();
  if (path.basename(directory).toLowerCase() !== 'temp' || (await fs.lstat(directory)).isSymbolicLink()) {
    throw new Error('Dossier temporaire non standard. Nettoyage manuel recommandé.');
  }
  const cutoff = Date.now() - 7 * 86400000;
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(directory, entry.name);
    const stat = await fs.lstat(file).catch(() => null);
    if (stat?.isFile() && stat.mtimeMs < cutoff) files.push({ file, stat });
  }
  if (!files.length) return { ok: true, message: 'Aucun fichier éligible.' };
  const total = files.reduce((sum, item) => sum + item.stat.size, 0);
  const choice = await dialog.showMessageBox({
    type: 'warning', buttons: ['Annuler', 'Supprimer'], cancelId: 0, defaultId: 0,
    message: `Supprimer définitivement ${files.length} fichiers de plus de sept jours (${Math.round(total / 1048576)} Mio) ?`,
    detail: [directory, ...files.slice(0, 8).map(item => path.basename(item.file)),
      files.length > 8 ? '…' : ''].join('\n')
  });
  if (choice.response !== 1) return { ok: false, message: 'Nettoyage annulé.' };
  let removed = 0;
  for (const { file, stat } of files) {
    try {
      const current = await fs.lstat(file);
      if (!current.isFile() || current.ino !== stat.ino || current.mtimeMs !== stat.mtimeMs) continue;
      await fs.unlink(file);
      removed++;
    } catch { /* En cours d’utilisation ou déjà supprimé */ }
  }
  return { ok: removed === files.length, message: `${removed} / ${files.length} fichiers supprimés.` };
}

async function repair() {
  const { code } = await runEngine('repair');
  if (code === 3010) return { ok: true, message: 'Réparation terminée. Redémarrage requis.' };
  return { ok: code === 0, message: code === 0 ? 'DISM terminé avec succès.' : 'Échec DISM, code ' + code };
}

async function flushDns() {
  await ps('Clear-DnsClientCache -ErrorAction Stop');
  return { ok: true, message: 'Cache DNS vidé — la résolution réseau repart de zéro 📡' };
}

async function emptyRecycleBin() {
  await ps(`Clear-RecycleBin -Force -ErrorAction Stop`);
  return { ok: true, message: 'Corbeille vidée 🗑️' };
}

async function getHardwareGpuScheduling() {
  try {
    const out = await ps(`(Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers' -ErrorAction SilentlyContinue).HwSchMode`);
    return out === '2';
  } catch { return null; }
}

/* États courants pour afficher les toggles dans l'UI */
async function getOptimizationStates() {
  const [gameMode, plan, mem, gpuSched] = await Promise.all([
    getGameModeState(),
    getPowerPlan(),
    si.mem().catch(() => null),
    getHardwareGpuScheduling()
  ]);
  return {
    gameMode,
    powerPlan: plan?.name || 'Inconnu',
    powerPlanIsHigh: plan ? plan.guid.toLowerCase() === HIGH_PERF_GUID : null,
    powerPlanIsBalanced: plan ? plan.guid.toLowerCase() === BALANCED_GUID : null,
    ramAvailableGb: mem ? +(mem.available / 1024 / 1024 / 1024).toFixed(1) : null,
    ramUsedPct: mem ? Math.round(((mem.total - mem.available) / mem.total) * 100) : null,
    gpuScheduling: gpuSched
  };
}

const ACTIONS = {
  repair,
  enableGameMode,
  powerPlanHigh: () => setPowerPlan('high'),
  powerPlanBalanced: () => setPowerPlan('balanced'),
  cleanTemp,
  flushDns,
  emptyRecycleBin
};

async function runOptimization(name) {
  const action = ACTIONS[name];
  if (!Object.hasOwn(ACTIONS, name)) return { ok: false, message: `Action inconnue : ${name}` };
  try {
    return await action();
  } catch (err) {
    return { ok: false, message: `Échec : ${err.message.split('\n')[0].slice(0, 140)}` };
  }
}

module.exports = { runOptimization, getOptimizationStates };
