// Assets (js/lib/assets.js): one tagged list of what a project can put on a
// stage; props made from pictures; props held in a scenario; sharing.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const KIT = path.join(__dirname, '..');
const A = require('../js/lib/assets'), ML = require('../js/lib/medialib'), SC = require('../js/lib/scenario'), C = require('../js/lib/config'), G = require('../js/lib/golzar');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-assets-')));
const project = (name) => {
  const d = path.join(tmp, name); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'morshed.config.js'), `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  return path.join(d, 'morshed.config.js');
};
// A 2x4 PNG, and an SVG of plain paths.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAAECAIAAAArjXluAAAAEElEQVR4nGP40KAARAzYKAC1nAyBuxnhNwAAAABJRU5ErkJggg==', 'base64');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path d="M0 0 L100 0 L100 50 L0 50 Z" fill="#A64732"/></svg>';
try {
  const cf = project('one');
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  ML.put(cf, 'lamp.png', PNG); ML.put(cf, 'night-sky.svg', Buffer.from(SVG)); ML.put(cf, 'ding.wav', Buffer.from('RIFF'));

  // ---- the list, tags, kinds, search
  assert.deepStrictEqual(A.list(cf).map((a) => [a.id, a.kind, a.label]), [['char:pip', 'character', 'Pip'], ['file:lamp.png', 'picture', 'Lamp'], ['file:night-sky.svg', 'picture', 'Night sky'], ['file:ding.wav', 'sound', 'Ding']].map((x) => (x[0] === 'char:pip' ? ['char:pip', 'character', A.list(cf)[0].label] : x)));
  A.set(cf, 'night sky', { kind: 'backdrop', tags: 'Night,  outside,night', note: 'for the street' });
  const night = A.find(cf, 'night-sky.svg');
  assert.deepStrictEqual([night.kind, night.tags], ['backdrop', ['night', 'outside']]);
  assert.deepStrictEqual(A.search(A.list(cf), { q: 'street night' }).map((a) => a.key), ['night-sky.svg'], 'words are looked for in tags and notes');
  A.set(cf, 'lamp.png', { addTags: ['light'], of: 'pip' });
  A.set(cf, 'lamp.png', { addTags: 'street', removeTags: 'nothing' });
  assert.deepStrictEqual(A.find(cf, 'library:lamp.png').tags, ['light', 'street']);
  assert.throws(() => A.set(cf, 'lamp.png', { kind: 'prop' }), /make a prop from it/);
  assert.throws(() => A.set(cf, 'ding.wav', { kind: 'backdrop' }), /can be sound/);
  assert.throws(() => A.set(cf, 'pip', { of: 'pip' }), /belong to itself/);
  assert.throws(() => A.find(cf, 'nope'), /no asset called nope/);

  // ---- props: from a picture, from plain paths, and blank
  const lamp = A.makeProp(cf, { name: 'lamp', from: 'file:lamp.png' });
  assert.strictEqual(lamp.dir, 'characters/lamp');
  const ch = (n) => C.load(cf).characters.find((c) => c.name === n);
  const rig = C.readRig(ch('lamp')), body = rig.views.front;
  assert.match(body.children[0].image, /^data:image\/png;base64,/, 'the picture is in the rig');
  assert.deepStrictEqual([A.find(cf, 'char:lamp').kind, A.find(cf, 'char:lamp').tags, A.find(cf, 'char:lamp').of], ['prop', ['light', 'street'], 'pip'], 'the picture\u2019s tags and owner come along');
  assert.match(A.stillOf(C.load(cf), ch('lamp')), /<image /);
  A.makeProp(cf, { name: 'sign', from: 'night sky' });
  const sign = C.readRig(ch('sign')).views.front.children[0];
  assert.ok(!sign.image && sign.paint.fill === '#A64732', 'plain paths stay paths, to edit');
  A.makeProp(cf, { name: 'crate' });
  assert.throws(() => A.makeProp(cf, { name: 'crate' }), /already/);
  const before = fs.readFileSync(cf, 'utf8');
  assert.throws(() => A.makeProp(cf, { name: 'bad', file: 'x.png', data: Buffer.from('not a picture at all, just words') }), /can.t be read|failed/);
  assert.strictEqual(fs.readFileSync(cf, 'utf8'), before, 'nothing half-added');
  // The parts folder's drawing gives the same shape back (the studio's edits are read from it).
  const back = require('../js/lib/pathdata').shapesOf(fs.readFileSync(path.join(path.dirname(ch('lamp').rig), 'parts', 'body.svg'), 'utf8'), (p) => p, 1);
  assert.match(back[0].image, /^data:image\/png/);
  // The project's views aren't asked of a prop.
  assert.deepStrictEqual(require('../js/lib/project').check(cf, { views: { required: ['front', 'left'] } }).filter((c) => c.missing.length).map((c) => c.character).filter((n) => n !== 'pip'), []);

  // ---- in a hand
  let s = SC.write(cf, SC.blank('show'));
  for (const n of ['pip', 'lamp']) s = SC.apply(s, { do: 'actor-add', character: n });
  const hand = SC.handOf(cf, 'pip', 'R');
  assert.ok(hand.part.length >= 1, 'a hand or forearm in its views');
  s = SC.apply(s, { do: 'hold', id: 'lamp', by: 'pip', ...hand, t: 1, to: 4, dx: 5 });
  assert.throws(() => SC.apply(s, { do: 'hold', id: 'pip', by: 'lamp', part: 'body' }), /held by/);
  assert.throws(() => SC.apply(s, { do: 'hold', id: 'lamp', by: 'pip', part: 'x', t: 3, to: 2 }), /ends after/);
  s = SC.write(cf, s);
  assert.ok(!SC.check(cf, s).some((w) => /hold/.test(w)), SC.check(cf, s).join('; '));
  assert.deepStrictEqual(SC.apply(s, { do: 'shift', t: 0, by: 2 }).actors[1].holds.map((h) => [h.t, h.to]), [[3, 6]]);
  assert.strictEqual(SC.apply(s, { do: 'actor-set', id: 'pip', values: { id: 'sam' } }).actors[1].holds[0].by, 'sam');
  assert.ok(!SC.apply(s, { do: 'actor-rm', id: 'pip' }).actors[0].holds);
  // Placed inside another scenario, its holder and times follow.
  require('../js/runtime/scenario.js');
  const ex = globalThis.morshed.scenario.expand({ width: 1920, height: 1080, duration: 20, nests: [{ id: 'n', scenario: 'show', t: 5 }], nested: { show: s } });
  assert.deepStrictEqual([ex.actors[1].holds[0].by, ex.actors[1].holds[0].t], ['n/pip', 6]);
  // The assistant: tags in its prompt, and a hold without a part finds the hand.
  const SA = require('../js/lib/scenarioassist'), items = A.list(cf);
  const p = SA.prompt({ scenario: s, others: [], characters: [{ name: 'lamp', states: ['idle'], kind: 'prop', tags: ['street'] }], media: items.filter((x) => x.file) }, 'hi');
  assert.match(p, /lamp \(a prop\) \[street\]/); assert.match(p, /backdrop, Night sky \[night, outside\]/); assert.match(p, /"do":"hold"/);
  const an = SA.normalize({ reply: '', changed: true, ops_json: JSON.stringify([{ do: 'hold', id: 'lamp', by: 'pip', hand: 'L', t: 2 }]) }, s, { apply: SC.apply, normalize: SC.normalize, handOf: (c, side) => SC.handOf(cf, c, side) });
  assert.deepStrictEqual(an.errors, []); assert.strictEqual(an.scenario.actors[1].holds.length, 2);

  // ---- sharing: a character with what belongs to it, a scenario with its tags
  const two = project('two');
  const r = G.importPackage(two, G.exportChar(C.load(cf), ch('pip'), { history: false }).data, {});
  assert.ok(r.notes.some((n) => /lamp came along/.test(n)), r.notes.join('; '));
  assert.deepStrictEqual(A.list(two).filter((a) => a.of === 'pip').map((a) => [a.id, a.tags]), [['char:lamp', ['light', 'street']], ['file:lamp.png', ['light', 'street']]]);
  assert.strictEqual(A.find(two, 'char:lamp').kind, 'prop');
  const three = project('three');
  s = SC.write(cf, SC.apply(s, { do: 'set', values: { backdrop: '../_library/night-sky.svg' } }));
  SC.importHatami(three, SC.exportHatami(cf, 'show').data);
  assert.deepStrictEqual([A.find(three, 'night-sky.svg').kind, A.find(three, 'char:lamp').kind], ['backdrop', 'prop']);

  // ---- keys and removal
  require('../js/lib/charkey').rekey(cf, C.load(cf), ch('pip'), 'pop');
  assert.deepStrictEqual([A.find(cf, 'lamp.png').of, A.find(cf, 'char:lamp').of], ['pop', 'pop']);
  ML.replace(cf, 'lamp.png', Buffer.from(SVG), 'new.svg');
  assert.deepStrictEqual(A.find(cf, 'lamp.svg').tags, ['light', 'street'], 'another type of file keeps what was said');
  require('../js/lib/project').removeCharacter(cf, 'crate');
  assert.ok(!A.read(cf)['char:crate']);
  ML.remove(cf, 'lamp.svg');
  assert.ok(!Object.keys(A.read(cf)).some((k) => k.startsWith('file:lamp')));

  // ---- the command
  const run = (...a) => { const x = spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), ...a], { cwd: path.dirname(cf), encoding: 'utf8' }); return { ok: x.status === 0, out: x.stdout + x.stderr }; };
  assert.match(run('assets', 'outside').out, /backdrop +night-sky.svg/);
  assert.match(run('assets', 'tag', 'sign', 'street').out, /\[.*street.*\]/);
  assert.ok(JSON.parse(run('assets', 'list', '--kind', 'prop', '--json').out).every((a) => a.kind === 'prop'));
  assert.ok(!run('assets', '--nope').ok, 'an unknown flag is refused');
  console.log('ok: assets are listed, tagged, searched, made into props, held and shared');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
