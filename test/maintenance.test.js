const test = require('node:test');
const assert = require('node:assert/strict');

test('Maintenance lit les GUID, protège le Mode Jeu actif et distingue les échecs', async t => {
  let game = '1';
  let plan = 'Schéma : 381B4222-F694-41F0-9685-FF5BB260DF2E (Normal)';
  let writes = 0;
  t.mock.method(require('child_process'), 'execFile', (_, args, options, done) => {
    const script = Buffer.from(args.at(-1), 'base64').toString('utf16le');
    if (script.includes('Set-ItemProperty')) {
      writes++;
      game = '1';
    }
    const value = script.includes('powercfg') ? plan : game;
    if (value == null) return done(new Error('Lecture impossible'));
    done(null, value);
  });
  t.mock.method(require('systeminformation'), 'mem', async () => null);
  const { getOptimizationStates, runOptimization } = require('../src/optimizations');
  const normal = await getOptimizationStates();
  assert.equal(normal.powerPlanIsBalanced, true);
  assert.equal(normal.powerPlanIsHigh, false);
  assert.equal((await runOptimization('enableGameMode')).ok, true);
  assert.equal(writes, 0);
  game = '0';
  assert.equal((await runOptimization('enableGameMode')).ok, true);
  assert.equal(writes, 1);
  game = plan = null;
  const unknown = await getOptimizationStates();
  assert.equal(unknown.powerPlanIsHigh, null);
  assert.equal(unknown.gameMode, null);
  assert.equal((await runOptimization('enableGameMode')).ok, false);
  assert.equal(writes, 1);
});
