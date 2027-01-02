// The project's references: images every character can be drawn or generated
// from (a style, a photo, a costume). They're kept once, in references/ beside
// morshed.config.js, with where each came from in references/references.json.
//
// Images imported into one character before this (its source/media) stay where
// they are and are listed for every character too.
//
// A reference's `file` is relative to the character it's listed for, so the
// Generate page and a generation find it like any image of the character's.
'use strict';
const fs = require('fs');
const path = require('path');

const IMAGE = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'];
const DIR = 'references';
const slash = (p) => p.split(path.sep).join('/');
const readJson = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return or; } };

// The folder of the project a character is in, or null.
function rootOf(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (fs.existsSync(require('./oldname').config(d))) return d;
    if (path.dirname(d) === d) return null;
  }
}
const imagesIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => IMAGE.includes(path.extname(n).toLowerCase())).sort() : []);
const sized = (abs) => { const s = fs.statSync(abs); return { bytes: s.size, at: s.mtime.toISOString() }; };

// The project's own list: [{file: name, url, note, licence, bytes, at}].
function shared(root) {
  const d = path.join(root, DIR), known = (readJson(path.join(d, 'references.json'), {}).images || []).filter((r) => r && r.file && fs.existsSync(path.join(d, r.file)));
  return [...known, ...imagesIn(d).filter((n) => !known.some((r) => r.file === n)).map((n) => ({ file: n, ...sized(path.join(d, n)) }))];
}
function save(root, images) {
  const d = path.join(root, DIR);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'references.json'), JSON.stringify({ 'morshed-references': 1, images }, null, 2) + '\n');
}

// What was imported into one character: its record's, and any found on disk.
function ownOf(dir, s) {
  const refs = Array.isArray(s.refs) ? s.refs.filter((r) => !String(r.file).startsWith('../')) : [];
  for (const n of imagesIn(path.join(dir, 'source', 'media'))) {
    const file = `source/media/${n}`;
    if (refs.some((r) => r.file === file)) continue;
    const m = s.media && s.media.file === file ? s.media : {}, z = sized(path.join(dir, file));
    refs.push({ file, ...(m.url ? { url: m.url } : {}), bytes: z.bytes, at: m.imported || z.at });
  }
  return refs;
}

// The folders of the project's other characters.
function others(root, dir) {
  let raw = {};
  try { raw = require('./config').requireConfig(require('./oldname').config(root)); } catch (e) { /* the project's own list only */ }
  return [...new Set((raw.characters || []).filter((c) => c && c.rig).map((c) => path.dirname(path.resolve(root, c.rig))))].filter((d) => d !== path.resolve(dir));
}

// Every reference, as a character sees it: the project's, its own, the other characters'.
function list(dir, s) {
  const own = ownOf(dir, s), root = rootOf(dir);
  if (!root) return own;
  const at = (d, r) => ({ ...r, file: slash(path.relative(path.resolve(dir), path.join(d, r.file))) });
  const all = [...shared(root).map((r) => ({ ...at(path.join(root, DIR), r), shared: true })), ...own];
  for (const d of others(root, dir)) for (const r of ownOf(d, readJson(path.join(d, 'source', 'source.json'), {}))) {
    const same = (x) => path.basename(x.file) === path.basename(r.file) && x.bytes === r.bytes; // the same image, imported into both
    if (!all.some(same)) all.push({ ...at(d, r), from: path.basename(d) });
  }
  return all;
}

// Keep an image for the project. The same image again keeps its place; another with its name gets a number.
function add(root, src, name, { url, note, licence } = {}) {
  const ext = path.extname(name || src).toLowerCase();
  if (!IMAGE.includes(ext)) throw new Error(`a reference is an image (${IMAGE.join(' ')})`);
  const d = path.join(root, DIR), data = fs.readFileSync(src), images = shared(root);
  const stem = path.basename(name || src).slice(0, -ext.length).replace(/[^\p{L}\p{N}_.-]+/gu, '_').replace(/^[_.]+|_+$/g, '') || 'image';
  let file = stem + ext;
  for (let i = 2; fs.existsSync(path.join(d, file)) && !fs.readFileSync(path.join(d, file)).equals(data); i++) file = `${stem}-${i}${ext}`;
  fs.mkdirSync(d, { recursive: true });
  if (!fs.existsSync(path.join(d, file))) fs.writeFileSync(path.join(d, file), data);
  const was = images.find((r) => r.file === file) || {};
  const ref = { ...was, file, ...(url ? { url } : {}), ...(note ? { note: String(note).slice(0, 500) } : {}), ...(licence ? { licence: String(licence).slice(0, 200) } : {}), bytes: data.length, at: was.at || new Date().toISOString() };
  save(root, was.file ? images.map((r) => (r.file === file ? ref : r)) : [...images, ref]);
  return ref;
}
function remove(root, name) {
  const file = path.basename(String(name)), images = shared(root);
  if (!images.some((r) => r.file === file)) throw new Error(`no reference "${file}" in the project`);
  fs.rmSync(path.join(root, DIR, file), { force: true });
  save(root, images.filter((r) => r.file !== file));
  return file;
}

const edit = (root, file, o) => save(root, shared(root).map((r) => { if (r.file !== file) return r; const n = { ...r, ...o }; for (const k of Object.keys(n)) if (n[k] === '') delete n[k]; return n; }));
function arrange(root, files, before = null) {
  const all = shared(root), moved = files.map((f) => all.find((r) => r.file === f)).filter(Boolean), left = all.filter((r) => !files.includes(r.file));
  const i = before ? left.findIndex((r) => r.file === before) : -1;
  left.splice(i < 0 ? left.length : i, 0, ...moved);
  save(root, left);
}

module.exports = { DIR, IMAGE, rootOf, readJson, shared, ownOf, list, add, remove, edit, arrange };
