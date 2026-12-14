/*
 * Optimisations exécutables depuis l'application.
 * Chaque action est déclenchée par un clic utilisateur dans l'UI
 * et retourne { ok, message } affiché en notification.
 */
const si = require('systeminformation');
const { execFile } = require('child_process');
const os = require('os');

function ps(command, timeout = 60000) {
  return new Promise((resolve, reject) => {
    const full = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; ${command}`;
    const encoded = Buffer.from(full, 'utf16le').toString('base64');
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout, maxBuffer: 1024 * 1024 * 8, windowsHide: true },
      (err, stdout, stderr) => err ? reject(new Error(stderr || err.message)) : resolve(stdout.trim()));
  });
}

const HIGH_PERF_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const BALANCED_GUID = '381b4222-f694-41f0-9685-ff5bb260df2e';

/* Purge les working sets des processus accessibles pour libérer de la RAM. */
async function freeRam() {
  const before = await si.mem();
  await ps(`
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WS {
  [DllImport("psapi.dll")]
  public static extern bool EmptyWorkingSet(IntPtr hProcess);
}
'@
    $count = 0
    foreach ($p in [System.Diagnostics.Process]::GetProcesses()) {
      try { if ([WS]::EmptyWorkingSet($p.Handle)) { $count++ } } catch {}
    }
    Write-Output $count
  `);
  // Laisse Windows re-mesurer la mémoire disponible
  await new Promise(r => setTimeout(r, 1500));
  const after = await si.mem();
  const freedMb = Math.max(0, Math.round((after.available - before.available) / 1024 / 1024));
  return {
    ok: true,
    message: freedMb > 30
      ? `RAM libérée : ${freedMb} Mo récupérés. ${(after.available / 1024 / 1024 / 1024).toFixed(1)} Go disponibles.`
      : `Nettoyage effectué. ${(after.available / 1024 / 1024 / 1024).toFixed(1)} Go de RAM disponibles.`
  };
}

async function getGameModeState() {
  try {
    const out = await ps(`(Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -ErrorAction SilentlyContinue).AutoGameModeEnabled`);
    // Absent = comportement Windows par défaut (activé)
    return out === '' || out === '1';
  } catch { return null; }
}

async function toggleGameMode() {
  const current = await getGameModeState();
  const target = current ? 0 : 1;
  await ps(`
    if (-not (Test-Path 'HKCU:\\Software\\Microsoft\\GameBar')) { New-Item -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Force | Out-Null }
    Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AutoGameModeEnabled' -Value ${target} -Type DWord
    Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AllowAutoGameMode' -Value ${target} -Type DWord
  `);
  return {
    ok: true,
    newState: target === 1,
    message: target === 1 ? 'Mode Jeu Windows activé 🎮' : 'Mode Jeu Windows désactivé'
  };
}

async function getPowerPlan() {
  try {
    const out = await ps('powercfg /getactivescheme');
    const m = out.match(/GUID.*?:\s*([a-f0-9-]+)\s+\(([^)]+)\)/i);
    return m ? { guid: m[1], name: m[2] } : null;
  } catch { return null; }
}

async function setPowerPlan(mode) {
  const guid = mode === 'high' ? HIGH_PERF_GUID : BALANCED_GUID;
  const label = mode === 'high' ? 'Performances élevées' : 'Utilisation normale';
  try {
    await ps(`powercfg /setactive ${guid}`);
  } catch {
    if (mode === 'high') {
      // Certains PC (portables modernes) n'exposent pas le plan : on le duplique
      await ps(`powercfg -duplicatescheme ${HIGH_PERF_GUID} | Out-Null; powercfg /setactive ${HIGH_PERF_GUID}`);
    } else {
      throw new Error('Impossible de changer le plan d\'alimentation');
    }
  }
  return { ok: true, message: `Plan d'alimentation « ${label} » activé ⚡` };
}

async function cleanTemp() {
  const out = await ps(`
    $freed = 0; $count = 0
    foreach ($dir in @($env:TEMP, "$env:WINDIR\\Temp")) {
      if (-not (Test-Path $dir)) { continue }
      Get-ChildItem -Path $dir -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try {
          $size = if ($_.PSIsContainer) { (Get-ChildItem $_.FullName -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum } else { $_.Length }
          Remove-Item $_.FullName -Recurse -Force -ErrorAction Stop
          $freed += [long]$size; $count++
        } catch {}
      }
    }
    Write-Output "$count|$freed"
  `, 120000);
  const [count, freed] = (out || '0|0').split('|').map(Number);
  const mb = Math.round((freed || 0) / 1024 / 1024);
  return { ok: true, message: `Fichiers temporaires : ${count} éléments supprimés, ${mb} Mo libérés 🧹` };
}

async function flushDns() {
  await ps('ipconfig /flushdns | Out-Null; Clear-DnsClientCache -ErrorAction SilentlyContinue');
  return { ok: true, message: 'Cache DNS vidé — la résolution réseau repart de zéro 📡' };
}

async function emptyRecycleBin() {
  await ps(`Clear-RecycleBin -Force -ErrorAction SilentlyContinue`);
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
    powerPlanIsHigh: plan ? plan.guid.toLowerCase().startsWith('8c5e7fda') : false,
    ramAvailableGb: mem ? +(mem.available / 1024 / 1024 / 1024).toFixed(1) : null,
    ramUsedPct: mem ? Math.round(((mem.total - mem.available) / mem.total) * 100) : null,
    gpuScheduling: gpuSched
  };
}

const ACTIONS = {
  freeRam,
  toggleGameMode,
  powerPlanHigh: () => setPowerPlan('high'),
  powerPlanBalanced: () => setPowerPlan('balanced'),
  cleanTemp,
  flushDns,
  emptyRecycleBin
};

async function runOptimization(name) {
  const action = ACTIONS[name];
  if (!action) return { ok: false, message: `Action inconnue : ${name}` };
  try {
    return await action();
  } catch (err) {
    return { ok: false, message: `Échec : ${err.message.split('\n')[0].slice(0, 140)}` };
  }
}

module.exports = { runOptimization, getOptimizationStates };
