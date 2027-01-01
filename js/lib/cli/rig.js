// morshed rig: joints and views.
'use strict';
const { load, readRig, setupFor } = require('../config');
const E = require('../edits');
const path = require('path');
const { parseArgs, checkFlags, knownFlags, project, charOf, rel, out, num } = require('./common');
const { call } = require('./anim-table');

// ---- rig (the Rig tab: joints) ---------------------------------------------------------------
function rigCmd(argv) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, knownFlags(rigCmd), 'rig');
  const cfg = project(opt);
  const ch = charOf(cfg, pos[0]);
  const sub = pos[1] || 'show';
  const { partsOf } = require('../states');
  const now = partsOf(readRig(ch)), drawn = partsOf(readRig(ch, { edits: false }));
  const piv = E.read(ch, 'pivots');
  // Views cloned for more facing directions (views.js).
  if (sub === 'view') {
    const V = require('../views');
    const op = pos[2] || 'list';
    const entries = V.read(E, ch);
    const rig = readRig(ch);
    const setup = setupFor(cfg, ch);
    const where = rel(path.join(E.dirOf(ch), 'views.json'));
    if (op === 'list') {
      const defs = (typeof setup.inputs === 'function' ? setup.inputs(ch.options) : setup.inputs) || {};
      const picks = Object.entries(defs).filter(([, d]) => d.views).map(([k, d]) => ({ input: k, views: d.views.map((v, i) => ({ value: i, view: v.view, mirror: !!v.mirror })) }));
      const res = { views: Object.keys(rig.views).map((v) => ({ name: v, ...(entries[v] ? { cloned: entries[v] } : {}) })), inputs: picks };
      return out(res, opt.json, () => [...res.views.map((v) => `${v.name}${v.cloned ? `  (clone of ${v.cloned.from}, parts ${v.cloned.prefix}*, tracks ${v.cloned.tracks}${v.cloned.input ? `, ${v.cloned.input} ${v.cloned.at}${v.cloned.mirrorAt != null ? ` / mirrored ${v.cloned.mirrorAt}` : ''}` : ''})` : ''}`), ...picks.map((p) => `${p.input}: ${p.views.map((v) => `${v.value} ${v.view}${v.mirror ? ' mirrored' : ''}`).join(', ')}`)].join('\n'));
    }
    if (op === 'add') {
      const name = pos[3];
      const n = (v, k) => (v !== undefined && v !== true ? Math.round(num(v, k)) : undefined);
      const e = V.plan(rig, setup, entries, name, { from: opt.from, prefix: opt.prefix && opt.prefix !== true ? opt.prefix : undefined, input: opt.input && opt.input !== true ? opt.input : undefined, at: n(opt.at, 'at'), mirror: !!opt.mirror, mirrorAt: n(opt['mirror-at'], 'mirror-at'), tracks: opt.tracks && opt.tracks !== true ? opt.tracks : 'reuse', options: ch.options });
      E.write(ch, 'views', { ...entries, [name]: e });
      let copied = 0;
      if (e.tracks === 'copy') {
        // The states' keys for the source view's parts, onto the clone's parts.
        const inView = new Set();
        const walk = (x) => { if (x.kind === 'part') { inView.add(x.name); (x.children || []).forEach(walk); } };
        walk(rig.views[e.from]);
        const table = call(setup.poses, ch.options);
        const poses = JSON.parse(JSON.stringify(E.read(ch, 'poses')));
        for (const [st, entry] of Object.entries(table)) {
          for (const [part, chans] of Object.entries((entry && entry.parts) || {})) {
            if (!inView.has(part)) continue;
            const pe = (poses[st] = poses[st] || {});
            pe.parts = pe.parts || {};
            pe.parts[e.prefix + part] = JSON.parse(JSON.stringify(chans));
            copied++;
          }
        }
        if (copied) E.write(ch, 'poses', poses);
      }
      return console.log(`view ${name}: a clone of ${e.from} (parts ${e.prefix}*)${e.input ? `, ${e.input} ${e.at}${e.mirrorAt != null ? ` (mirrored ${e.mirrorAt})` : ''}` : ''}; ${e.tracks === 'reuse' ? `it moves with ${e.from} (edit ${e.from}'s keys; --tracks copy keys it on its own)` : `${copied} tracks copied to edit on their own`}; saved to ${where}. Rebuild (morshed build ${ch.name}) to use it; then re-pose the clone for its direction (morshed parts / morshed anim)`);
    }
    if (op === 'rm') {
      const name = pos[3];
      const e = entries[name];
      if (!e) throw new Error(`"${name}" isn't a cloned view (${Object.keys(entries).join(', ') || 'none'}); views from the drawing are the draw script's`);
      delete entries[name];
      E.write(ch, 'views', entries);
      const poses = E.read(ch, 'poses');
      let gone = 0;
      for (const pe of Object.values(poses)) for (const k of Object.keys((pe && pe.parts) || {})) if (k.startsWith(e.prefix)) { delete pe.parts[k]; gone++; }
      if (gone) E.write(ch, 'poses', poses);
      return console.log(`view ${name} removed${gone ? ` with ${gone} copied tracks` : ''}${e.input ? `; ${e.input} ${e.at}${e.mirrorAt != null ? ` and ${e.mirrorAt}` : ''} no longer pick a view` : ''}`);
    }
    throw new Error('view list | add <name> --from <view> [--prefix p] [--input facing [--at N] [--mirror [--mirror-at M]]] [--tracks reuse|copy] | rm <name>');
  }
  if (sub === 'show') {
    const rig = readRig(ch);
    const views = {};
    for (const [v, root] of Object.entries(rig.views)) {
      const walk = (n, depth) => { if (n.kind !== 'part') return; (views[v] = views[v] || []).push({ name: n.name, depth, pivot: n.pivot.map((x) => +x.toFixed(2)), edited: !!piv[n.name], drawn: drawn[n.name] ? drawn[n.name].pivot.map((x) => +x.toFixed(2)) : null }); n.children.forEach((c) => walk(c, depth + 1)); };
      walk(root, 0);
    }
    return out({ character: ch.name, box: rig.box, views }, opt.json, () => `${ch.name}: box ${rig.box.join(' x ')} (rig units)\n` + Object.entries(views).map(([v, l]) => `${v}\n` + l.map((n) => `${'  '.repeat(n.depth + 1)}${n.name}  pivot ${n.pivot.join(', ')}${n.edited ? `  (edited; drawn ${n.drawn ? n.drawn.join(', ') : '?'})` : ''}`).join('\n')).join('\n'));
  }
  if (sub === 'pivot') {
    const [part, x, y] = pos.slice(2);
    if (!now[part]) throw new Error(`${ch.name} has no part "${part}"`);
    const v = [num(x, 'x'), num(y, 'y')];
    E.write(ch, 'pivots', { ...piv, [part]: v });
    return console.log(`${part} turns about ${v.join(', ')} (rig units); saved to ${rel(require('../partdoc').fileOf(path.dirname(ch.rig)))}`);
  }
  if (sub === 'reset') {
    const part = pos[2];
    if (!piv[part]) return console.log(`${part} has no pivot edit`);
    delete piv[part];
    E.write(ch, 'pivots', piv);
    return console.log(`${part} turns about its drawn pivot again`);
  }
  throw new Error('rig: show, pivot <part> <x> <y>, reset <part>');
}

module.exports = { rigCmd };
