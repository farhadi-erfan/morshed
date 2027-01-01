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
const files = () => { const o = {}; const w = (d) => fs.existsSync(d) && fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) w(f); else o[path.relative(tmp, f)] = fs.readFileSync(f, 'utf8'); }); w(path.join(tmp, 'characters/pip/edits')); return o; };

rk('anim', 'pip', 'new-state', 'hello', '--view', 'front', '--frames', '60');
rk('anim', 'pip', 'key', 'hello', 'armL', '--at', '0', '--rot', '0');
rk('anim', 'pip', 'key', 'hello', 'armL', '--at', '30', '--rot', '160');
rk('anim', 'pip', 'new-state', 'stand', '--view', 'side', '--frames', '60');
const before = files();
const r = JSON.parse(rk('parts', 'pip', 'hands', '--json'));
assert.deepStrictEqual(r.added.sort(), ['foreL_back', 'foreL_palm', 'foreR_back', 'foreR_palm', 'sForeF_back', 'sForeF_palm', 'sForeN_back', 'sForeN_palm']);
const lab = require('../js/lib/labels').all(C.readRig(C.load(cfgFile).characters[0]));
assert.deepStrictEqual(['foreL_palm', 'foreR_back', 'sForeF_palm'].map((n) => lab[n].label), ['Left palm', 'Right back of hand', 'Far palm']);
const h = looks('hello');
assert.strictEqual(h.looks.handR, 'back', 'the hanging one');
assert.deepStrictEqual(h.looks.handL.map((k) => k.v).slice(0, 2), ['back', 'palm'], 'back, then palm as it goes up');
assert.ok(h.looks.handL[1].t > 0.2 && h.looks.handL[1].t < 0.5, JSON.stringify(h.looks.handL));
assert.strictEqual(h.pose.foreL_palm.opacity.length, h.looks.handL.length);
const side = looks('stand');
assert.deepStrictEqual([side.looks.handL, side.looks.handR], ['back', 'palm'], 'near: its back; far: its palm');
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
// In the layers they sit by their own forearm: the far hand stays behind the body.
{
  const at = require('../js/lib/ops').layoutOf(path.join(tmp, 'characters/pip')).layout.map((e) => e[0].split('|').pop());
  for (const f of ['sForeF', 'sForeN', 'foreL', 'foreR']) for (const h of ['back', 'palm']) { const d = at.indexOf(`${f}_${h}`) - at.indexOf(f); assert.ok(d > 0 && d < 3, `${f}_${h} is ${d} after ${f}`); }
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
assert.strictEqual(JSON.parse(rk('parts', 'pip', 'hands', 'remove', '--json')).removed.length, 8);
assert.deepStrictEqual(JSON.parse(files()['characters/pip/edits/poses.json']), JSON.parse(before['characters/pip/edits/poses.json']));
assert.deepStrictEqual(JSON.parse(files()['characters/pip/edits/labels.json'] || '{}'), JSON.parse(before['characters/pip/edits/labels.json'] || '{}'));
assert.ok(!Object.keys(files()).some((f) => /_palm|_back/.test(f)));
assert.strictEqual(looks('hello').looks.handL, undefined);
rk('build', 'pip');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('hands ok');
