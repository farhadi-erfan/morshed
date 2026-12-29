// The Parts tab's stacking reaches the animation (partedits.js apply): siblings,
// a part against the one it hangs from, and parts of other groups; what can't be
// drawn that way keeps its place and is reported.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PE = require('../js/lib/partedits');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigkit-stack-'));
const art = (id) => ({ kind: 'svg', id, paths: [], paint: { width: 1 } });
const part = (name, ...children) => ({ kind: 'part', name, pivot: [0, 0], children });
const rig = () => ({ views_meta: { side: { scale: 1, feet: [0, 0], at: [0, 0] } }, views: { side: part('hips',
  part('leg', art('leg'), part('shin', part('foot', art('foot')), art('shin'), art('shin line'))),
  part('torso', art('torso'), part('head', art('head')), part('arm', art('arm')))) } });
const drawn = (r) => { const o = []; const w = (n) => n.children.forEach((c) => (c.kind === 'part' ? w(c) : o.push(c.id))); w(r.views.side); return o.join(' '); };
const stack = (order, more = {}) => { const notes = []; const r = PE.apply(rig(), dir, (m) => notes.push(m), { parts: {}, order: order.split(' '), ...more }); return { r, seq: drawn(r), notes }; };
const find = (n, name) => (n.name === name ? n : n.children.filter((c) => c.kind === 'part').map((c) => find(c, name)).find(Boolean));

try {
  assert.strictEqual(drawn(rig()), 'leg foot shin shin line torso head arm');
  // In front of the part it hangs from, and still inside it.
  let s = stack('leg shin foot torso head arm');
  assert.strictEqual(s.seq, 'leg shin shin line foot torso head arm');
  assert.ok(find(find(s.r.views.side, 'shin'), 'foot'), 'moves with the shin');
  assert.deepStrictEqual(s.notes, []);
  // Siblings; and the drawing's own order changes nothing.
  assert.strictEqual(stack('leg foot shin torso arm head').seq, 'leg foot shin shin line torso arm head');
  assert.deepStrictEqual(stack('leg foot shin torso head arm').r, rig());
  // Past another limb: lifted out, following the groups it left.
  s = stack('leg shin torso head arm foot');
  assert.strictEqual(s.seq, 'leg shin shin line torso head arm foot');
  assert.deepStrictEqual(s.notes, []);
  assert.strictEqual(find(s.r.views.side, 'leg-for-foot').follows, 'leg');
  // Between another limb's layers: not possible, so it goes as near as it can, and says so.
  s = stack('leg shin torso foot head arm');
  assert.strictEqual(s.seq, 'leg shin shin line foot torso head arm');
  assert.ok(s.notes.length === 1 && /foot: put between layers of another part/.test(s.notes[0]), s.notes.join());
  // A draw rule wins over the order.
  s = stack('leg foot shin torso head arm', { drawRules: { foot: { above: 'torso' } } });
  assert.strictEqual(s.seq, 'leg shin shin line torso head arm foot');
  assert.deepStrictEqual(s.notes, []);
  console.log('stacking: ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
