// Two-sided hands: drawn on every arm in every view; the side that shows follows
// the forearm, unless a state picks one; and they come out clean.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const RK = path.join(__dirname, '..', 'bin', 'morshed.js');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-hands-')));
const rk = (...a) => execFileSync(process.execPath, [RK, ...a], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
rk('init', 'pip');
rk('draw', 'pip');
const cfgFile = path.join(tmp, 'morshed.config.js');
const C = require('../js/lib/config'), S = require('../js/lib/states');
const looks = (state) => { delete require.cache[cfgFile]; const cfg = C.load(cfgFile), ch = cfg.characters[0]; return S.resolve(C.readRig(ch), C.setupFor(cfg, ch), {}).states.find((s) => s.name === state); };
const files = () => { const o = {}; const w = (d) => fs.existsSync(d) && fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) w(f); else o[path.relative(tmp, f).split(path.sep).join('/')] = fs.readFileSync(f, 'utf8'); }); w(path.join(tmp, 'characters/pip/edits')); return o; };

rk('anim', 'pip', 'new-state', 'hello', '--view', 'front', '--frames', '60');
rk('anim', 'pip', 'key', 'hello', 'armL', '--at', '0', '--rot', '0');
rk('anim', 'pip', 'key', 'hello', 'armL', '--at', '30', '--rot', '160');
rk('anim', 'pip', 'new-state', 'stand', '--view', 'side', '--frames', '60');
const before = files();
const r = JSON.parse(rk('parts', 'pip', 'hands', '--json'));
const arms = ['foreL', 'foreR', 'sForeF', 'sForeN'], arts = arms.flatMap((f) => ['', 'fist_', 'point_', 'hold_'].flatMap((s) => [`${f}_${s}back`, `${f}_${s}palm`]));
assert.deepStrictEqual(r.added.sort(), [...arts, 'handL', 'handR', 'sHandF', 'sHandN'].sort());
const lab = require('../js/lib/labels').all(C.readRig(C.load(cfgFile).characters[0]));
assert.deepStrictEqual(['foreL_palm', 'foreR_back', 'sForeF_palm'].map((n) => lab[n].label), ['Left palm', 'Right back of hand', 'Far palm']);
const h = looks('hello');
assert.strictEqual(h.looks.handR, 'back', 'the hanging one');
assert.deepStrictEqual(h.looks.handL.map((k) => k.v).slice(0, 2), ['back', 'palm'], 'back, then palm as it goes up');
assert.ok(h.looks.handL[1].t > 0.2 && h.looks.handL[1].t < 0.5, JSON.stringify(h.looks.handL));
assert.strictEqual(h.pose.foreL_palm.opacity.length, h.looks.handL.length);
const side = looks('stand');
assert.deepStrictEqual([side.looks.handR, side.looks.handL], ['back', 'palm'], 'near, the right: its back; far: its palm');
// A wrist of its own, in every view, and turned in one view it turns in the other.
{
  const ch = C.load(cfgFile).characters[0], of = {}; for (const root of Object.values(C.readRig(ch).views)) { const w = (n, up) => { if (n.kind !== 'part') return; of[n.name] = up; n.children.forEach((c) => w(c, n.name)); }; w(root, null); }
  assert.deepStrictEqual([of.handR, of.sHandN, of.foreR_fist_back, of.sForeF_palm], ['foreR', 'sForeN', 'handR', 'sHandF']);
  const VK = require('../js/lib/viewkinds'); assert.deepStrictEqual([VK.F2S.handR, VK.F2S.handL], ['sHandN', 'sHandF']);
}
// The two sides mirror each other's thumb.
const xs = (n) => { const d = files()[`characters/pip/edits/parts/${n}.svg`]; const v = d.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number); return v[0] + v[2] / 2; };
const elbow = 354; // the starter's left wrist, where its hand hangs from
assert.ok(xs('foreL_back') > xs('foreL_palm'), 'back: thumb to the body; palm: away');
assert.ok(xs('foreR_back') < xs('foreR_palm'), 'mirrored on the other arm');
assert.ok(Math.abs(xs('foreL_back') - elbow) < 60);
// A state's own pick wins.
const pf = path.join(tmp, 'characters/pip/edits/poses.json'), poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
poses.hello.switches = { handL: 'back' }; fs.writeFileSync(pf, JSON.stringify(poses, null, 2) + '\n');
assert.strictEqual(looks('hello').looks.handL, 'back');
// A shape is picked and the side still follows the arm; a side by name stays; keys too.
const pick = (v) => { poses.hello.switches = { handL: v }; fs.writeFileSync(pf, JSON.stringify(poses, null, 2) + '\n'); return looks('hello'); };
assert.deepStrictEqual(pick('fist').looks.handL.map((k) => k.v).slice(0, 2), ['fist-back', 'fist-palm']);
assert.strictEqual(pick('fist-palm').looks.handL, 'fist-palm');
{ const k = pick([{ t: 0, v: 'open' }, { t: 0.5, v: 'point' }]), v = k.looks.handL.map((x) => x.v); assert.deepStrictEqual(v.filter((x, i) => x !== v[i - 1]), ['back', 'palm', 'point-palm', 'point-back'], JSON.stringify(k.looks.handL)); assert.strictEqual(k.pose.foreL_point_palm.opacity.length, v.length); }
assert.deepStrictEqual(pick('claw').looks.handL.map((k) => k.v).slice(0, 2), ['back', 'palm'], 'one that is gone: the open hand'); pick('back');
// The same from the command line: held, from a moment on, and back.
const picks = () => (JSON.parse(fs.readFileSync(pf, 'utf8')).hello.switches || {}).handR;
rk('anim', 'pip', 'pick', 'hello', 'handR', 'fist'); assert.strictEqual(picks(), 'fist');
rk('anim', 'pip', 'pick', 'hello', 'handR', 'point', '--at', '0.5'); assert.deepStrictEqual(picks(), [{ t: 0, v: 'fist' }, { t: 0.5, v: 'point' }]);
rk('anim', 'pip', 'pick', 'hello', 'handR', '--clear'); assert.strictEqual(picks(), undefined);
assert.match(spawnSync(process.execPath, [RK, 'anim', 'pip', 'pick', 'hello', 'handR', 'claw'], { cwd: tmp, encoding: 'utf8' }).stderr, /open, fist, point, hold/);
// Creases show on a dark hand too.
{ const H = require('../js/lib/hands'); assert.strictEqual(H.creaseOf('#F6F1E6', '#28323C'), '#28323C'); assert.strictEqual(H.creaseOf('#2B211B', '#1A0D08'), '#736254'); }
// Drawn again without fingers, and back: what the animations pick and turn stays; what these hands can't do is said.
{
  rk('anim', 'pip', 'pick', 'hello', 'handR', 'fist'); rk('anim', 'pip', 'pick', 'hello', 'handL', 'point'); rk('anim', 'pip', 'key', 'hello', 'handR', '--at', '0', '--rot', '15');
  const poses0 = fs.readFileSync(pf, 'utf8'), art = () => fs.readFileSync(path.join(tmp, 'characters/pip/edits/parts/foreR_fist_back.svg'), 'utf8'), fingers = art();
  const m = JSON.parse(rk('parts', 'pip', 'hands', '--style', 'fingerless', '--size', '1.2', '--json'));
  assert.deepStrictEqual(m.missing, { hello: ['point'] });
  assert.deepStrictEqual(Object.keys(m.groups.handR.sides), ['open', 'fist', 'hold']);
  assert.ok(!Object.keys(files()).some((f) => /_point_/.test(f)) && art() !== fingers);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(pf, 'utf8')), JSON.parse(poses0));
  const l = looks('hello'); assert.ok(/^fist-/.test([].concat(l.looks.handR)[0].v || l.looks.handR)); assert.ok(/^(back|palm)$/.test([].concat(l.looks.handL)[0].v || l.looks.handL), 'pointing falls back to open');
  assert.match(rk('build', 'pip'), /pip\.morshed\.js/);
  assert.deepStrictEqual(Object.keys(JSON.parse(rk('parts', 'pip', 'hands', '--style', 'round', '--json')).groups.handL.sides), ['open', 'fist', 'hold']); assert.strictEqual(JSON.parse(rk('parts', 'pip', 'expressions', 'list', '--json')) && require('../js/lib/hands').madeOf(C.load(cfgFile).characters[0]).size, 1.2, 'the size stays');
  rk('parts', 'pip', 'hands', '--style', 'fingers', '--size', '1'); assert.strictEqual(art(), fingers);
  assert.match(spawnSync(process.execPath, [RK, 'parts', 'pip', 'hands', '--style', 'claws'], { cwd: tmp, encoding: 'utf8' }).stderr, /fingers, fingerless, round/);
  rk('anim', 'pip', 'pick', 'hello', 'handR', '--clear'); rk('anim', 'pip', 'pick', 'hello', 'handL', 'back'); rk('anim', 'pip', 'unkey', 'hello', 'handR', '--at', '0');
}
// In the layers they sit by their own forearm: the far hand stays behind the body.
{
  const at = require('../js/lib/ops').layoutOf(path.join(tmp, 'characters/pip')).layout.map((e) => e[0].split('|').pop());
  for (const f of ['sForeF', 'sForeN', 'foreL', 'foreR']) for (const h of ['back', 'palm']) { const d = at.indexOf(`${f}_${h}`) - at.indexOf(f); assert.ok(d > 0 && d < 10, `${f}_${h} is ${d} after ${f}`); }
  assert.ok(at.indexOf('sForeF_palm') < at.indexOf('sTorso'));
}
// A hand takes the arm's own colour, not a line of its grain or a worn edge.
{
  const areas = JSON.parse(rk('parts', 'pip', 'colours', '--json')).areas;
  for (const f of ['foreL', 'foreR', 'sForeN']) {
    const has = /fill="(#[0-9a-f]{6})"/i.exec(fs.readFileSync(path.join(tmp, `characters/pip/edits/parts/${f}_back.svg`), 'utf8'))[1].toLowerCase();
    assert.strictEqual(has, areas.find((a) => a.parts.includes(f)).main, f);
  }
}
// It builds; twice is refused; out again leaves the edits as they were.
assert.match(rk('build', 'pip'), /pip\.morshed\.js/);
assert.match(spawnSync(process.execPath, [RK, 'parts', 'pip', 'hands'], { cwd: tmp, encoding: 'utf8' }).stderr, /already/);
assert.strictEqual(JSON.parse(rk('parts', 'pip', 'hands', 'remove', '--json')).removed.length, 36);
assert.deepStrictEqual(JSON.parse(files()['characters/pip/edits/poses.json']), JSON.parse(before['characters/pip/edits/poses.json']));
assert.deepStrictEqual(JSON.parse(files()['characters/pip/edits/labels.json'] || '{}'), JSON.parse(before['characters/pip/edits/labels.json'] || '{}'));
assert.ok(!Object.keys(files()).some((f) => /_palm|_back/.test(f)));
assert.strictEqual(looks('hello').looks.handL, undefined);
rk('build', 'pip');
// An arm of one piece ending in a short wrist: the wrist is the hand, so nothing is added to it but the shapes, as big as the arm asks for.
{
  const H = require('../js/lib/hands'), ch = C.load(cfgFile).characters[0], rig = C.readRig(ch), arm = H.armsOf(rig, (v) => v).find((a) => a.fore === 'foreL');
  const pj = path.join(tmp, 'characters/pip/edits/parts.json'), had = fs.existsSync(pj) ? fs.readFileSync(pj, 'utf8') : null, pivots = path.join(tmp, 'characters/pip/edits/pivots.json');
  assert.ok(arm && arm.g.E);
  const far = (x, y, k) => x.map((v, i) => v + (y[i] - v) * k);
  const hp = far(arm.g.E, arm.g.H, 0.8); // the forearm turns near its end now
  fs.writeFileSync(pivots, JSON.stringify({ foreL: hp }));
  const r2 = JSON.parse(rk('parts', 'pip', 'hands', '--json'));
  assert.ok(!r2.added.includes('handL') && r2.added.includes('handR'), r2.added.join());
  assert.strictEqual(r2.groups.handL.turn.find((t) => t.part === 'foreL').hand, 'foreL');
  assert.strictEqual(require('../js/lib/edits').read(ch, 'labels').foreL, 'Left hand');
  rk('parts', 'pip', 'hands', 'remove');
  assert.strictEqual(require('../js/lib/edits').read(ch, 'labels').foreL, undefined);
  fs.rmSync(pivots, { force: true }); if (had) fs.writeFileSync(pj, had);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('hands ok');
