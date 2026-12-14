const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildReportHtml } = require('../src/report');
const { publicData, publicMeta } = require('../src/sanitize');
const { normalize, findings, matchDisk } = require('../src/diagnostic');
const { openHistory } = require('../src/history');

const sample = fs.readFileSync(path.join(__dirname, '../dev/mock-data.js'), 'utf8');
const fixture = JSON.parse(sample.slice(sample.indexOf('{'), sample.lastIndexOf('}') + 1));
const meta = { id: 'TEST_PRIVATE_ID', date: new Date().toISOString(), durationSec: 3, appVersion: '2' };

for (const key of Object.keys(normalize())) {
  test('Rapports utilisables après échec de ' + key, () => {
    const data = { ...fixture, [key]: { error: 'WMI' } };
    const local = buildReportHtml(meta, data);
    const shared = buildReportHtml(publicMeta(meta), publicData(data).data, { isPublic: true });
    assert.match(local, /Rapport diagPC/);
    assert.match(shared, /Rapport partagé/);
    for (const html of [local, shared]) {
      assert.doesNotMatch(html, /undefined|NaN|€|Estimation de valeur/);
    }
  });
}

test('Confidentialité des nouveaux champs et des données imbriquées', () => {
  const input = structuredClone(fixture);
  input.system.serial = 'TEST_PRIVATE_SERIAL';
  input.windows.registeredUser = 'TEST_PRIVATE_USER';
  input.future = 'TEST_PRIVATE_FUTURE';
  input.memory.slots[0].newValue = 'TEST_PRIVATE_MODULE';
  input.storage.disks[0].serial = 'TEST_PRIVATE_DISK';
  const safe = publicData(input).data;
  assert.doesNotMatch(JSON.stringify(safe), /TEST_PRIVATE/);
  assert.doesNotMatch(buildReportHtml(publicMeta(meta), safe, { isPublic: true }), /TEST_PRIVATE/);
  assert.match(buildReportHtml(meta, input), /TEST_PRIVATE_SERIAL/);
  assert.equal(safe.cpu.brand, input.cpu.brand);
});

test('Les relevés de disque résistent aux changements d’ordre et aux doublons', () => {
  const drives = [{ Index: 5, SerialNumber: 'abc' }];
  const a = { SerialNumber: 'ABC' };
  const b = { SerialNumber: 'XYZ' };
  const disk = { serialNum: ' abc ' };
  assert.deepEqual(matchDisk(disk, [b, a], drives), { physical: a, number: 5 });
  assert.equal(matchDisk(disk, [a, a], drives).physical, undefined);
  assert.deepEqual(matchDisk({}, [b], drives), {});
});

test('Alertes de stockage et batterie, données inconnues neutres', () => {
  assert.deepEqual(findings(normalize()), []);
  const data = normalize({
    system: { battery: { health: '55%' } },
    storage: { disks: [{ smartStatus: 'Unhealthy', name: 'SSD' }] }
  });
  assert.equal(findings(data).length, 2);
});

test('Migration, sauvegarde, réouverture et suppression de l’historique', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'diag-history.json'), '[{"id":"old"}]');
  const codec = { encryptString: str => Buffer.from(str), decryptString: bytes => bytes.toString() };
  const first = openHistory(dir, codec);
  first.save({ meta, data: fixture });
  first.link(meta.id, { url: 'https://example.invalid/r/test' });
  assert.equal(first.list()[0].url, 'https://example.invalid/r/test');
  first.remove('old');
  first.close();
  const next = openHistory(dir, codec);
  assert.deepEqual(next.read(meta.id), { meta, data: fixture });
  for (let i = 0; i < 50; i++) next.save({ meta: { ...meta, id: String(i) }, data: fixture });
  assert.equal(next.list().length, 50);
  assert.equal(next.read(meta.id), null);
  next.remove('49');
  assert.equal(next.read('49'), null);
  next.close();
});

test('Le rapport partageable embarque une illustration adaptée sans identifiant privé', () => {
  for (const [type, label] of [['PC Fixe', 'Carte mère'], ['PC Portable', 'PC portable']]) {
    const data = publicData({ system: { type, model: 'Exemple', serial: 'TEST_PRIVATE_SERIAL' } }).data;
    const html = buildReportHtml(publicMeta(meta), data, { isPublic: true });
    assert.ok(html.includes('<figcaption>Illustration · ' + label + '</figcaption>'));
    assert.match(html, /<figure[^>]*>\s*<svg/);
    assert.doesNotMatch(html, /TEST_PRIVATE/);
  }
});
