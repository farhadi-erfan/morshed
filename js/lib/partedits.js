// Parts-layout edits from the studio (Rig → Parts layout), kept beside the
// character like its other edits and merged into the rig by `morshed build`:
//
//   <character folder>/edits/parts.json
//   {
//     "morshed-parts": 1,
//     "parts": {
//       "earL":   { "base": [x0, y0, w, h], "layout": [left, top, [sx, sy], rotate], "shapes": true },
//       "earL-1": { "split": "earL", "base": [...], "layout": [...], "shapes": true },
//       "brow":   { "split": "sHead-2", "pivot": [403, 154], "base": [...], "shapes": true },
//       "mFrown": { "add": { "parent": "head", "after": "mFlat", "pivot": [352, 300], "opacity": 0 },
//                   "group": "mouth", "option": "frown", "base": [...], "shapes": true }
//     },
//     "order": ["front|tail", "front|torso", ...]     (only if parts were restacked)
//     "drawRules": { "armL": { "above": "legL" } },   (drawn above / below a part
//                                                       outside its own group)
//     "parents": { "sTail": "sTorso" }                 (a part moved under another)
//   }
//   <character folder>/edits/parts/<part>.svg       a part's edited shapes (stage pixels)
//   "tail_pounce": { "variant": "tail", "option": "pounce", "shapes": true }
//                             a shape variant of a part's art (a look for some
//                             states only): edits/parts/tail_pounce.svg, drawn
//                             like tail's. The build wraps tail's own art as
//                             tail_drawn and puts tail_pounce beside it, both
//                             inside tail (its children and motion stay as
//                             they are), and the expression group "tail"
//                             (options drawn, pounce) picks one per state
//                             (edits/poses.json: "switches": {"tail": "pounce"}).
//   "drawn": "3f9a0c1b2d4e"   on a part with shapes: a hash of draw.py's SVG of it
//                             when it was first edited. If draw.py draws it
//                             differently later, the build, morshed check and the
//                             studio say so (the edit still wins); Revert to
//                             drawing drops the edit, Keep takes the new hash.
//
// Names are the parts editor's: the part's name, or <name>-2, -3, ... for the
// later runs of a part whose art is split by its children (draw.py --parts).
// base: the part as draw.py --parts placed it (its box, stage pixels); layout:
// where the editor put it (the layout.json entry: left, top, scale, rotation
// about its top centre; a negative sx mirrors). shapes: its shapes were edited
// (the SVG above replaces them). box: those shapes needed another box than the
// drawing's (its SVG's viewBox); base and layout are then in that one. split: a new part split off another (its
// paths, exactly as drawn, moved out of that part): it goes inside that part,
// right after the paths it came from, turning about its own `pivot` (stage
// pixels; the middle of its shapes if not given), so it follows the part and
// can also move on its own. add: a new
// part (an expression option, a hat): under `parent`, after `after`, turning
// about `pivot` (stage pixels), at rest opacity `opacity`; group/option put it
// in an expression group (see edits/expressions.json). order: the
// editor's stacking order: siblings, a part against the shapes of the part it
// hangs from, and (lifted out, as a draw rule does) parts of other groups; what
// can't be drawn that way is reported (stackLike). drawRules (Rive's Draw
// Order rules; Spine keeps draw order apart from bones the same way): a part
// drawn above or below a part in another group, while it still moves with its
// own: it's taken out of its group and wrapped in follow
// groups (<group>-for-<part>, one per group it left) that play their group's
// motion (states.js), placed next to that part. So a biped's arms, children of
// the torso, can be drawn over the legs, which are drawn over the torso.
// parents: a part moved under another part of the same view, with its whole
// subtree. Its rest placement doesn't change (the rig is in stage units, pivots
// included): only what it inherits does, so it now moves with its new parent.
// It keeps its old place in the drawing order: the build gives it a draw rule
// (not saved) next to the part it was drawn next to, so it's drawn where it
// was. An explicit draw rule for it wins; { "inside": true } as its draw rule
// keeps it inside its new parent, stacked by `order` like any child. Moved up
// into a part that already held it, it goes right after the branch it left.
//
// parts/ stays what draw.py --parts wrote, so re-running it never loses these;
// an edit whose part has gone is reported and skipped.
'use strict';
const fs = require('fs');
const path = require('path');
const { shapesOf, parse } = require('./pathdata');

const dirOf = (charDir) => path.join(charDir, 'edits');
const fileOf = (charDir) => path.join(dirOf(charDir), 'parts.json');
const svgOf = (charDir, part) => path.join(dirOf(charDir), 'parts', `${part}.svg`);
const empty = () => ({ 'morshed-parts': 1, parts: {} });
// ---- the drawing an edit was made on -----------------------------------------------
const drawnOf = (charDir, file) => path.join(charDir, 'parts', `${file}.svg`);
const normSvg = (s) => String(s).replace(/\s+/g, ' ').replace(/ class="[^"]*"/g, '').trim();
const hashOf = (svg) => require('crypto').createHash('sha1').update(normSvg(svg)).digest('hex').slice(0, 12);
// draw.py's SVG of a part, hashed; null when parts/ hasn't been drawn (a fresh checkout).
function drawnHash(charDir, file) {
  const f = drawnOf(charDir, file);
  return fs.existsSync(f) ? hashOf(fs.readFileSync(f, 'utf8')) : null;
}
// Every part whose shapes were edited: {file: {changed, drawn, split}}. changed:
// true when draw.py's drawing of it differs from the one it was edited on, false
// when it's the same, null when that can't be told (no parts/ yet, an edit made
// before morshed kept the hash, or a part made in the studio, which has no drawing).
function drawing(charDir, pe = read(charDir)) {
  const out = {};
  for (const [file, e] of Object.entries(pe.parts)) {
    if (!e.shapes) continue;
    const made = !!(e.split || e.add || e.variant || e.keyOf);
    const now = made ? null : drawnHash(charDir, file);
    out[file] = { changed: made || !e.drawn || !now ? null : now !== e.drawn, made, hash: e.drawn || null };
  }
  return out;
}

const fileName = (entryName) => entryName.split('|').pop();
const { scl } = require('./small');

function read(charDir) {
  const f = fileOf(charDir);
  if (!fs.existsSync(f)) return empty();
  const pe = JSON.parse(fs.readFileSync(f, 'utf8'));
  pe.parts = pe.parts || {};
  return pe;
}
const hasRules = (pe) => !!(pe.drawRules && Object.keys(pe.drawRules).length);
const hasParents = (pe) => !!(pe.parents && Object.keys(pe.parents).length);
const extras = (pe) => ({ ...(hasRules(pe) ? { drawRules: pe.drawRules } : {}), ...(hasParents(pe) ? { parents: pe.parents } : {}), ...(pe.loose && pe.loose.length ? { loose: pe.loose } : {}) }); // not the editor's layout to change
const none = (pe) => !Object.keys(pe.parts).length && !pe.order && !hasRules(pe) && !hasParents(pe) && !(pe.loose && pe.loose.length);
// The hand edits, order and rules; the document's other sections (names,
// labels, pivots, paint: partdoc.js) stay as saved.
function write(charDir, pe) {
  const PD = require('./partdoc'), was = PD.raw(charDir), doc = {};
  for (const s of PD.SECTIONS) if (s in was) doc[s] = was[s];
  doc.parts = pe.parts;
  if (pe.order) doc.order = pe.order;
  Object.assign(doc, extras(pe));
  return PD.save(charDir, doc);
}

// ---- geometry (stage pixels) -------------------------------------------------
// The parts editor draws a part's image (w x h, its box) with: translate to
// (left + w/2, top), scale, rotate, translate (-w/2, 0). As a matrix taking
// image pixels to stage pixels:
function placeOf([left, top, s, rot], w) {
  const [sx, sy] = scl(s), r = ((rot || 0) * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r);
  // p' = T(left + w/2, top) . S . R . T(-w/2, 0) . p
  const a = sx * c, b = sy * n, cc = -sx * n, d = sy * c; // S.R as [a cc; b d]
  return { a, b, c: cc, d, e: left + w / 2 - a * (w / 2), f: top - b * (w / 2) };
}
const mul = (m, k) => ({ a: m.a * k.a + m.c * k.b, b: m.b * k.a + m.d * k.b, c: m.a * k.c + m.c * k.d, d: m.b * k.c + m.d * k.d, e: m.a * k.e + m.c * k.f + m.e, f: m.b * k.e + m.d * k.f + m.f });
const mapPt = (m, [x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
const differs = (a, b) => Math.abs(a - b) > 0.05;

// Stage -> stage: from where draw.py put the part to where the editor put it.
function moveOf(edit) {
  const [x0, y0, w] = edit.base;
  const from = { a: 1, b: 0, c: 0, d: 1, e: -x0, f: -y0 }; // stage -> image pixels at the base
  return mul(placeOf(edit.layout, w), from);
}
const identity = (m) => !differs(m.a, 1) && !differs(m.b, 0) && !differs(m.c, 0) && !differs(m.d, 1) && !differs(m.e, 0) && !differs(m.f, 0);

// The same placement for a part whose SVG now has the box `to` (stage pixels), not `from`. -> a layout, or null (at rest)
function reframe(layout, from, to) {
  if (!layout) return null;
  const m = moveOf({ base: from, layout }); if (identity(m)) return null;
  const [x, y] = mapPt(m, [to[0] + to[2] / 2, to[1]]);
  return [+(x - to[2] / 2).toFixed(2), +y.toFixed(2), layout[2], layout[3]];
}
// A part's shapes got another box (null: back to the drawing's, `drawn`).
function setBox(edit, box, drawn) {
  const was = edit.box || edit.base || drawn, now = box || drawn, lay = reframe(edit.layout, was, now);
  delete edit.layout; delete edit.box; edit.base = now.slice();
  if (box) edit.box = box.slice();
  if (lay) edit.layout = lay;
  return edit;
}

// ---- the editor's side: layout.json in, edits out, and back ------------------
// sizeOf(file) -> [w, h] of a part's SVG as draw.py --parts wrote it.
function record(fresh, posted, pe, sizeOf) {
  const byName = new Map(fresh.map((e) => [e[0], e]));
  const parts = {};
  for (const [name, edit] of Object.entries(pe.parts)) if (edit.shapes || edit.split || edit.add) parts[name] = { ...edit }; // keep shape, split and added-part records
  posted.forEach((e, i) => {
    const file = fileName(e[0]);
    const was = byName.get(e[0]);
    if (was) {
      const own = parts[file] && parts[file].box; // redrawn in another box: it sits there
      if (own) { const at = [own[0], own[1], 1, 0], off = differs(e[1], at[0]) || differs(e[2], at[1]) || scl(e[3]).some((v) => differs(v, 1)) || differs(e[4] || 0, 0); parts[file].base = own.slice(); if (off) parts[file].layout = [e[1], e[2], e[3], e[4] || 0]; else delete parts[file].layout; return; }
      const [w, h] = sizeOf(file);
      const moved = differs(e[1], was[1]) || differs(e[2], was[2]) || scl(e[3]).some((v, k) => differs(v, scl(was[3])[k])) || differs(e[4] || 0, was[4] || 0);
      if (moved) parts[file] = { ...(parts[file] || {}), base: [was[1], was[2], w, h], layout: [e[1], e[2], e[3], e[4] || 0] };
      else if (parts[file]) { delete parts[file].layout; if (!parts[file].shapes && !parts[file].split && !parts[file].add) delete parts[file]; else parts[file].base = [was[1], was[2], w, h]; }
    } else if (parts[file] && (parts[file].split || parts[file].add)) {
      parts[file].layout = [e[1], e[2], e[3], e[4] || 0];
      parts[file].entry = [e[0], e[5] || '']; // its name in the layout (option|name) and group
    } else {
      // A part the editor added without telling us where from: the entry before it.
      const prev = posted.slice(0, i).reverse().find((x) => byName.has(x[0]));
      if (prev) {
        const pf = fileName(prev[0]);
        const [w, h] = sizeOf(pf);
        parts[file] = { split: pf, base: [prev[1], prev[2], w, h], layout: [e[1], e[2], e[3], e[4] || 0], entry: [e[0], e[5] || ''], shapes: !!(parts[file] && parts[file].shapes) };
      }
    }
  });
  // Restacked: the posted order differs from where the parts would be without
  // an order (draw.py's, with split and added parts placed as merge places them),
  // studio-made parts included.
  const natural = merge(fresh, { parts }).layout.map((e) => e[0]);
  const names = posted.map((e) => e[0]);
  const common = names.filter((n) => natural.includes(n));
  const naturalCommon = natural.filter((n) => names.includes(n));
  const restacked = common.some((n, i) => n !== naturalCommon[i]);
  return { 'morshed-parts': 1, parts, ...(restacked ? { order: names } : {}), ...extras(pe) }; // draw rules and parents aren't the editor's layout to change
}

// The layout the editor should show: what draw.py --parts wrote, with the edits
// on top (a part draw.py has since moved keeps the edit's offset).
function merge(fresh, pe) {
  const warnings = [];
  const out = fresh.map((e) => e.slice());
  const at = new Map(out.map((e, i) => [fileName(e[0]), e]));
  for (const [file, edit] of Object.entries(pe.parts)) {
    if (edit.split || edit.variant || edit.keyOf || (edit.add && !at.has(file))) continue; // added parts are placed below
    const e = at.get(file);
    if (!e) { warnings.push(`${file}: no such part in parts/ any more (draw.py changed?); its edit is kept but not shown`); continue; }
    if (edit.box) { [e[1], e[2], e[3], e[4]] = edit.layout || [edit.box[0], edit.box[1], 1, 0]; continue; }
    if (edit.layout) {
      e[1] = +(e[1] + (edit.layout[0] - edit.base[0])).toFixed(1);
      e[2] = +(e[2] + (edit.layout[1] - edit.base[1])).toFixed(1);
      e[3] = edit.layout[2];
      e[4] = edit.layout[3];
    }
  }
  const lastSplit = new Map();
  for (const [file, edit] of Object.entries(pe.parts)) {
    if (!edit.split) continue;
    const from = at.get(edit.split);
    if (!from) { warnings.push(`${file}: split from ${edit.split}, which is gone`); continue; }
    const [name, group] = edit.entry || [from[0].includes('|') ? `${from[0].split('|')[0]}|${file}` : file, from[5]];
    const lay = edit.layout || [from[1], from[2], from[3], from[4]];
    const entry = [name, lay[0], lay[1], lay[2], lay[3], group || ''];
    // After the part it came from and any pieces split off it before.
    const prev = lastSplit.get(edit.split) || from;
    out.splice(out.indexOf(prev) + 1, 0, entry);
    lastSplit.set(edit.split, entry);
    at.set(file, entry);
  }
  for (const [file, edit] of Object.entries(pe.parts)) {
    if (!edit.add || at.has(file) || !edit.base) continue;
    const after = edit.add.after && at.get(edit.add.after);
    const lay = edit.layout || [edit.base[0], edit.base[1], 1, 0];
    const view = edit.view || (after && after[5] === 'view' ? after[0].split('|')[0] : null);
    const entry = [edit.option ? `${edit.option}|${file}` : view ? `${view}|${file}` : file, lay[0], lay[1], lay[2], lay[3], edit.group || (view ? 'view' : '')];
    if (edit.option && view) entry[6] = view; // an option drawn in one view (the editor shows it only there)
    // With nothing to go after, by the part it hangs from: a far hand behind the body, not on top of it all.
    const by = after || at.get(edit.add.parent);
    if (by) out.splice(out.indexOf(by) + 1, 0, entry); else out.push(entry);
    at.set(file, entry);
  }
  if (pe.order) {
    const rank = new Map(pe.order.map((n, i) => [n, i]));
    const ranked = out.filter((e) => rank.has(e[0])).sort((a, b) => rank.get(a[0]) - rank.get(b[0]));
    let k = 0;
    for (let i = 0; i < out.length; i++) if (rank.has(out[i][0])) out[i] = ranked[k++];
  }
  return { layout: out, warnings };
}

// ---- the build's side: the edits into the rig ----------------------------------
// The rig's art runs per part, named as draw.py --parts names them.
function runsOf(rig) {
  const runs = new Map(); // file -> {node, parent, view, from, to} (children indices)
  for (const [view, root] of Object.entries(rig.views)) {
    const walk = (node, parent) => {
      if (node.kind !== 'part') return;
      let k = 0, start = -1;
      const flush = (end) => {
        if (start < 0) return;
        k++;
        // A shape variant's wrapper (apply) keeps its run's name: tail_drawn holds tail's art.
        const own = node.variant && node.variant.option === 'drawn' ? node.variant.of : node.name;
        runs.set(k === 1 ? own : `${own}-${k}`, { node, parent, view, from: start, to: end });
        start = -1;
      };
      node.children.forEach((c, i) => {
        if (c.kind === 'part') { flush(i); walk(c, node); }
        else if (!c.maskName && start < 0) start = i;
      });
      flush(node.children.length);
    };
    walk(root, null);
  }
  return runs;
}

// The rig with the parts edits applied (a copy). warn(message) for skipped ones.
// Shape variants by the run they vary: {file: [{name, option}]}.
function variantsOf(pe) {
  const out = {};
  for (const [name, e] of Object.entries(pe.parts || {})) if (e.variant && e.option) (out[e.variant] = out[e.variant] || []).push({ name, option: e.option });
  return out;
}
// The expression groups the variants make: {file: {default: 'drawn', options: {drawn: [file_drawn], option: [name]}}}.
function variantSwitches(pe) {
  const out = {};
  for (const [file, opts] of Object.entries(variantsOf(pe))) out[file] = { default: 'drawn', options: { drawn: [`${file}_drawn`], ...Object.fromEntries(opts.map((o) => [o.option, [o.name]])) } };
  return out;
}
const variantName = (file, option) => `${file}_${option}`;

function apply(rig, charDir, warn = () => {}, pe = read(charDir)) {
  if (none(pe)) return rig;
  if (!rig.views_meta) {
    warn('parts edits skipped: this rig was drawn by a morshed older than 0.7: run its draw.py again');
    return rig;
  }
  const out = JSON.parse(JSON.stringify(rig));
  const runs = runsOf(out);
  const artOf = new Map(); // shape -> the run it belongs to, kept through the edits below
  const tag = (file, shapes) => { for (const c of shapes) if (c.kind !== 'part') artOf.set(c, file); };
  for (const [file, run] of runs) tag(file, run.node.children.slice(run.from, run.to));
  const toRig = (view) => {
    const m = out.views_meta[view];
    const k = m.scale;
    return { R: (p) => [(p[0] - m.feet[0]) * k + m.at[0], (p[1] - m.feet[1]) * k + m.at[1]], k, width: k * (m.stroke_scale || 1) };
  };
  // Stage -> stage move as a rig-units matrix: R . A . R^-1.
  const rigMove = (A, view) => {
    const { R, k } = toRig(view);
    const m = out.views_meta[view];
    const inv = (p) => [(p[0] - m.at[0]) / k + m.feet[0], (p[1] - m.at[1]) / k + m.feet[1]];
    return (p) => R(mapPt(A, inv(p)));
  };
  const xform = (shapes, f, det) => {
    const g = (p) => f(p);
    const ws = Math.sqrt(Math.abs(det)) || 1;
    return shapes.map((s) => {
      if (s.kind === 'svg') return { ...s, paths: s.paths.map((p) => ({ closed: p.closed, start: g(p.start), segs: p.segs.map((x) => (x.c1 ? { c1: g(x.c1), c2: g(x.c2), p: g(x.p) } : { p: g(x.p) })) })), paint: { ...s.paint, width: s.paint.width ? +(s.paint.width * ws).toFixed(3) : s.paint.width } };
      if (s.kind === 'poly') return { ...s, points: s.points.map(g) };
      return s;
    });
  };
  const shapesFor = (file, view) => {
    const f = svgOf(charDir, file);
    if (!fs.existsSync(f)) return null;
    const { R, width } = toRig(view);
    return shapesOf(fs.readFileSync(f, 'utf8'), R, width);
  };
  // Edits to existing parts first (shapes, then the move), then split-off parts.
  const replaced = []; // [run, newShapes], applied from the back so indices hold
  // What follows each run (a child part, a mask, or the end): split-off
  // children go right before it, after the run's (remaining) shapes.
  for (const run of runs.values()) run.next = run.node.children[run.to] || null;
  const drew = drawing(charDir, pe);
  for (const [file, edit] of Object.entries(pe.parts)) {
    if (edit.split || edit.add || edit.variant || edit.keyOf) continue;
    const run = runs.get(file);
    if (!run) { warn(`edits/parts.json: "${file}" isn't a part of this rig any more; skipped`); continue; }
    if (drew[file] && drew[file].changed) warn(`edits/parts/${file}.svg: draw.py draws ${file} differently since its shapes were edited; the edit is kept. morshed parts <char> revert ${file} goes back to the drawing, keep ${file} keeps the edit and stops this note`);
    let shapes = (edit.shapes && shapesFor(file, run.view)) || run.node.children.slice(run.from, run.to);
    if (edit.layout && edit.base) {
      const A = moveOf(edit);
      if (!identity(A)) shapes = xform(shapes, rigMove(A, run.view), A.a * A.d - A.b * A.c);
    }
    replaced.push([run, shapes]);
  }
  // Shape variants: the run's art (as edited) becomes <run>_drawn, and each
  // variant a sibling beside it, inside the same part (moved like the run).
  const vars = variantsOf(pe);
  for (const [file, opts] of Object.entries(vars)) {
    const run = runs.get(file);
    if (!run) { warn(`edits/parts.json: ${opts.map((o) => o.name).join(', ')}: a variant of "${file}", which isn't a part of this rig any more; skipped`); continue; }
    let r = replaced.find((x) => x[0] === run);
    if (!r) replaced.push((r = [run, run.node.children.slice(run.from, run.to)]));
    const edit = pe.parts[file] || {};
    const A = edit.layout && edit.base ? moveOf(edit) : null;
    const nodes = [{ kind: 'part', name: `${file}_drawn`, pivot: run.node.pivot, variant: { of: file, option: 'drawn' }, children: r[1] }];
    for (const o of opts) {
      let shapes = shapesFor(o.name, run.view);
      if (!shapes) { warn(`edits/parts.json: "${o.name}" has no shapes (edits/parts/${o.name}.svg); skipped`); continue; }
      if (A && !identity(A)) shapes = xform(shapes, rigMove(A, run.view), A.a * A.d - A.b * A.c);
      nodes.push({ kind: 'part', name: o.name, pivot: run.node.pivot, opacity: 0, variant: { of: file, option: o.option }, children: shapes });
    }
    r[1] = nodes;
  }
  // Key shapes (shapekeys.js): each run's drawing (as edited and moved) gets
  // its key shapes, moved the same, for the dynamic layer to blend.
  const SK = require('./shapekeys');
  for (const [file, keys] of Object.entries(SK.keysOf(pe))) {
    const run = runs.get(file);
    if (!run) { warn(`edits/parts.json: key shapes of "${file}", which isn't a part of this rig any more; skipped`); continue; }
    if (vars[file]) { warn(`edits/parts.json: ${file} has shape variants and key shapes; a part can have one or the other, so its key shapes are skipped`); continue; }
    const r = replaced.find((x) => x[0] === run);
    const base = r ? r[1] : run.node.children.slice(run.from, run.to);
    const edit = pe.parts[file] || {};
    const A = edit.layout && edit.base ? moveOf(edit) : null;
    const keyed = {};
    for (const k of keys) {
      let shapes = shapesFor(k.name, run.view);
      if (!shapes) { warn(`edits/parts.json: "${k.name}" has no shapes (edits/parts/${k.name}.svg); skipped`); continue; }
      if (A && !identity(A)) shapes = xform(shapes, rigMove(A, run.view), A.a * A.d - A.b * A.c);
      keyed[k.key] = shapes;
    }
    SK.attach(run.node.name, base, keyed, require('./svg').shapeSvg, warn);
  }
  replaced.sort((x, y) => y[0].from - x[0].from);
  const fileOfRun = new Map([...runs].map(([file, run]) => [run, file]));
  for (const [run, shapes] of replaced) tag(fileOfRun.get(run), shapes);
  for (const [run, shapes] of replaced) run.node.children.splice(run.from, run.to - run.from, ...shapes);
  const taken = new Set();
  for (const root of Object.values(out.views)) { const w = (n) => { if (n.kind !== 'part') return; taken.add(n.name); n.children.forEach(w); }; w(root); }
  for (const [file, edit] of Object.entries(pe.parts)) {
    if (!edit.split) continue;
    const origin = runs.get(edit.split);
    if (!origin) { warn(`edits/parts.json: "${file}" was split from "${edit.split}", which isn't in this rig any more; skipped`); continue; }
    let shapes = shapesFor(file, origin.view);
    if (!shapes) { warn(`edits/parts.json: "${file}" has no shapes (edits/parts/${file}.svg); skipped`); continue; }
    if (edit.layout && edit.base) {
      const A = moveOf(edit);
      if (!identity(A)) shapes = xform(shapes, rigMove(A, origin.view), A.a * A.d - A.b * A.c);
    }
    if (taken.has(file)) { warn(`edits/parts.json: "${file}" is already a part of this rig; the split-off one is skipped`); continue; }
    // A child of the part it came from, right after that run's shapes, turning
    // about its own middle (moved with it, if the editor moved it).
    const piv = edit.pivot || pivotOfPaths(pathTags(fs.readFileSync(svgOf(charDir, file), 'utf8'))) || [0, 0];
    const A = edit.layout && edit.base ? moveOf(edit) : null;
    const pivot = A && !identity(A) ? rigMove(A, origin.view)(toRig(origin.view).R(piv)) : toRig(origin.view).R(piv);
    const node = { kind: 'part', name: file, pivot, children: shapes };
    const kids = origin.node.children;
    const at = origin.next ? kids.indexOf(origin.next) : -1;
    kids.splice(at >= 0 ? at : kids.length, 0, node);
    taken.add(file);
  }
  // Added parts (new expression options, a hat): a new node under their parent.
  const unnamed = require('./names').inverse(require('./names').read(charDir));
  const nodes = new Map();
  for (const [view, root] of Object.entries(out.views)) {
    const walk = (n, parent) => { if (n.kind !== 'part') return; nodes.set(n.name, { node: n, parent, view }); n.children.forEach((c) => walk(c, n)); };
    walk(root, null);
  }
  for (const [file, edit] of Object.entries(pe.parts)) {
    if (!edit.add) continue;
    if (nodes.has(file)) { warn(`edits/parts.json: "${file}" is already a part of this rig; the added one is skipped`); continue; }
    // The parent by draw.py's name, or by the name a rename gave it (edits/names.json).
    const par = nodes.get(edit.add.parent) || nodes.get(unnamed[edit.add.parent]);
    if (!par) { warn(`edits/parts.json: "${file}" goes under "${edit.add.parent}", which isn't in this rig; skipped`); continue; }
    let shapes = shapesFor(file, par.view);
    if (!shapes) { warn(`edits/parts.json: "${file}" has no shapes (edits/parts/${file}.svg); skipped`); continue; }
    if (edit.layout && edit.base) {
      const A = moveOf(edit);
      if (!identity(A)) shapes = xform(shapes, rigMove(A, par.view), A.a * A.d - A.b * A.c);
    }
    const { R } = toRig(par.view);
    const node = { kind: 'part', name: file, pivot: R(edit.add.pivot), children: shapes };
    if (edit.add.opacity != null && edit.add.opacity !== 1) node.opacity = edit.add.opacity;
    const kids = par.node.children;
    const after = edit.add.after ? kids.findIndex((c) => c.name === edit.add.after || c.name === unnamed[edit.add.after]) : -1;
    kids.splice(after >= 0 ? after + 1 : kids.length, 0, node);
    nodes.set(file, { node, parent: par.node, view: par.view });
  }
  // Restacking: sibling parts take the editor's order (again after the moves,
  // for a part kept inside its new parent).
  const restack = () => {
    if (!pe.order) return;
    const rank = new Map(pe.order.map((n, i) => [fileName(n), i]));
    const walk = (node) => {
      if (node.kind !== 'part') return;
      // What's stacked here: each child part, and the part's own art between them
      // (a foot can go in front of the shin it hangs from). Masked art stays put.
      const own = !node.children.some((c) => c.maskName);
      const items = [];
      for (const c of node.children) {
        const file = c.kind === 'part' ? (c.variant ? c.variant.of : c.name) : own ? artOf.get(c) : null;
        const last = items[items.length - 1];
        if (c.kind !== 'part' && last && last.art && last.file === file) last.nodes.push(c);
        else items.push({ file, art: c.kind !== 'part', nodes: [c] });
      }
      const ranked = items.filter((x) => x.file && rank.has(x.file)).sort((a, b) => rank.get(a.file) - rank.get(b.file));
      let k = 0;
      node.children = items.flatMap((x) => (x.file && rank.has(x.file) ? ranked[k++] : x).nodes);
      node.children.forEach(walk);
    };
    Object.values(out.views).forEach(walk);
  };
  restack();
  const rules = Object.fromEntries(Object.entries(pe.drawRules || {}).filter(([, r]) => r && (r.above || r.below)));
  if (hasParents(pe)) {
    const kept = reparent(out, pe.parents, unnamed, pe.drawRules || {}, warn);
    restack();
    Object.assign(rules, kept);
  }
  if (Object.keys(rules).length) drawRules(out, rules, unnamed, warn);
  if (pe.order) stackLike(out, pe, artOf, unnamed, warn);
  return out;
}

// A person restacked parts: one with a draw rule (or a new parent, which keeps
// its old slot by a rule) that isn't where it was among the other parts drops
// the rule, so the order they saved decides.
function giveWay(pe, was, now, unnamed = {}) {
  const viewOf = (e) => e[6] || (e[0].includes('|') && e[5] === 'view' ? e[0].split('|')[0] : '');
  const behind = (list, mine) => { // what's drawn behind the part, in its view
    const at = list.map((e, i) => (mine(e) ? i : -1)).filter((i) => i >= 0);
    if (!at.length) return null;
    const v = viewOf(list[at[0]]);
    return JSON.stringify(at.map((i) => list.slice(0, i).filter((e) => !mine(e) && viewOf(e) === v).map((e) => e[0]).sort()));
  };
  const rules = { ...(pe.drawRules || {}) };
  for (const name of new Set([...Object.keys(rules), ...Object.keys(pe.parents || {})])) {
    const names = [name, unnamed[name]].filter(Boolean);
    const mine = (e) => names.some((n) => fileName(e[0]) === n || (fileName(e[0]).startsWith(n) && /^[-_]?\d+$/.test(fileName(e[0]).slice(n.length)) && !(pe.parents || {})[fileName(e[0])]));
    const a = behind(was, mine), b = behind(now, mine);
    // Or its rule already says otherwise than the order they see.
    const r = rules[name] || {}, near = r.above || r.below, by = near && [near, unnamed[near]];
    const at = (f) => now.map((e, i) => (f(e) ? i : -1)).filter((i) => i >= 0);
    const me = at(mine), it = by ? at((e) => by.includes(fileName(e[0]))) : [];
    const against = me.length && it.length && (r.above ? Math.min(...me) < Math.min(...it) : Math.max(...me) > Math.max(...it));
    if (a === null || b === null || (a === b && !against)) continue;
    if ((pe.parents || {})[name]) rules[name] = { inside: true }; else delete rules[name];
  }
  const out = { ...pe };
  if (Object.keys(rules).length) out.drawRules = rules; else delete out.drawRules;
  return out;
}

// The order's moves across groups (Bring forward past another limb): what
// restacking inside each group can't do. The fewest parts that are out of place
// are lifted next to the part they were put by, moving as before (drawRules).
// A view it can't be made exact in keeps its own stacking, and says so.
function stackLike(rig, pe, artOf, unnamed, warn) {
  const rank = new Map(pe.order.map((n, i) => [fileName(n), i]));
  const inside = (n) => ((pe.drawRules || {})[n] || {}).inside;
  const placed = new Set([...Object.keys(pe.drawRules || {}), ...Object.keys(pe.parents || {})].filter((n) => !inside(n)).flatMap((n) => [n, unnamed[n]].filter(Boolean)));
  const drawn = (root) => { // the ranked art, back to front: [{file, node}]
    const seq = [];
    const walk = (n, from) => {
      if (placed.has(n.name)) return; // its own rule says where it's drawn
      const at = n.variant ? from : n;
      for (const c of n.children) {
        if (c.kind === 'part') walk(c, n);
        else { const f = artOf.get(c) || n.name; if (rank.has(f) && !(seq.length && seq[seq.length - 1].file === f)) seq.push({ file: f, node: at }); }
      }
    };
    walk(root, root);
    return seq;
  };
  const sorted = (q) => q.every((x, i) => !i || rank.get(q[i - 1].file) <= rank.get(x.file));
  for (const view of Object.keys(rig.views)) {
    if (sorted(drawn(rig.views[view]))) continue;
    // As it is; else with each part's later layers as parts of their own (they hang
    // from it, so they still move with it), so that something can go between them.
    const a = solve(rig.views[view], view), b = a.done ? null : peeled(rig.views[view]), c = b && solve(b, view);
    const done = a.done || (c && c.done) || apart(rig.views[view]) || (b && apart(b));
    if (done) { rig.views[view] = done; continue; }
    warn(`edits/parts.json: ${a.names.join(', ')}: put between layers of another part, which moving art can't follow; drawn in ${a.names.length > 1 ? 'their' : 'its'} own place${Object.keys(rig.views).length > 1 ? ` (${view})` : ''}. morshed parts <char> order <part> --after <other part> puts it in front of the whole part`);
  }
  // Several limbs in each other's layers at once (both arms, each within a leg): every part keeps
  // what's drawn next to it, and what isn't is drawn on its own there, still following its limb.
  function apart(root) {
    const copy = (n) => { const c = n.kind === 'part' ? { ...n, children: n.children.map(copy) } : { ...n }; if (artOf.has(n)) artOf.set(c, artOf.get(n)); return c; };
    const top = copy(root), at = new Map(drawn(top).slice().sort((x, y) => rank.get(x.file) - rank.get(y.file)).map((x, i) => [x.file, i]));
    const of = (n) => drawn(n).map((x) => at.get(x.file)).filter((i) => i != null);
    const whole = (q) => q.every((i, k) => !k || i === q[k - 1] + 1), mid = (q) => q.reduce((x, y) => x + y, 0) / q.length;
    const parts = (n) => n.children.filter((c) => c.kind === 'part' && !c.variant && of(c).length);
    const units = []; // [{node, first}]
    const wrap = (node, chain) => chain.reduceRight((inner, g) => ({ kind: 'part', name: `${g.name}-for-${node.name}`, pivot: g.pivot, follows: g.name, children: [inner], ...(g.opacity != null && g.opacity !== 1 ? { opacity: g.opacity } : {}) }), node);
    const free = (n, chain) => {
      const out = [], own = of({ ...n, children: n.children.filter((c) => !parts(n).includes(c)) }), home = own.length ? mid(own) : mid(of(n));
      const without = (c) => of({ ...n, children: n.children.filter((x) => x !== c) });
      while (!whole(of(n)) && parts(n).length) {
        const kids = parts(n), c = kids.find((x) => whole(without(x))) || kids.sort((x, y) => Math.abs(mid(of(y)) - home) - Math.abs(mid(of(x)) - home))[0];
        n.children = n.children.filter((x) => x !== c); out.push(c);
      }
      const q = of(n); units.push({ node: wrap(n, chain), first: q.length ? q[0] : home });
      for (const c of out) free(c, [...chain, n]);
    };
    const kids = parts(top), rest = top.children.filter((c) => !kids.includes(c));
    for (const c of kids) free(c, []);
    top.children = [...rest, ...units.sort((x, y) => x.first - y.first).map((u) => u.node)];
    return sorted(drawn(top)) ? top : null;
  }
  function peeled(root) {
    const taken = new Set(), again = new Map(); let any = false;
    const see = (n) => { if (n.kind === 'part') { taken.add(n.name); n.children.forEach(see); } }; see(root);
    const copy = (n) => { if (n.kind !== 'part') { const c = { ...n }; again.set(n, c); return c; } return { ...n, children: n.children.map(copy) }; };
    const out = copy(root); for (const [x, c] of again) if (artOf.has(x)) artOf.set(c, artOf.get(x));
    const walk = (n) => {
      const kids = []; let cur = null;
      for (const c of n.children) {
        const f = c.kind === 'part' || c.maskName ? null : artOf.get(c);
        if (!f || f === n.name || n.variant || !rank.has(f) || (taken.has(f) && !(cur && cur.name === f))) { cur = null; kids.push(c); if (c.kind === 'part') walk(c); continue; }
        if (!cur || cur.name !== f) { cur = { kind: 'part', name: f, pivot: n.pivot, children: [] }; taken.add(f); kids.push(cur); any = true; }
        cur.children.push(c);
      }
      n.children = kids;
    };
    walk(out);
    return any ? out : null;
  }
  function solve(root, view) {
    const seq = drawn(root);
    if (sorted(seq)) return { done: root, names: [] };
    // The longest run already in order stays (of two, the one with more hanging
    // from it: a foot is lifted, not the torso); the rest are lifted.
    const size = (n) => 1 + n.children.reduce((k, c) => k + (c.kind === 'part' ? size(c) : 0), 0);
    const own = seq.map((x) => 1 + size(x.node) / 1e4), len = own.slice(), prev = seq.map(() => -1);
    seq.forEach((x, i) => { for (let j = 0; j < i; j++) if (rank.get(seq[j].file) <= rank.get(x.file) && len[j] + own[i] > len[i]) { len[i] = len[j] + own[i]; prev[i] = j; } });
    const stay = new Set();
    for (let i = len.indexOf(Math.max(...len)); i >= 0; i = prev[i]) stay.add(i);
    const out = seq.filter((x, i) => !stay.has(i));
    const want = seq.slice().sort((a, b) => rank.get(a.file) - rank.get(b.file));
    const holds = (a, b) => a === b || a.children.some((c) => c.kind === 'part' && holds(c, b));
    out.sort((a, b) => rank.get(a.file) - rank.get(b.file));
    // Next to a part of another limb; else past a part it hangs from (a hand's
    // string over its whole arm), still moving with it.
    // Else the parts hanging from a lifted one go back to their own places too.
    const hung = seq.filter((x) => !out.includes(x) && out.some((y) => holds(y.node, x.node)));
    const lift = (past, list = out) => {
      const attempt = JSON.parse(JSON.stringify(root)), copyOf = new Map();
      const pair = (a, b) => { copyOf.set(a, b); if (a.kind === 'part') a.children.forEach((c, i) => pair(c, b.children[i])); };
      pair(root, attempt);
      for (const [a, b] of copyOf) if (artOf.has(a)) artOf.set(b, artOf.get(a));
      for (const x of list) {
        const i = want.indexOf(x);
        const under = want.slice(0, i).reverse().find((y) => !holds(x.node, y.node) && (past || !holds(y.node, x.node)));
        const over = want.slice(i + 1).find((y) => !holds(x.node, y.node) && (past || !holds(y.node, x.node)));
        const rule = under ? { above: under.node.name } : over ? { below: over.node.name } : null;
        if (rule) drawRules({ views: { [view]: attempt } }, { [x.node.name]: rule }, {}, () => {}, past);
      }
      return sorted(drawn(attempt)) ? attempt : null;
    };
    const done = lift(false) || lift(true) || (hung.length && (lift(false, [...hung, ...out]) || lift(true, [...hung, ...out]) || lift(true, [...hung, ...out].sort((a, b) => rank.get(a.file) - rank.get(b.file)))));
    if (done) return { done, names: [] };
    // Between another limb's layers: what should be in front of it is lifted past it, one by one,
    // each still following its limb. As few as it takes.
    const names = [...new Set(out.map((x) => x.node.name))], first = Math.min(...out.map((x) => want.indexOf(x)));
    for (let k = first; k >= 0; k--) { const got = lift(true, want.slice(k)); if (got) return { done: got, names }; }
    return { done: null, names };
  }
}

// Parents (see the top): each part under its new parent, in file order.
// -> the draw rules that keep each moved part in its old drawing slot.
function reparent(rig, parents, unnamed, explicit, warn) {
  const kept = {};
  const holds = (a, b) => a === b || a.children.some((c) => c.kind === 'part' && holds(c, b));
  for (const [name, to] of Object.entries(parents)) {
    const find = (want) => {
      for (const [view, root] of Object.entries(rig.views)) {
        let hit = null;
        const walk = (n, chain) => {
          if (hit || n.kind !== 'part') return;
          if (n.name === want || n.name === unnamed[want]) hit = { n, chain, view, root };
          else n.children.forEach((c) => walk(c, [...chain, n]));
        };
        walk(root, []);
        if (hit) return hit;
      }
      return null;
    };
    const P = find(name), Q = find(to);
    const skip = (why) => warn(`edits/parts.json: "${name}" under "${to}": ${why}; skipped`);
    if (!P || !Q) { skip(`${!P ? name : to} isn't in this rig any more`); continue; }
    if (P.view !== Q.view) { skip(`they're in different views (${P.view}, ${Q.view})`); continue; }
    if (holds(P.n, Q.n)) { skip(Q.n === P.n ? 'a part can\'t go under itself' : `${to} is inside ${name}`); continue; }
    const Op = P.chain[P.chain.length - 1];
    if (!Op) { skip(`${name} is the view's root`); continue; }
    if (Op === Q.n) continue; // already there
    const sibs = Op.children, idx = sibs.indexOf(P.n);
    const next = sibs.slice(idx + 1).find((c) => c.kind === 'part');
    const prev = sibs.slice(0, idx).reverse().find((c) => c.kind === 'part');
    const order = [];
    const pre = (n) => { if (n.kind !== 'part') return; order.push(n); n.children.forEach(pre); };
    pre(P.root);
    const behind = order.indexOf(P.n) < order.indexOf(Q.n);
    sibs.splice(idx, 1);
    const qi = P.chain.indexOf(Q.n);
    if (qi >= 0) { // up into a part that held it: right after the branch it left
      const branch = P.chain[qi + 1];
      Q.n.children.splice(Q.n.children.indexOf(branch) + 1, 0, P.n);
      continue;
    }
    if (behind) Q.n.children.unshift(P.n); else Q.n.children.push(P.n);
    if (explicit[name]) continue; // its own draw rule (or "inside") decides
    const spec = next ? { below: next } : prev ? { above: prev } : { above: Op };
    const T = spec.below || spec.above;
    if (holds(T, Q.n)) continue; // next to its new parent's own branch: the end it was at is the slot
    kept[name] = spec.below ? { below: T.name } : { above: T.name };
  }
  return kept;
}

// Renaming a part: its parents and draw rules entries follow it.
function renameIn(pe, from, to) {
  let touched = false;
  for (const key of ['parents', 'drawRules']) {
    const m = pe[key];
    if (!m) continue;
    if (m[from] !== undefined) { m[to] = m[from]; delete m[from]; touched = true; }
    for (const [k, v] of Object.entries(m)) {
      if (v === from) { m[k] = to; touched = true; }
      else if (v && typeof v === 'object') for (const s of ['above', 'below']) if (v[s] === from) { v[s] = to; touched = true; }
    }
  }
  return touched;
}

// Draw rules (see the top): each part out of its group, into follow groups,
// next to its target in the nearest group the two share.
function drawRules(rig, rules, unnamed, warn, past = false) {
  const placed = new Map(); // target's slot -> wrappers put after it so far (they keep their file order)
  for (const [name, spec] of Object.entries(rules)) {
    const targetName = spec.above || spec.below;
    let P = null, T = null;
    for (const root of Object.values(rig.views)) {
      const walk = (n, chain) => {
        if (n.kind !== 'part') return;
        if (n.name === name || n.name === unnamed[name]) P = P || { n, chain };
        if (n.name === targetName || n.name === unnamed[targetName]) T = T || { n, chain, root };
        n.children.forEach((c) => walk(c, [...chain, n]));
      };
      walk(root, []);
    }
    if (!P || !T) { warn(`edits/parts.json: draw rule "${name}" ${spec.above ? 'above' : 'below'} "${targetName}": ${!P ? name : targetName} isn't in this rig any more; skipped`); continue; }
    let i = 0;
    while (i < P.chain.length && i < T.chain.length && P.chain[i] === T.chain[i]) i++;
    if (i === 0) { warn(`edits/parts.json: draw rule for "${name}": "${targetName}" is in another view; skipped`); continue; }
    if ((P.chain.includes(T.n) && !past) || T.chain.includes(P.n)) { warn(`edits/parts.json: draw rule for "${name}": one of "${name}" and "${targetName}" holds the other; skipped`); continue; }
    const C = P.chain[i - 1];
    const slot = T.chain.length > i ? T.chain[i] : T.n; // what holds the target, in C
    const leaders = P.chain.slice(i); // the groups the part leaves, outermost first
    const parent = P.chain[P.chain.length - 1];
    parent.children.splice(parent.children.indexOf(P.n), 1);
    let node = P.n;
    for (const g of leaders.slice().reverse()) {
      node = { kind: 'part', name: `${g.name}-for-${P.n.name}`, pivot: g.pivot, follows: g.name, children: [node] };
      if (g.opacity != null && g.opacity !== 1) node.opacity = g.opacity;
    }
    if (!leaders.length) { // already in the same group: a plain restack
      node = P.n;
    }
    const key = `${spec.above ? 'a' : 'b'}:${slot.name}`;
    const before = placed.get(key) || 0;
    const at = C.children.indexOf(slot) + (spec.above ? 1 + before : 0);
    C.children.splice(at, 0, node);
    placed.set(key, before + 1);
  }
}

// ---- splitting a part ---------------------------------------------------------
// A part SVG's <path> elements, in drawing order (as the shape editor lists them).
const PATH_RE = /<path\b[^>]*?(?:\/>|>[\s\S]*?<\/path>)/g;
const pathTags = (svg) => String(svg).match(PATH_RE) || [];
// The box of the given path elements' points (stage pixels; curves by their
// control points), or null.
function boxOfPaths(tags) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tags) {
    const d = (t.match(/\sd="([^"]*)"/) || [])[1];
    if (!d) continue;
    for (const sp of parse(d)) for (const p of [sp.start, ...sp.segs.flatMap((g) => (g.c1 ? [g.c1, g.c2, g.p] : [g.p]))]) {
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
  }
  return x0 <= x1 ? [x0, y0, x1 - x0, y1 - y0] : null;
}
// Where a split-off piece turns: the middle of its box.
const pivotOfPaths = (tags) => { const b = boxOfPaths(tags); return b ? [+(b[0] + b[2] / 2).toFixed(1), +(b[1] + b[3] / 2).toFixed(1)] : null; };
// A part's SVG split in two by path index: {piece, rest} (both keep the
// document, its box and any defs; only the other paths are dropped).
function splitSvg(svg, indices) {
  const keep = new Set(indices);
  let k = 0;
  const piece = svg.replace(PATH_RE, (m) => (keep.has(k++) ? m : ''));
  k = 0;
  const rest = svg.replace(PATH_RE, (m) => (keep.has(k++) ? '' : m));
  return { piece, rest };
}

module.exports = { reframe, setBox, giveWay, PATH_RE, drawing, drawnHash, hashOf, drawRules, reparent, renameIn, pathTags, boxOfPaths, pivotOfPaths, splitSvg, read, write, record, merge, apply, runsOf, svgOf, fileOf, placeOf, moveOf, variantsOf, variantSwitches, variantName };
