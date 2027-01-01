// morshed anim: animations as files (.ezati, BVH), carried to other characters by body part.
'use strict';
const { load, readRig, setupFor } = require('../config');
const fs = require('fs');
const path = require('path');
const E = require('../edits');
const { stateTable } = require('./anim-table');
const { charOf, out, rel, num } = require('./common');

// Body parts by role ('forearm|L', 'head|'), per character, over all its views,
// with its saved limbs (edits/limbs.json): {name -> key} and {key -> [names]}.
function rolesOf(ch) {
  const M = require('../mocap'), rig = readRig(ch), byName = {}, byKey = {};
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(path.join(path.dirname(ch.rig), 'edits', 'limbs.json'), 'utf8')) || {}; } catch (e) { /* none */ }
  for (const [view, root] of Object.entries(rig.views || {})) {
    const list = [];
    const walk = (n, parent) => { if (n.kind === 'part') { list.push({ name: n.name, parent, pivot: n.pivot }); for (const c of n.children || []) walk(c, n.name); } };
    walk(root, null);
    const m = M.mapParts(list, { map: saved[view] || {} });
    for (const [name, r] of Object.entries(m)) {
      if (!r || !r.role) continue;
      const key = `${r.role}|${r.side || ''}`;
      byName[name] = { key, view };
      (byKey[key] = byKey[key] || []).push({ name, view });
    }
  }
  return { byName, byKey };
}

// One state of ch onto another character: parts with the same name first, then
// parts with the same role (its forearm onto their forearm, whatever each calls
// it). -> {character, state, parts, missing, replaced, version, byRole} or {character, skipped}.
// The shared animation file's format (.ezati): a newer one is refused with a note to update.
const EZATI_FORMAT = 1;
function carryState(cfg, ch, st, n, opts = {}) {
  const { setup, table } = stateTable(cfg, ch);
  const src = table[st];
  if (!src) return { character: n, skipped: `${ch.name} has no "${st}" state` };
  let R = null;
  const kindsOf = (c) => { try { const k = setupFor(cfg, c).viewKinds || {}; const VKc = require('../viewkinds'); return [...new Set(Object.keys(JSON.parse(fs.readFileSync(c.rig, 'utf8')).views || {}).map((v) => VKc.kindOf(v, k)))].sort().join(', '); } catch (e) { return ''; } };
  return placeState(cfg, n, { from: ch.name, state: st, src, view: (setup.states[st] || {}).view, kinds: kindsOf(ch), roleOf: (p) => { R = R || rolesOf(ch); return R.byName[p] || null; } }, { as: st, ...opts });
}

// A state onto character n, from another character or a shared animation
// file: from {from (who it came from), state, src {frames, loop, parts},
// view, kinds (the views it was made in, by kind), roleOf(part) -> {key, view}}.
function placeState(cfg, n, from, { as = from.state, only = null, scale = 1, replace = false } = {}) {
  const V = require('../versions'), root = cfg.root, src = from.src;
  const t = charOf(cfg, n);
  try {
    const tParts = new Set(Object.keys(require('../states').partsOf(readRig(t))));
    const tSetup = stateTable(cfg, t).setup, tEdits = E.read(t, 'poses');
    const exists = !!tSetup.states[as];
    if (exists && !replace) return { character: n, skipped: `has a "${as}" state already (--replace to overwrite its keys, or --as another name)` };
    let Rt = null; // the target's roles, worked out only when a name doesn't match
    const parts = {}, missing = [], byRole = {};
    for (const [p, chs] of Object.entries(src.parts || {})) {
      if (only && !only.has(p)) continue;
      let to = tParts.has(p) ? p : null;
      if (!to) {
        const mine = from.roleOf(p);
        Rt = Rt || rolesOf(t);
        const theirs = mine && (Rt.byKey[mine.key] || []).filter((x) => tParts.has(x.name) && !parts[x.name]);
        if (theirs && theirs.length) { to = (theirs.find((x) => x.view === mine.view) || theirs[0]).name; byRole[p] = to; }
      }
      if (!to) { missing.push(p); continue; }
      parts[to] = {};
      // A channel is a list of keys or one value held through the state.
      const sc = (v) => (typeof v === 'number' ? +(v * scale).toFixed(3) : v);
      for (const [c, keys] of Object.entries(chs)) parts[to][c] = (c === 'x' || c === 'y') && scale !== 1 ? (Array.isArray(keys) ? keys.map((k) => (k && typeof k === 'object' ? { ...k, v: sc(k.v) } : sc(k))) : sc(keys)) : keys;
    }
    if (!Object.keys(parts).length) return { character: n, skipped: `shares no parts with ${from.from}'s ${from.state}${missing.length ? ` (it has none of ${missing.join(', ')})` : ''}` };
    const before = V.save(root, t, { note: `before copying ${from.from}'s ${from.state}`, by: 'morshed', auto: true });
    const poses = JSON.parse(JSON.stringify(tEdits));
    const view = from.view;
    poses[as] = { ...(poses[as] || {}), frames: src.frames, loop: !!src.loop, ...(view && !exists ? { view } : {}), parts: { ...((exists && poses[as] && poses[as].parts) || {}), ...parts } };
    E.write(t, 'poses', poses);
    // The views each is drawn in, by kind: a difference means only parts with the same names or roles moved.
    const VKc = require('../viewkinds');
    const tKinds = (() => { try { const k = setupFor(cfg, t).viewKinds || {}; return [...new Set(Object.keys(JSON.parse(fs.readFileSync(t.rig, 'utf8')).views || {}).map((v) => VKc.kindOf(v, k)))].sort().join(', '); } catch (e) { return ''; } })();
    const note = from.kinds != null && tKinds !== from.kinds ? `${n} is drawn in ${tKinds || 'other'} views and ${from.from} in ${from.kinds || 'other'}: only matching parts moved; check it in each view` : null;
    return { character: n, state: as, parts: Object.keys(parts), missing, replaced: exists, version: before && before.id, ...(Object.keys(byRole).length ? { byRole } : {}), ...(note ? { note } : {}) };
  } catch (e) { return { character: n, skipped: e.message }; }
}

// A character's animations as a shared file (.ezati): each state with every
// part's body role, so it goes on any character with the same body parts.
// names: a list of states, or 'all' (every state that moves). -> {names, data}
function ezatiPack(cfg, ch, names) {
  const { setup, table } = stateTable(cfg, ch);
  if (names === 'all') names = Object.keys(table).filter((n) => table[n] && Object.keys(table[n].parts || {}).length);
  for (const n of names) if (!table[n]) throw new Error(`no state "${n}" (morshed anim ${ch.name} states)`);
  const R = rolesOf(ch), VKc = require('../viewkinds');
  let kinds = ''; try { const k = setupFor(cfg, ch).viewKinds || {}; kinds = [...new Set(Object.keys(readRig(ch).views || {}).map((v) => VKc.kindOf(v, k)))].sort().join(', '); } catch (e) { /* unknown */ }
  const files = [{ name: 'ezati.json', data: JSON.stringify({ ezati: EZATI_FORMAT, from: ch.name, kinds, states: names }, null, 2) + '\n' }];
  for (const n of names) {
    const src = table[n], roles = {};
    for (const pn of Object.keys(src.parts || {})) if (R.byName[pn]) roles[pn] = R.byName[pn];
    files.push({ name: `states/${n}.json`, data: JSON.stringify({ frames: src.frames, loop: !!src.loop, view: (setup.states[n] || {}).view || null, parts: src.parts || {}, roles }, null, 2) + '\n' });
  }
  return { names, data: require('../golzar').pack(files, { kind: 'ezati', name: `${ch.name} animations` }) };
}
// Puts a .ezati's animations on a character (by part name, then body role). -> [result per state]
function ezatiApply(cfg, chName, buf, { states = null, as = null, only = null, scale = 1, replace = false } = {}) {
  const pk = require('../golzar').entries(buf);
  if (pk.kind !== 'ezati') throw new Error(`this is a ${pk.kind === 'project' ? 'whole project (.barare)' : `.${pk.kind}`} file, not animations (.ezati)`);
  const get = (n) => { const f = pk.files.find((x) => x.name === n); return f ? JSON.parse(f.data.toString('utf8')) : null; };
  const man = get('ezati.json') || {};
  if (!man.ezati || man.ezati > EZATI_FORMAT) throw new Error(`animations from a newer morshed (format ${man.ezati}): update morshed`);
  const pick = states || man.states || [];
  if (as && pick.length !== 1) throw new Error('--as names one animation: pick it with --state');
  const results = [];
  for (const n of pick) {
    const st = get(`states/${n}.json`);
    if (!st) { results.push({ character: chName, skipped: `the file has no "${n}" (it has ${(man.states || []).join(', ')})` }); continue; }
    const to = as || n;
    if (!/^[\w-]+$/.test(to)) throw new Error('--as: letters, digits, - and _');
    results.push(placeState(cfg, chName, { from: man.from || 'the file', state: n, src: st, view: st.view, kinds: man.kinds != null ? man.kinds : null, roleOf: (pn) => (st.roles || {})[pn] || null }, { as: to, only, scale, replace }));
  }
  return results;
}

// Animations as a shared file (.ezati): its states with each part's body role,
// so they go on any character with the same body parts (by name, then by role).
// One animation as BVH, for 3D tools (bvhout.js): the parts as joints of one view.
function exportBvh({ cfg, ch, opt, pos }) {
  const st = String(pos[2] || '');
  if (!st || st.includes(',') || st === 'all') throw new Error('export <state> --bvh out.bvh [--view v]: one animation per file');
  const r = require('../bvhout').exportBvh(cfg, ch, st, { view: opt.view && opt.view !== true ? String(opt.view) : null });
  const outFile = path.resolve(opt.bvh === true ? `${ch.name}-${st}.bvh` : String(opt.bvh));
  fs.writeFileSync(outFile, r.text);
  const lost = [...new Set(r.dropped.map((d) => d.channel))];
  return out({ file: outFile, view: r.view, frames: r.frames, joints: r.joints, dropped: r.dropped }, opt.json, () => [
    `${st} (${r.view} view, ${r.frames} frames at 60 fps, ${r.joints.length} joints) saved to ${rel(outFile)}`,
    ...(lost.length ? [`note: BVH can't hold ${lost.map((c) => ({ sx: 'stretch across', sy: 'stretch up and down', opacity: 'fades and swaps' }[c] || c)).join(', ')}; ${[...new Set(r.dropped.map((d) => d.part))].join(', ')} play without them`] : []),
  ].join('\n'));
}

function exportStates({ cfg, ch, opt, pos, say }) {
  const want = String(pos[2] || '');
  if (!want) throw new Error('export <state,state|all> [--out file.ezati]');
  const { names, data } = ezatiPack(cfg, ch, want === 'all' ? 'all' : want.split(',').map((x) => x.trim()).filter(Boolean));
  const outFile = path.resolve(String(opt.out || `${ch.name}-${names.length === 1 ? names[0] : 'animations'}.ezati`));
  fs.writeFileSync(outFile, data);
  return say(`${names.length} animation${names.length > 1 ? 's' : ''} (${names.join(', ')}) saved to ${rel(outFile)}; morshed anim <character> import ${path.basename(outFile)} puts them on another character`);
}

function importStates({ cfg, ch, opt, pos }) {
  const file = pos[2];
  if (!file || !fs.existsSync(file)) throw new Error('import <file.ezati> [--state a,b] [--as name] [--parts a,b] [--scale 0.8] [--replace]');
  const results = ezatiApply(cfg, ch.name, fs.readFileSync(file), { states: opt.state ? String(opt.state).split(',').map((x) => x.trim()) : null, as: opt.as || null, only: opt.parts ? new Set(String(opt.parts).split(',').map((x) => x.trim())) : null, scale: opt.scale != null ? num(opt.scale, 'scale') : 1, replace: !!opt.replace });
  return out(results, opt.json, () => results.map((r) => (r.skipped ? `${r.character}: skipped, ${r.skipped}` : `${r.state}: ${r.parts.length} parts on ${r.character}${r.byRole ? ` (by body role: ${Object.entries(r.byRole).map(([a, b]) => `${a} -> ${b}`).join(', ')})` : ''}${r.missing.length ? `; ${r.character} has nothing for ${r.missing.join(', ')}` : ''}${r.replaced ? ' (replaced its keys)' : ''}${r.note ? `\nnote: ${r.note}` : ''}`)).join('\n'));
}

// One state's motion onto other characters: the keys of every part they share
// (by name). Rotations carry over as they are; moves (x, y) scale by --scale
// (default 1). Each target is saved as a version first.
function copyState({ cfg, ch, opt, pos, table }) {
  const st = pos[2], src = table[st];
  if (!src) throw new Error(`no state "${st}" (morshed anim ${ch.name} states)`);
  if (!opt.to) throw new Error('copy <state> --to <char,char|all> [--as name] [--parts a,b] [--scale 0.8] [--replace]');
  const as = opt.as || st;
  if (!/^[\w-]+$/.test(as)) throw new Error('--as: letters, digits, - and _');
  const names = String(opt.to) === 'all' ? cfg.characters.map((c) => c.name).filter((n) => n !== ch.name) : String(opt.to).split(',').map((s) => s.trim()).filter(Boolean);
  const only = opt.parts ? new Set(String(opt.parts).split(',').map((s) => s.trim())) : null;
  const scale = opt.scale != null ? num(opt.scale, 'scale') : 1;
  const V = require('../versions'), root = cfg.root;
  const results = [];
  for (const n of names) results.push(carryState(cfg, ch, st, n, { as, only, scale, replace: !!opt.replace }));
  return out({ from: ch.name, state: st, as, results }, opt.json, () => [
    `${ch.name}'s ${st}${as !== st ? ` as ${as}` : ''}${scale !== 1 ? ` (moves x${scale})` : ''}:`,
    ...results.map((r) => r.skipped ? `  ${r.character}: skipped: ${r.skipped}` : `  ${r.character}: ${r.replaced ? 'replaced the keys of' : 'new state'} ${r.state} (${r.parts.length} parts${r.missing.length ? `; it has no ${r.missing.join(', ')}` : ''})${r.version ? `; its previous version is ${r.version}` : ''}${r.note ? `\n    note: ${r.note}` : ''}`),
    results.some((r) => !r.skipped) ? 'Rebuild each to see it (morshed build); if their sizes differ a lot, check the moves (--scale) and the feet (morshed gait).' : '',
  ].filter(Boolean).join('\n'));
}

module.exports = { ezatiPack, ezatiApply, carryState, rolesOf, exportBvh, exportStates, importStates, copyState };
