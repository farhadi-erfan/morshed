// A new character in an existing project: morshed's starter draw.py in
// characters/<name>/, the entry added to morshed.config.js, and its first rig
// and parts drawn, so the studio can open it straight away. Used by
// `morshed init`, the studio's New character and the morshed_new_character tool.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const KIT = path.join(__dirname, '..', '..');
const LOOK = 1.1; // how far the starter's pupils travel, inside its eyes
const NAME = /^[a-z][a-z0-9-]{0,40}$/;

// characters/<name>/draw.py from the starter (side-on biped, or top-down).
function writeStarter(root, name, { topdown = false, dir = null, views = null } = {}) {
  // The project's views (morshed.project.json "views.drawn", or its perspective).
  views = views || require('./project').viewsOfRoot(root);
  if (views.some((v) => require('./viewkinds').TOPDOWN.includes(v.kind))) topdown = true;
  if (!NAME.test(name)) throw new Error('name it with lowercase letters, digits and -, starting with a letter');
  const charDir = dir || path.join(root, 'characters', name);
  if (fs.existsSync(path.join(charDir, 'draw.py'))) throw new Error(`${path.relative(root, charDir).split(path.sep).join('/')}/draw.py already exists`);
  fs.mkdirSync(charDir, { recursive: true });
  // From the real folder: a path through a symlink (macOS /var) climbs wrong.
  const kitRel = path.relative(fs.realpathSync(charDir), fs.realpathSync(path.join(KIT, 'python'))).split(path.sep).join('/');
  const starter = fs.readFileSync(path.join(KIT, 'templates', topdown ? 'topdown.py' : 'draw.py'), 'utf8').replace(/__NAME__/g, name).replace(/__KIT_PYTHON__/g, kitRel)
    .replace(/__VIEWS__/g, `[${(views || [{ name: 'front', kind: 'front' }, { name: 'side', kind: 'side' }]).map((v) => `(${JSON.stringify(v.name)}, ${JSON.stringify(v.kind)})`).join(', ')}]`);
  fs.writeFileSync(path.join(charDir, 'draw.py'), starter);
  return charDir;
}

// How the config requires a preset: 'morshed/presets/x' when morshed is
// installed in the project, else a path to it.
function presetRef(root, preset) {
  const abs = path.join(KIT, 'js', 'presets', preset);
  for (const n of require('./oldname').PKG) if (path.relative(path.join(root, 'node_modules', n), KIT) === '') return `${n}/presets/${preset}`;
  return refTo(root, abs);
}
// How code in a folder names a file of morshed's: relative when it's near, else its full
// path (always, when it's on another drive), with / so it's right inside quotes on Windows.
function refTo(root, abs) {
  const { posix } = require('./tools'), rel = path.relative(root, abs);
  if (path.isAbsolute(rel) || posix(rel).startsWith('../../..')) return posix(abs);
  return rel.startsWith('.') ? posix(rel) : './' + posix(rel);
}

// The config line for it, at the end of `characters: [...]`. A config that
// lists names ('a', 'b') gets the name; one that lists objects gets
// { rig: ... }. Returns false when there's no such list to add to.
// extra: data fields to add to the entry (artboard, options), from a package.
function addToConfig(cfgFile, name, { topdown = false, extra = null, preset = null } = {}) {
  if (topdown) preset = 'topdown';
  const src = fs.readFileSync(cfgFile, 'utf8');
  const m = src.match(/characters\s*:\s*\[(\s*)/);
  if (!m) return false;
  const open = m.index + m[0].length - m[1].length - 1;
  // The matching ], past nested brackets, strings and comments.
  let depth = 0, end = -1;
  for (let k = open; k < src.length && end < 0; k++) {
    const c = src[k];
    if (c === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); if (k < 0) break; continue; }
    if (c === '/' && src[k + 1] === '*') { k = src.indexOf('*/', k) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { for (k++; k < src.length && src[k] !== c; k++) if (src[k] === '\\') k++; continue; }
    if ('[{('.includes(c)) depth++;
    else if (']})'.includes(c) && --depth === 0) end = k;
  }
  if (end < 0) return false;
  const body = src.slice(open + 1, end);
  const last = body.replace(/\s+$/, '');
  const names = /^\s*['"]/.test(body) && !preset;
  const multi = m[1].includes('\n');
  const indent = multi ? m[1].slice(m[1].lastIndexOf('\n') + 1) : '';
  const more = Object.entries(extra || {}).filter(([, v]) => v !== undefined && v !== null && !(typeof v === 'object' && !Object.keys(v).length)).map(([k, v]) => `, ${k}: ${JSON.stringify(v)}`).join('');
  const item = names ? `'${name}'` : `{ rig: 'characters/${name}/${name}.rig.json'${preset ? `, ...require(${JSON.stringify(presetRef(path.dirname(cfgFile), preset))})` : ''}${more} }`;
  const sep = !last.trim() ? (multi ? '\n' + indent + '  ' : '') : last.endsWith(',') ? (multi ? '\n' + indent : ' ') : (multi ? ',\n' + indent : ', ');
  const tail = src.slice(open + 1 + last.length, end);
  const out = src.slice(0, open + 1) + last + sep + item + (multi && (!last.trim() || last.endsWith(',')) ? ',' : '') + tail + src.slice(end);
  fs.writeFileSync(cfgFile, out);
  return true;
}

// Where a character's files are: always from the loaded config, never a
// name morshed makes up. dir: the folder of the config's rig. drawn: what its
// draw.py writes (morshed's Python Character(name) writes <name>.rig.json
// beside itself). When rig and drawn differ, the project makes its rigs from
// the drawing its own way: its build step (morshed.project.json "make").
function where(cfgFile, name) {
  try { delete require.cache[require.resolve(cfgFile)]; } catch (e) { /* not loaded */ }
  const ch = require('./config').load(cfgFile).characters.find((c) => c.name === name);
  if (!ch) return null;
  const dir = path.dirname(ch.rig);
  return { ch, dir, rig: ch.rig, drawn: path.join(dir, `${name}.rig.json`), py: path.join(dir, 'draw.py') };
}

// Run a draw.py (the rig, then the parts) from the project folder.
function draw(root, py) {
  const log = [];
  for (const flags of [[], ['--parts']]) {
    const r = spawnSync(require('./tools').python(), [py, ...flags], { cwd: root, encoding: 'utf8' });
    log.push((r.stdout || '') + (r.stderr || ''));
    if (r.status !== 0) throw new Error(`draw.py failed: ${(r.stderr || r.error || '').toString().slice(-400)}`);
  }
  return log.join('').trim();
}

// After drawing: the project's own build step, if it has one, then what's
// still missing, said plainly. -> {log, notes}
function finish(cfgFile, name) {
  const P = require('./project');
  const m = P.runMake(cfgFile, name);
  const w = where(cfgFile, name), notes = [];
  if (m.ran && !m.ok) notes.push(`The project's build step failed: ${m.log.slice(-300)}`);
  if (w && !fs.existsSync(w.rig)) notes.push(P.rigNote(cfgFile, w));
  return { log: m.log, notes };
}

// A character in the config that has no drawing yet (imported for another
// setup, or added by hand): morshed's starter for this project's setup, in the
// folder the config names, drawn, then the project's build step.
function start(cfgFile, name, { topdown } = {}) {
  const root = path.dirname(cfgFile);
  const w = where(cfgFile, name);
  if (!w) throw new Error(`there's no character called ${name}`);
  if (topdown == null) topdown = require('./project').setupOfProject(cfgFile) === 'topdown';
  // What's there now is kept as a version first, so the starter can be undone.
  try { require('./versions').save(root, w.ch, { note: 'before Start a drawing', by: 'morshed', auto: true }); } catch (e) { /* nothing drawn yet */ }
  writeStarter(root, name, { topdown, dir: w.dir });
  const log = draw(root, w.py);
  diagonals(cfgFile, name, require('./project').viewsOfRoot(root)); // the 8-direction or isometric copies, before finish builds it
  const f = finish(cfgFile, name);
  return { name, dir: path.relative(root, w.dir).split(path.sep).join('/'), log: [log, f.log].filter(Boolean).join('\n'), notes: f.notes };
}

// The whole thing: the config entry first (so the project's own naming
// decides where the files go), then the starter there. -> { name, dir, added, log, notes }
function create(cfgFile, { name, topdown = false } = {}) {
  name = String(name || '').toLowerCase();
  if (!NAME.test(name)) throw new Error('name it with lowercase letters, digits and -, starting with a letter');
  const root = path.dirname(cfgFile);
  try { delete require.cache[require.resolve(cfgFile)]; } catch (e) { /* not loaded */ }
  const cfg = require('./config').load(cfgFile);
  if (cfg.characters.some((c) => c.name === name)) throw new Error(`there's a character called ${name} already`);
  const before = fs.readFileSync(cfgFile, 'utf8');
  const views = require('./project').viewsOf(cfgFile);
  if (views.some((v) => require('./viewkinds').TOPDOWN.includes(v.kind))) topdown = true; // a top-down project's views
  const added = addToConfig(cfgFile, name, { topdown, extra: topdown ? null : { options: { look: LOOK } } });
  let w = null;
  try {
    w = added ? where(cfgFile, name) : null;
    const dir = w ? w.dir : path.join(root, 'characters', name);
    writeStarter(root, name, { topdown, dir });
    const log = draw(root, path.join(dir, 'draw.py'));
    if (added) diagonals(cfgFile, name, views); // before finish builds it
    const f = added ? finish(cfgFile, name) : { log: '', notes: [] };
    return { name, dir: path.relative(root, dir).split(path.sep).join('/'), added, log: [log, f.log].filter(Boolean).join('\n'), ...(f.notes.length ? { notes: f.notes } : {}) };
  } catch (e) {
    fs.writeFileSync(cfgFile, before); // nothing half-added
    throw e;
  }
}

// A top-down project's diagonal views (downRight, upRight): clones of down and
// up on the facing input, mirrored for the left (edits/views.json), to redraw
// from their references. The template draws down, up and side.
function diagonals(cfgFile, name, views) {
  const VK = require('./viewkinds');
  const want = views.filter((v) => VK.CLONE_FROM[v.kind]);
  if (!want.length) return;
  try { delete require.cache[require.resolve(cfgFile)]; } catch (e) { /* not loaded */ }
  const C = require('./config'), V = require('./views');
  const cfg = C.load(cfgFile), ch = cfg.characters.find((c) => c.name === name);
  if (!ch) return;
  const entries = {};
  for (const v of want) {
    const rig = V.applyRig(C.readRig(ch, { edits: false }), entries);
    if (rig.views[v.name]) continue;
    const setup = V.applySetup(C.setupFor(cfg, ch), entries);
    const input = Object.entries((typeof setup.inputs === 'function' ? setup.inputs(ch.options || {}) : setup.inputs) || {}).find(([, d]) => d && d.views);
    // The view it copies: the one of the kind it's copied from (down for a diagonal facing us), whatever it's called.
    const kinds = Object.fromEntries(views.map((x) => [x.name, x.kind]));
    const from = Object.keys(rig.views).find((x) => VK.kindOf(x, kinds) === VK.CLONE_FROM[v.kind]) || VK.CLONE_FROM[v.kind];
    entries[v.name] = V.plan(rig, setup, entries, v.name, { from, input: input ? input[0] : undefined, mirror: !!input, options: ch.options || {} });
  }
  const f = path.join(path.dirname(ch.rig), 'edits', 'views.json');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(entries, null, 2) + '\n');
}

// The project's views, for the characters it has already: each one a character lacks is added to its
// drawing. It starts as a copy of the nearest view facing the same way (the same look, hand edits
// included, and the same movements), to redraw as that view; with none, as the starter figure.
// Nothing already drawn changes. Only for a drawing that lists its views (VIEWS, as morshed's starter
// does) or runs as one of morshed's characters (ch.run()). -> [{character, view, from}]
const LISTED = /^VIEWS = (\[.*\])$/m;
const RUNS = /^(\w+)\.run\(\)[ \t]*$/m;
const listed = (py) => { try { const m = fs.readFileSync(py, 'utf8').match(LISTED); return m ? JSON.parse(m[1].replace(/\(/g, '[').replace(/\)/g, ']').replace(/'/g, '"')) : null; } catch (e) { return null; } };
function addViews(cfgFile) {
  const VK = require('./viewkinds'), C = require('./config'), A = require('./assets');
  const root = path.dirname(cfgFile);
  try { delete require.cache[require.resolve(cfgFile)]; } catch (e) { /* not loaded */ }
  const cfg = C.load(cfgFile), want = require('./project').viewsOf(cfgFile), said = A.read(cfgFile), out = [];
  for (const ch of cfg.characters) {
    if (!fs.existsSync(ch.rig) || A.kindOfChar(cfgFile, ch, said) === 'prop') continue;
    const py = path.join(path.dirname(ch.rig), 'draw.py'), had = Object.keys(C.readRig(ch).views || {});
    if (!fs.existsSync(py)) continue;
    const own = listed(py), drawn = own || had.map((v) => [v, VK.kindOf(v)]), runs = fs.readFileSync(py, 'utf8').match(RUNS);
    if (!own && !runs) continue;
    const down = drawn.some(([, k]) => VK.TOPDOWN.includes(k));
    const add = want.filter((v) => !had.includes(v.name) && VK.TOPDOWN.includes(v.kind) === down && !VK.CLONE_FROM[v.kind]);
    if (!add.length || down) continue;
    try { require('./versions').save(root, ch, { note: `before the ${add.map((v) => v.name).join(' and ')} view`, by: 'morshed', auto: true }); } catch (e) { /* nothing to keep */ }
    const src = fs.readFileSync(py, 'utf8'), first = drawn.find(([, k]) => k !== 'side') || (own ? null : drawn[0]);
    // After the views there are: the first that isn't a side view has the plain part names.
    const list = [...drawn, ...add.map((v) => [v.name, v.kind])];
    if (!own) fs.writeFileSync(py, src.replace(RUNS, (all, n) => `${add.map((v) => `${n}.copy_view(${JSON.stringify(first[0])}, ${JSON.stringify(v.name)})  # to redraw as the ${v.name} view\n`).join('')}${all}`));
    else fs.writeFileSync(py, src.replace(LISTED, () => `VIEWS = [${list.map(([n, k]) => `(${JSON.stringify(n)}, ${JSON.stringify(k)})`).join(', ')}]`));
    try { draw(root, py); } catch (e) { fs.writeFileSync(py, src); try { draw(root, py); } catch (x) { /* it didn't draw before either */ } out.push(...add.map((v) => ({ character: ch.name, view: v.name, failed: String(e.message || e).trim().split('\n').pop() }))); continue; } // the others still get theirs
    require('./redraw').stamp(ch);
    for (const v of add) { const from = first && (!own || v.kind !== 'side') ? first[0] : null; if (from) copyLook(ch, from, v.name); out.push({ character: ch.name, view: v.name, from }); }
    finish(cfgFile, ch.name);
  }
  return out;
}
// What was changed by hand in view `from` (plain part names), made in view `to` (to_<part>) too.
function copyLook(ch, from, to) {
  const PE = require('./partedits'), E = require('./edits'), N = require('./names'), dir = path.dirname(ch.rig), pre = `${to}_`;
  const layout = JSON.parse(fs.readFileSync(path.join(dir, 'parts', 'layout.json'), 'utf8'));
  const pe = PE.read(dir), names = N.read(dir), mine = new Set();
  const rowOf = {};
  for (const r of layout) { const n = r[0], f = n.slice(n.lastIndexOf('|') + 1); rowOf[f] = n; if (r[6] === from || (!r[6] && n.split('|')[0] === from)) mine.add(f); } // an expression's row says its view
  // Made by hand: on a part of this view, or split off one.
  const on = (e) => (e.split ? mine.has(e.split) : e.add ? mine.has(e.add.parent) || mine.has(e.add.after) : false);
  for (let n = -1; n !== mine.size;) { n = mine.size; for (const [f, e] of Object.entries(pe.parts)) if (on(e)) mine.add(f); }
  const as = (f) => (mine.has(f) ? pre + f : f), entry = (n) => { const b = String(n).split('|'); return b.map((x, i) => (i === b.length - 1 ? as(x) : x === from ? to : x)).join('|'); };
  let touched = false;
  for (const [f, e] of Object.entries(pe.parts)) {
    if (!mine.has(f) || e.variant || e.keyOf || pe.parts[pre + f]) continue;
    const c = JSON.parse(JSON.stringify(e)); delete c.drawn;
    if (c.view === from) c.view = to;
    if (c.split) c.split = as(c.split);
    if (c.entry) c.entry[0] = entry(c.entry[0]);
    if (c.add) for (const k of ['parent', 'after', 'before']) if (c.add[k]) c.add[k] = as(c.add[k]);
    if (c.shapes) { const a = PE.svgOf(dir, f); if (!fs.existsSync(a)) continue; fs.copyFileSync(a, PE.svgOf(dir, pre + f)); const h = PE.drawnHash(dir, pre + f); if (h) c.drawn = h; }
    pe.parts[pre + f] = c; touched = true;
  }
  // (Drawn in one view until now, its rows had no view in their names.)
  if (pe.order) pe.order = pe.order.map((n) => (layout.some((r) => r[0] === n) ? n : rowOf[n] || n));
  const fileOf = (n) => String(n).slice(String(n).lastIndexOf('|') + 1), rows = (pe.order || []).filter((n) => mine.has(fileOf(n)));
  if (rows.length) { pe.order.push(...rows.map(entry)); touched = true; }
  const both = (o, val = (v) => v) => { for (const [k, v] of Object.entries(o || {})) if (mine.has(k) && !(pre + k in o)) { o[pre + k] = val(v); touched = true; } };
  both(pe.drawRules, (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' ? as(v) : v])));
  both(pe.parents, as);
  if (pe.loose) { const l = pe.loose.filter((x) => mine.has(x)).map(as); if (l.length) { pe.loose.push(...l); touched = true; } }
  if (touched) PE.write(dir, pe);
  // Joints, colors and expressions go by the names the parts have now.
  const now = new Set([...mine].map((f) => names[f] || f)), back = Object.fromEntries(Object.entries(names).map(([a, b]) => [b, a]));
  for (const kind of ['pivots', 'paint']) {
    const o = E.read(ch, kind); let hit = false;
    const fill = (m) => { for (const [k, v] of Object.entries(m)) if (now.has(k) && !(pre + (back[k] || k) in m)) { m[pre + (back[k] || k)] = JSON.parse(JSON.stringify(v)); hit = true; } };
    fill(o); if (kind === 'paint') for (const v of Object.values(o)) if (v && typeof v === 'object' && !Array.isArray(v)) fill(v);
    if (hit) E.write(ch, kind, o);
  }
  const ex = E.read(ch, 'expressions'); let hit = false;
  for (const g of Object.values(ex)) for (const l of Object.values((g && g.options) || {})) if (Array.isArray(l)) for (const p of [...l]) { const q = pre + (back[p] || p); if (now.has(p) && !l.includes(q)) { l.push(q); hit = true; } }
  // Hands that turn: the new view's turn the same way.
  for (const g of Object.values(ex)) if (g && Array.isArray(g.turn)) for (const t of [...g.turn]) if (now.has(t.part) && !g.turn.some((x) => x.part === pre + t.part)) { const n = (p) => (typeof p === 'string' && now.has(p) ? pre + (back[p] || p) : p); g.turn.push(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Array.isArray(v) ? v.map(n) : n(v)]))); hit = true; }
  if (hit) E.write(ch, 'expressions', ex);
}

module.exports = { addViews, refTo, LOOK, diagonals, writeStarter, addToConfig, create, start, where, draw, finish, NAME, KIT };
