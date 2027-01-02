// The Parts tab's stacking reaches the animation (partedits.js apply): siblings,
// a part against the one it hangs from, and parts of other groups; what can't be
// drawn that way keeps its place and is reported.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PE = require('../js/lib/partedits');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-stack-'));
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
  // Between another limb's layers: the ones in front are lifted past it, still moving with their limb.
  s = stack('leg shin torso foot head arm');
  assert.strictEqual(s.seq, 'leg shin shin line torso foot head arm');
  assert.deepStrictEqual(s.notes, []);
  assert.ok(['head', 'arm'].every((n) => { const f = find(s.r.views.side, `torso-for-${n}`) || find(find(s.r.views.side, 'torso'), n); return f; }), 'head and arm follow the torso');
  // Between the two halves one part is drawn in (its art before and after a child).
  const halves = () => { const r = rig(); find(r.views.side, 'torso').children.push(art('belt')); return r; };
  const said = [], h = PE.apply(halves(), dir, (m) => said.push(m), { parts: {}, order: 'leg shin torso head arm foot torso-2'.split(' ') });
  assert.strictEqual(drawn(h), 'leg shin shin line torso head arm foot belt');
  assert.deepStrictEqual(said, []);
  assert.ok(PE.runsOf(h).has('torso') && PE.runsOf(h).has('torso-2'), 'each half keeps its name, for its own edits');
  // In front of the whole limb it hangs from, still moving with all of it.
  const armed = () => { const r = rig(); find(r.views.side, 'arm').children.unshift(part('fore', part('string', art('string')), art('fore'))); return r; };
  const notes = [], w = PE.apply(armed(), dir, (m) => notes.push(m), { parts: {}, order: 'leg foot shin torso head fore arm string'.split(' ') });
  assert.strictEqual(drawn(w), 'leg foot shin shin line torso head fore arm string');
  assert.deepStrictEqual(notes, []);
  const lifted = find(w.views.side, 'arm-for-string');
  assert.ok(lifted.follows === 'arm' && find(lifted, 'fore-for-string').follows === 'fore' && find(lifted, 'string'), 'moves with the arm and forearm');
  // A draw rule wins over the order.
  s = stack('leg foot shin torso head arm', { drawRules: { foot: { above: 'torso' } } });
  assert.strictEqual(s.seq, 'leg shin shin line torso head arm foot');
  assert.deepStrictEqual(s.notes, []);
  // Unless a person moved that part since: what they saved is drawn.
  const list = (o) => o.split(' ').map((n) => [n, 0, 0, 1, 0, '']);
  const rule = { parts: {}, order: 'foot leg shin torso head arm'.split(' '), drawRules: { foot: { below: 'leg' }, arm: { above: 'head' } } };
  const now = 'leg shin torso head arm foot';
  const pe = PE.giveWay({ ...rule, order: now.split(' ') }, list('foot leg shin torso head arm'), list(now));
  assert.strictEqual(pe.drawRules && pe.drawRules.foot, undefined);
  assert.strictEqual(stack(now, { drawRules: pe.drawRules || {} }).seq, 'leg shin shin line torso head arm foot');
  // Saved against a rule before: the next save clears the rule.
  assert.strictEqual((PE.giveWay(rule, list(now), list(now)).drawRules || {}).foot, undefined);
  // A rule on a part that wasn't moved stays; so does one after a save that restacks nothing.
  assert.deepStrictEqual(PE.giveWay(rule, list('foot leg shin torso head arm'), list('foot leg shin torso head arm')).drawRules, rule.drawRules);
  assert.deepStrictEqual(PE.giveWay({ parts: {}, drawRules: { arm: { above: 'head' } } }, list('leg foot shin torso head arm'), list('leg shin foot torso head arm')).drawRules, { arm: { above: 'head' } });
  // A part moved under a new parent, then past another limb: drawn where it was put, and it moves with that parent.
  const under = PE.giveWay({ parts: {}, parents: { arm: 'head' } }, list('leg foot shin torso head arm'), list('arm leg foot shin torso head'));
  assert.deepStrictEqual(under.drawRules, { arm: { inside: true } });
  s = stack('arm leg foot shin torso head', { parents: { arm: 'head' }, drawRules: under.drawRules });
  assert.strictEqual(s.seq, 'arm leg foot shin shin line torso head');
  assert.deepStrictEqual(s.notes, []);
  console.log('stacking: ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
