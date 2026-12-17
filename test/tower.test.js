const test = require('node:test');
const assert = require('node:assert/strict');
const { machineKind } = require('../renderer/js/machine-art');

const gaming = { gpus: [{model:'Intel UHD'}, {model:'NVIDIA GeForce RTX 4070'}] };
test('Un PC portable gamer reste un portable, même avec une carte dédiée', () => {
  for (const system of [{type:'PC Portable'}, {chassis:'Notebook'}, {battery:{percent:'61%'}}]) {
    assert.equal(machineKind({system, graphics:gaming}), 'laptop-gaming');
  }
});
test('Les cartes Micro-Star et Mini-ITX peuvent équiper une tour', () => {
  for (const motherboard of ['Micro-Star International B650', 'ASUS ROG Mini-ITX']) {
    assert.equal(machineKind({system:{type:'PC Fixe',motherboard},graphics:gaming}), 'tower-gaming');
  }
  assert.equal(machineKind({system:{model:'Mini PC'},graphics:gaming}), 'mini');
  assert.equal(machineKind({system:{type:'PC Fixe'}}), 'tower');
});
