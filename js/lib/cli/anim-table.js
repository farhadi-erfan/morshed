// A character's states as a table, and keys as text.
'use strict';
const { load, readRig, setupFor } = require('../config');

// ---- anim --------------------------------------------------------------------------------
const CH = { rot: 'rot', rotate: 'rot', x: 'x', y: 'y', sx: 'sx', sy: 'sy', opacity: 'opacity' };
const EASES = ['inout', 'in', 'out', 'linear', 'hold'];
const call = (v, o) => (typeof v === 'function' ? v(o) : v);
function stateTable(cfg, ch) {
  const setup = setupFor(cfg, ch);
  return { setup, table: call(setup.poses, ch.options) || {} };
}
// --at: a frame (30), a time (500ms, 0.5s) or a fraction (0.5t) -> t in 0..1
function tOf(v, frames) {
  const s = String(v);
  let t;
  if (/ms$/.test(s)) t = (parseFloat(s) / 1000) * 60 / frames;
  else if (/s$/.test(s)) t = parseFloat(s) * 60 / frames;
  else if (/t$/.test(s)) t = parseFloat(s);
  else t = parseFloat(s) / frames;
  if (!(t >= 0 && t <= 1)) throw new Error(`--at ${v} is outside the state (0..${frames} frames)`);
  return +t.toFixed(4);
}
const keysText = (v, frames) => (typeof v === 'number' ? `${+v.toFixed(3)} (held)` : v.map((k) => `${Math.round(k.t * frames)}f:${+k.v.toFixed(3)}${k.ease && k.ease !== 'inout' ? ` ${k.ease}` : ''}`).join('  '));

module.exports = { tOf, CH, stateTable, keysText, call, EASES };
