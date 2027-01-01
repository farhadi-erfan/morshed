// The project's assets: everything it can put on a stage, in one list. The
// characters and props of morshed.config.js (a prop is a character underneath,
// so it can be rigged and animated), and the pictures, backdrops and sounds of
// the shared library (medialib.js). What a person says about one is kept in
// scenarios/_library/assets.json, by item:
//   {"char:lamp": {"kind": "prop", "tags": ["street"], "note": "...", "of": "pip"},
//    "file:night.png": {"kind": "backdrop", "label": "Night sky"}}
// of: the character it belongs to; it goes along when that one is shared.
'use strict';
const fs = require('fs');
const path = require('path');

const ML = () => require('./medialib');
const KINDS = ['character', 'prop', 'backdrop', 'picture', 'sound'];
const PLURAL = { character: 'Characters', prop: 'Props', backdrop: 'Backdrops', picture: 'Pictures', sound: 'Sounds' };
const fileOf = (cfgFile) => path.join(ML().dirOf(cfgFile), 'assets.json');
const posix = (p) => p.split(path.sep).join('/');

function read(cfgFile) {
  try { const j = JSON.parse(fs.readFileSync(fileOf(cfgFile), 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch (e) { return {}; }
}
function write(cfgFile, data) {
  const f = fileOf(cfgFile), keep = Object.fromEntries(Object.entries(data).filter(([, v]) => v && Object.keys(v).length).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (!Object.keys(keep).length) { fs.rmSync(f, { force: true }); return; }
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(keep, null, 2) + '\n');
}
const log = (cfgFile) => { try { require('./actions').record(path.dirname(cfgFile), { type: 'scenario', scenario: null }); } catch (e) { /* the log is optional */ } };

// A character's kind: what was said, else a prop when its setup or its folder says so.
function kindOfChar(cfgFile, ch, data = read(cfgFile)) {
  const r = data[`char:${ch.name}`];
  if (r && r.kind) return r.kind;
  if (ch.prop) return 'prop';
  return posix(path.relative(path.dirname(cfgFile), ch.rig)).split('/').includes('props') ? 'prop' : 'character';
}
const title = (f) => { const t = f.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1) : f; };

// Every asset: [{id, key, kind, label, tags, note, of, used: [scenarios], ref?, file?, dir?, built?}]
function list(cfgFile, cfg = require('./config').load(cfgFile)) {
  const data = read(cfgFile), SC = require('./scenario'), N = require('./naming');
  let names = [];
  try { names = N.list({ cfg, cfgFile }, 'character'); } catch (e) { /* keys only */ }
  const cast = SC.list(cfgFile).filter((s) => !s.error);
  const rest = (id) => { const r = data[id] || {}; return { tags: r.tags || [], note: r.note || '', of: r.of && cfg.characters.some((c) => c.name === r.of) ? r.of : null }; };
  const chars = cfg.characters.map((ch) => {
    const id = `char:${ch.name}`, n = names.find((x) => x.key === ch.name);
    return { id, key: ch.name, kind: kindOfChar(cfgFile, ch, data), label: (n && n.label) || ch.name, ...rest(id), used: cast.filter((s) => s.actors.includes(ch.name)).map((s) => s.name), dir: posix(path.relative(path.dirname(cfgFile), path.dirname(ch.rig))), drawn: fs.existsSync(ch.rig), built: fs.existsSync(require('./oldname').art(cfg, ch.name)) };
  });
  const files = ML().list(cfgFile).shared.map((f) => {
    const id = `file:${f.file}`, r = data[id] || {};
    return { id, key: f.file, kind: f.kind === 'sound' ? 'sound' : r.kind || 'picture', label: r.label || title(f.file), ...rest(id), used: f.used, ref: f.ref, file: f.file, size: f.size };
  });
  return [...chars, ...files].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.label.localeCompare(b.label));
}

// Every word must be somewhere in it: its name, tags, note, kind or whose it is.
function search(items, { q = '', kind = null, tag = null, of = null } = {}) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((a) => (!kind || a.kind === kind) && (!tag || a.tags.includes(tag)) && (!of || a.of === of)
    && words.every((w) => `${a.key} ${a.label} ${a.kind} ${a.tags.join(' ')} ${a.note} ${a.of || ''}`.toLowerCase().includes(w)));
}

// One by what a person or an agent calls it: its id, key, label, or library:<file>.
function find(cfgFile, name, items = list(cfgFile)) {
  const t = String(name || '').trim().replace(/^library:\s*/, 'file:');
  const hit = items.find((a) => a.id === t) || items.find((a) => a.key === t);
  if (hit) return hit;
  const like = items.filter((a) => a.label.toLowerCase() === t.toLowerCase() || a.key.replace(/\.[^.]+$/, '') === t);
  if (like.length === 1) return like[0];
  throw new Error(like.length ? `${t} could be ${like.map((a) => a.id).join(' or ')}` : `there's no asset called ${t || '(name one)'}`);
}

const cleanTags = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 30).map((x) => x.slice(0, 40));

// What's said about one: {kind, tags, addTags, removeTags, note, of, label}. -> the asset
function set(cfgFile, name, ch = {}) {
  const items = list(cfgFile), a = find(cfgFile, name, items), data = read(cfgFile), r = { ...(data[a.id] || {}) };
  const isChar = a.id.startsWith('char:');
  if (ch.kind != null) {
    const can = isChar ? ['character', 'prop'] : a.kind === 'sound' ? ['sound'] : ['picture', 'backdrop'];
    if (!can.includes(ch.kind)) throw new Error(`${a.label} can be ${can.join(' or ')}${!isChar && a.kind !== 'sound' && ch.kind === 'prop' ? ': make a prop from it instead' : ''}`);
    r.kind = ch.kind;
    if (!isChar && (ch.kind === 'picture' || ch.kind === 'sound')) delete r.kind;
  }
  if (ch.tags != null || ch.addTags || ch.removeTags) {
    const drop = cleanTags(ch.removeTags);
    r.tags = cleanTags([...(ch.tags != null ? cleanTags(ch.tags) : r.tags || []), ...cleanTags(ch.addTags)]).filter((t) => !drop.includes(t));
    if (!r.tags.length) delete r.tags;
  }
  if (ch.note != null) { r.note = String(ch.note).trim().slice(0, 500); if (!r.note) delete r.note; }
  if (ch.of !== undefined) {
    if (ch.of === null || ch.of === '' || ch.of === 'none') delete r.of;
    else {
      const o = find(cfgFile, ch.of, items.filter((x) => x.id.startsWith('char:')));
      if (o.id === a.id) throw new Error('an asset can\u2019t belong to itself');
      if (o.of) throw new Error(`${o.label} belongs to ${o.of} itself: pick that one`);
      r.of = o.key;
    }
  }
  if (ch.label != null) {
    const v = String(ch.label).trim();
    if (isChar) require('./naming').setLabel({ cfg: require('./config').load(cfgFile), cfgFile }, 'character', a.key, v);
    else if (v) r.label = v.slice(0, 80); else delete r.label;
  }
  data[a.id] = r;
  write(cfgFile, data); log(cfgFile);
  return list(cfgFile).find((x) => x.id === a.id);
}

// An item got another key (a character's, or a file's new type), or went.
function moved(cfgFile, from, to) {
  const data = read(cfgFile); let hit = false;
  if (data[from]) { if (to) data[to] = data[from]; delete data[from]; hit = true; }
  if (from.startsWith('char:')) for (const r of Object.values(data)) if (r.of === from.slice(5)) { if (to) r.of = to.slice(5); else delete r.of; hit = true; }
  if (hit) write(cfgFile, data);
  return hit;
}

// One standing still, as an SVG: its first animation's first frame.
function stillOf(cfg, ch) {
  const C = require('./config'), rig = C.readRig(ch), setup = C.setupFor(cfg, ch), states = typeof setup.states === 'function' ? setup.states(ch.options || {}) : setup.states;
  return require('./svg').poseFrame(rig, setup, ch, Object.keys(states)[0], 0);
}

// ---- making a prop ----------------------------------------------------------
// A picture's own size, from its bytes: [w, h] or null.
function sizeOf(buf, ext) {
  if (ext === '.png' && buf.length > 24) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (ext === '.gif' && buf.length > 10) return [buf.readUInt16LE(6), buf.readUInt16LE(8)];
  if (ext === '.webp' && buf.length > 30) {
    const t = buf.toString('latin1', 12, 16);
    if (t === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
    if (t === 'VP8L') { const b = buf.readUInt32LE(21); return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1]; }
    if (t === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += m === 0xff ? 1 : 2 + buf.readUInt16BE(i + 2);
    }
  }
  if (ext === '.svg') {
    const tag = (buf.toString('utf8').match(/<svg\b[^>]*>/) || [''])[0];
    const vb = (tag.match(/viewBox="([^"]+)"/) || [])[1];
    if (vb) { const v = vb.trim().split(/[\s,]+/).map(Number); if (v[2] > 0 && v[3] > 0) return [v[2], v[3]]; }
    const g = (k) => parseFloat((tag.match(new RegExp(`\\s${k}="([\\d.]+)`)) || [])[1]);
    if (g('width') > 0 && g('height') > 0) return [g('width'), g('height')];
  }
  return null;
}

// A prop: from a picture of the library (or a picture's bytes), or a plain box
// to draw over. as (pictures.js): auto (a drawing as shapes, pixels as they
// are), shapes (pixels drawn again in `colors` flat colours too) or picture. It starts with one part and two animations (still, a shake).
// -> {name, dir, notes}
function makeProp(cfgFile, { name, from = null, file = null, data = null, tags = null, of, as = 'auto', colors = 8 } = {}) {
  const NC = require('./newchar'), root = path.dirname(cfgFile);
  let src = null;
  if (from) {
    src = find(cfgFile, from);
    if (!src.file || src.kind === 'sound') throw new Error(`${src.label} isn't a picture`);
    file = src.file; data = fs.readFileSync(path.join(ML().dirOf(cfgFile), src.file));
  }
  const ext = file ? path.extname(file).toLowerCase() : null;
  if (data && ML().kindOf(file) !== 'picture') throw new Error('a prop is made from a picture (png, jpg, webp, svg, gif)');
  name = String(name || (file ? path.basename(file, path.extname(file)) : '')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 40);
  if (!NC.NAME.test(name)) throw new Error('name the prop, starting with a letter');
  if (require('./config').load(cfgFile).characters.some((c) => c.name === name)) throw new Error(`there's a character or prop called ${name} already: give this one another name`);
  const px = data ? sizeOf(data, ext) : [300, 300];
  if (!px || !(px[0] > 0 && px[1] > 0)) throw new Error('that picture can\u2019t be read');
  const k = Math.min(560 / px[0], 800 / px[1]), W = Math.round(px[0] * k), H = Math.round(px[1] * k);
  const X = Math.round(350 - W / 2), Y = 900 - H;
  const got = data ? require('./pictures').artOf(data, ext, [X, Y, W, H], { as, colors: +colors }) : null;
  const before = fs.readFileSync(cfgFile, 'utf8');
  if (!NC.addToConfig(cfgFile, name, { preset: 'prop' })) throw new Error('the project\u2019s list of characters can\u2019t be added to by itself');
  let dir = null, fresh = false;
  try {
    const w = NC.where(cfgFile, name);
    dir = w.dir;
    if (fs.existsSync(path.join(dir, 'draw.py'))) throw new Error(`${posix(path.relative(root, dir))} has a drawing in it already`);
    fresh = !fs.existsSync(dir);
    fs.mkdirSync(dir, { recursive: true });
    if (data) fs.writeFileSync(path.join(dir, `picture${ext}`), data);
    const kit = posix(path.relative(fs.realpathSync(dir), fs.realpathSync(path.join(NC.KIT, 'python'))));
    const art = data ? `picture(os.path.join(HERE, 'picture${ext}'), X, Y, W, H${as === 'auto' ? '' : `, how='${as}'`}${as === 'shapes' && ext !== '.svg' ? `, colors=${Math.round(+colors)}` : ''})` : "[fill(f'M{X} {Y} L{X + W} {Y} L{X + W} {Y + H} L{X} {Y + H} Z', '#C9A26B')]";
    fs.writeFileSync(path.join(dir, 'draw.py'), fs.readFileSync(path.join(NC.KIT, 'templates', 'prop.py'), 'utf8')
      .replace('__KIT_PYTHON__', kit).replace('__NAME__', name).replace('__W__', W).replace('__H__', H).replace('__ART__', art).replace('__REF__', ''));
    NC.draw(root, w.py);
    const f = NC.finish(cfgFile, name);
    const rec = { kind: 'prop', ...(src && src.tags.length ? { tags: src.tags } : {}), ...(src && src.of ? { of: src.of } : {}) };
    write(cfgFile, { ...read(cfgFile), [`char:${name}`]: rec });
    if (tags != null || of !== undefined) set(cfgFile, `char:${name}`, { ...(tags != null ? { addTags: tags } : {}), of });
    require('./actions').record(root, { type: 'character', character: name, dir: posix(path.relative(root, dir)), kind: 'prop' });
    return { name, dir: posix(path.relative(root, dir)), shapes: got ? got.shapes : 1, pictures: got ? got.pictures : 0, notes: [...(got ? got.notes : []), ...f.notes] };
  } catch (e) {
    fs.writeFileSync(cfgFile, before); // nothing half-added
    if (fresh && dir) fs.rmSync(dir, { recursive: true, force: true });
    moved(cfgFile, `char:${name}`, null);
    throw e;
  }
}

// ---- sharing ----------------------------------------------------------------
// What goes along with a character: its own tags, and the assets that belong
// to it. -> entries for its .golzar
function packFor(cfgFile, cfg, name) {
  const data = read(cfgFile), out = [], idx = { self: data[`char:${name}`] || {}, items: {} };
  for (const [id, r] of Object.entries(data)) {
    if (r.of !== name) continue;
    const { of, ...rest } = r;
    if (id.startsWith('file:')) {
      const f = path.join(ML().dirOf(cfgFile), id.slice(5));
      if (!fs.existsSync(f)) continue;
      out.push({ name: `assets/files/${id.slice(5)}`, data: fs.readFileSync(f) });
    } else {
      const ch = cfg.characters.find((c) => `char:${c.name}` === id);
      if (!ch || !fs.existsSync(ch.rig)) continue;
      rest.kind = kindOfChar(cfgFile, ch, data);
      out.push({ name: `assets/characters/${ch.name}.golzar`, data: require('./golzar').exportChar(cfg, ch, { history: false, linked: false }).data });
    }
    idx.items[id] = rest;
  }
  const ch = cfg.characters.find((c) => c.name === name);
  if (ch && kindOfChar(cfgFile, ch, data) === 'prop') idx.self = { ...idx.self, kind: 'prop' };
  delete idx.self.of;
  if (!Object.keys(idx.self).length && !out.length) return [];
  return [{ name: 'assets/index.json', data: Buffer.from(JSON.stringify(idx, null, 2)) }, ...out];
}
// The same, brought in with it. -> [what came along, in words]
function unpackFor(cfgFile, name, files) {
  const get = (n) => { const e = files.find((f) => f.name === n); return e ? e.data : null; };
  if (!get('assets/index.json')) return [];
  const idx = JSON.parse(get('assets/index.json').toString('utf8')), notes = [], add = {};
  if (idx.self && Object.keys(idx.self).length) add[`char:${name}`] = idx.self;
  for (const [id, r] of Object.entries(idx.items || {})) {
    const key = id.slice(5);
    try {
      if (id.startsWith('file:')) { const d = get(`assets/files/${key}`); if (d) { const f = ML().put(cfgFile, key, d); add[`file:${f}`] = { ...r, of: name }; } continue; }
      const d = get(`assets/characters/${key}.golzar`);
      if (!d) continue;
      const have = new Set(require('./config').load(cfgFile).characters.map((c) => c.name));
      let to = key, i = 2;
      while (have.has(to)) to = `${key}-${i++}`;
      require('./golzar').importPackage(cfgFile, d, { name: to });
      add[`char:${to}`] = { ...r, of: name };
      notes.push(`${to} came along with it${to !== key ? ` (${key} was taken)` : ''}.`);
    } catch (e) { notes.push(`${key}, which belongs to it, wasn't brought in: ${e.message}`); }
  }
  write(cfgFile, { ...read(cfgFile), ...add });
  return notes;
}

// ---- the command --------------------------------------------------------------
const USAGE = `morshed assets [list] [words…] [--kind character|prop|backdrop|picture|sound] [--tag t] [--of character]
                                 everything the project can put on a stage; look here before making something new
morshed assets show <asset>
morshed assets add <file>… [--kind backdrop] [--tags a,b] [--of character]   pictures and sounds, for every scenario
morshed assets tag <asset> <tag>… | untag <asset> <tag>…
morshed assets set <asset> [--kind k] [--label "…"] [--note "…"] [--of character|none] [--tags a,b]
morshed assets prop <name> [--from <picture or file>] [--as shapes|picture] [--colors 8] [--tags a,b] [--of character]
                                 a prop: from a drawing (its shapes can be edited) or pixels (kept
                                 as they are; --as shapes draws them again in flat colours), or a plain box to draw over; it can be animated,
                                 and held (morshed scenario hold)
morshed assets rm <picture or sound>   (kept in the project's trash; not while a scenario uses it)
(An asset is named by its key, its label, or char:<key> / file:<file>.)`;
const line = (a) => `${a.kind.padEnd(10)} ${a.key}${a.label.toLowerCase() !== a.key.toLowerCase() ? ` "${a.label}"` : ''}${a.tags.length ? `  [${a.tags.join(', ')}]` : ''}${a.of ? `  belongs to ${a.of}` : ''}${a.used.length ? `  in ${a.used.join(', ')}` : ''}${a.drawn === false ? '  not drawn yet' : a.built === false ? '  not built yet' : ''}${a.note ? `\n           ${a.note}` : ''}`;

function cmd(argv, { config } = {}) {
  const C = require('./cli'), { pos, opt } = C.parseArgs(argv);
  C.checkFlags(opt, new Set(['config', 'json', 'kind', 'tag', 'tags', 'of', 'label', 'note', 'from', 'as', 'colors', 'help']), 'assets');
  const cfgFile = path.resolve(opt.config || config || require('./oldname').config('.'));
  if (opt.help) return console.log(USAGE);
  const say = (text, data) => console.log(opt.json ? JSON.stringify(data, null, 2) : text);
  const known = ['list', 'show', 'add', 'tag', 'untag', 'set', 'prop', 'rm'];
  const [sub, ...rest] = known.includes(pos[0]) ? pos : ['list', ...pos];
  if (opt.kind && !KINDS.includes(opt.kind)) throw new Error(`--kind is ${KINDS.join(', ')}`);
  if (sub === 'list') {
    const l = search(list(cfgFile), { q: rest.join(' '), kind: opt.kind, tag: opt.tag, of: opt.of });
    return say(l.map(line).join('\n') || (rest.length || opt.kind || opt.tag || opt.of ? 'nothing like that here' : 'no assets yet'), l);
  }
  if (sub === 'add') {
    if (!rest.length) throw new Error('morshed assets add <file>…');
    const got = rest.map((f) => {
      if (!fs.existsSync(path.resolve(f))) throw new Error(`there's no file ${f}`);
      const id = `file:${ML().put(cfgFile, path.basename(f), fs.readFileSync(path.resolve(f)))}`;
      return set(cfgFile, id, { kind: opt.kind, addTags: opt.tags, of: opt.of, label: rest.length === 1 ? opt.label : undefined, note: opt.note });
    });
    return say(got.map((a) => `added ${line(a)}\n           use it as library:${a.file}`).join('\n'), got);
  }
  if (sub === 'prop') {
    let from = opt.from, file = null, data = null;
    // One of the library's by its name first (its tags come along), else a file.
    const own = from && (() => { try { return find(cfgFile, from); } catch (e) { return null; } })();
    if (from && !own && fs.existsSync(path.resolve(from))) { file = path.basename(from); data = fs.readFileSync(path.resolve(from)); from = null; }
    const r = makeProp(cfgFile, { name: rest[0], from, file, data, tags: opt.tags, of: opt.of, as: opt.as, colors: opt.colors });
    return say([`made the prop ${r.name} (${r.dir}${from || data ? `: ${r.shapes} shape${r.shapes === 1 ? '' : 's'}, ${r.pictures} picture${r.pictures === 1 ? '' : 's'}` : ''}); morshed build ${r.name} puts it in scenarios`, ...r.notes.map((n) => `note: ${n}`)].join('\n'), r);
  }
  if (!rest[0]) throw new Error(USAGE);
  if (sub === 'show') { const a = find(cfgFile, rest[0]); return say(line(a), a); }
  if (sub === 'rm') {
    const a = find(cfgFile, rest[0]);
    if (!a.file) throw new Error(`${a.label} is a ${a.kind}: morshed project remove ${a.key}`);
    ML().remove(cfgFile, a.file);
    return say(`removed ${a.label} (kept in the project's trash)`, { removed: a.id });
  }
  const a = set(cfgFile, rest[0], sub === 'tag' ? { addTags: rest.slice(1) } : sub === 'untag' ? { removeTags: rest.slice(1) } : { kind: opt.kind, label: opt.label, note: opt.note, of: opt.of, tags: opt.tags });
  return say(line(a), a);
}

module.exports = { KINDS, PLURAL, read, write, list, search, find, set, moved, kindOfChar, sizeOf, makeProp, stillOf, packFor, unpackFor, cmd, USAGE };
