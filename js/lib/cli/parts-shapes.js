// morshed parts: where parts are and their shapes (layout and drawing order, paths, key shapes, pictures).
'use strict';
const OPS = require('../ops');
const PE = require('../partedits');
const path = require('path');
const { findPart, fileName, num, rel, out } = require('./common');

// Layout edits: the parts editor's moves, saved the way its Save layout saves them.
function layoutParts({ cfg, ch, charDir, opt, pos, say, sub }) {
  let p = findPart(cfg, ch, pos[2]);
  let rule = null; // order: a draw rule, for a part outside the group
  let { layout } = OPS.layoutOf(charDir);
  const mine = layout.filter((e) => p.files.includes(fileName(e)));
  if (!mine.length) throw new Error(`${pos[2]} has no layout entry (no art of its own)`);
  const scl = (e) => (Array.isArray(e[3]) ? e[3] : [e[3] ?? 1, e[3] ?? 1]);
  if (sub === 'move') { const dx = opt.dx ? num(opt.dx, 'dx') : 0, dy = opt.dy ? num(opt.dy, 'dy') : 0; for (const e of mine) { e[1] += dx; e[2] += dy; } }
  else if (sub === 'scale') for (const e of mine) { const [sx, sy] = scl(e); const k = opt.to !== undefined ? num(opt.to, 'to') / Math.abs(sx) : num(opt.by, 'by'); e[3] = [+(sx * k).toFixed(4), +(sy * k).toFixed(4)]; }
  else if (sub === 'rotate') for (const e of mine) e[4] = +(opt.to !== undefined ? num(opt.to, 'to') : (e[4] || 0) + num(opt.by, 'by')).toFixed(2);
  else if (sub === 'mirror') for (const e of mine) { const [sx, sy] = scl(e); e[3] = [-sx, sy]; }
  else {
    // Restack among siblings (the Layers panel's drag): --front, --back, --before p (behind p), --after p (in front of p).
    // A part outside the group (--before/--after only): a draw rule (partedits.js, like Rive's
    // Draw Order rules), so it's drawn there and still moves with its own group. Any other
    // restack drops an earlier rule.
    const target = opt.before || opt.after || opt.behind || opt['in-front-of'], pair = opt.between && opt.between !== true ? String(opt.between).split(',').map((x) => x.trim()).filter(Boolean) : null;
    if (opt.between && (!pair || pair.length !== 2)) throw new Error('order <part> --between <back>,<front>: two layers of another part, the one behind first');
    const pe0 = PE.read(charDir);
    // A part moved under another part (parent) keeps its old slot by a draw rule the
    // build makes; restacking it puts it inside its new parent ("inside"), unless the
    // target is outside the group, which makes a rule of its own below.
    const reparented = !!(pe0.parents && (pe0.parents[p.node.name] || pe0.parents[p.node.orig]));
    if ((pe0.drawRules && pe0.drawRules[p.node.name]) || reparented) {
      pe0.drawRules = { ...(pe0.drawRules || {}) };
      delete pe0.drawRules[p.node.name];
      if (reparented) pe0.drawRules[p.node.name] = { inside: true };
      PE.write(charDir, pe0);
      layout = OPS.layoutOf(charDir).layout;
    }
    p = findPart(cfg, ch, pos[2], { plain: true });
    let sibs = p.parent ? p.parent.children : [];
    // In front of or behind the part it hangs from: against that part's own art.
    const holder = target && p.parent && [p.parent.name, p.parent.orig].includes(target) && p.parent.files.length ? p.parent : null;
    if (target && !holder && !sibs.some((n) => n.name === target)) {
      const t = findPart(cfg, ch, target, { plain: true });
      if (t.view !== p.view) throw new Error(`${target} is in the ${t.view} view and ${p.node.name} in the ${p.view} view`);
      const holds = (a, b) => { const w = (n) => n.name === b.name || n.children.some(w); return w(a); };
      if (holds(p.node, t.node) || holds(t.node, p.node)) throw new Error(`one of ${p.node.name} and ${target} holds the other`);
      rule = { [opt.after || opt['in-front-of'] ? 'above' : 'below']: t.node.name };
      sibs = [p.node, t.node]; // the editor's flat order: right next to it
    }
    const subtree = (n) => [...n.files, ...n.children.flatMap(subtree)];
    const af = subtree(p.node);
    const moving = layout.filter((e) => af.includes(fileName(e)));
    const rest = layout.filter((e) => !af.includes(fileName(e)));
    let at;
    if (pair) { // the order alone: the layers in front are lifted past it, still moving with their limb (partedits.js stackLike)
      const [lo, hi] = pair.map((n) => findPart(cfg, ch, n, { plain: true }));
      for (const t of [lo, hi]) { if (t.view !== p.view) throw new Error(`${t.node.name} is in the ${t.view} view and ${p.node.name} in the ${p.view} view`); if (subtree(p.node).some((f) => t.node.files.includes(f))) throw new Error(`${p.node.name} can't go between its own layers`); }
      const at1 = (n, last) => { const i = rest.map((e, k) => (n.files.includes(fileName(e)) ? k : -1)).filter((k) => k >= 0); return last ? i[i.length - 1] : i[0]; };
      const a = at1(lo.node, true), b = at1(hi.node, false);
      if (a === undefined || b === undefined || a >= b) throw new Error(`${lo.node.name} isn't behind ${hi.node.name}`);
      at = b;
    } else if (target) {
      const against = holder ? holder.files : subtree(sibs.find((n) => n.name === target));
      const idx = rest.map((e, i) => (against.includes(fileName(e)) ? i : -1)).filter((i) => i >= 0);
      at = opt.after || opt['in-front-of'] ? idx[idx.length - 1] + 1 : idx[0];
    } else if (opt.front || opt.back) {
      // (Not against one a rule draws elsewhere.)
      const ruled = Object.entries(PE.read(charDir).drawRules || {}).filter(([, r]) => r && !r.inside).map(([n]) => n);
      const all = sibs.filter((n) => !ruled.includes(n.name) && !ruled.includes(n.orig)).flatMap(subtree).filter((f) => !af.includes(f));
      const idx = rest.map((e, i) => (all.includes(fileName(e)) ? i : -1)).filter((i) => i >= 0);
      // Alone in its group: against the part it hangs from.
      if (!idx.length && p.parent) idx.push(...rest.map((e, i) => (p.parent.files.includes(fileName(e)) ? i : -1)).filter((i) => i >= 0));
      if (!idx.length) throw new Error(`${p.node.name} is the only thing drawn in its group: say what to go behind or in front of (--before <part>, --after <part>)`);
      at = opt.front ? idx[idx.length - 1] + 1 : idx[0];
    } else throw new Error('order needs --front, --back, --before <part> (behind it), --after <part> (in front of it) or --between <back>,<front>');
    rest.splice(at, 0, ...moving);
    layout = rest;
  }
  let f = OPS.saveLayout(charDir, layout.map((e) => [e[0], +(+e[1]).toFixed(1), +(+e[2]).toFixed(1), e[3], e[4], e[5], ...(e[6] ? [e[6]] : [])]));
  if (sub === 'order' && rule) {
    const pe = PE.read(charDir);
    pe.drawRules = { ...(pe.drawRules || {}), [p.node.name]: rule };
    f = PE.write(charDir, pe);
    return say(`draw rule: ${p.node.name} ${rule.above ? 'above' : 'below'} ${rule.above || rule.below} (outside its group: it still moves with ${p.parent ? p.parent.name : 'its group'}); saved to ${rel(f)}. morshed build puts it in the app.`);
  }
  return say(`${sub === 'order' ? 'restacked' : sub === 'move' ? 'moved' : sub === 'scale' ? 'scaled' : sub === 'mirror' ? 'mirrored' : 'rotated'} ${p.node.name}${p.files.length > 1 ? ` (${p.files.length} runs)` : ''}; saved to ${f ? rel(f) : 'edits (no change from draw.py)'}. morshed build puts it in the app.`);
}

// Path editing (the shape editor's Edit points): one path's data; and the
// drawing an edit was made on (edited, revert, keep).
function pathPart({ cfg, ch, charDir, opt, pos, say }) {
  const p = findPart(cfg, ch, pos[2]);
  if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
  const file = p.files[0], i = pos[3];
  if (i === undefined || !/^\d+$/.test(i)) throw new Error(`path <part> <path number> --d "M..." (morshed parts ${ch.name} paths ${file} lists them, with their data)`);
  if (opt.d === undefined || opt.d === true) throw new Error('path: --d "M... " (SVG path data, the part\'s stage pixels)');
  // --expression <name>: edit the part's look for some states only (a shape
  // variant, made from its art if new); --state shows it in that state.
  if (opt.expression !== undefined) {
    if (opt.expression === true) throw new Error('--expression <name>: the look\'s name (pounce)');
    const v = OPS.makeVariant(cfg, ch, file, String(opt.expression), { state: opt.state && opt.state !== true ? String(opt.state) : null });
    const f = OPS.setPathD(charDir, v.name, +i, String(opt.d));
    return say(`${file} path ${i} in the "${v.option}" look only${v.created ? ' (new: a copy of the part to start from)' : ''}; saved to ${rel(f)}.${v.state ? ` ${v.state} shows it.` : ` No state shows it yet (morshed parts ${ch.name} variant ${file} ${v.option} --state <state>).`} morshed build puts it in the app.`);
  }
  // --key <name>: move the points of a key shape (a dynamic layer's), made from the part if new.
  if (opt.key !== undefined) {
    if (opt.key === true) throw new Error('--key <name>: the key shape\'s name (open)');
    const k = OPS.makeKey(cfg, ch, file, String(opt.key));
    const f = OPS.setPathD(charDir, k.name, +i, String(opt.d));
    return say(`${file} path ${i} in its "${k.key}" key shape${k.created ? ' (new: a copy of the part to start from)' : ''}; saved to ${rel(f)}. Keep the same points (move them, don't add or remove); key how much shows with morshed anim ${ch.name} key <state> <part> --at <t> --shape ${k.key}:1`);
  }
  if (opt.state !== undefined) throw new Error('--state goes with --expression <name> (the look that state shows)');
  const f = OPS.setPathD(charDir, file, +i, String(opt.d));
  return say(`${file} path ${i}: new outline in every state; saved to ${rel(f)}. Its shapes are now this edit, not draw.py's (morshed parts ${ch.name} revert ${file} goes back). morshed build puts it in the app.`);
}

function keyPart({ cfg, ch, charDir, opt, pos, say }) {
  const p = findPart(cfg, ch, pos[2]);
  if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
  const file = p.files[0], name = pos[3];
  if (!name) throw new Error('key <part> <name> [--drop]: a key shape of the part (a dynamic layer: open, smile...), a copy of its drawing whose points you move');
  if (opt.drop) { const n = OPS.dropKey(cfg, ch, file, name); return say(`dropped ${n} and its keys`); }
  const k = OPS.makeKey(cfg, ch, file, name);
  return say(`${file}: key shape ${k.key}${k.created ? ` made (${rel(require('../partedits').svgOf(charDir, k.name))}, a copy of ${file}: move its points, keep their number)` : ' exists'}. Edit it: morshed parts ${ch.name} path ${pos[2]} <i> --d "M..." --key ${k.key}; show it: morshed anim ${ch.name} key <state> <part> --at <t> --shape ${k.key}:1`);
}

// A picture put in a part (a drawing as shapes, pixels as they are), or one that's there turned into shapes.
function picturePart({ cfg, ch, charDir, opt, pos, sub }) {
  const p = findPart(cfg, ch, pos[2]);
  if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
  const PX = require('../pictures'), file = p.files[0], svg = PX.follow(OPS.svgText(charDir, file) || ''), colors = opt.colors ? num(opt.colors, 'colors') : 8;
  let r;
  if (sub === 'picture') {
    if (!pos[3]) throw new Error(`picture <part> <file, or one of the project's pictures> [--as shapes|picture] [--colors 8] [--x --y --width]`);
    const got = PX.read(opt.config ? path.resolve(opt.config) : require('../oldname').config(cfg.root), pos[3]);
    r = PX.put(svg, got.data, got.ext, { as: opt.as || 'auto', colors, x: opt.x ? num(opt.x, 'x') : undefined, y: opt.y ? num(opt.y, 'y') : undefined, width: opt.width ? num(opt.width, 'width') : undefined });
  } else {
    const has = PX.inside(svg).map((x) => x.path), i = pos[3] === undefined && has.length === 1 ? has[0] : +pos[3];
    if (!has.includes(i)) throw new Error(has.length ? `to-shapes ${file} <path>: its pictures are path ${has.join(', ')}` : `${file} has no picture in it`);
    r = PX.toShapes(svg, i, { colors });
  }
  const f = OPS.saveSvg(charDir, file, r.svg), n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  return out({ part: file, shapes: r.shapes, pictures: r.pictures, paths: r.paths, notes: r.notes }, opt.json, () => [`${sub === 'picture' ? 'put' : 'turned it into'} ${[r.shapes && n(r.shapes, 'shape'), r.pictures && n(r.pictures, 'picture')].filter(Boolean).join(' and ')}${sub === 'picture' ? ` in ${file}` : ''} (path${r.paths[0] === r.paths[1] ? ` ${r.paths[0]}` : `s ${r.paths.join(' to ')}`}); saved to ${rel(f)}`, ...r.notes.map((x) => `note: ${x}`)].join('\n'));
}

module.exports = { layoutParts, pathPart, keyPart, picturePart };
