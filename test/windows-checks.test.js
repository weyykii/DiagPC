const test = require('node:test');
const assert = require('node:assert/strict');
const { liquidCooling, windowsWarnings } = require('../src/windows-checks');
const { findings, normalize } = require('../src/diagnostic');
const { publicData } = require('../src/sanitize');

test('Watercooling USB identifié sans exposer le numéro de série', () => {
  const id = 'USB\\VID_1B1C&PID_0C22\\PRIVATE';
  assert.equal(liquidCooling([id, id.toLowerCase()]), 'Corsair Hydro H150i Pro XT');
  assert.equal(liquidCooling(['USB\\VID_1E71&PID_3012\\PRIVATE']), 'NZXT Kraken Elite RGB 2024');
  assert.equal(liquidCooling(['USB\\VID_1B1C&PID_0C2A', 'AIO_PUMP', 'USB\\VID_1B1C&PID_0C220']), '');
});
test('Une signature absente ou inconnue ne suffit pas à conclure à une altération', () => {
  assert.deepEqual(windowsWarnings(null), []);
  assert.deepEqual(windowsWarnings({files:['Valid','NotSigned','NotTrusted','UnknownError'].map(status => ({status}))}), []);
});
test('Alertes locales de sécurité et filtrage lors du partage', () => {
  const audit = {files:[{name:'cmd.exe',status:'HashMismatch'}],uac:1,consent:0,updates:1};
  const data = normalize({windows:{audit,firewall:'Public: Inactif'},system:{liquidCooling:'USB'}});
  const result = findings(data);
  assert.equal(result.length,4);
  assert.match(result.join(' '),/cmd\.exe/);
  assert.equal(publicData(data).data.windows.audit,undefined);
  assert.equal(publicData(data).data.system.liquidCooling,undefined);
});

test('Windows fournit les sept états de signature sans réparation', {skip: process.platform !== 'win32'}, () => {
  const { auditScript } = require('../src/windows-checks');
  const { execFileSync } = require('node:child_process');
  const script = '& { ' + auditScript + ' } | ConvertTo-Json -Depth 4 -Compress';
  const json = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand',
    Buffer.from(script, 'utf16le').toString('base64')], {encoding:'utf8',timeout:45000});
  const audit = JSON.parse(json);
  assert.equal(audit.files.length, 7);
  assert.ok(audit.files.some(file => file.status === 'Valid'));
});
