// The project's moodboard: every reference in one place (refs.js keeps them),
// for the studio's Moodboard tab, `morshed moodboard` and agents alike.
//
// The project's own pictures come first, in the order the person put them;
// then what was imported into one character, so all of it is on the board.
// A picture is known by its id: its path from the project's folder.
'use strict';
const fs = require('fs');
const path = require('path');
const R = require('./refs');

const slash = (p) => p.split(path.sep).join('/');
const rootFor = (cfgFile) => path.dirname(path.resolve(cfgFile));
function characters(cfgFile) {
  let raw = {};
  try { raw = require('./config').requireConfig(path.resolve(cfgFile)); } catch (e) { /* the board still shows the project's own */ }
  return (raw.characters || []).filter((c) => c && c.rig).map((c) => { const dir = path.dirname(path.resolve(rootFor(cfgFile), c.rig)); return { name: path.basename(c.rig).replace(/\.rig\.json$/, ''), dir }; });
}
// -> [{id, name, note, url, licence, bytes, at, shared, from?, abs}]
function list(cfgFile) {
  const root = rootFor(cfgFile), chars = characters(cfgFile);
  const all = R.shared(root).map((r) => ({ ...r, abs: path.join(root, R.DIR, r.file), shared: true }));
  for (const c of chars) for (const r of R.ownOf(c.dir, R.readJson(path.join(c.dir, 'source', 'source.json'), {}))) {
    if (!all.some((x) => path.basename(x.file) === path.basename(r.file) && x.bytes === r.bytes)) all.push({ ...r, abs: path.join(c.dir, r.file), from: c.name });
  }
  return all.map(({ file, abs, ...r }) => ({ id: slash(path.relative(root, abs)), name: path.basename(file).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(), ...r, abs }));
}
// One by its id, its file's name or its name; or an error that says so.
function find(cfgFile, q) {
  const l = list(cfgFile), s = String(q).replace(/^\.?\//, '');
  const hit = l.find((r) => r.id === s) || l.find((r) => path.basename(r.id) === s) || l.find((r) => r.name.toLowerCase() === s.toLowerCase());
  if (!hit) throw new Error(`no picture "${q}" on the moodboard`);
  return hit;
}
const own = (r, what) => { if (!r.shared) throw new Error(`"${r.name}" was imported into ${r.from}: ${what} it there`); return path.basename(r.id); };

// A file on this machine, or a link (downloaded once, with where it's from).
async function add(cfgFile, what, { note, licence, name } = {}) {
  const root = rootFor(cfgFile);
  let ref;
  if (/^https?:/i.test(what)) ref = (await require('./source').importUrl(root, what, { note, licence, asReference: true, imageOnly: true, maxMB: 30 })).record.added;
  else { const abs = path.resolve(what); if (!fs.existsSync(abs)) throw new Error(`no file ${what}`); ref = R.add(root, abs, name || path.basename(abs), { note, licence }); }
  return list(cfgFile).find((r) => r.id === `${R.DIR}/${ref.file}`);
}
function note(cfgFile, q, text) { const r = find(cfgFile, q); R.edit(rootFor(cfgFile), own(r, 'note'), { note: String(text || '').slice(0, 500) }); return find(cfgFile, r.id); }
function remove(cfgFile, q) { const r = find(cfgFile, q); R.remove(rootFor(cfgFile), own(r, 'remove')); return r; }
// Put pictures, in this order, before another (or last).
function arrange(cfgFile, ids, before = null) {
  const files = ids.map((q) => own(find(cfgFile, q), 'arrange'));
  R.arrange(rootFor(cfgFile), files, before ? own(find(cfgFile, before), 'arrange') : null);
  return list(cfgFile);
}
// Bring one into a character: it becomes the image that character is drawn from.
function use(cfgFile, q, character) {
  const r = find(cfgFile, q), c = characters(cfgFile).find((x) => x.name === character);
  if (!c) throw new Error(`no character "${character}"`);
  require('./source').importMedia(c.dir, r.abs, path.basename(r.id), { url: r.url, note: r.note, licence: r.licence });
  return { character, dir: slash(path.relative(rootFor(cfgFile), c.dir)), picture: r };
}
// What an assistant is told about pictures the person picked.
function brief(cfgFile, ids) {
  return ids.map((q) => { try { return find(cfgFile, q); } catch (e) { return null; } }).filter(Boolean)
    .map((r) => `- "${r.name}" (${r.id}; on this machine: ${r.abs})${r.note ? `, note: ${r.note}` : ''}${r.url ? `, from ${r.url}` : ''}${r.licence ? `, ${r.licence}` : ''}${r.from ? `, imported into ${r.from}` : ''}`).join('\n');
}

const USAGE = `morshed moodboard [list] [--json]        the project's references, in order
morshed moodboard add <picture or link>… [--note TEXT] [--licence TEXT]
morshed moodboard note <picture> <text>   what it's for
morshed moodboard order <picture>… [--before PICTURE]
morshed moodboard use <picture> <character>   the character is drawn from it
morshed moodboard remove <picture>
A picture is named by its file name or its name. They're kept in references/.`;
// -> {text, data, did: {act, ids, character?} | null}
async function run(cfgFile, argv) {
  const C = require('./cli'), { pos, opt } = C.parseArgs(argv);
  C.checkFlags(opt, new Set(['config', 'json', 'note', 'licence', 'before', 'help']), 'moodboard');
  if (opt.help) return { text: USAGE, data: null, did: null };
  const [sub = 'list', ...rest] = pos, line = (r) => `${r.id}${r.note ? `  ${r.note}` : ''}${r.from ? `  (${r.from})` : ''}`;
  const need = (n, what) => { if (rest.length < n) throw new Error(`morshed moodboard ${sub} ${what}`); };
  if (sub === 'list') { const l = list(cfgFile); return { text: l.map(line).join('\n') || 'nothing on the moodboard yet', data: l, did: null }; }
  if (sub === 'add') {
    need(1, '<picture or link>…'); const got = [], no = [];
    for (const x of rest) try { got.push(await add(cfgFile, x, { note: opt.note, licence: opt.licence })); } catch (e) { no.push(`${x}: ${e.message}`); }
    if (!got.length) throw new Error(no.join('\n'));
    return { text: [...got.map((r) => `added ${line(r)}`), ...no.map((x) => `not added: ${x}`)].join('\n'), data: got, did: { act: 'add', ids: got.map((r) => r.id) } };
  }
  if (sub === 'note') { need(1, '<picture> <text>'); const r = note(cfgFile, rest[0], rest.slice(1).join(' ')); return { text: `noted: ${line(r)}`, data: r, did: { act: 'note', ids: [r.id] } }; }
  if (sub === 'order') { need(1, '<picture>… [--before PICTURE]'); const ids = rest.map((q) => find(cfgFile, q).id), l = arrange(cfgFile, ids, opt.before); return { text: l.map(line).join('\n'), data: l, did: { act: 'order', ids } }; }
  if (sub === 'use') { need(2, '<picture> <character>'); const u = use(cfgFile, rest[0], rest[1]); return { text: `${u.character} is drawn from ${u.picture.name} now`, data: u, did: { act: 'use', ids: [u.picture.id], character: u.character, dir: u.dir } }; }
  if (sub === 'remove' || sub === 'rm') { need(1, '<picture>'); const r = remove(cfgFile, rest[0]); return { text: `took ${r.name} out`, data: r, did: { act: 'remove', ids: [r.id] } }; }
  throw new Error(USAGE);
}

module.exports = { list, find, add, note, remove, arrange, use, brief, run, USAGE };
