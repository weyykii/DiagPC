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

const { cases, suggestedCase, spring } = require('../renderer/js/tower-motion');

test('Huit boîtiers et un choix stable lié au matériel', () => {
  assert.equal(new Set(cases.map(item => item.style)).size, 8);
  assert.equal(suggestedCase({motherboard:'B650M GAMING'}), 'compact');
  assert.equal(suggestedCase({model:'O11 Dynamic'}), 'panorama');
  assert.equal(suggestedCase({model:'Fractal Design North'}), 'wood');
  assert.equal(suggestedCase({model:'Core P3'}), 'open');
  const data = {model:'PC', motherboard:'B550'};
  assert.equal(suggestedCase(data),suggestedCase({...data}));
  assert.ok(cases.some(item=>item.style===suggestedCase(data)));
});

test('Le zoom part doucement et conserve son mouvement quand la cible change', () => {
  const update=spring(1);
  const first=update(1.58,1/60);
  assert.ok(first>1 && first<1.01);
  const middle=update(1.58,.2);
  assert.ok(middle>1.1 && middle<1.48);
  assert.ok(update(1,1/120)>middle);
  assert.ok(Math.abs(update(1,2)-1)<.001);
  assert.equal(update(1.58,Infinity),1.58);
});

test('La trajectoire reste identique à 30, 60 ou 120 images par seconde', () => {
  function sample(fps) {
    const update=spring(1);
    let value;
    for(let i=0;i<fps/2;i++) value=update(1.58,1/fps);
    return value;
  }
  assert.ok(Math.abs(sample(30)-sample(120))<1e-8);
  assert.ok(Math.abs(sample(60)-sample(120))<1e-8);
});
