// The Animate tab in a real page: a dragged hand turns its arm's joints and stays
// under the pointer, the body still moves, an update that lands during a drag waits,
// and right-click gives a part's and an animation's menu.
// Needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('posing: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-posing-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  cp.execFileSync(process.execPath, [BIN, 'build'], { cwd: tmp });
  cp.execFileSync(process.execPath, [BIN, 'project', 'set', '{"description":"Friends"}'], { cwd: tmp }); // set up, so the page doesn't ask
  const p = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { o += d; const m = /http:\/\/[^\s]+/.exec(o); if (m) ok(m[0]); }); p.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => show('animate'));
    await page.waitForFunction(() => A.p && D && partEl('foreL'));
    await page.evaluate(() => { pause(); seek(0); });
    // A point of the part that's on top there, and where it is in the part's own units.
    const grip = (part) => page.evaluate((name) => {
      const el = partEl(name);
      for (const sh of el.querySelectorAll('path, ellipse, circle')) {
        if (partAt(sh) !== name) continue;
        const r = sh.getBoundingClientRect();
        for (let v = 0.9; v > 0.1; v -= 0.1) for (let u = 0.2; u < 0.9; u += 0.1) {
          const x = r.left + r.width * u, y = r.top + r.height * v;
          if (partUnder({ clientX: x, clientY: y }) === name) { const q = mat(el.getScreenCTM().inverse(), x, y); return { x, y, l: [q.x, q.y] }; }
        }
      }
      return null;
    }, part);
    const where = (part, l) => page.evaluate(([n, q]) => { const s = mat(partEl(n).getScreenCTM(), ...q); return [s.x, s.y]; }, [part, l]);
    const edits = () => page.evaluate(() => (D.edits.poses[A.state] || {}).parts || {});
    const idle = () => page.waitForFunction(() => !document.querySelector('#busy:not([hidden])') && A.p);
    const near = (a, b, px, say) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < px, `${say}: ${a.map(Math.round)} for ${b.map(Math.round)}`);

    // The forearm: it and the upper arm turn, neither is slid off its joint.
    const g = await grip('foreL'); assert.ok(g, 'the forearm can be grabbed');
    const arm = await page.evaluate(() => jointsFor('foreL')); assert.deepStrictEqual(arm, ['foreL', 'armL']);
    const to = await page.evaluate(([x, y]) => { const s = pivotAt('armL'); return [s[0] + (x - s[0]) * 0.8 - 12, s[1] + (y - s[1]) * 0.8]; }, [g.x, g.y]);
    await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(...to, { steps: 5 });
    near(await where('foreL', g.l), to, 1.5, 'the hand is under the pointer');
    // An update from outside, mid-drag: it waits for the hand to let go.
    await page.evaluate(() => { window.WAITED = false; handsOff().then(() => { window.WAITED = true; }); });
    await page.waitForTimeout(200); assert.strictEqual(await page.evaluate(() => window.WAITED), false, 'updates wait during a drag');
    await page.mouse.up();
    await page.waitForFunction(() => window.WAITED);
    await page.waitForFunction(() => ((D.edits.poses[A.state] || {}).parts || {}).armL);
    const e = await edits();
    assert.ok(e.armL.rot !== undefined && e.foreL.rot !== undefined, 'both joints turned');
    assert.ok(e.foreL.x === undefined && e.foreL.y === undefined, 'nothing slid off its joint');
    await page.evaluate(() => undo()); await page.waitForFunction(() => !((D.edits.poses[A.state] || {}).parts || {}).armL);
    assert.ok(!(await edits()).foreL, 'one Undo takes both back');

    // The body moves as a whole.
    assert.deepStrictEqual(await page.evaluate(() => jointsFor('torso')), []);

    // Right-click: a part, then an animation.
    await idle();
    const g2 = await grip('torso'); await page.mouse.click(g2.x, g2.y, { button: 'right' });
    const items = () => page.evaluate(() => [...document.querySelectorAll('[role=menuitem]')].map((b) => b.textContent));
    const has = (l, w) => assert.ok(l.some((x) => x.includes(w)), `${w} in ${l}`);
    let m = await items(); for (const w of ['Edit shape', 'Rename', 'Copy pose', 'Its joint in Rig']) has(m, w);
    await page.keyboard.press('Escape');
    await page.click('#states [data-state]', { button: 'right' });
    m = await items(); for (const w of ['Rename', 'Duplicate', 'Share']) has(m, w);
    await page.keyboard.press('Escape');

    // The panel says what things do, not their names in code.
    const words = await page.evaluate(() => $('aStates').innerText);
    assert.ok(!/\b(lookX|lookY|dir|works on the)\b/.test(words), words);
    assert.ok(await page.evaluate(() => !$('aLib').contains($('libCap'))), 'recording isn\u2019t inside the library');
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); p.kill(); }
  console.log('posing: ok');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
