// Pictures as art, for props and parts: any SVG as shapes to edit, pixels as a
// picture that stays sharp, or pixels drawn again in flat shapes. The work is
// done by python/morshed/pictures.py (draw.py's picture() uses the same); here:
// calling it, putting a picture into a part, and turning one that's there
// into shapes.
//
// In a part's SVG a picture is an <image> followed by its box, an empty <path
// data-picture>. The path is what tools move, turn and scale; the image follows
// it (follow).
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { parse } = require('./pathdata');

const HOW = ['auto', 'shapes', 'picture'];
const PAIR = /<image\b([^>]*?)(?:\/>|>\s*<\/image>)\s*(<path\b[^>]*\bdata-picture="([^"]*)"[^>]*?)(?:\/>|>\s*<\/path>)/g;
const num = (v) => String(+(+v).toFixed(3));

// data: the file's bytes; box: [x, y, w, h] to fill. -> {art: [tags], shapes, pictures, notes}
function artOf(data, ext, box, { as = 'auto', colors = 8 } = {}) {
  if (!HOW.includes(as)) throw new Error(`a picture comes in as ${HOW.join(', ')}`);
  if (!(colors >= 2 && colors <= 32)) throw new Error('2 to 32 colours');
  const r = spawnSync(process.env.MORSHED_PYTHON || 'python3', [path.join(__dirname, '..', '..', 'python', 'morshed', 'pictures.py'), '--as', as, '--ext', String(ext).replace(/^\./, ''), '--colors', String(Math.round(colors)), '--', ...box.map(String)], { input: data, maxBuffer: 256e6 });
  if (r.error) throw new Error(`Python 3 is needed to read a picture (${r.error.code || r.error.message})`);
  if (r.status !== 0) throw new Error(String(r.stderr).trim().split('\n').pop() || 'that picture can\u2019t be read');
  return JSON.parse(String(r.stdout));
}

// The corners of a picture's box, from its path: top left, top right, bottom right, bottom left.
function cornersOf(tag) {
  const s = parse((tag.match(/\sd="([^"]*)"/) || [])[1] || '')[0];
  return s && s.segs.length >= 3 ? [s.start, ...s.segs.slice(0, 3).map((g) => g.p)] : null;
}
const place = (q) => `matrix(${[q[1][0] - q[0][0], q[1][1] - q[0][1], q[3][0] - q[0][0], q[3][1] - q[0][1], q[0][0], q[0][1]].map(num).join(' ')})`;

// Every picture drawn where its box is now.
function follow(svg) {
  return String(svg).replace(PAIR, (whole, at, tag, kind) => {
    const q = cornersOf(tag), href = (at.match(/\bhref="([^"]*)"/) || [])[1];
    if (!q || !href) return whole;
    const alpha = (tag.match(/\sopacity="([^"]*)"/) || [])[1];
    return `<image width="1" height="1" preserveAspectRatio="none" transform="${place(q)}"${kind === 'pixels' ? ' style="image-rendering:pixelated"' : ''}${alpha ? ` opacity="${alpha}"` : ''} href="${href}"/>${tag.trimEnd()}/>`;
  });
}

// The pictures in a part's SVG, by the number of their path. -> [{path, ext, data, corners, whole}]
function inside(svg) {
  const paths = [...String(svg).matchAll(/<path\b/g)].map((m) => m.index);
  return [...String(svg).matchAll(PAIR)].map((m) => {
    const href = (m[1].match(/\bhref="([^"]*)"/) || [])[1] || '', d = href.match(/^data:image\/([\w+]+);base64,(.*)$/s);
    return { path: paths.indexOf(m.index + m[0].indexOf('<path')), ext: d ? { jpeg: 'jpg', 'svg+xml': 'svg' }[d[1]] || d[1] : null, data: d ? Buffer.from(d[2], 'base64') : null, corners: cornersOf(m[2]), whole: m[0] };
  });
}

// Put a picture in a part, on top of what it draws: in the middle, three
// quarters of the part's box, or where x, y (its middle) and width say (the
// part's stage pixels). -> {svg, shapes, pictures, notes, paths: [first, last]}
function put(svg, data, ext, { as, colors, x, y, width } = {}) {
  const size = require('./assets').sizeOf(data, `.${String(ext).replace(/^\./, '').toLowerCase()}`);
  if (!size) throw new Error('that picture can\u2019t be read');
  const v = ((String(svg).match(/viewBox="([^"]+)"/) || [])[1] || '').split(/[\s,]+/).map(Number);
  if (v.length !== 4 || !v.every(Number.isFinite)) throw new Error('this part has no drawing to put a picture in');
  if (width != null && !(width > 0)) throw new Error('width: more than 0');
  const w = width || Math.min(v[2] * 0.75, (v[3] * 0.75 * size[0]) / size[1]), h = (w * size[1]) / size[0];
  const cx = x == null ? v[0] + v[2] / 2 : x, cy = y == null ? v[1] + v[3] / 2 : y;
  const r = artOf(data, ext, [cx - w / 2, cy - h / 2, w, h], { as, colors });
  const had = (String(svg).match(/<path\b/g) || []).length;
  return { ...r, svg: String(svg).replace(/<\/svg>\s*$/, `${r.art.join('')}</svg>`), paths: [had, had + r.art.length - 1] };
}

// A picture that's in a part, as shapes in its place. -> {svg, shapes, pictures, notes, paths}
function toShapes(svg, index, { colors } = {}) {
  const p = inside(svg).find((x) => x.path === index);
  if (!p) throw new Error(`path ${index} isn\u2019t a picture`);
  if (!p.data || !p.corners) throw new Error('that picture can\u2019t be read');
  const [a, b, , d] = p.corners, W = Math.hypot(b[0] - a[0], b[1] - a[1]), H = Math.hypot(d[0] - a[0], d[1] - a[1]);
  if (!(W > 0 && H > 0)) throw new Error('that picture has no size');
  const r = artOf(p.data, p.ext, [0, 0, W, H], { as: 'shapes', colors });
  const m = [(b[0] - a[0]) / W, (b[1] - a[1]) / W, (d[0] - a[0]) / H, (d[1] - a[1]) / H, a[0], a[1]];
  const art = follow(r.art.join('')).replace(/\sd="([^"]*)"/g, (x, dd) => ` d="${require('./ops').mapD(dd, m)}"`);
  return { ...r, svg: follow(String(svg).split(p.whole).join(art)), paths: [index, index + r.art.length - 1] };
}

// A file on disk, or a picture of the project's by name. -> {data, ext}
function read(cfgFile, from) {
  const A = require('./assets');
  let own = null;
  try { own = A.find(cfgFile, String(from).replace(/^library:/, '')); } catch (e) { /* a path */ }
  const f = own && own.file && own.kind !== 'sound' ? path.join(require('./medialib').dirOf(cfgFile), own.file) : path.resolve(String(from));
  if (!fs.existsSync(f) || !/\.(png|jpe?g|webp|svg|gif)$/i.test(f)) throw new Error(`"${from}" isn\u2019t a picture here (png, jpg, webp, svg or gif)`);
  return { data: fs.readFileSync(f), ext: path.extname(f).slice(1).toLowerCase() };
}

module.exports = { HOW, artOf, follow, inside, put, toShapes, read };
