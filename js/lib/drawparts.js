// Drawing straight onto a character: an agent (or a command) hands over parts as
// shapes, moves, recolours, splits and key shapes, and they become the
// character's parts edits at once. Checked and clamped as the assistant's
// answers are (assistant.js); undone from Versions or the history.
'use strict';
const path = require('path');

const KEYS = ['transforms', 'restyles', 'shapes', 'key_shapes', 'splits'];
const at = (cfg, ch, view) => {
  const { readRig, setupFor } = require('./config'), setup = setupFor(cfg, ch), charDir = path.dirname(ch.rig);
  return { charDir, setup, ...require('./partassist').context(charDir, ch, readRig(ch), view, setup) };
};
// What there is to draw on: the view's parts with their boxes and paths, the palette, and how to answer.
function brief(cfg, ch, view) {
  const { ctx } = at(cfg, ch, view);
  return require('./assistant').partsPrompt(ctx, 'see what there is to draw on', []).replace(/\n*The user asks: [^\n]*\n/, '\n').replace(/\nIf the request is unclear[^\n]*$/, '');
}
// A checked drawing as the steps it was made in: [{part, view, how}], for the studio to play.
function steps(norm, ctx) {
  const viewOf = (n) => ([...ctx.parts, ...(ctx.others || [])].find((p) => p.name === n) || {}).view || ctx.view;
  return [
    ...norm.splits.map((s) => ({ part: s.name, view: viewOf(s.part), how: 'split' })),
    ...norm.shapes.map((s) => ({ part: s.part, view: viewOf(s.new ? s.parent : s.part), how: 'draw' })),
    ...norm.keyShapes.map((s) => ({ part: s.part, view: viewOf(s.part), how: 'key' })),
    ...norm.restyles.map((s) => ({ part: s.part, view: viewOf(s.part), how: 'paint' })),
    ...norm.transforms.map((s) => ({ part: s.part, view: viewOf(s.part), how: 'move' })),
  ];
}
// -> {drawn: [{part, view, how}], summary, notes, view}
function draw(cfg, ch, json, { view } = {}) {
  let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { throw new Error(`the drawing isn't readable: ${e.message}`); } }
  if (!j || typeof j !== 'object' || Array.isArray(j) || !KEYS.some((k) => Array.isArray(j[k]) && j[k].length)) throw new Error(`say what to draw: ${KEYS.join(', ')}, each a list`);
  const raw = { reply: '', changed: [] }; for (const k of KEYS) raw[k] = Array.isArray(j[k]) ? j[k] : [];
  const PA = require('./partassist'), { charDir, setup, ctx, state } = at(cfg, ch, view);
  const norm = require('./assistant').partsNormalize(raw, ctx), prop = PA.propose(norm, charDir, state, setup);
  const drawn = steps(norm, ctx);
  if (!drawn.length) throw new Error(`nothing was drawn: ${norm.notes.join('; ') || 'nothing in it could be used'}`);
  PA.writeSet(charDir, prop.set);
  return { drawn, summary: prop.summary, notes: norm.notes, view: prop.view };
}

module.exports = { brief, draw, steps, KEYS };
