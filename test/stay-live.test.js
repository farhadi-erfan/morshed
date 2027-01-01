// A studio page stays live through a restart of its server (an update, a crash):
// it connects again, starts again on the new one, and shows what it missed.
// In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('stay live: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-live-page-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip', 'bob']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k]; // a person's commands
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('build'); await go('project', 'set', '{"description":"Friends"}');
  const start = (port) => { const p = cp.spawn(process.execPath, [BIN, 'editor', '--port', String(port)], { cwd: tmp }); return new Promise((ok, no) => { let o = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok({ p, url: m[0] }); }); p.on('exit', () => no(new Error(o))); }); };
  let ed = await start(0);
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(ed.url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => pickByName('pip', 'generate'));
    const port = +new URL(ed.url).port, D = 'characters/pip';
    const restart = async (whileDown) => {
      const gone = new Promise((ok) => ed.p.on('exit', ok)); ed.p.kill(); await gone;
      // Like the app while a project starts: it answers, but not with a stream, which makes a browser give up.
      const wait = require('http').createServer((q, r) => { r.writeHead(502); r.end('starting'); });
      await new Promise((ok) => wait.listen(port, '127.0.0.1', ok)); await new Promise((ok) => setTimeout(ok, 4500));
      await whileDown();
      wait.closeAllConnections(); await new Promise((ok) => wait.close(ok));
      ed = await start(port);
    };
    const pic = () => go('source', 'generate', D, '--provider', 'placeholder', '--count', '1', '--prompt', 'a hat');
    const has = (n) => page.waitForFunction((k) => { try { return cur.name === 'pip' && tab === 'generate' && $('genFrame').contentWindow.eval('S').generations.length === k; } catch (e) { return false; } }, n, { timeout: 15000 });
    await page.evaluate(() => { window.OLD = true; });
    await restart(pic);
    await page.waitForFunction(() => !window.OLD, null, { timeout: 15000 }).catch(() => assert.fail('the page stayed on the old studio after a restart'));
    await has(1);
    // And it's live: the next picture shows too.
    await pic(); await has(2);
    // Unsaved work: the page waits with starting again, and stays live.
    await page.evaluate(() => { window.OLD = true; window.unsavedHere = () => 'unsaved'; });
    await restart(async () => {});
    await page.waitForFunction(() => /reloads once/.test(document.getElementById('toasts').innerText), null, { timeout: 15000 });
    await pic(); await page.waitForTimeout(1500);
    assert.strictEqual(await page.evaluate(() => window.OLD), true, 'reloaded over unsaved work');
    await has(3);
    await page.evaluate(() => { window.unsavedHere = () => ''; });
    await page.waitForFunction(() => !window.OLD, null, { timeout: 8000 });
    // A window left open doesn't keep the page on the old studio; something typed in it does.
    const up = () => page.waitForFunction(() => !window.OLD && typeof startAgain === 'function' && typeof cur !== 'undefined' && cur && document.readyState === 'complete', null, { timeout: 15000 });
    const open = () => page.evaluate(() => { window.OLD = true; UI.win({ title: 'Look', body: Object.assign(document.createElement('input'), { id: 'typed' }), buttons: [{ label: 'Close', value: true }] }); });
    await up(); await open(); await page.evaluate(() => { setTimeout(startAgain); }); await up();
    await open(); await page.fill('#typed', 'half a word'); await page.evaluate(() => startAgain()); await page.waitForTimeout(2500);
    assert.strictEqual(await page.evaluate(() => window.OLD), true, 'reloaded over typed words');
    await page.evaluate(() => document.querySelector('dialog[open] .wx').click()); await up();
    console.log('stay live: ok');
  } finally { await browser.close(); ed.p.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
