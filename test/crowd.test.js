// Crowds, looks and time on the stage in scenarios: the operations, the actors a
// crowd stands for, and (with Chromium) the player's picture of a moment.
//   node test/crowd.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SC = require('../js/lib/scenario');
require('../js/runtime/scenario.js');
const RT = globalThis.morshed.scenario;
const ap = (s, ...ops) => ops.reduce((x, o) => SC.apply(x, o), s);

// A crowd: rows of one character, the same each time.
let s = ap(SC.blank('march', { width: 1000, height: 800, duration: 6 }), { do: 'crowd-add', id: 'many', character: 'tri', width: 100, state: 'walk',
  values: { rows: 4, gap: 100, speed: 120, seed: 3, 'near.y': 700, 'near.from': 0, 'near.to': 900, 'far.y': 300, 'far.scale': 0.5, 'far.opacity': 0.4, exit: { state: 'jump', for: 1, drop: 200, blur: 2 } } });
const c = s.crowds[0], all = RT.crowd(c, s);
assert.deepStrictEqual(all, RT.crowd(JSON.parse(JSON.stringify(c)), s), 'the same settings give the same crowd');
assert.notDeepStrictEqual(all, RT.crowd({ ...c, seed: 4 }, s));
assert.ok(all.length > 20 && all.every((a) => a.crowd === 'many' && a.character === 'tri'));
const rows = RT.rowsOf(c, 1000, 800);
assert.deepStrictEqual([rows.length, rows[0].y, rows[3].y, rows[0].scale, rows[3].scale, rows[3].opacity], [4, 700, 300, 1, 0.5, 0.4]);
assert.ok(rows[0].y - rows[1].y > rows[2].y - rows[3].y, 'far rows are closer together');
assert.ok(new Set(all.map((a) => a.clips[0].from)).size > all.length / 2, 'out of step');
const gone = all.find((a) => a.clips.length === 2);
assert.strictEqual(gone.clips[1].state, 'jump');
assert.strictEqual(gone.span[1], gone.keys.opacity[1][0], 'off the stage once it has faded');
assert.strictEqual(RT.crowd({ ...c, speed: 0 }, s).every((a) => !a.keys.x), true, 'a standing crowd stays put');
assert.strictEqual(RT.expand(s).actors.length, all.length);
assert.throws(() => ap(s, { do: 'actor-add', character: 'tri', id: 'many' }), /already/);
assert.throws(() => ap(s, { do: 'crowd-set', id: 'many', values: { 'near.colour': 1 } }), /near has/);
assert.throws(() => ap(s, { do: 'crowd-set', id: 'none', values: {} }), /no crowd/);
s = ap(s, { do: 'crowd-set', id: 'many', values: { id: 'few', rows: 1, exit: null, colors: { coat: 'red' } } });
assert.deepStrictEqual([s.crowds[0].id, s.crowds[0].exit, s.crowds[0].colors], ['few', undefined, { coat: 'red' }]);
const n = RT.crowd(s.crowds[0], s).length, split = ap(s, { do: 'crowd-split', id: 'few' });
assert.deepStrictEqual([split.crowds.length, split.actors.length, split.actors[0].group], [0, n, 'few']);
assert.strictEqual(ap(s, { do: 'crowd-rm', id: 'few' }).crowds.length, 0);

// An actor's look and when it's there.
let t = ap(SC.blank('looks', { duration: 5 }), { do: 'actor-add', character: 'tri', id: 'pip', state: 'idle' }, { do: 'actor-add', character: 'lamp', id: 'lamp' },
  { do: 'actor-set', id: 'pip', values: { blur: 2, bright: 0.5, glow: 0.4, glowColor: '#ffaa00', colors: { coat: 'red' }, from: 1, until: 4, group: 'leads' } },
  { do: 'clip', actor: 'pip', t: 2, state: 'walk', from: 0.4, speed: 0.5 },
  { do: 'key', target: 'pip', prop: 'color:coat', t: 2, value: 'red' }, { do: 'key', target: 'pip', prop: 'y', t: 2, value: 5, ease: 'fall' },
  { do: 'hold', id: 'lamp', by: 'pip', part: ['handR'], t: 0, hang: true });
const pip = t.actors[0];
assert.deepStrictEqual([pip.span, pip.group, pip.colors, pip.glowColor], [[1, 4], 'leads', { coat: 'red' }, '#ffaa00']);
assert.deepStrictEqual(pip.clips[1], { t: 2, state: 'walk', from: 0.4, speed: 0.5 });
assert.strictEqual(t.actors[1].holds[0].hang, true);
t = ap(t, { do: 'hold-set', id: 'lamp', i: 0, values: { hang: false } }, { do: 'actor-set', id: 'pip', values: { from: '', until: '', colors: { coat: '' }, group: '' } });
assert.deepStrictEqual([t.actors[1].holds[0].hang, t.actors[0].span, t.actors[0].colors, t.actors[0].group], [undefined, undefined, undefined, undefined]);
assert.throws(() => ap(t, { do: 'actor-set', id: 'pip', values: { from: 3, until: 2 } }), /leaves after/);
assert.strictEqual(RT.sample([[0, 0, 'fall'], [2, 100]], 1, 0), 25, 'a drop starts slowly');
// Colours blend between keys.
const slot = { colors: ['#000000'], options: { red: ['#ff0000'], blue: ['#0000ff'] } };
const at = (x) => RT.colorsAt(slot, [[0, 'red', 'linear'], [2, 'blue']], x)[0];
assert.notStrictEqual(at(1), at(0)); assert.notStrictEqual(at(1), at(2));

(async () => {
  // From the command line: a crowd, and many changes in one save (all or none).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-crowd-'));
  const cfg = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cfg, `module.exports = { ...require(${JSON.stringify(path.join(ROOT, 'js/presets/biped'))}), characters: [], out: 'build' };\n`);
  const run = async (...a) => { const log = console.log; let out = ''; console.log = (...x) => { out += x.join(' ') + '\n'; }; try { await SC.cmd([...a, '--config', cfg]); } finally { console.log = log; } return out; };
  await run('new', 'show', '--duration', '3');
  await run('crowd', 'show', 'add', 'tri', '--id', 'many', '--state', 'walk', '--rows', '3', '--near', 'y=900,scale=1', '--far', 'y=500,scale=0.4');
  assert.match(await run('show', 'show'), /crowd many: 3 rows of tri, walk/);
  await assert.rejects(run('apply', 'show', '[{"do":"actor-add","character":"tri","id":"a"},{"do":"actor-set","id":"b","values":{"x":1}}]'), /change 2[\s\S]*nothing was saved/);
  assert.strictEqual(JSON.parse(await run('show', 'show', '--json')).scenario.actors.length, 0);
  await run('apply', 'show', '[{"do":"actor-add","character":"tri","id":"a"},{"do":"actor-set","id":"a","values":{"x":1}}]');
  assert.strictEqual(JSON.parse(await run('show', 'show', '--json')).scenario.actors[0].x, 1);
  fs.rmSync(tmp, { recursive: true, force: true });

  const R = require('../js/lib/render'), pw = R.find('playwright-core', ROOT);
  if (!pw) { console.log('crowd: ok (the player skipped: run `morshed render --setup` to test it)'); return; }
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage();
    // A little character: one arm that turns, in two animations that pass 100 degrees.
    const kf = (name, a, b) => `@keyframes ${name}{0%{rotate:${a}deg}100%{rotate:${b}deg}} .rk-t[data-state="${name}"] .p-arm{animation:${name} 1s linear 1 forwards}`;
    const art = { css: `${kf('up', 0, 100)} ${kf('over', 100, 140)}`, svg: '<svg class="rk-t" viewBox="0 0 100 100" data-state="up"><g class="p-arm"><rect width="10" height="40" fill="var(--rk-c-coat-0, #000)"/></g></svg>', meta: { name: 't', states: ['up', 'over'], inputs: {}, anchor: 'bottom', blendMs: 200, colors: { coat: slot } } };
    await page.setContent('<div id="st"></div>');
    for (const f of ['morshed.js', 'scenario.js']) await page.addScriptTag({ path: path.join(ROOT, 'js/runtime', f) });
    const got = await page.evaluate((a) => {
      morshed.art = { t: a };
      const mk = (spec) => morshed.scenario(document.getElementById('st'), { width: 400, height: 300, duration: 4, overlays: [], markers: [], captions: [], audio: [], camera: { keys: {} }, ...spec }, {});
      const actor = (x) => ({ id: 'a', character: 't', x: 100, y: 200, width: 100, keys: {}, inputs: {}, clips: [{ t: 0, state: 'up' }, { t: 1, state: 'over' }], ...x });
      const turn = (sc) => { const m = sc.byId.get('a').inner.querySelector('.p-arm').getCTM(); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); };
      const out = {};
      let sc = mk({ actors: [actor()] });
      out.turns = [0.5, 0.99, 1.02, 1.05, 1.1, 1.15, 1.19, 1.5].map((t) => { sc.seek(t); return turn(sc); });
      out.back = [1.5, 1.1, 0.99].map((t) => { sc.seek(t); return turn(sc); });
      sc.destroy();
      sc = mk({ actors: [actor({ clips: [{ t: 0, state: 'up', from: 0.5, speed: 0.5 }], span: [0.5, 2], blur: 2, bright: 0.5, glow: 0.5, colors: { coat: 'red' } })] });
      const A = sc.byId.get('a');
      sc.seek(0.2); out.before = A.box.childElementCount;
      sc.seek(1); out.mid = turn(sc); out.fx = A.box.style.filter; out.halo = !!A.box.querySelector('.rk-glow'); out.coat = getComputedStyle(A.inner.querySelector('rect')).fill;
      sc.seek(3); out.after = A.box.childElementCount;
      sc.destroy();
      sc = mk({ actors: [], crowds: [{ id: 'many', character: 't', width: 60, rows: 3, gap: 60, speed: 50, state: 'up', near: { y: 280 }, far: { y: 100, scale: 0.4 } }] });
      sc.seek(1); out.many = document.querySelectorAll('[data-actor="many"] svg').length;
      return out;
    }, art);
    // The change from one animation to the next has no jump in it, either way through time.
    got.turns.forEach((v, i) => assert.ok(Math.abs(v - [50, 99, 101, 102, 104, 106, 108, 120][i]) <= 1, `turns ${got.turns}`));
    assert.deepStrictEqual(got.back, [120, got.turns[4], 99]);
    assert.deepStrictEqual([got.before, got.after], [0, 0], 'only on the stage in its own time');
    assert.strictEqual(got.mid, 100);
    assert.match(got.fx, /blur\(2px\) brightness\(0\.5\)/);
    assert.ok(got.halo); assert.strictEqual(got.coat, 'rgb(255, 0, 0)');
    assert.ok(got.many > 8, `${got.many} drawn`);
  } finally { await browser.close(); }
  console.log('crowd: ok');
})().catch((e) => { console.error(e); process.exit(1); });
