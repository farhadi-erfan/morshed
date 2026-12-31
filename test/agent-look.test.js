// While an agent edits you can look anywhere, with real clicks; when you change
// something it waits, then carries on by itself. In a real page; needs `rigkit render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/rigkit.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('agent look: skipped (run `rigkit render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rigkit-look-')));
  const cf = path.join(tmp, 'rigkit.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'rigkit-build' };\n`);
  for (const name of ['pip', 'bob']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.RIGKIT_INSIDE;
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('build'); await go('project', 'set', '{"description":"Friends"}');
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    const L = require('../js/lib/agentlive');
    const works = () => L.record(tmp, 'rigkit_parts', { character: 'pip', args: ['label', 'head', 'Noggin'] }, true);
    await page.evaluate(() => pickByName('pip', 'animate'));
    works();
    await page.waitForFunction(() => agentWorks(), null, { timeout: 8000 });
    // Look: real clicks reach the tabs, the page and the frames, and the agent isn't paused.
    for (const t of ['rig', 'generate', 'behavior', 'animate']) {
      await page.click(`[data-tab="${t}"]`, { timeout: 3000 });
      await page.waitForFunction((x) => tab === x, t, { timeout: 5000 });
    }
    // More edits by the agent don't pull you away from where you went.
    works(); await page.waitForTimeout(1500);
    assert.strictEqual(await page.evaluate(() => tab), 'animate', 'the studio left the tab you went to');
    const reached = await page.evaluate(() => { const r = $('tab-animate').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('#tab-animate'); });
    assert.ok(reached, 'something covers the workspace');
    await page.selectOption('#char', { label: await page.evaluate(() => [...$('char').options].find((o) => /bob/i.test(o.textContent)).textContent) });
    await page.waitForFunction(() => cur.name === 'bob', null, { timeout: 5000 });
    await page.evaluate(() => pickByName('pip', 'animate'));
    assert.strictEqual(L.status(tmp).paused, false, 'looking paused the agent');
    // Change something: the agent is paused before the save goes out.
    works(); await page.waitForFunction(() => agentWorks());
    await page.mouse.click(5, 5);
    const order = await page.evaluate(async () => { const r = await fetch(U('/studio/labels'), { method: 'POST', body: JSON.stringify({ kind: 'state', key: 'idle', label: 'Waiting', character: 'pip' }) }); return [r.ok, AGL.paused, HOLDING]; });
    assert.deepStrictEqual(order, [true, true, true]);
    assert.ok(/paused/.test(L.gate(tmp, cf, 'rigkit_parts', { character: 'pip', args: ['label', 'head', 'x'] }).blocked), 'the agent can edit over you');
    // Done for a while: it carries on by itself. A pause you press yourself stays.
    await page.evaluate(() => { TOUCHED = Date.now() - 16000; });
    await page.waitForFunction(() => !AGL.paused, null, { timeout: 5000 });
    assert.strictEqual(L.status(tmp).paused, false);
    await page.evaluate(() => agentToggle()); await page.evaluate(() => { TOUCHED = 0; }); await page.waitForTimeout(1500);
    assert.strictEqual(L.status(tmp).paused, true, 'your own pause ended by itself');
    console.log('agent look: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
