// Device matches from liquidctl drivers kraken2, kraken3, hydro_platinum and
// asetek_pro. A generic fan controller does not establish a liquid cooler.
const coolers = {
  '1E71': {
    '170E':'NZXT Kraken X (X42/X52/X62/X72)', '1715':'NZXT Kraken M22',
    '2007':'NZXT Kraken X (X53/X63/X73)', '2014':'NZXT Kraken X (X53/X63/X73)',
    '3008':'NZXT Kraken Z (Z53/Z63/Z73)', '300C':'NZXT Kraken Elite 2023',
    '300E':'NZXT Kraken 2023', '3012':'NZXT Kraken Elite RGB 2024', '3014':'NZXT Kraken Plus 2024'
  },
  '1B1C': {
    '0C12':'Corsair Hydro H150i Pro', '0C13':'Corsair Hydro H115i Pro', '0C15':'Corsair Hydro H100i Pro',
    '0C17':'Corsair Hydro H115i Platinum', '0C18':'Corsair Hydro H100i Platinum',
    '0C19':'Corsair Hydro H100i Platinum SE', '0C29':'Corsair Hydro H60i Pro XT',
    '0C20':'Corsair Hydro H100i Pro XT','0C21':'Corsair Hydro H115i Pro XT',
    '0C22':'Corsair Hydro H150i Pro XT', '0C35':'Corsair iCUE H100i Elite RGB',
    '0C36':'Corsair iCUE H115i Elite RGB', '0C37':'Corsair iCUE H150i Elite RGB'
  }
};

function liquidCooling(ids) {
  const names = new Set();
  for (const id of ids) {
    const match = /^USB\\VID_([A-F0-9]{4})&PID_([A-F0-9]{4})(?:[&\\]|$)/.exec(String(id).toUpperCase());
    const model = match && coolers[match[1]]?.[match[2]];
    if (model) names.add(model);
  }
  return [...names].join(', ');
}

// Keep all reads local and bounded. In particular, never infer a modification
// from an unavailable certificate chain or from an unsigned catalog file.
const auditScript = String.raw`
  # A parent running PowerShell 7 can pass incompatible module paths to Windows PowerShell.
  $env:PSModulePath = Join-Path $PSHOME 'Modules'
  Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction SilentlyContinue
  $sys = [Environment]::SystemDirectory
  $files = foreach ($name in 'ntoskrnl.exe','kernel32.dll','ntdll.dll','winlogon.exe','lsass.exe','services.exe','cmd.exe') {
    $status = 'Unknown'
    try {
      $sig = Get-AuthenticodeSignature -LiteralPath (Join-Path $sys $name) -ErrorAction Stop
      $status = [string]$sig.Status
    } catch {}
    [pscustomobject]@{ name=$name; status=$status }
  }
  $uac = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -ErrorAction SilentlyContinue
  $wu = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' -ErrorAction SilentlyContinue
  $svc = Get-Service -Name wuauserv -ErrorAction SilentlyContinue
  [pscustomobject]@{ files=@($files); uac=$uac.EnableLUA; consent=$uac.ConsentPromptBehaviorAdmin;
    updates=$wu.NoAutoUpdate; service=[string]$svc.StartType }
`;

function windowsWarnings(audit) {
  if (!audit) return [];
  const notes = [];
  const changed = audit.files?.filter(f => f.status === 'HashMismatch').map(f => f.name) || [];
  if (changed.length) notes.push('Signature incohérente pour ' + changed.join(', ') +
    '. Fichier modifié ou endommagé. Vérifiez Windows avec sfc /verifyonly.');
  if (audit.uac === 0) notes.push('Contrôle de compte utilisateur désactivé. Vérifiez les paramètres de sécurité Windows.');
  else if (audit.uac === 1 && audit.consent === 0) notes.push('Élévation automatique sans confirmation pour les administrateurs. Vérifiez la stratégie UAC.');
  if (audit.service === 'Disabled' || audit.updates === 1)
    notes.push('Mises à jour automatiques désactivées. Vérifiez Windows Update ou la stratégie de votre organisation.');
  return notes;
}
module.exports = { liquidCooling, auditScript, windowsWarnings };
