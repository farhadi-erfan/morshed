// Pictures as art (js/lib/pictures.js, python/morshed/pictures.py): any SVG as
// shapes, with what has no shape kept as a picture in its place; pixel art with
// hard edges; pixels as shapes; both in one part; edits that keep pictures.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const KIT = path.resolve(__dirname, '..');
const PX = require('../js/lib/pictures'), PNG = require('../js/lib/png'), D = require('../js/lib/pathdata');

const svg = (inner, more = '') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"${more}>${inner}</svg>`);
const box = [0, 0, 200, 200];
const shapes = (r) => D.shapesOf(r.art.join(''), (p) => p, 1);
const near = (a, b, e = 0.05) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e), `${a} is not ${b}`);

// Groups, transforms, inherited paint, styles, basic shapes, re-used shapes, every path command.
{
  const r = PX.artOf(svg('<style>.leaf{fill:seagreen}</style><defs><circle id="dot" r="5" fill="tomato"/></defs>'
    + '<g transform="translate(10 10) scale(2)" stroke="#123456" stroke-width="2"><rect id="Pot" class="leaf" width="10" height="5"/></g>'
    + '<use xlink:href="#dot" x="50" y="50"/><path d="m10 80h20v10q-5 5-10 0t-10 0z" style="fill:rgb(10,20,30);fill-opacity:.5"/><g opacity="0"><rect width="9" height="9"/></g>'), 'svg', box);
  assert.deepStrictEqual([r.shapes, r.pictures, r.notes], [3, 0, []]);
  const [pot, dot, path_] = shapes(r);
  near(pot.paths[0].start, [20, 20]); near(pot.paths[0].segs[1].p, [60, 40]);
  assert.deepStrictEqual([pot.paint.fill, pot.paint.stroke, pot.paint.width, pot.name], ['#2e8b57', '#123456', 8, 'Pot']);
  near(dot.paths[0].start, [110, 100]); assert.strictEqual(dot.paint.fill, '#ff6347');
  assert.deepStrictEqual([path_.paint.fill, path_.paint.alpha], ['#0a141e', 0.5]);
  near(path_.paths[0].segs[2].p, [40, 180]);
}
// An even-odd hole runs the other way round its outside.
{
  const [s] = shapes(PX.artOf(svg('<path fill-rule="evenodd" d="M0 0H60V60H0ZM10 10H40V40H10Z"/>'), 'svg', box));
  const area = (p) => { const q = [p.start, ...p.segs.map((g) => g.p)]; return q.reduce((a, v, i) => a + v[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * v[1], 0); };
  assert.ok(area(s.paths[0]) * area(s.paths[1]) < 0);
}
// What has no plain shape stays a picture in its place, between the shapes; as shapes it's flat.
{
  const g = svg('<defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs><rect width="50" height="50" fill="#111111"/><circle cx="50" cy="50" r="20" fill="url(#g)"/><rect y="90" width="50" height="5" fill="#222222"/>');
  const r = PX.artOf(g, 'svg', box), l = shapes(r);
  assert.deepStrictEqual([r.shapes, r.pictures, l.map((x) => !!x.image)], [2, 1, [false, true, false]]);
  assert.match(r.notes[0], /1 piece stayed a picture \(gradient\)/);
  const inner = Buffer.from(l[1].image.split(',')[1], 'base64').toString();
  assert.ok(/linearGradient/.test(inner) && !/#111111/.test(inner), 'only its own piece');
  assert.strictEqual(shapes(PX.artOf(g, 'svg', box, { as: 'shapes' }))[1].paint.fill, '#800080');
  assert.deepStrictEqual([PX.artOf(g, 'svg', box, { as: 'picture' }).pictures], [1]);
  assert.strictEqual(PX.artOf(svg('<text x="5" y="20">hi</text><rect width="5" height="5"/>'), 'svg', box).pictures, 1);
}
assert.throws(() => PX.artOf(Buffer.from('<svg'), 'svg', box), /can.t be read/);
assert.throws(() => PX.artOf(Buffer.from('nope'), 'png', box), /can.t be read/);

// Pixels: small and in few colours stay sharp; as shapes, exactly their pixels.
const pixels = (w, h, at) => { const data = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(at(x, y), (y * w + x) * 4); return PNG.encode({ width: w, height: h, data }); };
const sprite = pixels(8, 8, (x, y) => (x < 2 ? [0, 0, 0, 0] : x === 4 && y === 4 ? [255, 255, 255, 255] : [200, 30, 40, 255]));
{
  const [s] = shapes(PX.artOf(sprite, 'png', [0, 0, 80, 80]));
  assert.ok(s.crisp && /^data:image\/png/.test(s.image));
  const l = shapes(PX.artOf(sprite, 'png', [0, 0, 80, 80], { as: 'shapes' }));
  assert.deepStrictEqual(l.map((x) => x.paint.fill), ['#c81e28', '#ffffff']);
  const xs = l[0].paths[0].segs.map((g) => g.p[0]).concat(l[0].paths[0].start[0]);
  assert.deepStrictEqual([Math.min(...xs), Math.max(...xs), l[0].paths.length], [20, 80, 2], 'its box, with a hole for the white pixel');
}
// A smooth drawing: few shapes, few points, in the right place.
{
  const disc = pixels(200, 200, (x, y) => { const d = Math.hypot(x - 100, y - 100); return d > 80 ? [0, 0, 0, 0] : d > 40 ? [220, 160, 48, 255] : [40, 60, 160, 255]; });
  assert.ok(!shapes(PX.artOf(disc, 'png', box))[0].crisp);
  const l = shapes(PX.artOf(disc, 'png', box, { as: 'shapes', colors: 4 }));
  assert.ok(l.length >= 2 && l.length < 8, `${l.length} shapes`);
  const on = l[0].paths[0].segs.map((g) => Math.hypot(g.p[0] - 100, g.p[1] - 100));
  assert.ok(on.every((r) => Math.abs(r - 80) < 2.5) && on.length < 24, `${on}`);
}

// In a project: a prop of pixels, a drawing put in it, moved, and turned into shapes.
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-pictures-')));
try {
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  const A = require('../js/lib/assets'), C = require('../js/lib/config'), OPS = require('../js/lib/ops');
  assert.deepStrictEqual((({ shapes: s, pictures: p }) => [s, p])(A.makeProp(cf, { name: 'gem', file: 'gem.png', data: sprite })), [0, 1]);
  assert.deepStrictEqual((({ shapes: s, pictures: p }) => [s, p])(A.makeProp(cf, { name: 'gem-flat', file: 'gem.png', data: sprite, as: 'shapes' })), [2, 0]);
  const ch = (n) => C.load(cf).characters.find((c) => c.name === n), art = (n) => C.readRig(ch(n)).views.front.children;
  assert.ok(art('gem')[0].crisp && !art('gem-flat')[0].image);
  assert.match(A.stillOf(C.load(cf), ch('gem')), /<image [^>]*image-rendering:pixelated/);

  const rk = (...a) => { const r = spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), ...a], { cwd: tmp, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr); return r.stdout; };
  fs.writeFileSync(path.join(tmp, 'leaf.svg'), svg('<g transform="rotate(5)"><rect width="50" height="50" fill="#22aa44"/></g>'));
  assert.deepStrictEqual(JSON.parse(rk('parts', 'gem', 'picture', 'body', 'leaf.svg', '--json')).paths, [1, 1]);
  rk('parts', 'gem', 'shapes', 'body', 'move', '0', '--dx', '30');
  rk('build', 'gem');
  const dir = path.dirname(ch('gem').rig), now = () => OPS.svgText(dir, 'body');
  const [pic] = PX.inside(now()), x = +now().match(/<image[^>]*matrix\(([^)]*)\)/)[1].split(' ')[4];
  assert.ok(pic.path === 0 && Math.abs(pic.corners[0][0] - x) < 0.02, 'the picture moved with its box');
  assert.strictEqual(D.shapesOf(now(), (p) => p, 1).filter((s) => s.image).length, 1, 'pixels and shapes in one part');
  // As a browser writes it: closing tags of their own.
  OPS.saveSvg(dir, 'body', now().replace(/(<(image|path)\b[^>]*?)\/>/g, '$1></$2>'));
  assert.strictEqual(D.shapesOf(now(), (p) => p, 1).filter((s) => s.image && s.crisp).length, 1, 'a picture survives the shape editor');
  assert.match(rk('parts', 'gem', 'to-shapes', 'body'), /turned it into 2 shapes/);
  const flat = D.shapesOf(now(), (p) => p, 1);
  assert.ok(flat.length === 3 && !flat.some((s) => s.image));
  near([Math.min(...flat[0].paths[0].segs.map((g) => g.p[0]), flat[0].paths[0].start[0])], [pic.corners[0][0] + (pic.corners[1][0] - pic.corners[0][0]) / 4], 0.1);
  assert.throws(() => PX.toShapes(now(), 0), /isn.t a picture/);
  console.log('pictures: ok');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
