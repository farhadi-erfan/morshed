// The studio's edit operations, shared by the studio's server (serve.js) and
// the command line (morshed parts / anim / behavior / ask): each writes the same
// edit files the same way, whichever one asks.
//
//   layout:     layoutOf(charDir), saveLayout(charDir, entries)     edits/parts.json (layout, order)
//   shapes:     saveSvg(charDir, part, svg, from?)                 edits/parts/<part>.svg (+ split record)
//               transformPaths(svg, indices, matrix)                Edit shapes' move / scale / rotate
//   layers:     layers(cfg, ch)                                     the Layers tree
//   assistants: askAnim / askParts / askBehavior(cfg, ...)          proposals (nothing written)
//               mergeAnim(base, proposal)                           Animate's Apply
//   behavior:   saveBehavior(entry, doc)
'use strict';
const fs = require('fs');
const path = require('path');
const PE = require('./partedits');

// ---- the parts layout ----------------------------------------------------------
const partsDirOf = (charDir) => path.join(charDir, 'parts');
// A part SVG's box size (viewBox w, h), as draw.py --parts wrote it.
function sizeOf(partsDir, file) {
  try {
    const t = fs.readFileSync(path.join(partsDir, file + '.svg'), 'utf8');
    const vb = (t.match(/viewBox="([^"]+)"/) || [])[1].split(/[\s,]+/).map(Number);
    return [vb[2], vb[3]];
  } catch (e) {
    return [0, 0];
  }
}
// The layout the parts editor shows: draw.py's, with the edits on top. -> {layout, warnings}
function layoutOf(charDir) {
  const f = path.join(partsDirOf(charDir), 'layout.json');
  if (!fs.existsSync(f)) throw new Error(`${path.basename(charDir)} has no parts/layout.json: run draw.py --parts (morshed draw)`);
  const fresh = JSON.parse(fs.readFileSync(f, 'utf8'));
  return PE.merge(fresh, PE.read(charDir));
}
// The parts editor's Save layout: entries [name, left, top, scale, rotate, group, view?].
// With `seen`, a person saved what they see: a part they restacked is drawn
// where they put it, whatever draw rule it had (partedits.js giveWay).
function saveLayout(charDir, layout, { seen = false } = {}) {
  if (!Array.isArray(layout)) throw new Error('expected a JSON list');
  const d = partsDirOf(charDir), was = seen ? layoutOf(charDir).layout : null;
  const fresh = JSON.parse(fs.readFileSync(path.join(d, 'layout.json'), 'utf8'));
  const pe = PE.record(fresh, layout, PE.read(charDir), (f) => sizeOf(d, f));
  return PE.write(charDir, seen ? PE.giveWay(pe, was, layout, require('./names').inverse(require('./names').read(charDir))) : pe);
}
// The parts the saved order can't be drawn with (moving art can't go between
// another part's layers), by name.
function unplaced(charDir) {
  const f = fs.readdirSync(charDir).find((x) => /\.rig\.json$/.test(x) && !/\.game\.rig\.json$/.test(x));
  if (!f) return [];
  const said = [];
  try { PE.apply(JSON.parse(fs.readFileSync(path.join(charDir, f), 'utf8')), charDir, (m) => { const k = /: (.+): put between layers/.exec(m); if (k) said.push(...k[1].split(', ')); }); } catch (e) { return []; }
  return [...new Set(said)];
}

// ---- a part's shapes -------------------------------------------------------------
const norm = (s) => s.replace(/\s+/g, ' ').replace(/ class="[^"]*"/g, '').trim();
// The text of a part's SVG as the editor sees it (edited, else draw.py's).
function svgText(charDir, file) {
  const e = PE.svgOf(charDir, file), p = path.join(partsDirOf(charDir), file + '.svg');
  return fs.existsSync(e) ? fs.readFileSync(e, 'utf8') : fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}
// Its shapes are the drawing's again: so is its box.
function toDrawing(charDir, e, file) {
  if (!e.box) return;
  const d = partsDirOf(charDir), o = JSON.parse(fs.readFileSync(path.join(d, 'layout.json'), 'utf8')).find((x) => x[0].split('|').pop() === file);
  if (o) PE.setBox(e, null, [o[1], o[2], ...sizeOf(d, file)]);
}
// The shape editor's Save: a part's edited shapes (and, with `from`, a part split off `from`).
function saveSvg(charDir, file, svg, from = null) {
  if (!/^[a-zA-Z0-9_-]+$/.test(file)) throw new Error(`bad part name "${file}"`);
  if (!String(svg).trimStart().startsWith('<svg') || /<script/i.test(svg)) throw new Error('expected an SVG document');
  svg = require('./pictures').follow(svg); // pictures stay in their boxes
  const d = partsDirOf(charDir);
  const pe = PE.read(charDir);
  const drawn = path.join(d, file + '.svg');
  const f = PE.svgOf(charDir, file);
  // The same shapes as draw.py's mean no edit.
  const same = fs.existsSync(drawn) && norm(fs.readFileSync(drawn, 'utf8')) === norm(svg);
  if (same) {
    fs.rmSync(f, { force: true });
    if (pe.parts[file]) { delete pe.parts[file].shapes; delete pe.parts[file].drawn; toDrawing(charDir, pe.parts[file], file); if (!pe.parts[file].layout && !pe.parts[file].split) delete pe.parts[file]; }
  } else {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, svg);
    const e = (pe.parts[file] = pe.parts[file] || {});
    // The drawing this edit is made on (kept from the first edit; Keep renews it).
    if (!e.shapes || !e.drawn) { const h = PE.drawnHash(charDir, file); if (h) e.drawn = h; }
    e.shapes = true;
    if (!fs.existsSync(drawn) && from && !e.split) {
      // Split off another part: a child of that part, turning about the
      // middle of its own shapes, placed where that part is.
      const fresh = JSON.parse(fs.readFileSync(path.join(d, 'layout.json'), 'utf8'));
      const o = fresh.find((x) => x[0].split('|').pop() === from);
      e.split = from;
      const piv = PE.pivotOfPaths(PE.pathTags(svg));
      if (piv) e.pivot = piv;
      if (o) e.base = (pe.parts[from] && pe.parts[from].box) || [o[1], o[2], ...sizeOf(d, from)];
    }
  }
  PE.write(charDir, pe);
  return f;
}
// Revert to drawing: drop a part's edited shapes (its move, if any, stays).
function revertShapes(charDir, file) {
  const pe = PE.read(charDir), e = pe.parts[file];
  if (!e || !e.shapes) throw new Error(`${file}'s shapes aren't edited: it is as drawn`);
  if (e.split || e.add) throw new Error(`${file} was made in the studio: it has no drawing to go back to`);
  if (!fs.existsSync(path.join(partsDirOf(charDir), file + '.svg'))) throw new Error(`no drawing of ${file} in parts/ (run its draw.py --parts first)`);
  fs.rmSync(PE.svgOf(charDir, file), { force: true });
  delete e.shapes; delete e.drawn; toDrawing(charDir, e, file);
  if (!e.layout) delete pe.parts[file];
  return PE.write(charDir, pe);
}
// Keep: the edit stays, made on today's drawing (the note goes). With hash: that
// drawing instead (the studio's Undo of a Revert puts the old one back).
function keepShapes(charDir, file, hash = null) {
  const pe = PE.read(charDir), e = pe.parts[file];
  if (!e || !e.shapes) throw new Error(`${file}'s shapes aren't edited`);
  if (hash != null && !/^[0-9a-f]{12}$/.test(hash)) throw new Error('hash: 12 hex digits');
  const h = hash || PE.drawnHash(charDir, file);
  if (!h) throw new Error(`no drawing of ${file} in parts/ (run its draw.py --parts first)`);
  e.drawn = h;
  return PE.write(charDir, pe);
}
// ---- shape variants: a part's look for some states only (partedits.js) ----------------
// A variant of a run's art: edits/parts/<file>_<option>.svg, a copy of its art
// as it is now (so it starts the same), in the expression group <file>
// (options: drawn and this one). With state: that state shows it.
// -> {name, group, option, created, state}
function makeVariant(cfg, ch, file, option, { state = null } = {}) {
  const charDir = path.dirname(ch.rig);
  option = String(option || '').trim();
  if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(option) || option === 'drawn') throw new Error(`an expression name of letters, digits and -, not "drawn" (that's the part as drawn): got "${option}"`);
  const pe = PE.read(charDir);
  if (pe.parts[file] && pe.parts[file].variant) throw new Error(`${file} is itself a variant of ${pe.parts[file].variant}: make the variant of ${pe.parts[file].variant}`);
  const svg = svgText(charDir, file);
  if (!svg) throw new Error(`${ch.name} has no part "${file}" (morshed parts ${ch.name} list)`);
  if (state) stateOf(cfg, ch, state);
  const name = PE.variantName(file, option);
  const created = !pe.parts[name];
  if (created) {
    if (pe.parts[name] || fs.existsSync(path.join(partsDirOf(charDir), name + '.svg'))) throw new Error(`"${name}" is already a part`);
    fs.mkdirSync(path.dirname(PE.svgOf(charDir, name)), { recursive: true });
    fs.writeFileSync(PE.svgOf(charDir, name), svg);
    pe.parts[name] = { variant: file, option, shapes: true };
    PE.write(charDir, pe);
    // It starts with the part's paint edits too (edits/paint.json), so it looks the same.
    const E = require('./edits'), paint = E.read(ch, 'paint');
    if (paint.paths && paint.paths[file]) { paint.paths[name] = JSON.parse(JSON.stringify(paint.paths[file])); E.write(ch, 'paint', paint); }
  } else if (pe.parts[name].variant !== file) throw new Error(`"${name}" is already a part`);
  if (state) pickVariant(cfg, ch, file, option, state);
  return { name, group: file, option, created, state };
}
const stateOf = (cfg, ch, state) => {
  const { setupFor } = require('./config');
  const states = Object.keys(setupFor(cfg, ch).states || {});
  if (!states.includes(state)) throw new Error(`${ch.name} has no state "${state}" (${states.join(', ')})`);
  return state;
};
// Which look a state shows: option ('drawn' for the part as drawn).
function pickVariant(cfg, ch, file, option, state) {
  stateOf(cfg, ch, state);
  const E = require('./edits');
  const poses = E.read(ch, 'poses');
  const e = (poses[state] = poses[state] || {});
  e.switches = { ...(e.switches || {}), [file]: option };
  if (option === 'drawn') { delete e.switches[file]; if (!Object.keys(e.switches).length) delete e.switches; if (!Object.keys(e).length) delete poses[state]; }
  return E.write(ch, 'poses', poses);
}
// Drop a variant: its shapes, and the states that showed it go back to the drawing.
function dropVariant(cfg, ch, file, option) {
  const charDir = path.dirname(ch.rig), name = PE.variantName(file, option);
  const pe = PE.read(charDir);
  if (!pe.parts[name] || pe.parts[name].variant !== file) throw new Error(`${file} has no variant "${option}"`);
  delete pe.parts[name];
  fs.rmSync(PE.svgOf(charDir, name), { force: true });
  PE.write(charDir, pe);
  const E = require('./edits');
  const poses = E.read(ch, 'poses');
  let changed = false;
  for (const [st, e] of Object.entries(poses)) if (e.switches && e.switches[file] === option) { delete e.switches[file]; if (!Object.keys(e.switches).length) delete e.switches; if (!Object.keys(e).length) delete poses[st]; changed = true; }
  if (changed) E.write(ch, 'poses', poses);
  return name;
}
// ---- key shapes: a dynamic layer's shapes (shapekeys.js) -------------------------
// A key shape of a run's art: edits/parts/<file>__<key>.svg, a copy of its art
// as it is now (so it starts the same: move its points). -> {name, file, key, created}
function makeKey(cfg, ch, file, key) {
  const SK = require('./shapekeys');
  const charDir = path.dirname(ch.rig);
  key = String(key || '').trim();
  if (!SK.KEY_RE.test(key)) throw new Error(`a key shape's name: letters, digits and -, starting with a letter (open, smile, puff): got "${key}"`);
  const pe = PE.read(charDir);
  const e = pe.parts[file] || {};
  if (e.variant || e.keyOf) throw new Error(`${file} is itself a ${e.variant ? 'look' : 'key shape'} of ${e.variant || e.keyOf}: give ${e.variant || e.keyOf} the key shape`);
  if (PE.variantsOf(pe)[file]) throw new Error(`${file} has expression looks (shape variants): a part has looks or key shapes, not both`);
  const svg = svgText(charDir, file);
  if (!svg) throw new Error(`${ch.name} has no part "${file}" (morshed parts ${ch.name} list)`);
  const name = SK.keyName(file, key);
  const created = !pe.parts[name];
  if (created) {
    if (fs.existsSync(path.join(partsDirOf(charDir), name + '.svg'))) throw new Error(`"${name}" is already a part`);
    fs.mkdirSync(path.dirname(PE.svgOf(charDir, name)), { recursive: true });
    fs.writeFileSync(PE.svgOf(charDir, name), svg);
    pe.parts[name] = { keyOf: file, key, shapes: true };
    PE.write(charDir, pe);
  } else if (pe.parts[name].keyOf !== file) throw new Error(`"${name}" is already a part`);
  return { name, file, key, created };
}
// Drop a key shape: its drawing, and every state's keys for it.
function dropKey(cfg, ch, file, key) {
  const SK = require('./shapekeys');
  const charDir = path.dirname(ch.rig), name = SK.keyName(file, key);
  const pe = PE.read(charDir);
  if (!pe.parts[name] || pe.parts[name].keyOf !== file) throw new Error(`${file} has no key shape "${key}"`);
  delete pe.parts[name];
  fs.rmSync(PE.svgOf(charDir, name), { force: true });
  PE.write(charDir, pe);
  // Its amounts go too (on whichever part holds the run).
  const E = require('./edits');
  const poses = E.read(ch, 'poses');
  let changed = false;
  for (const e of Object.values(poses)) for (const chs of Object.values(e.parts || {})) if (chs[`k:${key}`] !== undefined && !Object.keys(SK.keysOf(pe)).some((f) => SK.keysOf(pe)[f].some((x) => x.key === key))) { delete chs[`k:${key}`]; changed = true; }
  if (changed) E.write(ch, 'poses', poses);
  return name;
}
// Every key shape: [{name, file, key, part (the part it reshapes), states: [states that key it]}].
function keyList(cfg, ch) {
  const SK = require('./shapekeys');
  const charDir = path.dirname(ch.rig);
  const { setupFor, readRig } = require('./config');
  const rig = readRig(ch);
  const owner = {};
  const walk = (n) => { if (n.kind !== 'part') return; for (const c of n.children) { if (c.kind === 'part') walk(c); else if (c.keys) for (const k of Object.keys(c.keys)) (owner[k] = owner[k] || new Set()).add(n.name); } };
  Object.values(rig.views).forEach(walk);
  const poses = setupFor(cfg, ch).poses;
  const table = typeof poses === 'function' ? poses(ch.options || {}) : poses || {};
  return Object.entries(SK.keysOf(PE.read(charDir))).flatMap(([file, ks]) => ks.map((k) => {
    const parts = [...(owner[k.key] || [])];
    return { name: k.name, file, key: k.key, part: parts[0] || null, works: parts.length > 0, states: Object.keys(table).filter((s) => parts.some((p) => ((table[s].parts || {})[p] || {})[`k:${k.key}`] !== undefined)) };
  }));
}
// Every variant: [{name, group (the part's file), option, states: [states showing it]}].
function variantList(cfg, ch) {
  const charDir = path.dirname(ch.rig);
  const { setupFor } = require('./config');
  const st = setupFor(cfg, ch).states || {};
  return Object.entries(PE.variantsOf(PE.read(charDir))).flatMap(([file, os]) => os.map((o) => ({ name: o.name, group: file, option: o.option, states: Object.keys(st).filter((s) => st[s][file] === o.option) })));
}
// One path's data, as the point editor saves it (the CLI's parts path).
function setPathD(charDir, file, i, d) {
  const svg = svgText(charDir, file);
  if (!svg) throw new Error(`no part "${file}"`);
  const tags = PE.pathTags(svg);
  if (!(i >= 0 && i < tags.length)) throw new Error(`${file} has paths 0 to ${tags.length - 1}`);
  d = String(d).trim();
  if (!/^[Mm][-+0-9.eE\s,MmLlHhVvCcSsQqTtAaZz]*$/.test(d) || !/\d/.test(d)) throw new Error('--d: SVG path data starting with M (e.g. "M0 0L10 0L10 10Z")');
  const tag = tags[i], next = / d="[^"]*"/.test(tag) ? tag.replace(/ d="[^"]*"/, ` d="${d}"`) : tag.replace('<path', `<path d="${d}"`);
  let k = 0;
  const out = svg.replace(new RegExp(PE.PATH_RE), (m) => (k++ === i ? next : m));
  return saveSvg(charDir, file, out);
}
// A part's paths, by number, as the shape editor lists them: [{i, paint, box, d}]
function pathList(svg) {
  const { attrs } = require('./small');
  return PE.pathTags(svg).map((t, i) => {
    const a = attrs(t), b = PE.boxOfPaths([t]) || [0, 0, 0, 0];
    const paint = [a.fill && a.fill !== 'none' ? `fill ${a.fill}` : '', a.stroke && a.stroke !== 'none' ? `outline ${a.stroke} ${a['stroke-width'] || 1}px` : ''].filter(Boolean).join(', ') || 'no paint';
    return { i, paint, box: b.map((v) => +v.toFixed(1)), d: a.d || '' };
  });
}
// Split chosen paths of a part into a new part, as the shape editor's Split off does.
function splitPart(charDir, file, indices, name) {
  const svg = svgText(charDir, file);
  if (!svg) throw new Error(`no part "${file}"`);
  const n = PE.pathTags(svg).length;
  const idx = [...new Set(indices)].filter((i) => i >= 0 && i < n);
  if (!idx.length) throw new Error(`no such paths in ${file} (it has ${n}: 0..${n - 1})`);
  if (!/^[A-Za-z][\w-]{0,40}$/.test(name)) throw new Error(`"${name}" isn't a valid part name`);
  if (fs.existsSync(path.join(partsDirOf(charDir), name + '.svg')) || fs.existsSync(PE.svgOf(charDir, name)) || PE.read(charDir).parts[name]) throw new Error(`there is already a part called ${name}`);
  const { piece, rest } = PE.splitSvg(svg, idx);
  saveSvg(charDir, file, rest);
  saveSvg(charDir, name, piece, file);
  return { part: file, name, paths: idx };
}
// Path data through a matrix [a, b, c, d, e, f] (x' = a x + c y + e), written as
// absolute M / L / C / Z (arcs become curves), as the shape editor bakes a move.
const f2 = (v) => +v.toFixed(2);
function mapD(d, m) {
  const { parse } = require('./pathdata');
  const P = ([x, y]) => `${f2(m[0] * x + m[2] * y + m[4])} ${f2(m[1] * x + m[3] * y + m[5])}`;
  let out = '';
  for (const sp of parse(d)) {
    out += `M${P(sp.start)}`;
    for (const g of sp.segs) out += g.c1 ? `C${P(g.c1)} ${P(g.c2)} ${P(g.p)}` : `L${P(g.p)}`;
    if (sp.closed) out += 'Z';
  }
  return out;
}
// Move / scale / rotate chosen paths of an SVG about the middle of their box.
// op: {dx, dy} | {scale} | {rotate (degrees)}
function transformPaths(svg, indices, op) {
  const tags = PE.pathTags(svg);
  const pick = new Set(indices);
  const box = PE.boxOfPaths(tags.filter((_, i) => pick.has(i)));
  if (!box) throw new Error('no such paths');
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
  let m;
  if (op.rotate != null) { const r = (op.rotate * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); m = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]; }
  else if (op.scale != null) { const k = op.scale; m = [k, 0, 0, k, cx - k * cx, cy - k * cy]; }
  else m = [1, 0, 0, 1, op.dx || 0, op.dy || 0];
  const det = Math.abs(m[0] * m[3] - m[1] * m[2]);
  let k = 0;
  return svg.replace(/<path\b[^>]*?(?:\/>|>[\s\S]*?<\/path>)/g, (t) => {
    if (!pick.has(k++)) return t;
    let out = t.replace(/\sd="([^"]*)"/, (x, d) => ` d="${mapD(d, m)}"`);
    if (Math.abs(det - 1) > 1e-6) out = out.replace(/stroke-width="([^"]*)"/, (x, w) => `stroke-width="${+(parseFloat(w) * Math.sqrt(det)).toFixed(2)}"`);
    return out;
  });
}

// ---- the Layers tree -----------------------------------------------------------------
// {character, views: {view: node}, renamed}; node = {name, orig, files, studio, expr?, children}
// `plain`: what hangs from what, before any restacking lifts parts elsewhere.
function layers(cfg, ch, { plain = false } = {}) {
  const { setupFor } = require('./config');
  const N = require('./names');
  const d = path.dirname(ch.rig);
  const raw = JSON.parse(fs.readFileSync(ch.rig, 'utf8'));
  const pe = PE.read(d);
  if (plain) { delete pe.order; pe.drawRules = Object.fromEntries(Object.keys(pe.parents || {}).map((n) => [n, { inside: true }])); }
  // The parts as the Parts tab edits them: shape variants (per-state looks) aren't layers of their own.
  const withParts = PE.apply(raw, d, () => {}, { ...pe, parts: Object.fromEntries(Object.entries(pe.parts).filter(([, e]) => !e.variant && !e.keyOf)) });
  const map = N.read(d);
  const runs = PE.runsOf(withParts);
  const filesOf = {};
  for (const [f, r] of runs) (filesOf[r.node.name] = filesOf[r.node.name] || []).push(f);
  const sw = setupFor(cfg, ch).switches || {};
  const optOf = {};
  // A part may be in several options of a group (an open mouth for "open" and "pant").
  for (const [g, def] of Object.entries(sw)) for (const [o, ps] of Object.entries(def.options || {})) for (const p of ps) {
    if (def.sides && def.sides[o]) continue; // a hand's shape: each side is a drawing of its own
    if (optOf[p] && optOf[p].group === g) { optOf[p].options.push(o); if (o === def.default) optOf[p].option = o; }
    else optOf[p] = { group: g, option: o, options: [o], def: def.sides && def.sides[def.default] ? def.sides[def.default].back : def.default, ...(def.sides ? { hand: true } : {}) };
  }
  // Each part's display label (edits/labels.json, else made from its id), as the studio shows it.
  const LB = require('./labels'), saved = require('./edits').read(ch, 'labels'), vnames = Object.keys(withParts.views);
  const tree = (n, v) => n.kind !== 'part' ? null : {
    name: map[n.name] || n.name, orig: n.name, files: filesOf[n.name] || [],
    label: saved[map[n.name] || n.name] || LB.auto(map[n.name] || n.name, v, vnames),
    studio: !!(pe.parts[n.name] && (pe.parts[n.name].split || pe.parts[n.name].add)),
    ...(n.follows ? { follows: n.follows } : {}),
    ...(optOf[map[n.name] || n.name] ? { expr: { ...optOf[map[n.name] || n.name], ...((pe.loose || []).includes(n.name) ? { loose: true } : {}) } } : {}),
    children: n.children.map((c) => tree(c, v)).filter(Boolean),
  };
  const views = {};
  for (const [v, root] of Object.entries(withParts.views)) views[v] = tree(root, v);
  // Views copied from a drawn one (8 directions, isometric): no drawing of
  // their own yet, so Parts shows the parts they copy. kinds: what each shows.
  const VK = require('./viewkinds');
  const setupK = setupFor(cfg, ch).viewKinds || {};
  const clones = Object.fromEntries(Object.entries(require('./views').read(require('./edits'), ch)).filter(([n, e]) => e && !withParts.views[n] && withParts.views[e.from]).map(([n, e]) => [n, { from: e.from }]));
  const kinds = Object.fromEntries([...Object.keys(views), ...Object.keys(clones)].map((v) => [v, VK.kindOf(v, setupK)]));
  // Colours set since the drawing, for the stage: {colours: {near: new}, far: {files, parts, shade, colors}}.
  const pt = require('./edits').read(ch, 'paint'), farParts = new Set((pt.far || {}).parts || []), farFiles = new Set();
  const far = (n, on) => { const is = on || farParts.has(n.name) || farParts.has(n.follows); if (is) n.files.forEach((f) => farFiles.add(f)); n.children.forEach((c) => far(c, is)); };
  Object.entries(views).forEach(([v, r]) => { if (r && require('./paint').shadesView(pt.far, v, ch.rules)) far(r, false); }); // by the view's rule
  return { character: ch.name, views, clones, kinds, renamed: map, colours: pt.palette || {}, paints: require('./paint').shown(withParts, pt), far: { shade: require('./paint').SHADE, ...(pt.far || {}), parts: [...farParts], files: [...farFiles] } };
}

// A new option of an expression group (another mouth), started from one it has:
// that option's part in every view, copied as drawn now, ready to be redrawn.
// name: what people call it; its key comes from it. -> {group, option, from, parts}
function newExpression(ch, setup, group, name, { from, dflt } = {}) {
  const E = require('./edits'), charDir = path.dirname(ch.rig);
  const sw = (setup.switches || {})[group];
  if (!sw) throw new Error(`no expression group "${group}" (${Object.keys(setup.switches || {}).join(', ') || 'none yet'})`);
  const label = String(name || '').trim();
  const words = label.replace(/[^A-Za-z0-9 _-]/g, '').split(/[ _-]+/).filter(Boolean);
  const option = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w[0].toLowerCase() + w.slice(1))).join('');
  if (!/^[a-z]/.test(option)) throw new Error('give the new expression a name that starts with a letter');
  if (sw.options[option]) throw new Error(`there is already one called ${label}`);
  const src = from || sw.default || Object.keys(sw.options)[0];
  if (!sw.options[src]) throw new Error(`no expression ${group}: ${src}`);
  const { readRig } = require('./config'), rig = readRig(ch), where = {};
  for (const [view, root] of Object.entries(rig.views)) { const walk = (n, parent) => { if (n.kind !== 'part') return; where[n.name] = { n, parent, view }; n.children.forEach((c) => walk(c, n)); }; walk(root, null); }
  const pe = PE.read(charDir), names = require('./names').inverse(require('./names').read(charDir));
  const drawn = JSON.parse(fs.readFileSync(path.join(partsDirOf(charDir), 'layout.json'), 'utf8'));
  const cap = option[0].toUpperCase() + option.slice(1), made = [];
  for (const p of sw.options[src]) {
    const w = where[p], file = names[p] || p, svg = svgText(charDir, file) || svgText(charDir, p);
    if (!w || !w.parent || !svg) continue;
    if (w.n.children.some((c) => c.kind === 'part')) throw new Error(`${p} has other parts inside it, so it can't be copied into a new expression`);
    const was = pe.parts[file] || pe.parts[p] || {}, meta = (rig.views_meta || {})[w.view];
    if (!meta) throw new Error('draw the character again first (From drawing): its drawing is from an older morshed');
    const box = (svg.match(/viewBox="([^"]+)"/) || [])[1].trim().split(/[\s,]+/).map(Number), at = drawn.find((e) => e[0].split('|').pop() === file);
    const stem = p.toLowerCase().endsWith(src.toLowerCase()) ? p.slice(0, -src.length) : p;
    let part = stem + cap; for (let i = 2; where[part] || pe.parts[part]; i++) part = `${stem}${cap}${i}`;
    pe.parts[part] = {
      add: { parent: w.parent.name, after: p, pivot: w.n.pivot.map((v, i) => +((v - meta.at[i]) / meta.scale + meta.feet[i]).toFixed(1)), opacity: 0 },
      group, option, view: w.view, base: was.base || [at ? at[1] : box[0], at ? at[2] : box[1], box[2], box[3]], ...(was.layout ? { layout: was.layout } : {}), shapes: true,
    };
    made.push([part, svg]);
  }
  if (!made.length) throw new Error(`${group}: ${src} has no drawing to start from`);
  fs.mkdirSync(path.join(charDir, 'edits', 'parts'), { recursive: true });
  for (const [part, svg] of made) fs.writeFileSync(PE.svgOf(charDir, part), svg);
  PE.write(charDir, pe);
  const ex = E.read(ch, 'expressions'), g = (ex[group] = { ...(ex[group] || {}) });
  g.options = { ...(g.options || {}), [option]: made.map(([p]) => p) };
  if (dflt) g.default = option;
  E.write(ch, 'expressions', ex);
  if (label !== option) {
    const L = E.read(ch, 'labels'), all = (L._ = { ...(L._ || {}) });
    all.options = { ...(all.options || {}), [group]: { ...((all.options || {})[group] || {}), [option]: label } };
    const gn = ((all.expressions || {})[group]) || group[0].toUpperCase() + group.slice(1);
    for (const [p] of made) L[p] = `${gn}: ${label}`;
    E.write(ch, 'labels', L);
  }
  return { group, option, label, from: src, parts: made.map(([p]) => p) };
}

// ---- the assistants (proposals only: nothing is written) ----------------------------------
// The AI for one message. expect: what the page told the user it would use
// ('agent' | 'provider' | 'command'). A page that expected the agent never
// silently gets a paid call: if the agent went away, refuse (409) and say what
// the paid fallback would be, so the page can ask first.
function chatFor(cfg, expect) {
  const set = require('./assistant').settings(cfg.chat);
  if (expect === 'agent' && set.kind !== 'agent') throw Object.assign(new Error('Your connected agent went away before this message was sent, so nothing was sent.'), { status: 409, fallback: set.label, fallbackKind: set.kind });
  return set;
}
// Animate: the character as it is, the user's message. -> {reply, poses, inputs, notes, by}
async function askAnim(cfg, ch, message, { history = [], state, expect } = {}) {
  const { readRig, setupFor } = require('./config');
  const { resolve, partsOf } = require('./states');
  const A = require('./assistant');
  const rig = readRig(ch);
  const setup = setupFor(cfg, ch);
  const R = resolve(rig, setup, ch.options);
  const pv = Object.fromEntries(Object.entries(partsOf(rig)).map(([k, v]) => [k, v.pivot]));
  const tree = {};
  for (const [v, rootNode] of Object.entries(rig.views)) {
    const walk = (n, depth) => {
      if (n.kind !== 'part') return;
      (tree[v] = tree[v] || []).push({ name: n.name, depth, art: n.children.some((c) => c.kind !== 'part' && !c.maskName) });
      n.children.forEach((c) => walk(c, depth + 1));
    };
    walk(rootNode, 0);
  }
  const states = R.states.map((s) => ({ name: s.name, frames: s.entry.frames, loop: s.entry.loop, view: s.view, asked: s.asked !== s.view ? s.asked : undefined, parts: s.entry.parts }));
  const set = chatFor(cfg, expect);
  const st = states.find((s) => s.name === state) || states[0];
  const switches = Object.entries(setup.switches || {}).map(([name, d]) => ({ name, options: Object.keys(d.options) }));
  const ins = Object.entries(R.inputs).map(([name, d]) => ({ name, kind: d.views ? 'views' : d.blend ? 'blend' : 'toggle', from: d.blend && d.blend.from, to: d.blend && d.blend.to }));
  // Dynamic layers: each part's key shapes (those that blend).
  const shapeKeys = {};
  const kwalk = (n) => { if (n.kind !== 'part') return; for (const c of n.children) { if (c.kind === 'part') kwalk(c); else if (c.keys) for (const k of Object.keys(c.keys)) if (!(shapeKeys[n.name] = shapeKeys[n.name] || []).includes(k)) shapeKeys[n.name].push(k); } };
  Object.values(rig.views).forEach(kwalk);
  const ctx = { shapeKeys, name: ch.name, box: rig.box, anchor: setup.anchor, tree: Object.fromEntries(Object.entries(tree).map(([v, l]) => [v, l.filter((n) => n.depth > 0).map((n) => ({ ...n, pivot: pv[n.name] }))])), states, state: st, switches, inputs: ins, views: Object.keys(rig.views) };
  const prompt = A.animPrompt(ctx, String(message || '').slice(0, 2000), history.slice(-8));
  const answer = await A.ask(set, prompt, A.animSchema(ctx));
  return { ...A.animNormalize(answer, ctx), by: set.label };
}
// Animate's Apply: a proposal's poses / inputs merged into the saved edits.
function mergeAnim(base, prop) {
  const poses = JSON.parse(JSON.stringify(base.poses || {}));
  for (const [s, e] of Object.entries(prop.poses || {})) {
    const b = (poses[s] = poses[s] || {});
    for (const k of ['frames', 'loop', 'view', 'ground']) if (e[k] !== undefined) b[k] = e[k];
    if (e.switches) b.switches = { ...(b.switches || {}), ...e.switches };
    b.parts = b.parts || {};
    for (const [part, c] of Object.entries(e.parts || {})) b.parts[part] = { ...(b.parts[part] || {}), ...c };
  }
  return { poses, inputs: { ...(base.inputs || {}), ...(prop.inputs || {}) } };
}
function applyAnim(ch, prop) {
  const E = require('./edits');
  const m = mergeAnim({ poses: E.read(ch, 'poses'), inputs: E.read(ch, 'inputs') }, prop);
  E.write(ch, 'poses', m.poses);
  E.write(ch, 'inputs', m.inputs);
  return m;
}
// Parts: one view. -> {reply, notes, summary, set, preview, view, by, image}
async function askParts(cfg, ch, message, { view, history = [], expect } = {}) {
  const { readRig, setupFor } = require('./config');
  const A = require('./assistant');
  const PA = require('./partassist');
  const charDir = path.dirname(ch.rig);
  const set = chatFor(cfg, expect);
  const setupNow = setupFor(cfg, ch);
  const { ctx, image, state } = PA.context(charDir, ch, readRig(ch), view, setupNow);
  const answer = await A.ask(set, A.partsPrompt(ctx, String(message || '').slice(0, 2000), history.slice(-8)), A.partsSchema(), 'morshed_parts', image, { about: { character: ch.name, view: view || state.view } });
  const norm = A.partsNormalize(answer, ctx);
  const prop = PA.propose(norm, charDir, state, setupNow);
  return { reply: norm.reply, changed: norm.changed, notes: norm.notes, summary: prop.summary, set: prop.set, preview: prop.preview, previews: prop.previews, view: prop.view, by: set.label, image: !!image };
}
// The parts an agent has sent so far of a drawing it's still making, as the proposal they'd be. -> or null
function draftOf(root, cfg, ch, task) {
  const { readRig, setupFor } = require('./config'), A = require('./assistant'), PA = require('./partassist');
  const t = require('./agent').get(root, task), about = (t.input || {}).about || {};
  if (!t.draft || about.character !== ch.name) return null;
  const charDir = path.dirname(ch.rig), su = setupFor(cfg, ch), { ctx, state } = PA.context(charDir, ch, readRig(ch), about.view, su);
  const norm = A.partsNormalize({ shapes: t.draft }, ctx), prop = PA.propose(norm, charDir, state, su);
  return { set: prop.set, preview: prop.preview, previews: prop.previews, view: prop.view, count: norm.shapes.length };
}
// Behavior: one file. -> {reply, doc (or null), notes, summary, problems, by}
async function askBehavior(cfg, entry, doc, message, { history = [], expect } = {}) {
  const BH = require('./behavior');
  const A = require('./assistant');
  const BA = require('./behaviorassist');
  const ctx = BH.context(cfg);
  const set = chatFor(cfg, expect);
  doc = doc || (entry.exists ? BH.read(entry) : BH.blank(entry));
  const answer = await A.ask(set, BA.prompt(ctx, doc, String(message || '').slice(0, 2000), history.slice(-8)), BA.schema(), 'morshed_behavior');
  return { ...BA.normalize(answer, doc, ctx), by: set.label };
}
// Scenarios: from a written script, a proposed scenario (applied to a copy, not saved).
async function askScenario(cfg, cfgFile, name, message, { history = [], expect } = {}) {
  const SC = require('./scenario'), SA = require('./scenarioassist'), A = require('./assistant');
  const s = SC.read(cfgFile, name), have = require('./assets').list(cfgFile, cfg);
  const characters = cfg.characters.map((ch) => {
    let states = [], inputs = {};
    try { const st = require('./config').setupFor(cfg, ch); states = Object.keys(st.states); inputs = typeof st.inputs === 'function' ? st.inputs(ch.options || {}) : st.inputs || {}; } catch (e) { /* not drawn yet */ }
    const it = have.find((x) => x.id === `char:${ch.name}`) || {};
    return { name: ch.name, states, inputs, kind: it.kind, tags: it.tags, note: it.note, of: it.of };
  });
  const others = SC.list(cfgFile).map((x) => x.name).filter((n) => n !== name && !SC.loops(cfgFile, name, n));
  const set = chatFor(cfg, expect);
  const answer = await A.ask(set, SA.prompt({ scenario: s, characters, others, media: have.filter((x) => x.file) }, String(message || '').slice(0, 8000), history.slice(-8)), SA.schema(), 'morshed_scenario', null, { check: { kind: 'scenario', scenario: s, config: path.resolve(cfgFile) } });
  const r = SA.normalize(answer, s, { apply: SC.apply, normalize: SC.normalize, handOf: (c, side) => SC.handOf(cfgFile, c, side) });
  return { ...r, warnings: r.scenario ? SC.check(cfgFile, r.scenario) : [], by: set.label };
}
// "Anything" (the assistant's last area): a free-form task for the connected
// agent, which does it with morshed's MCP tools on the project's files (parts,
// rig, anim, behavior, source, build), across every step. Only with an agent:
// it never becomes a paid call. -> {reply, changed: [lines]}
// The coordinator: one chat for the whole project. It breaks a request into
// actions the studio runs in order (a new character, images from the project's
// image provider, a message for an area's assistant), and a connected agent
// may also do the work itself with morshed's MCP tools. Works with the agent
// or with the project's chat provider. -> {reply, changed, actions, by}
const COORD_ACTIONS = ['new_character', 'import', 'generate', 'use', 'ask'];
function coordinatorSchema() {
  const S = (d) => ({ type: ['string', 'null'], description: d });
  return {
    type: 'object',
    properties: {
      reply: { type: 'string', description: 'One to three sentences to the user, in their language: the plan, or what you did, or a question when the request is unclear (then no actions).' },
      changed: { type: 'array', items: { type: 'string' }, description: 'What you changed yourself with Morshed tools, one short line each; [] if nothing.' },
      choices: { type: 'array', items: { type: 'string' }, description: 'When the reply asks the user something: up to 4 short answers, shown as buttons (e.g. "Yes, set it up", "Not yet"); [] otherwise.' },
      actions: {
        type: 'array',
        description: 'Steps for the studio to run, in order; [] if none.',
        items: {
          type: 'object',
          properties: {
            do: { type: 'string', enum: COORD_ACTIONS },
            name: S('new_character: the name, lowercase letters, digits and -; ask scenarios: the scenario (made if new)'),
            kind: S('new_character: null for the project\'s views (the usual), or "topdown" to force a top-down character'),
            character: S('generate / use / ask: the character it is for (a new one by its name)'),
            prompt: S('generate: a complete image prompt for one image style: who the character is, the style, the look'),
            count: { type: ['integer', 'null'], description: 'generate: how many images, 1 to 4' },
            reference: { type: ['boolean', 'null'], description: 'generate: true to start from the character\'s chosen image (an imported photo or a picked generation)' },
            references: { type: ['array', 'null'], items: { type: 'string' }, description: 'generate: several references in order instead: "chosen", "g7:1", or an imported reference\'s file name; say in the prompt what each is for' },
            url: S('import: the image to download as a style reference (a direct image link)'),
            licence: S('import: its licence or terms as the source states them, e.g. "fair use (Wikipedia)", "CC BY 4.0"'),
            pick: S('use: the image to draw from, e.g. "g5:1" (generation g5, image 1); null keeps the chosen one'),
            view: S('use, and ask parts: the view the picture shows, or the one asked for: front, quarter, side, back, down, up, downQuarter, upQuarter, or the project\'s own name for it'),
            column: S('use: which view of a sheet with several side by side, "i/n" (e.g. "1/4" the first of four); null for the whole image'),
            row: S('use: which band of a sheet with rows, "i/n" from the top (e.g. "1/2": the views above a row of parts); null for all'),
            area: S('ask: "parts", "animate", "behavior" or "scenarios"'),
            message: S('ask: the instruction for that area\'s assistant (scenarios: the whole script, in the user\'s words); import: what the reference shows and why'),
          },
          required: ['do', 'name', 'kind', 'character', 'prompt', 'count', 'reference', 'references', 'url', 'licence', 'pick', 'view', 'column', 'row', 'area', 'message'],
          additionalProperties: false,
        },
      },
    },
    required: ['reply', 'changed', 'choices', 'actions'],
    additionalProperties: false,
  };
}
// On the moodboard: what it is, what's on it, and the pictures the person picked.
// A paid chat can look at one picture: the first picked, when it isn't huge.
function pictureOf(cfg, pictures) {
  if (!pictures.length) return null;
  try { const r = require('./moodboard').find(boardFile(cfg), pictures[0]), mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[path.extname(r.abs).toLowerCase()]; return mime && r.bytes < 4e6 ? { mime, data: require('fs').readFileSync(r.abs).toString('base64') } : null; } catch (e) { return null; }
}
const boardFile = (cfg) => require('./oldname').config(cfg.root || '.');
function moodBrief(cfg, pictures, agent) {
  const M = require('./moodboard'), l = M.list(boardFile(cfg)), picked = M.brief(boardFile(cfg), pictures);
  return [`The user is at the moodboard: the pictures this project takes its look from, shared by every character. ${l.length ? `On it (${l.length}): ${l.slice(0, 40).map((r) => `${path.basename(r.id)}${r.note ? ` (${r.note.slice(0, 80)})` : ''}`).join('; ')}${l.length > 40 ? '; \u2026' : ''}.` : 'It is empty.'}`,
    picked ? `They picked these, and ask about them:\n${picked}${agent ? '\nOpen each and look at it before you answer.' : ''}` : '',
    agent ? 'Asked to find pictures, search the web and add what fits straight to the board with morshed_moodboard add (the picture\u2019s own link, --note what it\u2019s for, --licence as its source states it), as many as they asked for, or about six; no need to ask first here. Say in the reply what you added and where it\u2019s from. Asked to bring pictures from a folder they name, look through it and add the files. Use its other actions to note, order and take out pictures, and to have a character drawn from one.'
      : 'Asked to find pictures, return an import action for each (url of the picture itself, licence, message = what it\u2019s for): they are added to the board; no need to ask first here.'].filter(Boolean).join('\n');
}
async function coordinate(cfg, { message, character, tab, state, history = [], expect, motion = null, pictures = [] } = {}) {
  const set = chatFor(cfg, expect);
  const text = String(message || '').trim().slice(0, 4000);
  if (!text) throw new Error('say what to do');
  const names = cfg.characters.map((c) => c.name);
  // The character's Generate record, so "use the imported photo" or "g5" mean something.
  let gallery = '';
  const ch = character && cfg.characters.find((c) => c.name === character);
  if (ch) {
    try {
      const s = require('./source').read(require('path').dirname(ch.rig));
      gallery = [s.media ? `imported ${s.media.kind}: ${s.media.file}` : '',
        ...(s.refs || []).map((r) => `reference ${r.file.split('/').pop()}${r.url ? ` (from ${r.url})` : ''}${r.note ? `: ${r.note}` : ''}`), s.base ? `chosen image: ${s.base.from === 'image' ? 'the imported image' : s.base.file}` : 'nothing chosen yet',
        ...(s.generations || []).slice(-8).map((g) => `${g.id} (${g.files.length} image${g.files.length > 1 ? 's' : ''}${g.picked && g.picked.length ? ', picked ' + g.picked.join(',') : ''}): ${String(g.description || g.prompt).slice(0, 140)}`),
        `views ready to draw over: ${Object.keys(s.uses || {}).join(', ') || 'none'}`].filter(Boolean).join('\n');
    } catch (e) { /* no record yet */ }
  }
  // What it draws from, to see which view it shows (an agent opens it itself).
  let picture = pictureOf(cfg, pictures), base = null;
  if (ch) try { const dir = path.dirname(ch.rig), b = require('./source').read(dir).base; base = b && fs.existsSync(path.join(dir, b.file)) ? path.join(dir, b.file) : null; } catch (e) { /* none chosen */ }
  if (!picture && base && /draw|pict|imag|photo|view|refer|sketch/i.test(text)) { const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[path.extname(base).toLowerCase()]; if (mime && fs.statSync(base).size < 4e6) picture = { mime, data: fs.readFileSync(base).toString('base64') }; }
  const past = history.slice(-8).map((m) => `${m.role === 'user' ? 'User' : 'You'}: ${String(m.text || '').slice(0, 1000)}`).join('\n');
  const agent = set.kind === 'agent';
  const prompt = [
    'You are the coordinator in the Morshed studio, an app for making animated vector characters (drawn as SVG parts, rigged and animated).',
    `The project's characters: ${names.join(', ') || 'none yet'}. The user is on ${character ? `"${character}"` : 'no character'}, ${tab || 'generate'} tab${state ? `, state "${state}"` : ''}.`,
    'The studio\'s areas: generate (reference images and style ideas for one character, made by the project\'s image provider), parts (the drawing: move, recolour, redraw, split parts, expressions), animate (states, keys, inputs), behavior (the behavior graph), scenarios (several characters on one stage on a timeline: a script, scenes or narration become one, as an ask action with name and the script as message).',
    'Work that belongs to one area (redrawing or adding parts, a new expression, keying or retiming an animation, a behavior change) goes to that area as an ask action (area, character, message), so it shows in that area\'s chat, the user can follow and steer it there, and it runs at the effort the user set for that area (drawing usually high). Keep for yourself only planning, creating characters, imports and generate. When it isn\'t clear which area, or whether to hand it off, ask the user with choices.',
    'Break the request into actions the studio runs in order: new_character (name, kind), generate (character, prompt, count, reference: one action per style or idea; reference true starts from the chosen image; a new character can be generated for in the same answer), use (character, pick, view, column: set up one view of an image as what Parts draws over, then open Parts; one action per view), ask (area, character, message: an instruction for that area\'s own assistant).',
    (() => { try { const pv = require('./project').viewsOf(require('./oldname').config(cfg.root || '.')); return `The project's views (every character is drawn in these, left to right in a turnaround): ${pv.map((v) => `${v.name} (${v.kind})`).join(', ')}. A generate prompt that describes a turnaround asks for exactly these.`; } catch (e) { return ''; } })(),
    `Which view a picture is for is read from the picture, never assumed: ${agent ? 'open it and look' : picture ? 'it is attached; look at it' : 'go by what is known of it'} before a use or a drawing. front: facing the viewer; quarter: turned partly away, both eyes still seen but the far side narrower; side: in profile; back: from behind; down, up, downQuarter, upQuarter: seen from above. Name that view in the use action and in the parts ask that draws from it, also when the project hasn't got it: the studio then asks the person whether to add it or to use the picture for a view there is. So don't add a view yourself, don't ask about it in words, and never redraw another view from it. A sheet with several views gets one use for each. The same goes for a view they ask for by name.`,
    gallery ? `What ${character} has to draw from:\n${gallery}${agent && base ? `\nThe chosen image is ${base}` : ''}` : '',
    'References: when the user names a style, a show, an artist or a real thing to match (\u201cin the style of a cartoon\u201d, \u201clike this costume\u201d), look it up first: find what it really looks like (its technique, palette, shapes) and good reference images, rather than guessing from the name. Propose the best one to three as choices that say where each is from, its size if known and its licence; import (import action: url, licence, message = what it shows) only after the user picks. Then generate with references (the imported ones by file name, plus "chosen" when a photo or a picked image should be followed), saying in the prompt what each reference is for. Use references to learn a style; never copy existing characters.',
    'After images are made, or when a step needs the user\'s say (paid images, which image or view to use), ask in the reply and give the answers as choices; act on the next message.',
    'A choice that costs or downloads says so in its words ("Make 2 more (2 paid images)", "Import the poster (48 KB, from Wikipedia)"). Before moving to the next stage (Generate to Parts, Parts to Animate), ask first and offer a way to look and change ("Change something"); the studio also adds one. Mention which images to check by id (g7:1) so the user can open them big.',
    agent ? 'You can also do work yourself with morshed\'s MCP tools on this project (morshed_new_character, morshed_generate: images from the project\'s image provider, which is paid; morshed_parts, morshed_rig, morshed_anim, morshed_behavior, morshed_source, morshed_build, morshed_render_frame). List what you did in "changed", and return actions only for what you leave to the studio. Never draw images yourself: use morshed_generate or a generate action.' : '',
    agent ? require('./unplanned').RULE : '',
    past ? `The conversation so far:\n${past}` : '',
    motion && agent ? importBrief(motion, character) : '',
    tab === 'moodboard' || pictures.length ? moodBrief(cfg, pictures, agent) : '',
    `The user asks: ${text}`,
    'Ask instead of acting when the request is unclear. Keep to what was asked.',
  ].filter(Boolean).join('\n\n');
  const schema = coordinatorSchema();
  let j;
  if (agent) {
    const AG = require('./agent');
    const effort = require('./assistant').effortNow();
    const id = AG.submit(set.root, 'chat', { prompt: effort ? `Effort: ${effort} (the user's setting for the coordinator).\n\n${prompt}` : prompt, schema, name: 'morshed_coordinator', character: character || null, tab: tab || null, ...(effort ? { effort } : {}) }, `coordinator: ${text.slice(0, 60)}`);
    j = ((await AG.wait(set.root, id, { timeoutMs: 30 * 60000 })) || {}).json || {};
  } else j = await require('./assistant').ask(set, prompt, schema, 'morshed_coordinator', picture, { search: set.provider === 'openai' });
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const actions = [].concat(j.actions || []).filter((a) => a && COORD_ACTIONS.includes(a.do)).slice(0, 12).map((a) => ({
    do: a.do, name: str(a.name), kind: a.kind === 'topdown' ? 'topdown' : null, character: str(a.character), prompt: str(a.prompt),
    count: Math.max(1, Math.min(4, Math.round(+a.count || 1))), reference: a.reference === true, pick: str(a.pick),
    view: str(a.view) || null, column: /^\d+\/\d+$/.test(a.column || '') ? a.column.split('/').map(Number) : null, area: ['parts', 'animate', 'behavior', 'scenarios'].includes(a.area) ? a.area : null, message: str(a.message),
  })).filter((a) => (a.do === 'new_character' ? a.name : a.do === 'generate' ? a.prompt : a.do === 'use' ? a.view : a.area && a.message));
  return { reply: String(j.reply || ''), changed: [].concat(j.changed || []).map(String).slice(0, 40), choices: [].concat(j.choices || []).map(String).filter(Boolean).slice(0, 4), actions, by: set.label };
}

// Motion import done by the agent, as an animator would: preview, look,
// fix, apply. motion: {clip: a library id or a file's path, label, state}.
function importBrief(motion, character) {
  const c = JSON.stringify;
  return [
    `Motion to import onto "${character}": ${motion.label}, given to morshed_anim from-mocap as ${c(motion.clip)}${motion.state ? `, for the state "${motion.state}"` : ''}. Do the import yourself with Morshed's tools, and look at the result before calling it done:`,
    `1. Preview: morshed_anim ${c(['from-mocap', motion.clip, '--view', 'auto', '--keys', '--json'])}. Read its notes: the view picked and why, the parts that weren't seen (they keep their own motion), the touches (hands to the head, face, hips, each other), the face.`,
    `2. Look: apply it to ${motion.state ? `"${motion.state}"` : 'the state the user named, or a new one named for the motion (morshed_anim ["new-state", name, "--from", "idle"])'} with --state S --apply (the studio keeps a version from before), morshed_build, then morshed_render_frame a few moments and compare with what the person did (a capture's picture is mirrored on the front view: the person's left arm moves the character's arm on screen left).`,
    '3. Fix what\'s off with the options: --view (side or front), --from/--to seconds to trim, --cycle for one loop of a walk, --loop or --no-loop, --no-face or --no-body, --no-reach (copy the angles only), --no-plant (let planted feet slide), --facing left|right. A part following the wrong body part, or a part that should follow one (a tail, a second pair of arms), is the character\'s limbs: morshed_anim ["limbs", "--view", v] lists them, ["limbs", part, "forearm L"|"none"|"auto", "--view", v] changes one, ["limbs", part, "whole arm R"] a part and those below it, ["limbs", "setup", "four-legs"|"swap"|"head-body"] the whole body. Limbs are kept for every later import, so change them only when the character\'s build calls for it, and say so.',
    '4. Apply again with the fixes (it replaces the keys it made), look again, morshed_build, and say in the reply what you changed and what you couldn\'t fix.',
  ].join('\n');
}

// The Behavior tab's Save.
function saveBehavior(entry, doc) {
  if (!doc || typeof doc !== 'object' || require('./oldname').mark(doc, 'behavior') !== 1 || typeof doc.nodes !== 'object') throw new Error('not a behavior (morshed-behavior 1 with nodes)');
  fs.mkdirSync(path.dirname(entry.file), { recursive: true });
  fs.writeFileSync(entry.file, JSON.stringify(doc, null, 1) + '\n');
  return entry.file;
}

// The preview images draw.py --preview / --turn wrote for a character.
function previewsOf(ch) {
  const dir = path.dirname(ch.rig);
  return fs.readdirSync(dir).filter((f) => /^preview-.*\.png$/.test(f)).sort().map((f) => ({ name: f, file: path.join(dir, f), at: fs.statSync(path.join(dir, f)).mtimeMs }));
}

module.exports = { draftOf, newExpression, mapD, askScenario, importBrief, makeKey, dropKey, keyList, makeVariant, pickVariant, dropVariant, variantList, sizeOf, layoutOf, saveLayout, unplaced, svgText, saveSvg, revertShapes, keepShapes, setPathD, pathList, splitPart, mapD, transformPaths, layers, askAnim, mergeAnim, applyAnim, askParts, askBehavior, coordinate, coordinatorSchema, saveBehavior, previewsOf };
