// A gradient for a fill: its rules, the command, the build (SVG and Rive), the far side and colour
// variants, and picking one in Animate and in Parts. The page part needs `morshed render --setup`.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const G = require('../editor/gradient'), P = require('../js/lib/paint'), S = require('../js/lib/svg'), R = require('../js/lib/render');
// The rules: colours in order, 2 to 6, a direction within a turn.
assert.deepStrictEqual(G.clean({ type: 'linear', angle: -90, stops: [{ at: 1, color: '#ABC' }, { at: 0, color: '123456' }] }), { type: 'linear', angle: 270, stops: [{ at: 0, color: '#123456' }, { at: 1, color: '#aabbcc' }] });
for (const bad of [{ type: 'cone', stops: [] }, { type: 'linear', stops: [{ color: '#fff' }] }, { type: 'radial', x: 3, stops: [{ color: '#fff' }, { color: '#000' }] }, { type: 'linear', stops: [{ color: 'red' }, { color: '#000' }] }]) assert.throws(() => G.clean(bad));
// Down the box; across it; a curve's box is where it goes, not its handles.
assert.deepStrictEqual(Object.values(G.place({ type: 'linear', angle: 180, stops: [] }, [10, 20, 100, 50])).map(Math.round), [60, 20, 60, 70]);
assert.deepStrictEqual(Object.values(G.place({ type: 'linear', angle: 90, stops: [] }, [10, 20, 100, 50])).map(Math.round), [10, 45, 110, 45]);
assert.deepStrictEqual(S.boxOf({ kind: 'svg', paths: [{ start: [0, 0], segs: [{ c1: [0, 40], c2: [100, 40], p: [100, 0] }] }] }), [0, 0, 100, 30]);
// In the rig: the first colour stands for it where only flat colours show; the far side darkens every colour.
const g = { type: 'linear', angle: 180, stops: [{ at: 0, color: '#ffffff' }, { at: 1, color: '#808080' }] };
const sq = () => ({ kind: 'svg', paths: [{ closed: true, start: [0, 0], segs: [{ p: [10, 0] }, { p: [10, 10] }] }], paint: { fill: '#112233', stroke: null, width: 0 } });
const rig = { name: 'x', views: { side: { kind: 'part', name: 'body', children: [{ kind: 'part', name: 'armF', children: [sq()] }, { kind: 'part', name: 'armN', children: [sq()] }] } } };
const edit = P.validate({ paths: { armF: { 0: { fill: '#000000', gradient: g } }, armN: { 0: { gradient: g } } }, far: { parts: ['armF'] } });
assert.strictEqual(edit.paths.armF[0].fill, undefined, 'a gradient or a flat fill, not both');
const [far, near] = P.apply(rig, edit).views.side.children.map((c) => c.children[0].paint);
assert.deepStrictEqual(near.gradient, g); assert.strictEqual(near.fill, '#ffffff'); assert.deepStrictEqual(far.gradient.stops.map((x) => x.color), ['#ffffff', '#808080'].map((c) => P.farther(c)));
assert(/stop-color="#808080" i\]\{stop-color:var\(--rk-c-coat-0/.test(P.slotCss('rk-x', { coat: { colors: ['#808080'], options: {} } })));

(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-grad-'))), cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  const rk = (...a) => cp.execFileSync(process.execPath, [BIN, ...a], { cwd: tmp, encoding: 'utf8' });
  let ed = null, browser = null;
  try {
    rk('build'); rk('project', 'set', '{"description":"A friend"}');
    // The command, and what it builds.
    assert(/round gradient #ffcf5a to #c9813f/.test(rk('parts', 'pip', 'paint', 'torso', '0', '--gradient', '#ffcf5a 0,#c9813f 80', '--round', '--at', '40,30')));
    assert.throws(() => rk('parts', 'pip', 'paint', 'torso', '0', '--gradient', '#ffcf5a'));
    const art = () => fs.readFileSync(path.join(tmp, 'morshed-build/pip.morshed.js'), 'utf8');
    rk('build'); assert(/<radialGradient/.test(art()) && /offset=\\?"0.8\\?"/.test(art()));
    const C = require('../js/lib/config'), cfg = C.load(cf), ch = cfg.characters[0];
    const rml = require('../js/lib/rive').scene(C.readRig(ch), C.setupFor(cfg, ch), ch).rml; assert(/<RadialGradient [^>]*><GradientStop colorValue="FFFFCF5A" position="0"\/>/.test(rml));
    rk('parts', 'pip', 'paint', 'torso', '0', '--fill', '#123456'); rk('build'); assert(!/Gradient/.test(art()), 'a flat fill again');
    rk('parts', 'pip', 'paint', 'torso', '0', '--clear'); rk('build');
    const pw = R.find('playwright-core', KIT);
    if (!pw || process.platform === 'win32') { console.log('gradient: ok (the page part skipped)'); return; }
    ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
    const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
    browser = (await R.launch(require(pw).chromium)).browser;
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.setDefaultTimeout(12000);
    const shot = (n) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `grad-${n}.png`) });
    await page.goto(url); await page.waitForFunction(() => typeof cur !== 'undefined' && cur);
    // Animate: the torso's fill, a line from red to blue, in every animation.
    await page.evaluate(() => show('animate')); await page.waitForFunction(() => D && A && A.state && D.paths && D.paths.torso);
    await page.evaluate(() => { A.layer = 'torso'; animate(); openAppearance('torso'); }); await page.selectOption('#appScope', 'all');
    await page.click('.csw[data-file=torso][data-i="1"][data-pk=fill]'); await page.click('.gkinds [data-gk=linear]');
    const colour = (i, c) => page.$eval(`.gstop[data-gs="${i}"] input[type=color]`, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, c);
    await colour(0, '#ff0000'); await colour(1, '#0000ff'); await new Promise((ok) => setTimeout(ok, 300)); await shot('pick'); await page.click('[data-gapply]');
    await page.waitForFunction(() => document.querySelector('#aStage linearGradient')); await shot('animate');
    await page.click('[data-gadd]'); assert.strictEqual(await page.$$eval('.gstop', (l) => l.length), 3); await page.click('.gstop.on [data-gx]'); assert.strictEqual(await page.$$eval('.gstop', (l) => l.length), 2);
    await page.keyboard.press('Escape'); assert.strictEqual(await page.$('.cpop'), null); await page.click('dialog button:has-text("Close")');
    // Parts shows it, red at the top and blue at the bottom; its own Colours… changes it.
    await page.evaluate(() => show('parts'));
    const parts = () => page.frame({ url: /\/parts|\/edit/ });
    await page.waitForFunction(() => { try { return document.getElementById('partsFrame').contentWindow.eval('!!(LY.tree && imgs.torso && tinted.torso && tinted.torso.includes("gradient"))'); } catch (e) { return false; } }); await shot('parts');
    // (How much redder than blue its top and its bottom are, over everything drawn there.)
    const ends = () => parts().evaluate(() => { const a = alpha.torso, mean = (from, to) => { let d = 0, n = 0; for (let y = Math.round(a.height * from); y < a.height * to; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4; if (a.data[i + 3] > 200) { d += a.data[i] - a.data[i + 2]; n++; } } return d / n; }; return [mean(0, 0.3), mean(0.7, 1)]; });
    { const [a, b] = await ends(); assert(a > 30 && b < -30, JSON.stringify([a, b])); }
    await parts().evaluate(() => { sel = layout.findIndex((e) => file(e) === 'torso'); showSel(); }); await parts().click('[data-do=paint]');
    await page.click('.csw[data-file=torso][data-i="1"][data-pk=fill]'); assert.strictEqual(await page.$eval('.gkinds [aria-pressed=true]', (b) => b.dataset.gk), 'linear', 'it opens on what it has'); assert(await page.$eval('.ascope', (e) => !e.offsetParent), 'from Parts it is for every animation');
    await page.click('[data-gswap]'); await page.click('[data-gapply]');
    for (let i = 0; ; i++) { const [a, b] = await ends(); if (b > 30 && a < -30) break; assert(i < 60, 'Parts follows'); await new Promise((ok) => setTimeout(ok, 150)); }
    await shot('parts2');
    // Two copies on one page keep their own gradient.
    assert.deepStrictEqual(await page.evaluate(() => { const ids = []; for (let i = 0; i < 2; i++) { const d = document.createElement('div'); document.body.append(d); const p = morshed.puppet(d, D.art); const q = d.querySelector('linearGradient').id; ids.push(q, !!d.querySelector(`[fill^="url(#${q})"]`)); d.remove(); } return [ids[0] !== ids[2], ids[1], ids[3]]; }), [true, true, true]);
    assert.deepStrictEqual(errs, []);
    console.log('gradient: ok');
  } finally { if (browser) await browser.close(); if (ed) { ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); } fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
})().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
