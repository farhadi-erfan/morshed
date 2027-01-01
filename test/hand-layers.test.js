// Each hand is one row in Parts' Layers: the part that turns at the wrist, with the shape
// it shows and its shapes under it; the shape is on the stage. And in Generate, a click
// beside the big picture closes it. In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('hand layers: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-handrow-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k]; // a person's commands
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('parts', 'pip', 'hands');
  await go('build');
  await go('project', 'set', '{"description":"Friends"}'); // set up: its first-time window would hold the studio where it is
  // As one project file: edits are laid out and saved back around every command.
  await go('migrate', '--out', 'art.barare');
  for (const f of ['characters', 'morshed.config.js', 'morshed-build']) fs.rmSync(path.join(tmp, f), { recursive: true, force: true });
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    const bad = []; page.on('pageerror', (e) => bad.push(e.message));
    await page.evaluate(() => show('parts'));
    await page.waitForFunction(() => { const f = document.getElementById('partsFrame'); return f && f.contentWindow && f.contentWindow.document.querySelector('#layers .ly.src'); }, null, { timeout: 15000 });
    const parts = page.frame({ url: /\/parts|\/edit/ });
    const rows = () => parts.evaluate(() => [...document.querySelectorAll('#layers .ly')].map((r) => r.querySelector('.nm').textContent));
    for (const side of ['Left hand', 'Right hand']) assert.strictEqual((await rows()).filter((x) => x === side).length, 1, `${side} is one row: ${await rows()}`);
    // The open hand is drawn; picking a fist shows the fist instead.
    const on = () => parts.evaluate(() => layout.filter((e) => group(e) === 'handL' && visible(e)).map(file));
    assert.deepStrictEqual(await on(), ['foreL_back']);
    await parts.evaluate(() => selectLook('handL', 'fist-palm', true));
    assert.deepStrictEqual(await on(), ['foreL_fist_palm']);
    // Moved as one: the other shapes and the wrist go along.
    assert.ok(await parts.evaluate(() => { const f = followers(layout[sel]).map(file); return f.includes('handL') && f.includes('foreL_back') && !f.some((x) => /^foreR/.test(x)); }));
    // Opened, its shapes are under it.
    const n = (await rows()).length;
    await parts.click('#layers .ly.src[data-source="handL"] .tw');
    assert.strictEqual((await rows()).length, n + 8);
    // The usual one is a shape; its side still follows the arm.
    await go('parts', 'pip', 'expressions', 'set-default', 'handL', 'fist-palm');
    const g = JSON.parse(await go('parts', 'pip', 'expressions', 'list', '--json')); assert.strictEqual((g.handL || g.groups.handL).default, 'fist');

    // The Hands window draws them again without fingers, and opens on what they are.
    await page.evaluate(() => { handsDialog(); });
    await page.waitForSelector('dialog[open] [data-k="style"]');
    assert.strictEqual(await page.inputValue('dialog[open] [data-k="style"]'), 'fingers');
    await page.selectOption('dialog[open] [data-k="style"]', 'fingerless');
    await page.click('dialog[open] button.primary');
    await page.waitForFunction(() => /drawn again/.test(document.body.innerText), null, { timeout: 20000 });
    await page.evaluate(() => show('animate'));
    await page.waitForFunction(() => D && (D.switches || []).some((x) => x.made && x.made.style === 'fingerless' && x.sides.join() === 'open,fist,hold'), null, { timeout: 20000 });

    // Generate: a click beside the picture closes it; on it, or a drag, doesn't.
    await page.evaluate(() => show('generate'));
    let gen; for (let i = 0; i < 60 && !gen; i++) { gen = page.frames().find((f) => /source/.test(f.url())); if (!gen) await page.waitForTimeout(200); }
    assert.ok(gen, page.frames().map((f) => f.url()).join());
    await gen.waitForFunction(() => typeof look === 'function');
    const open = async () => {
      await gen.evaluate(() => { look([{ file: 'x', label: 'x' }]); $('lbImg').src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200"/></svg>'); });
      await gen.waitForFunction(() => $('lbImg').naturalWidth === 200 && LB.x > 20); return gen.locator('#lbStage').boundingBox();
    };
    const isOpen = () => gen.evaluate(() => !$('lightbox').hidden);
    const b = await open();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); assert.ok(await isOpen(), 'a click on the picture keeps it');
    await page.mouse.move(b.x + 8, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 20, b.y + b.height / 2); await page.mouse.move(b.x + 8, b.y + b.height / 2); await page.mouse.up(); assert.ok(await isOpen(), 'a drag keeps it');
    await page.mouse.click(b.x + 8, b.y + b.height / 2); assert.ok(!(await isOpen()), 'a click beside it closes it');
    await open(); await page.click('h1, header', { position: { x: 3, y: 3 } }); assert.ok(!(await isOpen()), 'a click elsewhere in the studio closes it');
    assert.deepStrictEqual(bad, []);
    console.log('hand layers: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
