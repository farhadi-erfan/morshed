// morshed parts: the Parts tab from the command line (parts-look.js, parts-shapes.js hold its larger pieces).
'use strict';
const path = require('path');
const fs = require('fs');
const OPS = require('../ops');
const N = require('../names');
const PE = require('../partedits');
const { farSide, coloursOf, colorSlots, paintParts, gradientFrom, labelParts, expressionParts, variantPart } = require('./parts-look');
const { layoutParts, pathPart, keyPart, picturePart } = require('./parts-shapes');
const { parseArgs, checkFlags, knownFlags, project, charOf, fileName, out, findPart, num, rel } = require('./common');

const LOOK = { farSide, coloursOf, colorSlots, paintParts, gradientFrom, labelParts, expressionParts, variantPart };
const SHAPES = { layoutParts, pathPart, keyPart, picturePart };
function partsCmd(argv) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, knownFlags(partsCmd, parentCmd, ...Object.values(LOOK), ...Object.values(SHAPES)), 'parts');
  const cfg = project(opt);
  const ch = charOf(cfg, pos[0]);
  const charDir = path.dirname(ch.rig);
  const sub = pos[1] || 'list';
  const say = (m) => { if (!opt.quiet) console.log(m); };
  // parts/ is usually git-ignored, so a fresh clone or worktree has none:
  // draw them first (as the studio does on start), on stderr to keep --json clean.
  if (!fs.existsSync(path.join(charDir, 'parts', 'layout.json')) && fs.existsSync(path.join(charDir, 'draw.py'))) {
    require('../gitsync').drawParts(cfg.root, (m) => console.error(m), { only: charDir });
  }
  if (sub === 'list') {
    const L = OPS.layers(cfg, ch);
    const { layout } = OPS.layoutOf(charDir);
    const order = new Map(layout.map((e, i) => [fileName(e), i]));
    const views = opt.view ? { [opt.view]: L.views[opt.view] } : L.views;
    if (opt.view && !L.views[opt.view]) throw new Error(`no view "${opt.view}" (${Object.keys(L.views).join(', ')})`);
    if (opt.json) return out({ character: ch.name, views, renamed: L.renamed, layout: layout.map((e, i) => ({ order: i, name: e[0], left: e[1], top: e[2], scale: e[3], rotate: e[4], group: e[5] || null })) }, true);
    for (const [v, root] of Object.entries(views)) {
      console.log(`${v} (front at the top)`);
      const walk = (n, depth) => {
        const tags = [];
        if (n.orig !== n.name) tags.push(`draw.py: ${n.orig}`);
        if (n.files.length > 1) tags.push(`runs: ${n.files.join(', ')}`);
        if (n.studio) tags.push('made in the studio');
        if (n.expr) tags.push(`${n.expr.group}: ${n.expr.options.join(', ')}${n.expr.options.includes(n.expr.def) ? ' (default)' : ''}`);
        if (n.files.length) tags.push(`layer ${n.files.map((f) => order.get(f)).filter((x) => x != null).join(',')}`);
        console.log(`${'  '.repeat(depth + 1)}${n.name}${tags.length ? '  [' + tags.join('; ') + ']' : ''}`);
        [...n.children].reverse().forEach((c) => walk(c, depth + 1));
      };
      walk(root, 0);
    }
    return;
  }
  if (sub === 'paths') {
    const p = findPart(cfg, ch, pos[2]);
    if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
    const svg = OPS.svgText(charDir, p.files[0]);
    const list = OPS.pathList(svg);
    return out({ part: p.files[0], paths: list }, opt.json, () => `${p.files[0]}: ${list.length} path${list.length === 1 ? '' : 's'}, back to front\n` + list.map((x) => `  ${x.i}  ${x.paint.padEnd(32)} box ${x.box.map((v) => Math.round(v)).join(' ')}${x.d.length <= 60 ? '  ' + x.d : ''}`).join('\n'));
  }
  if (sub === 'rename') {
    const r = N.rename(cfg, ch, pos[2], pos[3]);
    return out(r, opt.json, () => `renamed ${r.from} to ${r.to}${r.changed.length ? ` (updated ${r.changed.join(', ')})` : ''}${r.warnings.map((w) => `\nnote: ${w}`).join('')}`);
  }
  if (sub === 'split') {
    const p = findPart(cfg, ch, pos[2]);
    if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
    if (!opt.paths || !opt.name) throw new Error('give --paths 1,3 and --name <new part> (morshed parts <char> paths <part> lists them)');
    const r = OPS.splitPart(charDir, p.files[0], String(opt.paths).split(',').map(Number), opt.name);
    return out(r, opt.json, () => `split ${r.name} out of ${r.part} (path${r.paths.length > 1 ? 's' : ''} ${r.paths.join(', ')}): a child of ${p.node.name}, turning about its own middle`);
  }
  if (sub === 'parent') return parentCmd(cfg, ch, charDir, pos, opt, say);
  if (sub === 'slots' || sub === 'slot') return colorSlots({ ch, opt, pos, say, sub });
  if (sub === 'far') return farSide({ ch, opt, pos, say });
  if (sub === 'colours' || sub === 'colors') return coloursOf({ ch, opt });
  if (sub === 'paint' || sub === 'palette' || sub === 'paints') return paintParts({ ch, opt, pos, say, sub });
  // Parts linked to the drawing code (redraw.js): draw again; keep a part the drawing renamed.
  if (sub === 'redraw') {
    const RD = require('../redraw'), r = RD.redraw(ch, { cfg });
    if (!r.ok) throw new Error(r.error);
    return say([`redrew ${ch.name} from its drawing code (parts edited by hand keep their edits)`, ...r.renamed.map((x) => `the drawing's "${x.to}" looks like its old "${x.from}" (${x.uses.join(', ')}): morshed parts ${ch.name} relink ${x.from} ${x.to} keeps them`)].join('\n'));
  }
  // Two-sided hands (hands.js): a back and a palm per arm, the side following the forearm.
  if (sub === 'hands') {
    const H = require('../hands');
    if (pos[2] === 'remove') { const r = H.remove(cfg, ch); return out(r, opt.json, () => `took out ${r.removed.join(', ')}`); }
    if (pos[2] && pos[2] !== true) throw new Error('hands [--style fingers|fingerless|round] [--size 1.2] [--color "#f6f1e6"] [--wrist] (the arms end at the wrist), or hands remove');
    const color = opt.color && opt.color !== true ? String(opt.color) : null;
    if (color && !/^#[0-9a-f]{3,8}$/i.test(color)) throw new Error('--color: a hex colour like "#f6f1e6"');
    const size = opt.size !== undefined ? num(opt.size, 'size') : 1, style = opt.style;
    if (style !== undefined && !H.STYLES[style]) throw new Error(`--style: ${Object.keys(H.STYLES).join(', ')}`);
    if (!(size >= 0.3 && size <= 3)) throw new Error('--size: 0.3 to 3 times the usual');
    // There already: the same hands drawn another way, the animations kept.
    if (H.madeOf(ch) && (style || opt.size !== undefined || color)) {
      const r = H.restyle(cfg, ch, { style, size: opt.size !== undefined ? size : undefined, color, wrist: opt.wrist ? true : undefined }), m = Object.entries(r.missing);
      return out(r, opt.json, () => `drew ${ch.name}'s hands again, ${H.madeOf(ch).style}; the animations keep their shapes and wrists${m.length ? `\nnote: these hands can't do what ${m.map(([n, o]) => `${n} picks (${o.join(', ')})`).join(', ')}; it shows the usual shape there` : ''}`);
    }
    const r = H.add(cfg, ch, { size, color, wrist: !!opt.wrist, style });
    return out(r, opt.json, () => `drew ${[...new Set(Object.values(r.groups).flatMap((g) => (g.turn || []).map((t) => t.hand)))].join(', ')}: a hand on each arm, turning at its wrist\nIts shape is an expression (${Object.keys(r.groups).join(', ')}: ${Object.keys(H.STYLES[style || 'fingers']).join(', ')}); the back or the palm follows the forearm by itself (a rule: morshed rules). An animation picks a shape in poses "switches" or the Animate tab; "fist-palm" holds one side.\nRedraw or recolour them like any part. morshed build puts them in the app.`);
  }
  if (sub === 'relink') {
    const r = require('../redraw').relink(ch, pos[2], pos[3]);
    return say(`the drawing's "${r.to}" is the part "${r.key}" now: its animation, pivots, labels and edits stay${r.changed.length ? ` (${r.changed.join(', ')})` : ''}. morshed build puts it in the app.`);
  }
  if (sub === 'label' || sub === 'labels') return labelParts({ ch, opt, pos, say, sub });
  if (sub === 'hide' || sub === 'show') {
    throw new Error(`${sub} is the studio's look-behind toggle and isn't saved, so there's nothing to do from the command line. To hide a part in the app, animate its opacity: morshed anim ${ch.name} key <state> <part> --at 0 --opacity 0`);
  }
  if (['move', 'scale', 'rotate', 'mirror', 'order'].includes(sub)) return layoutParts({ cfg, ch, charDir, opt, pos, say, sub });
  // Parts drawn from a file of shapes (or "-": what comes in), as the assistant draws them; no file: what there is to draw on.
  if (sub === 'draw') {
    const DP = require('../drawparts'), view = opt.view;
    if (!pos[2]) return console.log(DP.brief(cfg, ch, view));
    const r = DP.draw(cfg, ch, fs.readFileSync(pos[2] === '-' ? 0 : pos[2], 'utf8'), { view });
    return out(r, opt.json, () => [...r.summary, ...r.notes.map((n) => `note: ${n}`)].join('\n'));
  }
  if (sub === 'path') return pathPart({ cfg, ch, charDir, opt, pos, say });
  // Key shapes: a dynamic layer's shapes, blended by amounts the states key.
  if (sub === 'keys') {
    const list = OPS.keyList(cfg, ch);
    return out(list, opt.json, () => list.length ? list.map((k) => `${k.file}: ${k.key} (${k.name})  ${k.works ? `reshapes ${k.part}; ${k.states.length ? `keyed in ${k.states.join(', ')}` : 'no state keys it yet'}` : 'NOT USED: it doesn\'t match the drawing (morshed build says why)'}`).join('\n') : `${ch.name} has no key shapes (morshed parts ${ch.name} key <part> <name> makes one)`);
  }
  if (sub === 'key') return keyPart({ cfg, ch, charDir, opt, pos, say });
  // Shape variants: a part's look for some states only.
  if (sub === 'variants') {
    const list = OPS.variantList(cfg, ch);
    return out(list, opt.json, () => list.length ? list.map((v) => `${v.group}: ${v.option} (${v.name})  ${v.states.length ? `shown in ${v.states.join(', ')}` : 'no state shows it'}`).join('\n') : `${ch.name} has no shape variants (morshed parts ${ch.name} variant <part> <name> --state <state> makes one)`);
  }
  if (sub === 'variant') return variantPart({ cfg, ch, charDir, opt, pos, say });
  if (sub === 'edited') {
    const PE = require('../partedits');
    const d = PE.drawing(charDir);
    return out(d, opt.json, () => {
      const rows = Object.entries(d).map(([f, x]) => `${f}  ${x.made ? 'made in the studio' : x.changed ? 'DRAWING CHANGED since the edit (revert or keep)' : x.changed === false ? 'edited; drawing unchanged' : 'edited (whether the drawing changed is unknown: run draw.py --parts, or keep to start tracking)'}`);
      return rows.length ? rows.join('\n') : `${ch.name} has no edited shapes: every part is as drawn`;
    });
  }
  if (sub === 'revert' || sub === 'keep') {
    if (!pos[2]) throw new Error(`${sub} <part> (morshed parts ${ch.name} edited lists the edited ones)`);
    const p = findPart(cfg, ch, pos[2]);
    const files = p.files.length === 1 ? p.files : p.files.filter((f) => f === pos[2]);
    if (files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
    if (sub === 'revert') { OPS.revertShapes(charDir, files[0]); return say(`${files[0]} is back to its drawing (draw.py's shapes; its move, if any, stays). morshed build puts it in the app.`); }
    OPS.keepShapes(charDir, files[0]);
    return say(`${files[0]}: your edited shapes stay, now counted as made on today's drawing`);
  }
  if (sub === 'picture' || sub === 'to-shapes') return picturePart({ cfg, ch, charDir, opt, pos, sub });
  // Edit shapes: move / scale / rotate paths inside one part's SVG.
  if (sub === 'shapes') {
    const p = findPart(cfg, ch, pos[2]);
    if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
    const file = p.files[0];
    const op = pos[3];
    if (!op || op === 'list') return partsCmd([pos[0], 'paths', file, ...(opt.json ? ['--json'] : [])]);
    const idx = String(pos[4] ?? '').split(',').filter((x) => x !== '').map(Number);
    if (!idx.length) throw new Error(`which paths? (morshed parts ${ch.name} paths ${file})`);
    const svg = OPS.svgText(charDir, file);
    let next;
    if (op === 'move') next = OPS.transformPaths(svg, idx, { dx: opt.dx ? num(opt.dx, 'dx') : 0, dy: opt.dy ? num(opt.dy, 'dy') : 0 });
    else if (op === 'scale') next = OPS.transformPaths(svg, idx, { scale: num(opt.by, 'by') });
    else if (op === 'rotate') next = OPS.transformPaths(svg, idx, { rotate: num(opt.by, 'by') });
    else throw new Error('shapes: move, scale or rotate');
    const f = OPS.saveSvg(charDir, file, next);
    return say(`${op === 'move' ? 'moved' : op === 'scale' ? 'scaled' : 'rotated'} path${idx.length > 1 ? 's' : ''} ${idx.join(', ')} of ${file}; saved to ${rel(f)}`);
  }
  if (sub === 'expressions') return expressionParts({ cfg, ch, opt, pos, say });
  throw new Error(`parts: unknown command "${sub}" (list, draw, hands, redraw, relink, labels, label, paint, palette, paints, colours, far, slot, slots, paths, path, key, keys, variant, variants, edited, revert, keep, rename, split, parent, move, scale, rotate, mirror, order, shapes, expressions)`);
}

// parent <part> <new parent> | parent <part> --clear: the part (and its
// subtree) under another part of its view (edits/parts.json "parents"). Its
// rest placement and pivot stay; it now moves with its new parent, and is
// drawn where it was (the build makes a draw rule for that).
function parentCmd(cfg, ch, charDir, pos, opt, say) {
  const [name, to] = [pos[2], pos[3]];
  if (!name || (!to && !opt.clear)) throw new Error(`parent <part> <new parent>, or parent <part> --clear (morshed parts ${ch.name} list shows the tree)`);
  const p = findPart(cfg, ch, name);
  if (p.node.follows) throw new Error(`${name} is a draw rule's follow group (it plays ${p.node.follows}'s motion), not a part`);
  const key = p.node.name;
  const pe = PE.read(charDir);
  pe.parents = { ...(pe.parents || {}) };
  const was = Object.keys(pe.parents).find((k) => k === key || k === p.node.orig);
  if (was) delete pe.parents[was];
  // Where it is without this setting (draw.py's tree, with the other edits).
  const map = N.read(charDir);
  const raw = JSON.parse(fs.readFileSync(ch.rig, 'utf8'));
  const base = PE.apply(raw, charDir, () => {}, { ...pe, parts: pe.parts || {}, drawRules: Object.fromEntries(Object.entries(pe.drawRules || {}).filter(([k]) => k !== key)) });
  let home = null;
  for (const root of Object.values(base.views)) {
    const walk = (n, parent) => { if (n.kind !== 'part') return; if (n.name === p.node.orig) home = home || parent; n.children.forEach((c) => walk(c, n)); };
    walk(root, null);
  }
  // Up past any follow groups to the part it really sits in.
  const realOf = (n) => (n && n.follows ? n.follows : n && n.name);
  const homeName = home ? map[realOf(home)] || realOf(home) : null;
  const dropInside = () => { if (pe.drawRules && pe.drawRules[key] && pe.drawRules[key].inside) { pe.drawRules = { ...pe.drawRules }; delete pe.drawRules[key]; } };
  const back = () => {
    dropInside();
    const f = PE.write(charDir, pe);
    return say(`${key} is back under ${homeName || 'its draw.py parent'}${f ? `; saved to ${rel(f)}` : ' (no parts edits left)'}. morshed build puts it in the app.`);
  };
  if (opt.clear) {
    if (!was) return say(`${key} wasn't moved (it's under ${homeName || 'nothing'}, as draw.py has it)`);
    return back();
  }
  const q = findPart(cfg, ch, to);
  if (q.node.follows) throw new Error(`${to} is a draw rule's follow group (it plays ${q.node.follows}'s motion): name ${q.node.follows} instead`);
  if (q.view !== p.view) throw new Error(`${to} is in the ${q.view} view and ${key} in the ${p.view} view: a part can only move within its view`);
  if (q.node.name === key) throw new Error(`${key} can't go under itself`);
  const holds = (a, b) => a.name === b.name || a.children.some((c) => holds(c, b));
  if (holds(p.node, q.node)) throw new Error(`${to} is inside ${key}: a part can't go under one of its own children`);
  if (!home) throw new Error(`${key} is the ${p.view} view's root`);
  if (q.node.name === homeName) { if (!was) return say(`${key} is already under ${to}`); return back(); }
  pe.parents[key] = q.node.name;
  dropInside();
  const f = PE.write(charDir, pe);
  const now = findPart(cfg, ch, key);
  const slot = now.parent && now.parent.follows ? `; drawn where it was (outside ${to}, in ${now.parent.name}, which plays ${to}'s motion)` : '';
  return say(`${key} is now a child of ${q.node.name} (was ${homeName}): its rest pose stays, and it moves with ${q.node.name}${slot}; saved to ${rel(f)}. morshed build puts it in the app.`);
}

module.exports = { partsCmd };
