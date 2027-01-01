// morshed anim: the Animate tab from the command line (anim-keys.js, anim-motion.js, anim-files.js hold its larger pieces).
'use strict';
const E = require('../edits');
const { load, readRig, setupFor } = require('../config');
const path = require('path');
const { keyState, setValue, timingTable } = require('./anim-keys');
const { fromClip, limbMap, fromMocap } = require('./anim-motion');
const { exportBvh, exportStates, importStates, copyState } = require('./anim-files');
const { pickLook, stateView } = require('./anim-views');
const { parseArgs, checkFlags, knownFlags, project, charOf, out, num, rel } = require('./common');
const { CH, stateTable, keysText, call } = require('./anim-table');

const KEYS = { keyState, setValue, timingTable };
const MOTION = { fromClip, limbMap, fromMocap };
const VIEWS = { pickLook, stateView };
const FILES = { exportBvh, exportStates, importStates, copyState };
function animCmd(argv) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, new Set([...knownFlags(animCmd, ...Object.values(KEYS), ...Object.values(MOTION), ...Object.values(FILES), ...Object.values(VIEWS)), ...Object.keys(CH)]), 'anim');
  const cfg = project(opt);
  const ch = charOf(cfg, pos[0]);
  const sub = pos[1] || 'states';
  const say = (m) => { if (!opt.quiet) console.log(m); };
  const { setup, table } = stateTable(cfg, ch);
  const edits = E.read(ch, 'poses');
  const project0 = setupFor(cfg, ch, { edits: false }).states || {};
  if (sub === 'states') {
    let played = {}; try { played = Object.fromEntries(require('../states').resolve(readRig(ch), setup, ch.options || {}).states.map((s) => [s.name, s.view])); } catch (e) { /* listed as asked */ }
    const list = Object.keys(setup.states).map((n) => ({ name: n, frames: (table[n] || {}).frames, loop: !!(table[n] || {}).loop, view: played[n] || (setup.states[n] || {}).view || null, asks: played[n] && (setup.states[n] || {}).view && played[n] !== setup.states[n].view ? setup.states[n].view : undefined, edited: !!edits[n], new: !(n in project0) }));
    return out(list, opt.json, () => list.map((s) => `${s.name.padEnd(14)} ${String(s.frames).padStart(4)}f${s.loop ? ' loop' : '     '}${s.view ? ` ${s.view}` : ''}${s.new ? '  (new, from edits)' : s.edited ? '  (edited)' : ''}`).join('\n'));
  }
  const parts = new Set(Object.keys(require('../states').partsOf(readRig(ch))));
  if (sub === 'show') {
    const st = pos[2], e = table[st];
    if (!e) throw new Error(`no state "${st}" (morshed anim ${ch.name} states)`);
    const mine = (edits[st] && edits[st].parts) || {};
    const o = { state: st, frames: e.frames, loop: !!e.loop, parts: e.parts };
    return out(o, opt.json, () => `${st}: ${e.frames} frames${e.loop ? ', loops' : ''}\n` + Object.entries(e.parts || {}).map(([p, chs]) => `  ${p}\n` + Object.entries(chs).map(([c, v]) => `    ${c.padEnd(8)}${keysText(v, e.frames)}${mine[p] && mine[p][c] !== undefined ? '   (edited)' : ''}`).join('\n')).join('\n'));
  }
  if (sub === 'key' || sub === 'unkey') return keyState({ ch, edits, opt, parts, pos, say, sub, table });
  if (sub === 'set' || sub === 'stopwatch' || sub === 'reset' || sub === 'ease') return setValue({ ch, edits, opt, parts, pos, say, sub, table });
  if (sub === 'timing' || sub === 'timing-set') return timingTable({ ch, edits, opt, parts, pos, say, sub, table });
  if (sub === 'from-clip') return fromClip({ ch, edits, opt, parts, pos, table });
  if (sub === 'limbs') return limbMap({ cfg, ch, opt, pos, say });
  if (sub === 'from-mocap') return fromMocap({ cfg, ch, edits, opt, pos, setup, table });
  if (sub === 'export' && opt.bvh) return exportBvh({ cfg, ch, opt, pos });
  if (sub === 'export') return exportStates({ cfg, ch, opt, pos, say });
  if (sub === 'import') return importStates({ cfg, ch, opt, pos });
  if (sub === 'copy') return copyState({ cfg, ch, opt, pos, table });
  if (sub === 'view' || sub === 'start-view') return stateView({ ch, edits, opt, pos, say, setup, sub, table });
  if (sub === 'pick') return pickLook({ ch, edits, opt, pos, say, setup, table });
  if (sub === 'new-state') {
    const name = pos[2];
    if (!/^[\w-]+$/.test(name || '')) throw new Error('new-state <name> (letters, digits, - and _)');
    if (setup.states[name]) throw new Error(`"${name}" exists already`);
    const from = opt.from ? table[opt.from] : null;
    if (opt.from && !from) throw new Error(`no state "${opt.from}"`);
    const poses = JSON.parse(JSON.stringify(edits));
    poses[name] = { frames: opt.frames ? Math.round(num(opt.frames, 'frames')) : (from ? from.frames : 60), loop: opt['no-loop'] ? false : opt.loop ? true : from ? !!from.loop : true, ...(opt.view ? { view: opt.view } : from && (setup.states[opt.from] || {}).view ? { view: setup.states[opt.from].view } : {}), parts: from ? JSON.parse(JSON.stringify(from.parts || {})) : {} };
    E.write(ch, 'poses', poses);
    return say(`new state ${name}${opt.from ? ` (a copy of ${opt.from})` : ''}; saved to ${rel(path.join(E.dirOf(ch), 'poses.json'))}`);
  }
  if (sub === 'inputs') {
    const op = pos[2] || 'list';
    const ins = E.read(ch, 'inputs');
    if (op === 'list') {
      const all = call(setup.inputs || {}, ch.options) || {};
      return out(all, opt.json, () => Object.entries(all).map(([n, d]) => `${n.padEnd(12)} ${d.views ? 'views' : d.blend ? `blend ${d.blend.from}..${d.blend.to}` : d.toggle ? `toggle ${d.toggle.when.join(' ')}` : d.type || ''}${ins[n] ? '  (from edits)' : ''}`).join('\n'));
    }
    if (op === 'add') {
      const name = pos[3];
      if (!/^\w+$/.test(name || '')) throw new Error('inputs add <name> --blend 0,100 --a \'{"tail":{"rot":0}}\' --b \'{"tail":{"rot":30}}\'  |  --toggle "equal,true" --on \'{...}\'');
      const J = (s, w) => { try { return JSON.parse(s); } catch (e) { throw new Error(`--${w}: not JSON`); } };
      let d;
      if (opt.blend) { const [a, b] = String(opt.blend).split(',').map(Number); d = { type: 'number', default: opt.default !== undefined && opt.default !== true ? Number(opt.default) : a, blend: { from: a, to: b, poses: [J(opt.a || '{}', 'a'), J(opt.b || '{}', 'b')] } }; }
      else if (opt.toggle) { const [op2, v] = String(opt.toggle).split(','); d = { type: v === 'true' || v === 'false' ? 'boolean' : 'number', default: v === 'true' || v === 'false' ? false : 0, toggle: { when: [op2, v === 'true' ? true : v === 'false' ? false : Number(v)], on: J(opt.on || '{}', 'on') } }; }
      else throw new Error('inputs add: --blend from,to or --toggle op,value');
      for (const p of [...(d.blend ? d.blend.poses : [d.toggle.on])].flatMap((x) => Object.keys(x))) if (!parts.has(p)) throw new Error(`${ch.name} has no part "${p}"`);
      E.write(ch, 'inputs', { ...ins, [name]: d });
      return say(`input ${name} added; saved to ${rel(path.join(E.dirOf(ch), 'inputs.json'))}`);
    }
    if (op === 'blend') {
      // An input's own transition, apart from state changes: 0 snaps (a facing flip).
      const name = pos[3], ms = Number(pos[4]);
      const all = call(setup.inputs || {}, ch.options) || {};
      if (!all[name]) throw new Error(`${ch.name} has no input "${name}" (inputs list)`);
      if (!(ms >= 0 && ms <= 5000)) throw new Error('inputs blend <name> <ms>: 0 (snap) to 5000');
      const was = ins[name];
      E.write(ch, 'inputs', { ...ins, [name]: was && (was.blend || was.toggle) ? { ...was, blendMs: ms } : { blendMs: ms } });
      return say(`${name} changes over ${ms} ms${ms === 0 ? ' (a snap)' : ''}, apart from state changes; morshed build puts it in the app`);
    }
    if (op === 'remove') {
      const name = pos[3];
      if (!ins[name]) throw new Error(`"${name}" isn't an input added in the studio (edits/inputs.json); the project's own inputs live in morshed.config.js`);
      delete ins[name];
      E.write(ch, 'inputs', ins);
      return say(`input ${name} removed`);
    }
    throw new Error('inputs: list, add, remove or blend <name> <ms>');
  }
  throw new Error(`anim: unknown command "${sub}" (states, show, set, stopwatch, reset, ease, timing, timing-set, from-clip, from-mocap, key, unkey, new-state, pick, view, start-view, inputs, copy, export, import)`);
}

module.exports = { animCmd };
