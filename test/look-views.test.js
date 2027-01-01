// Animate's views in a real page: looking at one changes nothing, the list says which
// views an animation moves in, a view with no movement offers a start, and playing on
// a still view asks first. Needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-views-')));
const run = (...a) => cp.execFileSync(process.execPath, ['--no-warnings', BIN, ...a], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const cf = path.join(tmp, 'morshed.config.js');
fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
require('../js/lib/newchar').create(cf, { name: 'pip' });
run('anim', 'pip', 'new-state', 'hello', '--frames', '60', '--loop', '--view', 'front');
for (const [f, v] of [[0, 0], [30, -90]]) run('anim', 'pip', 'key', 'hello', 'armR', '--at', String(f), '--rot', String(v));

// The commands.
assert.deepStrictEqual(JSON.parse(run('anim', 'pip', 'view', 'hello', '--json')), { state: 'hello', plays: 'front', moves: ['front'] });
assert.ok(/no movement in side/.test(run('anim', 'pip', 'view', 'hello', 'side')), 'a still view is said');
run('anim', 'pip', 'view', 'hello', 'front');
const k = JSON.parse(run('anim', 'pip', 'start-view', 'hello', 'side', '--keys', '--json'));
assert.deepStrictEqual(Object.keys(k.keys), ['sArmN']);
assert.deepStrictEqual(JSON.parse(run('anim', 'pip', 'view', 'hello', '--json')).moves, ['front'], '--keys saves nothing');
// Parts a project added are matched by name, both ways.
const V = require('../js/lib/cli/anim-views'), N = { front: { side: false, prefix: '' }, side: { side: true, prefix: '' } };
const P = { footL: 1, sFootF: 1, 'string-hand-r': 1, 's-string-hand-n': 1, 'string-hat-l': 1, 's-string-hat-l': 1 };
for (const [a, b] of [['footL', 'sFootF'], ['string-hand-r', 's-string-hand-n'], ['string-hat-l', 's-string-hat-l']]) {
  assert.strictEqual(V.counterpart(a, 'front', 'side', N, P), b); assert.strictEqual(V.counterpart(b, 'side', 'front', N, P), a);
}
if (!pw) { console.log('look-views: ok (page skipped: run `morshed render --setup`)'); process.exit(0); }
(async () => {
  run('build'); run('project', 'set', '{"description":"Friends"}');
  const p = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { o += d; const m = /http:\/\/[^\s]+/.exec(o); if (m) ok(m[0]); }); p.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.setDefaultTimeout(9000);
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => show('animate'));
    await page.waitForFunction(() => A.p && D);
    await page.click('#states [data-state=hello]');
    const shown = () => page.evaluate(() => D.views.filter((v) => +getComputedStyle(A.p.svg.querySelector('.p-' + v)).opacity === 1));
    const saved = () => page.evaluate(() => JSON.stringify(D.edits.poses));
    const tag = () => page.textContent('#states [data-state=hello] .vw');
    assert.deepStrictEqual(await shown(), ['front']); assert.strictEqual((await tag()).trim(), 'Front');
    assert.strictEqual(await page.locator('#states [data-state]:visible').count(), await page.evaluate(() => D.art.meta.states.length), 'every animation is listed');
    // Looking at Side shows it, and changes nothing.
    const before = await saved();
    assert.ok(await page.locator('#aView [data-view=side].still').count(), 'the still view is faded');
    await page.click('#aView [data-view=side]');
    assert.deepStrictEqual(await shown(), ['side']);
    assert.strictEqual(await saved(), before); assert.strictEqual(await page.evaluate(() => viewOfState('hello')), 'front');
    assert.ok(await page.evaluate(() => viewsShown().join() === 'side'), 'the timeline lists that view');
    assert.ok(/no side movement yet/.test(await page.textContent('#aNoMove')));
    // Start it from the front: saved, labelled, still playing on Front; Undo takes it back.
    await page.click('#aNoMove button');
    await page.waitForFunction(() => movesIn('hello').length === 2);
    assert.strictEqual((await tag()).trim(), 'Front, Side'); assert.deepStrictEqual(await shown(), ['side']);
    assert.ok(await page.isHidden('#aNoMove')); assert.strictEqual(await page.evaluate(() => viewOfState('hello')), 'front');
    // Rig opens on the view you were looking at, with the same buttons.
    const rig = () => page.evaluate(() => [J.view, ...D.views.filter((v) => +getComputedStyle(J.p.svg.querySelector('.p-' + v)).opacity === 1)]);
    await page.evaluate(() => show('rig')); await page.waitForSelector('#jView [data-view=side][aria-pressed=true]');
    assert.deepStrictEqual(await rig(), ['side', 'side']);
    await page.click('#jView [data-view=front]'); assert.deepStrictEqual(await rig(), ['front', 'front']);
    assert.ok(await page.evaluate(() => partsInView().every((n) => D.viewOf[n.name] === 'front')), 'the joints follow');
    await page.click('#jMore'); await page.click('text=Copy a view…'); await page.waitForSelector('text=until then it shows'); await page.keyboard.press('Escape');
    // Parts has them too, and opens on the last view looked at, in either tab.
    await page.click('#jView [data-view=side]'); await page.evaluate(() => show('parts'));
    const fr = page.frameLocator('#partsFrame');
    await fr.locator('#views [data-view=side][aria-pressed=true]').waitFor();
    const inParts = () => page.evaluate(() => $('partsFrame').contentWindow.eval('curView()'));
    assert.strictEqual(await inParts(), 'side');
    await fr.locator('#views [data-view=front]').click(); assert.strictEqual(await inParts(), 'front');
    await page.waitForFunction(() => seenView() === 'front');
    await page.evaluate(() => show('rig')); await page.waitForSelector('#jView [data-view=front][aria-pressed=true]');
    await page.click('#jView [data-view=side]'); await page.evaluate(() => show('parts')); await fr.locator('#views [data-view=side][aria-pressed=true]').waitFor();
    await page.evaluate(() => show('animate')); await page.waitForFunction(() => A.p && lookView() === 'side');
    await page.evaluate(() => undo()); await page.waitForFunction(() => movesIn('hello').length === 1);
    // Playing on a still view asks first.
    await page.click('#aMore'); await page.click('text=Plays on Side'); await page.waitForSelector('text=stand still');
    await page.click('button:visible:has-text("Cancel")'); assert.strictEqual(await page.evaluate(() => viewOfState('hello')), 'front');
    await page.click('#aMore'); await page.click('text=Plays on Side'); await page.click('button:has-text("Play it there")');
    await page.waitForFunction(() => viewOfState('hello') === 'side');
    assert.ok(await page.locator('#states [data-state=hello] .vw.off').count(), 'the list marks it');
    await page.click('#aNoMove button:has-text("Play it on Front")'); await page.waitForFunction(() => viewOfState('hello') === 'front');
    assert.deepStrictEqual(await shown(), ['front']); assert.deepStrictEqual(errs, []);
    console.log('look-views: ok');
  } finally { await browser.close(); p.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
