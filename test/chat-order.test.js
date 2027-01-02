// The assistant's conversation reads in the order it happened: your message, what was done, a message
// you sent meanwhile where you sent it, and the answer last. Your message box grows as you write.
// In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('chat order: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-order-'))), cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  for (const a of [['build'], ['project', 'set', '{"description":"Friends"}']]) cp.execFileSync(process.execPath, [BIN, ...a], { cwd: tmp });
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  const shot = (p, n) => process.env.SHOTS && p.screenshot({ path: path.join(process.env.SHOTS, `chat-${n}.png`) });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const ready = () => page.waitForFunction(() => typeof cur !== 'undefined' && cur && xLoaded && AI);
    await page.goto(url); await ready();
    const agent = () => page.evaluate(() => { aiStatus = async () => {}; AI = { chat: { kind: 'agent', label: 'Codex' } }; window.ASKED_ = []; askServer = (u, b) => new Promise((ok) => { ASKED_.push(b.message); window.ANSWER = ok; }); xHeader(false); });
    await agent();
    // The conversation as it reads: y(ou), d(one), a(nswer), and what's working now.
    const reads = () => page.evaluate(() => [...$('xChatLog').children].filter((e) => !e.hidden).map((e) => e.id === 'asstBusy' ? 'working' : e.classList.contains('did') ? `did ${[...e.querySelectorAll('li')].map((x) => x.textContent).join(', ')}` : `${e.classList.contains('you') ? 'you' : 'it'} ${e.firstChild.textContent}`));
    await page.evaluate(() => asstOpen());
    // Your message box: two lines at first, taller as you write, never the whole panel; small again once sent.
    const tall = () => page.evaluate(() => $('xChatIn').getBoundingClientRect().height), small = await tall();
    await page.fill('#xChatIn', Array(8).fill('a line').join('\n')); const eight = await tall(); assert.ok(eight > small + 60, `${small} to ${eight}`);
    await page.fill('#xChatIn', Array(80).fill('a line').join('\n')); assert.ok((await tall()) < 450 && await page.evaluate(() => $('xChatSend').getBoundingClientRect().bottom < innerHeight && $('xChatLog').clientHeight > 100)); await shot(page, 'tall');
    await page.fill('#xChatIn', 'Draw him in three-quarter view'); await page.keyboard.press('Enter'); await page.waitForFunction(() => BUSY); assert.ok(Math.abs((await tall()) - small) < 2);
    await page.evaluate(() => busyStep('Looking at the picture')); await page.waitForTimeout(5); await page.evaluate(() => busyStep('✓ drawing Pip')); await page.waitForTimeout(5);
    await page.evaluate(() => { const f = fetch; window.fetch = (u, o) => /agent\/tell/.test(u) ? Promise.resolve(new Response('{"delivered":"t1"}')) : f(u, o); });
    await page.fill('#xChatIn', 'And a red hat'); await page.keyboard.press('Enter'); await page.waitForFunction(() => TELL.task === 't1'); await page.waitForTimeout(5);
    await page.evaluate(() => busyStep('✓ drawing the hat'));
    const first = ['you Draw him in three-quarter view', 'did Looking at the picture, Drawing Pip', 'you And a red hat', 'did Drawing the hat'];
    assert.deepStrictEqual(await reads(), [...first, 'working']); await shot(page, 'working');
    // Scrolled up to read, it stays there while steps come in.
    await page.evaluate(() => { $('xChatLog').style.maxHeight = '90px'; $('xChatLog').scrollTop = 0; busyStep('✓ checking it'); }); assert.strictEqual(await page.evaluate(() => $('xChatLog').scrollTop), 0); await page.evaluate(() => { $('xChatLog').style.maxHeight = ''; });
    first[3] += ', Checking it';
    await page.evaluate(() => ANSWER({ reply: 'He has a red hat now.', changed: [] })); await page.waitForFunction(() => !BUSY);
    assert.deepStrictEqual(await reads(), [...first, 'it He has a red hat now.']); await shot(page, 'done');
    // The same after a reload.
    await page.waitForTimeout(700); await page.reload(); await ready(); await page.evaluate(() => asstOpen()); assert.deepStrictEqual(await reads(), [...first, 'it He has a red hat now.']);
    // One it can't be told meanwhile waits, then goes by itself: said once, after the answer.
    await agent(); await page.evaluate(() => { const f = fetch; window.fetch = (u, o) => /agent\/tell/.test(u) ? Promise.resolve(new Response('{"delivered":null}')) : f(u, o); });
    await page.fill('#xChatIn', 'Make him wave'); await page.keyboard.press('Enter'); await page.waitForFunction(() => BUSY); await page.fill('#xChatIn', 'Then walk'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Waits for this answer/.test($('xChatLog').textContent)); await page.evaluate(() => { for (let i = 1; i < 8; i++) busyStep(`✓ step ${i}`); ANSWER({ reply: 'He waves.' }); });
    await page.waitForFunction(() => ASKED_.length === 2 && BUSY); assert.deepStrictEqual(await page.evaluate(() => ASKED_), ['Make him wave', 'Then walk']);
    assert.deepStrictEqual((await reads()).slice(-4).map((x) => x.replace(/^did .*/, 'did')), ['did', 'it He waves.', 'you Then walk', 'working']); assert.ok(!/Waits for/.test(await page.textContent('#xChatLog')));
    // Many steps fold up once it's done; opened, they stay open.
    await page.evaluate(() => ANSWER({ reply: 'And walks.' })); await page.waitForFunction(() => !BUSY); await page.click('#xChatLog details.did summary'); await page.waitForTimeout(50);
    await page.evaluate(() => { xAdd({ role: 'ai', text: 'More' }); xHeader(false); }); assert.ok(await page.evaluate(() => document.querySelector('#xChatLog details.did').open)); await shot(page, 'folded');
    assert.deepStrictEqual(errs, []); console.log('chat order: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
