// Approving a picture in Generate offers a new character made from it, and creating it is the default;
// the one that's open stays as it was, unless the picture is for it. Just-made characters aren't asked.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-newpic-'))), env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); return r.stdout; };
  go('init'); go('draw', 'mobarak'); go('build');
  go('project', 'set', JSON.stringify({ name: 'Bakery', ai: { mode: 'harness', harness: 'codex' } }), '--yes');
  const S = require('../js/lib/source'), at = (n) => path.join(tmp, 'characters', n), base = (n) => S.read(at(n)).base;
  assert.ok(fs.existsSync(at('mobarak')), 'a new project starts with Mobarak');
  go('source', 'generate', 'characters/mobarak', '--provider', 'placeholder', '--count', '2', '--prompt', 'a baker');
  const was = JSON.stringify(base('mobarak'));
  fs.copyFileSync(path.join(KIT, 'docs/topdown.png'), path.join(tmp, 'pic.png')); go('moodboard', 'add', 'pic.png');
  const pw = R.find('playwright-core', KIT);
  if (!pw) { console.log('new from picture: the page part skipped (run `morshed render --setup` to test it)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const p = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = []; p.setDefaultTimeout(12000); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url); await p.waitForFunction(() => typeof cur !== 'undefined' && cur && chars.length);
    await p.evaluate(() => show('generate')); const g = p.frameLocator('#genFrame');
    await p.waitForFunction(() => document.querySelector('#genFrame').contentWindow.genDir); await p.evaluate(() => document.querySelector('#genFrame').contentWindow.setView('gallery'));
    // A double-click looks closer, and asks nothing.
    await g.locator('.gimg').nth(1).dblclick(); await g.locator('#lightbox').waitFor({ state: 'visible' }); await p.waitForTimeout(500);
    assert.deepStrictEqual(await p.locator('dialog[open]').allTextContents(), []); await p.evaluate(() => document.querySelector('#genFrame').contentWindow.eval('lbClose()'));
    // A click approves: a name, and Enter creates it (the default).
    await g.locator('.gimg').nth(1).click(); await p.waitForSelector('dialog[open] .apwin');
    assert.match(await p.textContent('dialog[open] .b.primary'), /Create character/); assert.match(await p.textContent('dialog[open] .wfoot'), /Use it for Mobarak/);
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'newpic-1.png') });
    await p.keyboard.press('Enter'); assert.match(await p.textContent('dialog[open] .werr'), /Give it a name/);
    await p.fill('dialog[open] [data-k=name]', 'The Baker'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => cur && cur.name === 'the-baker', null, { timeout: 40000 }).catch(async (e) => { throw new Error(`not made: ${await p.evaluate(() => `${cur.name} ${(document.querySelector('dialog[open]') || {}).innerText || ''} ${$('status') ? $('status').textContent : ''}`)}`); });
    await p.waitForFunction(() => cur && cur.name === 'the-baker' && /mobarak-g1-2/.test((document.querySelector('#genFrame').contentDocument.querySelector('#base img') || {}).src || ''), null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector('#genFrame').contentWindow.eval('VIEW') === 'chosen');
    assert.strictEqual(JSON.stringify(base('mobarak')), was, 'Mobarak is as he was'); assert.strictEqual(base('the-baker').from, 'image');
    await p.waitForFunction(() => /^Draw .+ from the chosen picture/.test($('xChatIn').value)); // ready to send, not sent: it may cost
    if (process.env.SHOTS) { await p.waitForTimeout(700); await p.screenshot({ path: path.join(process.env.SHOTS, 'newpic-2.png') }); }
    // The new one isn't drawn yet: a picture approved there is its own.
    assert.strictEqual(await p.evaluate(() => document.querySelector('#genFrame').contentWindow.eval('S.fresh')), true);
    fs.appendFileSync(path.join(at('the-baker'), 'draw.py'), '\n# drawn\n'); assert.strictEqual(S.isFresh(at('the-baker'), S.read(at('the-baker'))), false);
    // For the one that's open.
    await p.evaluate(() => pickByName('mobarak', 'generate')); await p.waitForFunction(() => /mobarak/.test(document.querySelector('#genFrame').contentWindow.genDir));
    await p.evaluate(() => document.querySelector('#genFrame').contentWindow.setView('gallery')); await g.locator('.gimg').nth(0).click(); await p.click('dialog[open] button:has-text("Use it for Mobarak")');
    for (let i = 0; i < 60 && !(base('mobarak') && base('mobarak').n === 1); i++) await p.waitForTimeout(50);
    assert.strictEqual(base('mobarak').n, 1);
    // From the moodboard.
    await p.evaluate(() => show('moodboard')); await p.click('.mbpick'); await p.click('#mbSel [data-k=new]'); await p.fill('dialog[open] [data-k=name]', 'nan'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => cur && cur.name === 'nan', null, { timeout: 40000 }); assert.match(base('nan').file, /pic\.png$/);
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('new from picture: ok');
})().catch((e) => { console.error(e); process.exit(1); });
