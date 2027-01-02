// While an agent edits you can look anywhere, with real clicks; when you change
// something it waits, then carries on by itself. In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('agent look: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-look-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip', 'bob']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE;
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
    const works = () => L.record(tmp, 'morshed_parts', { character: 'pip', args: ['label', 'head', 'Noggin'] }, true);
    await page.evaluate(() => pickByName('pip', 'animate'));
    works();
    await page.waitForFunction(() => agentWorks(), null, { timeout: 8000 });
    // Look around the tab: click, scroll, play. The agent isn't paused.
    const at = async () => page.evaluate(() => { const r = $('tab-animate').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    assert.ok(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('#tab-animate'), await at()), 'something covers the workspace');
    await page.mouse.move(...(await at())); await page.mouse.wheel(0, 120); await page.keyboard.press('Space'); await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    assert.strictEqual(L.status(tmp).paused, false, 'looking paused the agent');
    // Go to another tab: it's paused, and stays so there.
    const paused = (v, what) => page.waitForFunction((x) => !!AGL.paused === x, v, { timeout: 5000 }).catch(() => assert.fail(what));
    await page.click('[data-tab="rig"]'); await paused(true, 'changing tab didn\'t pause the agent');
    assert.strictEqual(L.status(tmp).soft, true);
    // An agent's command waits for you, and is made once it may go on.
    const agentRun = (...a) => { const t0 = Date.now(); return new Promise((ok) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env: { ...process.env, MORSHED_INSIDE: '', CLAUDECODE: '1' } }, (e, o, x) => ok({ code: e ? e.code : 0, text: o + x, ms: Date.now() - t0 }))); };
    const waiting = agentRun('label', 'part', 'pip', 'head', 'Bonce');
    // Quiet: it says it's about to go on, counting down. Carrying on here takes that away again.
    const quiet = () => page.evaluate(() => { TOUCHED = MOVED = Date.now() - 11000; });
    await quiet(); await page.waitForSelector('#goOn:not([hidden])', { timeout: 3000 });
    assert.ok(/continues in \d+ s/.test(await page.textContent('#goText')) || (await page.waitForTimeout(600), /continues in/.test(await page.textContent('#goText'))));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await page.mouse.click(5, 5); await page.waitForSelector('#goOn', { state: 'hidden', timeout: 3000 });
    assert.strictEqual(L.status(tmp).paused, true);
    // Yes: now.
    await quiet(); await page.click('#goYes'); await paused(false, 'Yes didn\'t let it go on');
    const done = await waiting;
    assert.ok(done.code === 0 && done.ms > 1000, JSON.stringify(done));
    // No answer: it goes on by itself.
    works(); await page.waitForFunction(() => agentWorks());
    await page.click('[data-tab="animate"]'); await paused(true, 'the second tab change');
    await quiet(); await page.waitForSelector('#goOn:not([hidden])', { timeout: 3000 });
    await page.evaluate(() => { ASKED = Date.now() - 10500; }); await paused(false, 'no answer didn\'t let it go on');
    // Change something: the agent is paused before the save goes out, and an edit of its own that waited isn't made over yours.
    works(); await page.waitForFunction(() => agentWorks());
    await page.mouse.click(5, 5);
    const order = await page.evaluate(async () => { const r = await fetch(U('/studio/labels'), { method: 'POST', body: JSON.stringify({ kind: 'state', key: 'idle', label: 'Waiting', character: 'pip' }) }); return [r.ok, AGL.paused, HOLDING]; });
    assert.deepStrictEqual(order, [true, true, true]);
    const over = agentRun('label', 'state', 'pip', 'idle', 'Mine');
    await page.waitForTimeout(700);
    // Wait: it stays until Continue.
    await quiet(); await page.click('#goWait'); await quiet(); await page.waitForTimeout(1500);
    assert.deepStrictEqual([L.status(tmp).paused, L.status(tmp).soft, await page.evaluate(() => $('goOn').hidden)], [true, false, true]);
    const r1 = await over; assert.ok(r1.code !== 0 && /paused/.test(r1.text), r1.text);
    assert.strictEqual((await page.textContent('#agentPause')).trim(), '▶ Continue');
    await page.click('#agentPause'); await paused(false, 'Continue didn\'t let it go on');
    // Continue holds: what you did before it (a tab you went to, work you haven't saved) doesn't pause the next edits again.
    const edit = (tool, args, character) => { L.record(tmp, tool, { character, args }, true); };
    const stays = async (what, tool = 'morshed_parts', args = ['label', 'head', 'Noggin'], who = 'pip') => { for (let i = 0; i < 4; i++) { edit(tool, args, who); await page.waitForTimeout(700); assert.strictEqual(L.status(tmp).paused, false, what); } };
    works(); await page.waitForFunction(() => agentWorks());
    await page.click('[data-tab="behavior"]'); await paused(true, 'going to another tab'); await page.click('#agentPause'); await paused(false, 'Continue');
    await stays('an edit after Continue paused it again'); await stays('a picture for the moodboard paused it again', 'morshed_moodboard', ['add', 'x.png'], null);
    await page.evaluate(() => { window.WAS_UNSAVED = unsavedHere; unsavedHere = () => 'the parts have unsaved changes'; TOUCHED = Date.now(); }); await paused(true, 'unsaved changes');
    await page.click('#agentPause'); await paused(false, 'Continue, with unsaved changes'); await stays('the same unsaved changes paused it again');
    await page.evaluate(() => { TOUCHED = Date.now(); }); await paused(true, 'changing more does pause it'); await page.evaluate(() => { unsavedHere = WAS_UNSAVED; }); await page.click('#agentPause'); await paused(false, 'Continue');
    // Going to the tab it's working in is to watch it.
    await page.evaluate(() => show('rig')); edit('morshed_moodboard', ['add', 'y.png'], null); await page.waitForFunction(() => AgentPointer.place && AgentPointer.place.tab === 'moodboard');
    await page.evaluate(() => show('rig')); await page.click('[data-tab="moodboard"]'); await page.waitForTimeout(400); await stays('watching it paused it', 'morshed_moodboard', ['add', 'y.png'], null);
    // Cancel: the agent is told to stop, and its edits are refused.
    works(); await page.waitForFunction(() => agentWorks());
    await page.click('[data-tab="parts"]'); await paused(true, 'the third tab change');
    await quiet(); await page.click('#goCancel'); await page.waitForFunction(() => AGL.cancelled, null, { timeout: 5000 });
    const r2 = await agentRun('label', 'state', 'pip', 'idle', 'Mine');
    assert.ok(r2.code !== 0 && /cancelled/.test(r2.text) && r2.ms < 5000, JSON.stringify(r2));
    // Reading still works, and Continue takes the cancel back.
    assert.strictEqual((await agentRun('parts', 'pip', 'labels')).code, 0);
    await page.click('#agentPause'); await paused(false, 'Continue after a cancel');
    console.log('agent look: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
