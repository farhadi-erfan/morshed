// The studio's requests about one character: motion, looks, key shapes, the Parts assistant.
'use strict';
const path = require('path');
const OPS = require('../ops');

// The motion library's own clips: a biped preset state worked out for this character, as a proposal.
function libraryMotionRoute({ ch, json, readRig, req }) {
  const q = new URL(req.url, 'http://x').searchParams;
  const name = String(q.get('state') || ''), as = String(q.get('as') || name);
  if (!/^[\w-]+$/.test(name) || !/^[\w-]+$/.test(as)) throw new Error('a state name');
  return json(require('../mocaplib').oursProposal(name, ch, readRig(ch), as));
}

// Animate's Apply: the assistant's proposal merged into the saved edits (ops.js, shared with morshed ask --apply).
async function applyAnimationRoute({ ch, configFile, json, readBody, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  // note: save a version first (the motion library's Keep), so it can be undone from Versions too.
  if (a.note) { try { require('../versions').save(path.dirname(configFile), ch, { note: String(a.note).slice(0, 200), by: 'studio', auto: true }); } catch (e) { /* nothing to save yet */ } }
  const out = OPS.applyAnim(ch, a.proposal || {});
  if (a.note) require('../actions').record(path.dirname(configFile), { type: 'edited', character: ch.name, tab: 'animate', by: 'studio' });
  return json(out);
}

// Shape variants (a part's look for some states): make one (a copy of its
// art) and show it in a state, show the drawing (option "drawn"), or drop it.
// {file, option, state?, drop?} -> {name, group, option, created, state, variants}
async function variantRoute({ cfg, ch, json, readBody, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  const file = String(a.file || ''), option = String(a.option || ''), state = a.state ? String(a.state) : null;
  let r;
  if (a.drop) r = { name: OPS.dropVariant(cfg, ch, file, option), dropped: true };
  else if (option === 'drawn') { if (!state) throw new Error('drawn: in which state?'); OPS.pickVariant(cfg, ch, file, 'drawn', state); r = { group: file, option, state }; }
  else r = OPS.makeVariant(cfg, ch, file, option, { state });
  return json({ ...r, variants: OPS.variantList(cfg, ch) });
}

// Key shapes (a dynamic layer's: shapekeys.js): make one (a copy of the
// part's art, its points to move), drop one, or check one after an edit.
// {file, key, drop?, check?} -> {name, keys, problem?}
async function shapeKeyRoute({ cfg, ch, json, readBody, readRig, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  const file = String(a.file || ''), key = String(a.key || '');
  let r = {};
  if (a.drop) r = { name: OPS.dropKey(cfg, ch, file, key), dropped: true };
  else if (!a.check) r = OPS.makeKey(cfg, ch, file, key);
  // Whether it blends: the build's note about it, if any.
  const notes = [];
  readRig(ch, { warn: (m) => notes.push(m) });
  const problem = notes.find((n) => n.includes(`key shape "${key}"`)) || null;
  // In the studio's words: what's wrong (the studio gives its own advice).
  const count = problem && problem.match(/ has (\d+ shapes where the drawing has \d+)/);
  const diff = problem && problem.match(/doesn't match the drawing \((.*)\): move/);
  return json({ ...r, keys: OPS.keyList(cfg, ch), problem: !problem ? null : count ? `it has ${count[1]}` : diff ? `its points differ (${diff[1]})` : "it doesn't match the drawing" });
}

async function partSetRoute({ PA, charDir, json, readBody, req }) {
  if (req.method !== 'POST') return json(PA.snapshot(charDir));
  const a = JSON.parse((await readBody()) || '{}');
  PA.writeSet(charDir, a.set || {}, { replaceSvgs: !!a.replace });
  return json({ saved: true });
}

async function partsAssistRoute({ cfg, ch, json, readBody, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  return json(await OPS.askParts(cfg, ch, a.message, { view: a.view, history: a.history || [], expect: a.expect }));
}

module.exports = { libraryMotionRoute, applyAnimationRoute, variantRoute, shapeKeyRoute, partSetRoute, partsAssistRoute };
