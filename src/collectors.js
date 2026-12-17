/*
 * Collecte des informations matérielles et système.
 * systeminformation couvre l'essentiel ; PowerShell/WMI complète
 * (batterie, EDID écrans, TPM, Secure Boot, événements Windows...).
 * Chaque collecteur est tolérant aux pannes : une valeur inaccessible => "N/A".
 */
const si = require('systeminformation');
const { execFile } = require('child_process');
const os = require('os');

const { runEngine } = require('./engine');
const { available, normalize, findings, matchDisk } = require('./diagnostic');
const { AsyncLocalStorage } = require('node:async_hooks');
const context = new AsyncLocalStorage();
const { liquidCooling, auditScript } = require('./windows-checks');
const NA = 'N/A';

function ps(command, timeout = 25000) {
  return new Promise((resolve) => {
    const full = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; ${command}`;
    const encoded = Buffer.from(full, 'utf16le').toString('base64');
    execFile(require('node:path').join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { signal: context.getStore()?.signal, timeout, maxBuffer: 1024 * 1024 * 16, windowsHide: true },
      (err, stdout) => resolve(err ? null : stdout.trim()));
  });
}

async function psJson(command, timeout) {
  // Le scriptblock permet de piper des commandes multi-lignes vers ConvertTo-Json
  const out = await ps(`& { ${command} } | ConvertTo-Json -Depth 5`, timeout);
  if (!out) return null;
  try { return JSON.parse(out); } catch { return null; }
}

function asArray(x) {
  if (x === null || x === undefined) return [];
  return Array.isArray(x) ? x : [x];
}

function gb(bytes, digits = 1) {
  if (!bytes && bytes !== 0) return NA;
  return +(bytes / 1024 / 1024 / 1024).toFixed(digits);
}

function fmtDate(d) {
  if (!d) return NA;
  const date = new Date(d);
  if (isNaN(date)) return String(d);
  return date.toLocaleDateString('fr-FR') + ' ' + date.toLocaleTimeString('fr-FR');
}

function fmtUptime(seconds) {
  if (!seconds) return NA;
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}j ${h}h` : `${h}h ${m}min`;
}

/* Convertit une date WMI "20250904121948.000000+120" en Date */
function wmiDate(s) {
  if (!s || typeof s !== 'string') return null;
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`);
  const jsonMs = s.match(/\/Date\((\d+)\)\//);
  if (jsonMs) return new Date(+jsonMs[1]);
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

/* Décode les tableaux d'entiers UTF-16 des classes WmiMonitor* */
function decodeWmiString(arr) {
  if (!Array.isArray(arr)) return NA;
  return arr.filter(c => c > 0).map(c => String.fromCharCode(c)).join('').trim() || NA;
}

/* Traduit les codes JEDEC bruts des barrettes RAM en nom de fabricant */
function ramVendor(raw) {
  if (!raw) return NA;
  const known = [
    [/samsung|80CE|CE00/i, 'Samsung'],
    [/hynix|80AD|AD00/i, 'SK Hynix'],
    [/859B/i, 'Crucial (Micron)'],
    [/micron|802C|2C00/i, 'Micron'],
    [/kingston|0198|9801/i, 'Kingston'],
    [/corsair|029E/i, 'Corsair'],
    [/g\.?skill|04CD/i, 'G.Skill'],
    [/crucial/i, 'Crucial']
  ];
  for (const [re, name] of known) {
    if (re.test(raw)) return name;
  }
  return raw;
}

/* ---------------- Collecteurs par section ---------------- */

async function collectSystem() {
  const [sys, board, chassis, battery, usb] = await Promise.all([
    si.system().catch(() => ({})),
    si.baseboard().catch(() => ({})),
    si.chassis().catch(() => ({})),
    si.battery().catch(() => ({})),
    psJson("Get-CimInstance Win32_PnPEntity -Filter 'Present = TRUE' | Where-Object { $_.PNPDeviceID -like 'USB*' } | Select-Object -ExpandProperty PNPDeviceID", 8000)
  ]);
  const chassisType = (chassis.type || '').toLowerCase();
  const isLaptop = battery.hasBattery ||
    ['notebook', 'laptop', 'portable', 'sub notebook', 'convertible', 'detachable'].includes(chassisType);

  const out = {
    type: isLaptop ? 'PC Portable' : 'PC Fixe',
    manufacturer: sys.manufacturer || NA,
    model: sys.model || NA,
    motherboard: [board.manufacturer, board.model].filter(Boolean).join(' ') || NA,
    motherboardVersion: board.version || NA,
    motherboardSerial: board.serial || NA,
    serial: sys.serial || NA,
    sku: sys.sku || NA,
    uuid: sys.uuid || NA,
    virtual: sys.virtual ? 'Oui' : 'Non',
    chassis: chassis.type || NA,
    chassisManufacturer: chassis.manufacturer || NA,
    battery: null
  };

  const cooling = liquidCooling(asArray(usb));
  if (cooling) out.liquidCooling = cooling;

  if (battery.hasBattery) {
    const design = battery.designedCapacity || 0;
    const max = battery.maxCapacity || 0;
    const health = design > 0 && max > 0 ? Math.min(100, Math.round((max / design) * 100)) : null;
    let runtime = NA;
    if (!battery.acConnected && battery.timeRemaining) {
      const h = Math.floor(battery.timeRemaining / 60);
      const m = battery.timeRemaining % 60;
      runtime = `${h}h${String(m).padStart(2, '0')}`;
    }
    out.battery = {
      acConnected: battery.acConnected ? 'Sur secteur' : 'Sur batterie',
      percent: battery.percent != null ? battery.percent + '%' : NA,
      capacity: max && design ? `${Math.round(max / 1000)} / ${Math.round(design / 1000)} Wh` : NA,
      capacityRaw: max && design ? `${max} / ${design} mWh` : NA,
      health: health != null ? health + '%' : NA,
      cycleCount: battery.cycleCount || NA,
      voltage: battery.voltage ? battery.voltage + ' V' : NA,
      manufacturer: battery.manufacturer || NA,
      model: battery.model || NA,
      estimatedRuntime: runtime,
      status: battery.isCharging ? 'En charge' : (battery.acConnected ? 'Branchée' : 'Décharge')
    };
  }
  return out;
}

async function collectBios({ hardware, admin, signal }) {
  const bios = await si.bios().catch(() => ({}));
  const [fw, sb, tpm] = await Promise.all([
    ps('$env:firmware_type'),
    psJson(`Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\SecureBoot\\State' -ErrorAction SilentlyContinue | Select-Object UEFISecureBootEnabled`),
    psJson(`try { Get-Tpm -ErrorAction Stop | Select-Object TpmPresent,TpmReady,ManufacturerIdTxt,ManufacturerVersion } catch { $null }`)
  ]);

  const elevated = admin ? await runEngine('firmware', signal).catch(() => null) : null;
  const secure = elevated?.secureBoot ?? (sb?.UEFISecureBootEnabled == null ? null : sb.UEFISecureBootEnabled === 1);
  let tpmStatus = 'État inconnu';
  let tpmDetail = NA;
  const native = await hardware;
  if (native?.tpm) {
    tpmStatus = 'Présent';
    tpmDetail = native.tpm.SpecVersion || NA;
  } else if (typeof tpm?.TpmPresent === 'boolean') {
    tpmStatus = tpm.TpmPresent ? (tpm.TpmReady ? 'Présent et prêt' : 'Présent (non prêt)') : 'Absent';
    tpmDetail = `Fabricant: ${tpm.ManufacturerIdTxt || NA} — Version: ${tpm.ManufacturerVersion || NA}`;
  }

  const states = { ready: 'Présent et prêt', present: 'Présent (non prêt)', absent: 'Absent' };
  if (elevated?.tpm) tpmStatus = states[elevated.tpm];

  // Verdict sur l'ancienneté du firmware : diagPC ne peut pas interroger le
  // catalogue du constructeur hors ligne, il évalue donc l'âge du BIOS installé.
  let ageMonths = null, updateAdvice, updateLevel = 'ok';
  const rd = bios.releaseDate ? new Date(bios.releaseDate) : null;
  if (rd && !isNaN(rd)) {
    ageMonths = Math.max(0, Math.round((Date.now() - rd.getTime()) / (30.44 * 86400000)));
    if (ageMonths >= 36) {
      updateLevel = 'bad';
      updateAdvice = `Firmware ancien (${Math.floor(ageMonths / 12)} ans). Consultez le constructeur pour vérifier la disponibilité d’une mise à jour.`;
    } else if (ageMonths >= 18) {
      updateLevel = 'warn';
      updateAdvice = `Firmware vieux de ${ageMonths} mois. Vérifiez si une mise à jour est proposée par le constructeur.`;
    } else {
      updateAdvice = `Firmware récent (${ageMonths} mois). Aucune action nécessaire a priori.`;
    }
  } else {
    updateAdvice = 'Date du BIOS indisponible : impossible d\'évaluer son ancienneté.';
    updateLevel = 'warn';
  }

  const securityNotes = [];
  if (secure === false) {
    securityNotes.push('Secure Boot inactif : le démarrage n\'est pas protégé contre les bootkits.');
  }
  if (/absent/i.test(tpmStatus)) {
    securityNotes.push('Aucun TPM détecté : Windows 11 et BitLocker exigent un TPM 2.0.');
  }
  if (fw && !fw.toUpperCase().includes('UEFI')) {
    securityNotes.push('Démarrage en mode Legacy : la migration vers UEFI est recommandée.');
  }

  return {
    vendor: bios.vendor || NA,
    version: bios.version || NA,
    releaseDate: bios.releaseDate ? new Date(bios.releaseDate).toLocaleDateString('fr-FR') : NA,
    revision: bios.revision || NA,
    bootMode: fw ? (fw.toUpperCase().includes('UEFI') ? 'UEFI' : 'Legacy (BIOS)') : NA,
    secureBoot: secure == null ? NA : secure ? 'Actif' : 'Inactif',
    adminVerified: elevated?.secureBoot != null || Boolean(elevated?.tpm),
    tpm: tpmStatus,
    tpmDetail,
    ageMonths,
    ageLabel: ageMonths == null ? NA
      : ageMonths < 12 ? `${ageMonths} mois`
        : `${Math.floor(ageMonths / 12)} an${ageMonths >= 24 ? 's' : ''} ${ageMonths % 12 ? (ageMonths % 12) + ' mois' : ''}`.trim(),
    updateAdvice,
    updateLevel,
    securityNotes
  };
}

async function collectWindows() {
  const [osInfo, time] = await Promise.all([
    si.osInfo().catch(() => ({})),
    Promise.resolve(si.time())
  ]);
  const [wmiOs, fastBoot, av, deviceGuard, hotfixes, defender, events, startup, programs, firewall, audit] = await Promise.all([
    psJson(`Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber,InstallDate,LastBootUpTime,OSArchitecture,RegisteredUser`),
    psJson(`Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power' -ErrorAction SilentlyContinue | Select-Object HiberbootEnabled`),
    psJson(`Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue | Select-Object displayName,productState`),
    psJson(`Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard -ClassName Win32_DeviceGuard -ErrorAction SilentlyContinue | Select-Object VirtualizationBasedSecurityStatus,SecurityServicesRunning`),
    psJson(`Get-HotFix -ErrorAction SilentlyContinue | Sort-Object InstalledOn -Descending | Select-Object -First 25 HotFixID,Description,@{N='InstalledOnStr';E={ if ($_.InstalledOn) { $_.InstalledOn.ToString('dd/MM/yyyy') } else { 'N/A' } }}`),
    psJson(`try { Get-MpComputerStatus -ErrorAction Stop | Select-Object AntivirusEnabled,RealTimeProtectionEnabled,AntivirusSignatureLastUpdated } catch { $null }`),
    psJson(`
      $d = (Get-Date).AddDays(-30)
      $sys = Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2; StartTime=$d} -MaxEvents 300 -ErrorAction SilentlyContinue
      $bsod = @($sys | Where-Object { $_.Id -eq 1001 -and $_.ProviderName -match 'BugCheck' }).Count
      $whea = @($sys | Where-Object { $_.ProviderName -match 'WHEA' }).Count
      $crit = @($sys | Where-Object { $_.Level -eq 1 }).Count
      $err  = @($sys | Where-Object { $_.Level -eq 2 }).Count
      $last = $sys | Select-Object -First 12 | ForEach-Object { [pscustomobject]@{ T=$_.TimeCreated.ToString('dd/MM/yyyy HH:mm'); P=$_.ProviderName; M=($_.Message -split "\\r?\\n")[0] } }
      [pscustomobject]@{ Bsod=$bsod; Whea=$whea; Critical=$crit; Errors=$err; Last=@($last) }
    `, 40000),
    psJson(`Get-CimInstance Win32_StartupCommand -ErrorAction SilentlyContinue | Select-Object Name,Command,Location,User`),
    psJson(`
      $keys = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
                'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
                'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')
      Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -and -not $_.SystemComponent } |
        Sort-Object InstallDate -Descending |
        Select-Object -First 20 DisplayName,DisplayVersion,Publisher,InstallDate
    `),
    psJson(`Get-NetFirewallProfile -ErrorAction SilentlyContinue | Select-Object Name,Enabled`),
    psJson(auditScript, 18000)
  ]);

  let vbs = NA, hvci = NA;
  if (deviceGuard) {
    vbs = deviceGuard.VirtualizationBasedSecurityStatus === 2 ? 'Actif'
      : deviceGuard.VirtualizationBasedSecurityStatus === 1 ? 'Activé (non démarré)' : 'Inactif';
    const running = asArray(deviceGuard.SecurityServicesRunning);
    hvci = running.includes(2) ? 'Actif' : 'Inactif';
  }

  const avList = asArray(av).map(a => a.displayName).filter(Boolean);

  const ver = await psJson(`Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -ErrorAction SilentlyContinue | Select-Object DisplayVersion,CurrentBuild,UBR`);
  const fullBuild = ver?.CurrentBuild ? `${ver.CurrentBuild}${ver.UBR != null ? '.' + ver.UBR : ''}` : (osInfo.build || NA);

  return {
    audit,
    edition: wmiOs?.Caption || osInfo.distro || NA,
    version: `${ver?.DisplayVersion || osInfo.release || ''} (${fullBuild})`.trim(),
    displayVersion: ver?.DisplayVersion || NA,
    build: fullBuild,
    arch: wmiOs?.OSArchitecture || os.arch(),
    installDate: fmtDate(wmiDate(wmiOs?.InstallDate)),
    lastBoot: fmtDate(wmiDate(wmiOs?.LastBootUpTime)),
    uptime: fmtUptime(time.uptime),
    fastStartup: fastBoot ? (fastBoot.HiberbootEnabled === 1 ? 'Actif' : 'Inactif') : NA,
    antivirus: avList.length ? avList.join(', ') : NA,
    defenderRealtime: defender?.RealTimeProtectionEnabled != null ? (defender.RealTimeProtectionEnabled ? 'Actif' : 'Inactif') : NA,
    vbs,
    hvci,
    registeredUser: wmiOs?.RegisteredUser || NA,
    hotfixes: asArray(hotfixes).map(h => ({
      id: h.HotFixID || NA,
      description: h.Description || NA,
      installedOn: h.InstalledOnStr || NA
    })),
    startup: asArray(startup).map(s => ({
      name: s.Name || NA,
      command: (s.Command || '').slice(0, 120) || NA,
      location: s.Location || NA,
      user: s.User || NA
    })),
    programs: asArray(programs).map(p => ({
      name: p.DisplayName || NA,
      version: p.DisplayVersion || NA,
      publisher: p.Publisher || NA,
      installedOn: p.InstallDate ? String(p.InstallDate).replace(/^(\d{4})(\d{2})(\d{2})$/, '$3/$2/$1') : NA
    })),
    firewall: asArray(firewall).map(f => {
      const names = { Domain: 'Domaine', Private: 'Privé', Public: 'Public' };
      return `${names[f.Name] || f.Name}: ${f.Enabled === true || f.Enabled === 1 ? 'Actif' : f.Enabled === false || f.Enabled === 0 ? 'Inactif' : NA}`;
    }).join(' | ') || NA,
    events: events ? {
      bsod: events.Bsod ?? 0,
      whea: events.Whea ?? 0,
      critical: events.Critical ?? 0,
      errors: events.Errors ?? 0,
      last: asArray(events.Last).map(e => ({ time: e.T, provider: e.P, message: (e.M || '').slice(0, 160) }))
    } : { bsod: NA, whea: NA, critical: NA, errors: NA, last: [] }
  };
}

async function collectCpu({ hardware, sensors }) {
  const [cpu, load, temp, speed, wmiCpu, plan, acpiTemp] = await Promise.all([
    si.cpu().catch(() => ({})),
    si.currentLoad().catch(() => ({})),
    sensors,
    si.cpuCurrentSpeed().catch(() => ({})),
    psJson(`Get-CimInstance Win32_Processor | Select-Object -First 1 Name,MaxClockSpeed,NumberOfCores,NumberOfLogicalProcessors,L2CacheSize,L3CacheSize,ProcessorId,SocketDesignation,CurrentVoltage`),
    ps('powercfg /getactivescheme'),
    psJson(`Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1 CurrentTemperature`)
  ]);
  let planName = NA;
  if (plan) {
    const m = plan.match(/\(([^)]+)\)/);
    if (m) planName = m[1];
  }
  const hasHybrid = Number(cpu.performanceCores) > 0 && Number(cpu.efficiencyCores) > 0;
  const l2Kb = wmiCpu?.L2CacheSize || (cpu.cache?.l2 ? Math.round(cpu.cache.l2 / 1024) : 0);
  const l3Kb = wmiCpu?.L3CacheSize || (cpu.cache?.l3 ? Math.round(cpu.cache.l3 / 1024) : 0);
  // MSAcpi renvoie des dixièmes de Kelvin
  const processor = (await hardware)?.cpu?.[0] || wmiCpu;
  const temperature = Number.isFinite(temp?.celsius) ? temp.celsius + ' °C' : NA;
  const zone = Math.round(acpiTemp?.CurrentTemperature / 10 - 273.15);
  const coreLoads = Array.isArray(load.cpus)
    ? load.cpus.map(c => Math.round(c.load)) : [];
  return {
    coreLoads,
    processorId: wmiCpu?.ProcessorId || NA,
    brand: (processor?.Name || '').trim() || [cpu.manufacturer, cpu.brand].filter(Boolean).join(' ') || NA,
    cores: `${processor?.NumberOfCores || cpu.physicalCores || NA} / ${processor?.NumberOfLogicalProcessors || cpu.cores || NA}`,
    performanceCores: hasHybrid ? cpu.performanceCores : NA,
    efficiencyCores: hasHybrid ? cpu.efficiencyCores : NA,
    baseSpeed: wmiCpu?.MaxClockSpeed ? (wmiCpu.MaxClockSpeed / 1000).toFixed(2) + ' GHz' : (cpu.speed ? cpu.speed + ' GHz' : NA),
    maxSpeed: cpu.speedMax ? cpu.speedMax + ' GHz' : NA,
    currentSpeed: speed.avg ? speed.avg + ' GHz' : NA,
    socket: cpu.socket || NA,
    family: cpu.family || NA,
    stepping: cpu.stepping || NA,
    virtualization: cpu.virtualization == null ? NA : cpu.virtualization ? 'Activée' : 'Désactivée',
    cacheL2: l2Kb ? (l2Kb >= 1024 ? (l2Kb / 1024).toFixed(1) + ' Mo' : l2Kb + ' Ko') : NA,
    cacheL3: l3Kb ? (l3Kb >= 1024 ? (l3Kb / 1024).toFixed(1) + ' Mo' : l3Kb + ' Ko') : NA,
    load: load.currentLoad != null ? Math.round(load.currentLoad) + '%' : NA,
    temperature,
    thermalZone: zone > 5 && zone < 120 ? zone + ' °C' : NA,
    powerPlan: planName
  };
}

async function collectGraphics() {
  const gfx = await si.graphics().catch(() => ({ controllers: [] }));
  const [wmiGpus, hwSched] = await Promise.all([
    psJson(`Get-CimInstance Win32_VideoController | Select-Object Name,AdapterCompatibility,DriverVersion,DriverDate,AdapterRAM,VideoModeDescription,Status,CurrentRefreshRate,PNPDeviceID`),
    psJson(`Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers' -ErrorAction SilentlyContinue | Select-Object HwSchMode`)
  ]);
  const wmiList = asArray(wmiGpus);

  const gpus = (gfx.controllers || []).map((c) => {
    const wmi = wmiList.find(w => w.Name && c.model && w.Name.includes(c.model)) ||
                wmiList.find(w => w.Name === c.model) || {};
    const vramMb = c.vram || (wmi.AdapterRAM ? Math.round(wmi.AdapterRAM / 1024 / 1024) : 0);
    return {
      model: c.model || wmi.Name || NA,
      vendor: c.vendor || wmi.AdapterCompatibility || NA,
      vram: vramMb ? (vramMb >= 1024 ? (vramMb / 1024).toFixed(0) + ' Go' : vramMb + ' Mo') : NA,
      vramDynamic: c.vramDynamic ? 'Partagée' : 'Dédiée',
      driverVersion: c.driverVersion || wmi.DriverVersion || NA,
      driverDate: c.driverDate || (wmi.DriverDate ? fmtDate(wmiDate(typeof wmi.DriverDate === 'object' ? wmi.DriverDate.DateTime : wmi.DriverDate)).split(' ')[0] : NA),
      bus: c.bus || NA,
      subDeviceId: c.subDeviceId || NA,
      status: wmi.Status || NA,
      refreshRate: wmi.CurrentRefreshRate ? wmi.CurrentRefreshRate + ' Hz' : NA,
      pnpId: (wmi.PNPDeviceID || '').slice(0, 40) || NA,
      currentMode: wmi.VideoModeDescription || NA
    };
  });

  // GPUs vus par WMI mais pas par systeminformation
  for (const w of wmiList) {
    if (!gpus.some(g => g.model === w.Name)) {
      gpus.push({
        model: w.Name || NA, vendor: w.AdapterCompatibility || NA,
        vram: w.AdapterRAM ? Math.round(w.AdapterRAM / 1024 / 1024) + ' Mo' : NA,
        vramDynamic: NA, driverVersion: w.DriverVersion || NA,
        driverDate: w.DriverDate ? fmtDate(wmiDate(typeof w.DriverDate === 'object' ? w.DriverDate.DateTime : w.DriverDate)).split(' ')[0] : NA,
        bus: NA, subDeviceId: NA, status: w.Status || NA,
        refreshRate: w.CurrentRefreshRate ? w.CurrentRefreshRate + ' Hz' : NA,
        pnpId: (w.PNPDeviceID || '').slice(0, 40) || NA,
        currentMode: w.VideoModeDescription || NA
      });
    }
  }

  return {
    hardwareScheduling: hwSched ? (hwSched.HwSchMode === 2 ? 'Actif' : 'Inactif') : NA,
    gpus
  };
}

async function collectMemory({ hardware }) {
  const [mem, layout] = await Promise.all([
    si.mem().catch(() => ({})),
    si.memLayout().catch(() => [])
  ]);
  const [pagefile, autoManaged, topProcs] = await Promise.all([
    psJson(`Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue | Select-Object Name,AllocatedBaseSize,CurrentUsage`),
    ps(`(Get-CimInstance Win32_ComputerSystem).AutomaticManagedPagefile`),
    psJson(`Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ Name=$_.Name; Count=$_.Count; Mb=[math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum/1MB) } } | Sort-Object Mb -Descending | Select-Object -First 8`)
  ]);

  const usedGb = gb(mem.active || mem.used);
  const totalGb = gb(mem.total);
  const installed = (await hardware)?.memory || [];
  const pct = mem.total ? Math.round(((mem.active || mem.used) / mem.total) * 100) : null;

  return {
    totalGb,
    installed: installed.length ? gb(installed.reduce((sum, m) => sum + Number(m.Capacity), 0)) + ' Go' : NA,
    total: totalGb !== NA ? Math.round(totalGb) + ' Go' : NA,
    usage: totalGb !== NA ? `${usedGb}/${totalGb} Go (${pct}%)` : NA,
    free: gb(mem.available) + ' Go disponibles',
    swapTotal: mem.swaptotal ? gb(mem.swaptotal) + ' Go' : NA,
    pagefile: autoManaged === 'True' ? 'Activé (géré par Windows)'
      : (asArray(pagefile).length ? 'Activé (taille personnalisée)' : 'Désactivé'),
    pagefileDetail: asArray(pagefile).map(p => `${p.Name}: ${p.AllocatedBaseSize} Mo alloués, ${p.CurrentUsage} Mo utilisés`).join(' | ') || NA,
    topProcesses: asArray(topProcs).map(p => ({
      name: p.Name || NA,
      count: p.Count || 1,
      mb: p.Mb || 0
    })),
    slots: (layout || []).map((s, i) => ({
      slot: `SLOT ${i + 1}${s.bank ? ' (' + s.bank + ')' : ''}`,
      manufacturer: ramVendor(s.manufacturer),
      partNum: s.partNum || NA,
      serialNum: s.serialNum || NA,
      size: s.size ? gb(s.size, 0) + ' Go' : NA,
      type: s.type || NA,
      clockSpeed: s.clockSpeed ? s.clockSpeed + ' MT/s' : NA,
      formFactor: s.formFactor || NA,
      voltage: s.voltageConfigured ? s.voltageConfigured + ' V' : NA,
      ecc: s.ecc ? 'Oui' : 'Non'
    }))
  };
}

async function collectStorage({ hardware }) {
  const [disks, volumes] = await Promise.all([
    si.diskLayout().catch(() => []),
    si.fsSize().catch(() => [])
  ]);
  const drives = (await hardware)?.drives || [];
  const [physical, partitions] = await Promise.all([
    psJson(`Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object {
      $counter = $null
      try { $counter = $_ | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
      $_ | Select-Object SerialNumber,FriendlyName,MediaType,BusType,HealthStatus,@{Name='Counters';Expression={$counter | Select-Object Temperature,PowerOnHours,StartStopCycleCount,Wear}}
    }`),
    psJson(`Get-Partition -ErrorAction SilentlyContinue | Select-Object DiskNumber,PartitionNumber,DriveLetter,Size,Type,IsBoot,IsSystem`)
  ]);
  const physList = asArray(physical);
  const partList = asArray(partitions);
  const partTypeFr = (t) => ({
    'System': 'Système EFI', 'Recovery': 'Récupération', 'Reserved': 'Réservé (MSR)',
    'Basic': 'Données', 'IFS': 'Données', 'Unknown': 'Inconnu'
  }[t] || t || NA);

  return {
    disks: (disks || []).map(d => {
      const match = matchDisk(d, physList, drives);
      const phys = match.physical || {};
      const rel = phys.Counters || {};
      return {
        name: d.name || phys.FriendlyName || NA,
        type: `${phys.MediaType || d.type || NA}${d.interfaceType ? ' - ' + d.interfaceType : ''}`,
        size: gb(d.size, 0) + ' Go',
        vendor: d.vendor || NA,
        serial: d.serialNum || NA,
        firmware: d.firmwareRevision || NA,
        smartStatus: d.smartStatus && d.smartStatus !== 'unknown' ? d.smartStatus : (phys.HealthStatus || NA),
        temperature: rel.Temperature ? rel.Temperature + ' °C' : NA,
        powerOnHours: rel.PowerOnHours ? Math.round(rel.PowerOnHours) + ' h' : NA,
        startStopCount: rel.StartStopCycleCount || NA,
        wear: rel.Wear != null ? rel.Wear + '%' : NA,
        busType: phys.BusType || NA,
        partitions: partList.filter(p => Number.isInteger(match.number) && p.DiskNumber === match.number).map(p => ({
          label: `${p.DriveLetter && p.DriveLetter !== '\0' ? p.DriveLetter + ': ' : ''}${partTypeFr(p.Type)}`,
          size: p.Size >= 1024 ** 3 ? gb(p.Size, 0) + ' Go' : Math.round(p.Size / 1024 / 1024) + ' Mo',
          boot: p.IsBoot ? 'Démarrage' : (p.IsSystem ? 'Système' : '')
        }))
      };
    }),
    volumes: (volumes || []).map(v => ({
      mount: v.mount || NA,
      fs: v.type || NA,
      size: gb(v.size, 0) + ' Go',
      used: gb(v.used, 0) + ' Go',
      free: gb(v.available, 0) + ' Go libres',
      usePct: v.use != null ? Math.round(v.use) + '%' : NA,
      usePctRaw: v.use != null ? Math.round(v.use) : 0,
      lowSpace: v.use != null && v.use > 90
    }))
  };
}

async function collectDisplays() {
  const gfx = await si.graphics().catch(() => ({ displays: [] }));
  const [edids, params, conns] = await Promise.all([
    psJson(`Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue | Select-Object InstanceName,ManufacturerName,UserFriendlyName,YearOfManufacture,SerialNumberID`),
    psJson(`Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorBasicDisplayParams -ErrorAction SilentlyContinue | Select-Object InstanceName,MaxHorizontalImageSize,MaxVerticalImageSize`),
    psJson(`Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams -ErrorAction SilentlyContinue | Select-Object InstanceName,VideoOutputTechnology`)
  ]);
  const edidList = asArray(edids);
  const paramList = asArray(params);
  const connList = asArray(conns);
  // Codes D3DKMDT_VIDEO_OUTPUT_TECHNOLOGY
  const connectionName = (code) => ({
    0: 'VGA', 1: 'S-Vidéo', 2: 'Composite', 3: 'Composante', 4: 'DVI', 5: 'HDMI',
    6: 'LVDS (interne)', 8: 'D-Jpn', 9: 'SDI', 10: 'DisplayPort', 11: 'DisplayPort (embarqué)',
    12: 'UDI', 13: 'UDI (embarqué)', 14: 'SDTV dongle', 15: 'Miracast (sans fil)',
    16: 'USB / DisplayLink', 2147483648: 'Interne', [-2147483648]: 'Interne'
  }[code]);

  const screens = (gfx.displays || []).map((d, i) => {
    const edid = edidList[i] || {};
    const p = paramList.find(x => x.InstanceName === edid.InstanceName) || paramList[i] || {};
    const conn = connList.find(x => x.InstanceName === edid.InstanceName) || connList[i] || {};
    const wmiConn = connectionName(conn.VideoOutputTechnology);
    let sizeInch = NA;
    if (p.MaxHorizontalImageSize && p.MaxVerticalImageSize) {
      const diagCm = Math.sqrt(p.MaxHorizontalImageSize ** 2 + p.MaxVerticalImageSize ** 2);
      sizeInch = Math.round(diagCm / 2.54) + '"';
    } else if (d.sizeX && d.sizeY) {
      sizeInch = Math.round(Math.sqrt(d.sizeX ** 2 + d.sizeY ** 2) / 2.54) + '"';
    }
    const name = decodeWmiString(edid.UserFriendlyName);
    return {
      model: name !== NA ? name : (d.model || (d.builtin ? 'Écran du PC portable' : NA)),
      manufacturerCode: decodeWmiString(edid.ManufacturerName),
      resolution: d.resolutionX ? `${d.resolutionX} x ${d.resolutionY}` : NA,
      refreshRate: d.currentRefreshRate ? d.currentRefreshRate + ' Hz' : NA,
      connection: wmiConn || (d.builtin ? 'Interne' : (d.connection || NA)),
      main: d.main ? 'Écran principal' : 'Secondaire',
      year: edid.YearOfManufacture || NA,
      size: sizeInch,
      serial: decodeWmiString(edid.SerialNumberID),
      depth: d.pixelDepth ? d.pixelDepth + ' bits' : NA
    };
  });
  return { screens };
}

/* ---------------- Orchestration ---------------- */

const SECTIONS = [
  { key: 'system', label: 'Système & batterie', icon: 'laptop', run: collectSystem },
  { key: 'bios', label: 'BIOS & sécurité firmware', icon: 'chip', run: collectBios },
  { key: 'cpu', label: 'Processeur', icon: 'cpu', run: collectCpu },
  { key: 'graphics', label: 'Cartes graphiques', icon: 'gpu', run: collectGraphics },
  { key: 'memory', label: 'Mémoire RAM', icon: 'ram', run: collectMemory },
  { key: 'storage', label: 'Stockage', icon: 'disk', run: collectStorage },
  { key: 'displays', label: 'Écrans', icon: 'monitor', run: collectDisplays },
  { key: 'windows', label: 'Windows & événements', icon: 'windows', run: collectWindows }
];

async function collectAll(onProgress, signal, readSensors = false, admin = false) {
  const data = {};
  const issues = [];
  const native = {
    admin, signal,
    hardware: runEngine('hardware', signal).catch(() => null),
    sensors: readSensors ? runEngine('sensors', signal).catch(() => null) : null
  };
  for (const [index, section] of SECTIONS.entries()) {
    signal.throwIfAborted();
    const { key, label, icon } = section;
    const event = { key, label, icon, index, total: SECTIONS.length };
    onProgress({ ...event, status: 'running' });
    const limit = AbortSignal.timeout(45000);
    const stop = AbortSignal.any([signal, limit]);
    try {
      const interrupted = new Promise((_, reject) => {
        stop.addEventListener('abort', () => reject(stop.reason), { once: true });
      });
      const value = await Promise.race([
        context.run({ signal: stop }, () => section.run(native)), interrupted
      ]);
      data[key] = value;
      if (!available(key, value)) issues.push(label + ' — informations incomplètes');
    } catch {
      signal.throwIfAborted();
      issues.push(label + (limit.aborted ? ' — délai dépassé' : ' — collecte impossible'));
    }
    onProgress({ ...event, status: available(key, data[key]) ? 'done' : 'partial' });
  }
  if (!(await native.hardware)) issues.push('Moteur natif indisponible — collecte de secours');
  if (admin && !data.bios?.adminVerified) issues.push('TPM et démarrage sécurisé non vérifiés.');
  if (readSensors && !Number.isFinite((await native.sensors)?.celsius)) issues.push('Capteur CPU Package indisponible');
  if (!data.windows?.audit?.files?.length) issues.push('Signatures des fichiers Windows non vérifiées.');
  const normalized = normalize(data);
  return { data: normalized, issues, notes: findings(normalized) };
}

/* ---------------- Analyse d'occupation disque (à la demande) ---------------- */

/*
 * Mesure ce qui occupe l'espace du volume système : grands dossiers racine,
 * dossiers du profil utilisateur et applications installées les plus lourdes.
 * Lancé uniquement sur demande depuis l'interface (opération coûteuse).
 */
async function analyzeStorage(drive = 'C:') {
  const [rootDirs, userDirs, apps, volume] = await Promise.all([
    psJson(`
      $items = @()
      foreach ($d in @('Windows','Program Files','Program Files (x86)','ProgramData','Users')) {
        $p = Join-Path '${drive}\\' $d
        if (Test-Path $p) {
          $s = (Get-ChildItem $p -Recurse -Force -File -ErrorAction SilentlyContinue |
                Measure-Object Length -Sum).Sum
          $items += [pscustomobject]@{ Name=$d; Bytes=[int64]$s }
        }
      }
      $items
    `, 240000),
    psJson(`
      $items = @()
      foreach ($d in @('Downloads','Documents','Pictures','Videos','Music','Desktop','AppData')) {
        $p = Join-Path $env:USERPROFILE $d
        if (Test-Path $p) {
          $s = (Get-ChildItem $p -Recurse -Force -File -ErrorAction SilentlyContinue |
                Measure-Object Length -Sum).Sum
          $items += [pscustomobject]@{ Name=$d; Bytes=[int64]$s }
        }
      }
      $items
    `, 240000),
    psJson(`
      $keys = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
                'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
                'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')
      Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -and $_.EstimatedSize -gt 0 -and -not $_.SystemComponent } |
        Sort-Object EstimatedSize -Descending | Select-Object -First 15 |
        ForEach-Object { [pscustomobject]@{ Name=$_.DisplayName; Publisher=$_.Publisher; Bytes=[int64]$_.EstimatedSize * 1024 } }
    `, 60000),
    si.fsSize().catch(() => [])
  ]);

  const vol = (volume || []).find(v => v.mount === drive);
  if (!vol || !rootDirs) throw new Error('Données d’occupation indisponibles ou analyse trop longue.');
  const toMo = (b) => Math.round((b || 0) / 1024 / 1024);
  const mapItems = (list) => asArray(list)
    .map(i => ({ name: i.Name || NA, mb: toMo(i.Bytes), publisher: i.Publisher || null }))
    .filter(i => i.mb > 0)
    .sort((a, b) => b.mb - a.mb);

  const folders = mapItems(rootDirs);
  const totalMb = toMo(vol.size);
  const usedMb = toMo(vol.used);
  const measuredMb = folders.reduce((a, f) => a + f.mb, 0);
  const otherMb = Math.max(0, usedMb - measuredMb);

  return {
    drive,
    totalMb,
    usedMb,
    freeMb: toMo(vol.available),
    usePct: vol.use != null ? Math.round(vol.use) : null,
    folders: otherMb > 0 ? [...folders, { name: 'Autres fichiers', mb: otherMb }] : folders,
    userFolders: mapItems(userDirs),
    apps: mapItems(apps)
  };
}

module.exports = { collectAll, SECTIONS, analyzeStorage };
