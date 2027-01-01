// morshed anim: keys, values, stopwatches and the timing table.
'use strict';
const E = require('../edits');
const path = require('path');
const { tOf, CH, EASES } = require('./anim-table');
const { num, rel, out } = require('./common');

function keyState({ ch, edits, opt, parts, pos, say, sub, table }) {
  const [st, part] = pos.slice(2);
  const e = table[st];
  if (!e) throw new Error(`no state "${st}"`);
  if (!parts.has(part)) throw new Error(`${ch.name} has no part "${part}"`);
  const at = opt.at ?? opt.t;
  if (at === undefined || at === true) throw new Error('--at <frame | 500ms | 0.5s | 0.5t>');
  const t = tOf(at, e.frames);
  const poses = JSON.parse(JSON.stringify(edits));
  const pe = (poses[st] = poses[st] || {});
  pe.parts = pe.parts || {};
  const pp = (pe.parts[part] = pe.parts[part] || {});
  const keysOf = (c) => {
    const cur = pp[c] !== undefined ? pp[c] : ((e.parts || {})[part] || {})[c];
    if (cur === undefined) return [];
    // A held value: a loop comes back to it, an action played once doesn't.
    if (typeof cur === 'number') return e.loop ? [{ t: 0, v: cur }, { t: 1, v: cur }] : [{ t: 0, v: cur }];
    return cur.map((k) => ({ ...k }));
  };
  const vals = {};
  for (const [flag, c] of Object.entries(CH)) if (opt[flag] !== undefined) vals[c] = num(opt[flag], flag);
  if (opt.scale !== undefined) { vals.sx = num(opt.scale, 'scale'); vals.sy = vals.sx; }
  // A dynamic layer's key shapes: --shape open:0.8,smile:0.3 (how much of each shows, 0..1).
  if (opt.shape !== undefined) {
    for (const pair of String(opt.shape).split(',')) {
      const [k, v] = pair.split(/[:=]/);
      if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(k || '') || v === undefined) throw new Error('--shape <key>:<0..1>[,<key>:<0..1>] (morshed parts <char> keys lists the key shapes)');
      const x = num(v, 'shape');
      if (x < 0 || x > 1) throw new Error(`--shape ${k}: 0 (the drawing) to 1 (all of the key shape)`);
      vals[`k:${k}`] = x;
    }
  }
  const near = (k) => Math.abs(k.t - t) < 0.5 / e.frames;
  if (sub === 'key') {
    if (!Object.keys(vals).length) throw new Error('key: give values (--rot, --x, --y, --sx, --sy, --scale, --opacity, --shape key:0..1)');
    if (opt.ease && !EASES.includes(opt.ease)) throw new Error(`--ease is one of ${EASES.join(', ')}`);
    for (const [c, v] of Object.entries(vals)) {
      const ks = keysOf(c).filter((k) => !near(k));
      ks.push({ t, v, ...(opt.ease && opt.ease !== 'inout' ? { ease: opt.ease } : {}) });
      ks.sort((a, b) => a.t - b.t);
      // A channel needs two keys to move: a lone key later than 0 moves from the
      // rest value at 0; a lone key at 0 holds to the end (later keys then
      // animate away from it, and back only in a loop), never a second key at 0.
      if (ks.length === 1) {
        if (ks[0].t < 0.5 / e.frames) { if (e.loop) ks.push({ t: 1, v }); }
        else ks.unshift({ t: 0, v: c === 'sx' || c === 'sy' || c === 'opacity' ? 1 : 0 }); // k:<key> rests at 0 (the drawing)
      }
      pp[c] = ks.length === 1 ? ks[0].v : ks;
    }
  } else {
    const chans = opt.channel ? String(opt.channel).split(',').map((c) => CH[c] || c) : Object.keys(pp).length ? Object.keys(pp) : Object.keys(((e.parts || {})[part]) || {});
    let n = 0;
    for (const c of chans) {
      const ks = keysOf(c), keep = ks.filter((k) => !near(k));
      n += ks.length - keep.length;
      // One key left of a channel the project doesn't animate: drop the channel (the part rests).
      const inProject = ((e.parts || {})[part] || {})[c] !== undefined;
      if (ks.length !== keep.length) pp[c] = keep.length > 1 ? keep : keep.length && inProject ? keep[0].v : undefined;
      if (pp[c] === undefined) delete pp[c];
    }
    if (!n) return say(`no key at ${at} on ${part} in ${st}`);
    if (!Object.keys(pp).length) delete pe.parts[part];
    if (!Object.keys(pe.parts).length) delete pe.parts;
    if (!Object.keys(pe).length) delete poses[st];
  }
  E.write(ch, 'poses', poses);
  return say(`${sub === 'key' ? 'keyed' : 'removed the key of'} ${part} in ${st} at ${Math.round(t * e.frames)}f${sub === 'key' ? ` (${Object.entries(vals).map(([c, v]) => `${c} ${v}`).join(', ')})` : ''}; saved to ${rel(path.join(E.dirOf(ch), 'poses.json'))}`);
}

// The studio's Properties panel (editor/props.js, the same rules): set a value
// (a key at --at if the channel is keyed, else held; --autokey keys a held one),
// the stopwatch (on: one key at --at; off: hold the value at --at), and reset
// (drop the edits, back to the project's pose).
function setValue({ ch, edits, opt, parts, pos, say, sub, table }) {
  const PR = require('../../../editor/props');
  const [st, part] = pos.slice(2);
  const e = table[st];
  if (!e) throw new Error(`no state "${st}" (morshed anim ${ch.name} states)`);
  if (!parts.has(part)) throw new Error(`${ch.name} has no part "${part}"`);
  const at = opt.at ?? opt.t;
  const t = at === undefined || at === true ? null : tOf(at, e.frames);
  const poses = JSON.parse(JSON.stringify(edits));
  const pe = (poses[st] = poses[st] || {});
  pe.parts = pe.parts || {};
  const pp = (pe.parts[part] = pe.parts[part] || {});
  const curOf = (c) => (pp[c] !== undefined ? pp[c] : ((e.parts || {})[part] || {})[c]);
  const chansOf = (spec) => String(spec).split(',').flatMap((x) => { const p = PR.PROPS.find((q) => q.id === x.toLowerCase()); const c = CH[x] || x; if (p) return p.chans; if (PR.CHANNELS.includes(c)) return [c]; throw new Error(`"${x}": a property (position, scale, rotation, opacity) or a channel (rot, x, y, sx, sy, opacity)`); });
  const tidy = () => { if (!Object.keys(pp).length) delete pe.parts[part]; if (pe.parts && !Object.keys(pe.parts).length) delete pe.parts; if (!Object.keys(pe).length) delete poses[st]; };
  const where = rel(path.join(E.dirOf(ch), 'poses.json'));
  const fr = (x) => `${Math.round(x * e.frames)}f`;
  if (sub === 'set') {
    const vals = {};
    for (const [flag, c] of Object.entries(CH)) if (opt[flag] !== undefined) vals[c] = num(opt[flag], flag);
    if (opt.scale !== undefined) { vals.sx = num(opt.scale, 'scale'); vals.sy = vals.sx; }
    if (!Object.keys(vals).length) throw new Error('set: give values (--rot, --x, --y, --sx, --sy, --scale, --opacity)');
    if (opt.autokey && t === null) throw new Error('--autokey keys at --at <frame>');
    const said = [];
    for (const [c, v] of Object.entries(vals)) {
      const cur = curOf(c);
      // No --at on an animated channel: one held value in place of the track
      // (the keys it had are listed, to put back with anim key).
      if (PR.keyed(cur) && t === null) {
        pp[c] = v;
        said.push(`${c} ${v} (held; replaced ${cur.length} key${cur.length > 1 ? 's' : ''}: ${cur.map((k) => `${fr(k.t)} ${k.v}`).join(', ')})`);
        continue;
      }
      pp[c] = PR.setValue(cur, { t: t ?? 0, v, frames: e.frames, autokey: !!opt.autokey });
      said.push(PR.keyed(pp[c]) ? `${c} ${v} keyed at ${fr(t)}` : `${c} ${v} (held)`);
    }
    E.write(ch, 'poses', poses);
    return say(`${part} in ${st}: ${said.join(', ')}; saved to ${where}`);
  }
  // ease <state> <part> <prop|chan> <easy|easeIn|easeOut|linear|hold> --at T | --all:
  // After Effects' keyframe assistants on the keys there (editor/props.js easeKeys).
  if (sub === 'ease') {
    const which = pos[4], mode = { 'easy-ease': 'easy', 'ease-in': 'easeIn', 'ease-out': 'easeOut', easein: 'easeIn', easeout: 'easeOut' }[String(pos[5]).toLowerCase()] || pos[5];
    if (!which || !PR.ASSISTS.includes(mode)) throw new Error('ease <state> <part> <position|scale|rotation|opacity|channel> <easy|easeIn|easeOut|linear|hold> (--at T | --all)');
    if (t === null && !opt.all) throw new Error('ease: which keys? --at <frame> (the key there) or --all');
    const said = [];
    for (const c of chansOf(which)) {
      const cur = curOf(c);
      if (!PR.keyed(cur)) { said.push(`${c} isn't animated`); continue; }
      const idx = cur.map((k, i) => i).filter((i) => opt.all || Math.abs(cur[i].t - t) < 0.5 / e.frames);
      if (!idx.length) { said.push(`${c} has no key at ${fr(t)}`); continue; }
      pp[c] = PR.easeKeys(cur, idx, mode);
      said.push(`${c}: ${pp[c].map((k, i) => `${fr(k.t)}${i < pp[c].length - 1 ? ` ${k.ease || 'inout'}` : ''}`).join(' → ')}`);
    }
    if (!said.some((x) => x.includes(': '))) throw new Error(`${part} in ${st}: ${said.join(', ')}`);
    E.write(ch, 'poses', poses);
    return say(`${part} in ${st}, ${mode}: ${said.join('; ')}; saved to ${where}`);
  }
  if (sub === 'stopwatch') {
    const which = pos[4], mode = pos[5];
    if (!which || !['on', 'off'].includes(mode)) throw new Error('stopwatch <state> <part> <position|scale|rotation|opacity|channel> on|off [--at T] [--yes]');
    const said = [];
    for (const c of chansOf(which)) {
      const cur = curOf(c);
      if (mode === 'off' && !PR.keyed(cur)) { said.push(`${c} wasn't animated`); continue; }
      if (mode === 'on' && PR.keyed(cur)) { said.push(`${c} is animated already`); continue; }
      const r = PR.stopwatch(cur, mode === 'on', { t: t ?? 0, frames: e.frames, chan: c });
      if (r.removed > 1 && !opt.yes) throw new Error(`${part} ${c} has ${r.removed} keys: turning its stopwatch off deletes them (holding ${r.value}${t === null ? ' from frame 0' : ` from ${fr(t)}`}); add --yes`);
      pp[c] = r.value;
      said.push(mode === 'on' ? `${c} keyed at ${fr(t ?? 0)} (${r.value[0].v})` : `${c} held at ${r.value} (${r.removed} key${r.removed > 1 ? 's' : ''} removed)`);
    }
    tidy();
    E.write(ch, 'poses', poses);
    return say(`${part} in ${st}: ${said.join(', ')}; saved to ${where}`);
  }
  const spec = opt.channel || opt.property || pos[4];
  const chans = spec ? chansOf(spec) : Object.keys(pp);
  const gone = chans.filter((c) => pp[c] !== undefined);
  for (const c of gone) delete pp[c];
  tidy();
  if (!gone.length) return say(`${part} in ${st} has no edits${spec ? ' there' : ''}`);
  E.write(ch, 'poses', poses);
  return say(`${part} in ${st}: ${gone.join(', ')} back to the project's pose; saved to ${where}`);
}

// The timing table (part, channel, segment, start, duration, from, to, easing), read and edited.
function timingTable({ ch, edits, opt, parts, pos, say, sub, table }) {
  const T = require('../timing');
  const st = pos[2], e = table[st];
  if (!e) throw new Error(`no state "${st}" (morshed anim ${ch.name} states)`);
  if (sub === 'timing') {
    let rows = T.table(e);
    if (opt.part) rows = rows.filter((r) => r.part === opt.part);
    const mine = (edits[st] && edits[st].parts) || {};
    rows = rows.map((r) => ({ ...r, edited: !!(mine[r.part] && mine[r.part][r.channel] !== undefined) }));
    return out({ state: st, frames: e.frames, loop: !!e.loop, rows }, opt.json, () => `${st}: ${e.frames} frames (60 fps)${e.loop ? ', loops' : ''}\n` + ['part', 'channel', 'seg', 'start', 'dur', 'from', 'to', 'easing'].map((h, i) => h.padEnd([12, 8, 4, 6, 6, 9, 9, 8][i])).join('') + '\n' + rows.map((r) => [r.part, r.channel, String(r.segment), String(r.start), String(r.duration), String(r.from), String(r.to), r.easing + (r.edited ? ' *' : '')].map((x, i) => x.padEnd([12, 8, 4, 6, 6, 9, 9, 8][i])).join('')).join('\n') + '\n(* edited; segments count from 1; morshed anim <char> timing-set changes one)');
  }
  const [part, channel, seg] = pos.slice(3);
  const c = CH[channel] || channel;
  if (!parts.has(part)) throw new Error(`${ch.name} has no part "${part}"`);
  const cur = ((e.parts || {})[part] || {})[c];
  if (cur === undefined) throw new Error(`${part} has no ${c} channel in ${st} (key it first: morshed anim ${ch.name} key ${st} ${part} --at 0 --${c} <value>)`);
  const change = {};
  if (opt.start !== undefined) change.start = T.frames(opt.start);
  if (opt.duration !== undefined) change.duration = T.frames(opt.duration);
  if (opt.ease !== undefined || opt.easing !== undefined) change.easing = opt.ease || opt.easing;
  if (opt.from !== undefined) change.from = num(opt.from, 'from');
  if (opt.to !== undefined) change.to = num(opt.to, 'to');
  if (!Object.keys(change).length) throw new Error('timing-set: give --start, --duration (frames, 500ms, 0.5s), --ease, --from or --to');
  const keys = T.edit(cur, typeof cur === 'number' ? 1 : num(seg, 'segment'), change, e.frames);
  const poses = JSON.parse(JSON.stringify(edits));
  const pe = (poses[st] = poses[st] || {});
  pe.parts = pe.parts || {};
  (pe.parts[part] = pe.parts[part] || {})[c] = keys;
  E.write(ch, 'poses', poses);
  return say(`${part} ${c} segment ${typeof cur === 'number' ? 1 : seg} in ${st}: ${Object.entries(change).map(([k, v]) => `${k} ${typeof v === 'number' ? +v.toFixed(2) : v}`).join(', ')}; saved to ${rel(path.join(E.dirOf(ch), 'poses.json'))}`);
}

module.exports = { keyState, setValue, timingTable };
