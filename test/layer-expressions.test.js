// Expressions in the Parts tab: a look picked in Layers, made the usual one with its
// dot (every tab follows), and a new one made from it. Reading commands don't move
// the studio. In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('layer expressions: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-looks-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k]; // a person's commands
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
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
    // Reading from outside doesn't move the studio.
    await page.evaluate(() => show('project'));
    const groups = JSON.parse(await go('parts', 'pip', 'expressions', 'list', '--json'));
    await go('parts', 'pip', 'edited'); await go('parts', 'pip', 'labels'); await go('parts', 'pip', 'list');
    await new Promise((ok) => setTimeout(ok, 2500));
    assert.strictEqual(await page.evaluate(() => tab), 'project', 'reading moved the studio');
    const mouth = groups.mouth || (groups.groups && groups.groups.mouth); assert.ok(mouth, JSON.stringify(groups).slice(0, 300));
    const other = Object.keys(mouth.options).find((o) => o !== mouth.default);
    const def = async () => { const g = JSON.parse(await go('parts', 'pip', 'expressions', 'list', '--json')); return (g.mouth || g.groups.mouth).default; };
    const until = async (f, what) => { for (let i = 0; i < 25; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 200)); } assert.fail(what); };

    await page.evaluate(() => show('parts'));
    await page.waitForFunction(() => { const f = document.getElementById('partsFrame'); return f && f.contentWindow && f.contentWindow.document.querySelector('#layers .ly.src'); }, null, { timeout: 15000 });
    const parts = page.frame({ url: /\/parts|\/edit/ });
    assert.strictEqual(await parts.evaluate(() => [...document.querySelectorAll('#groups select')].length <= 1), true, 'only the view has a menu');
    await parts.click('#layers .ly.src .tw'); // the mouth opens to its looks
    // Clicking a look's layer shows and picks it, and saves nothing.
    const row = (o) => parts.evaluateHandle((x) => { const n = lookNode('mouth', x); return [...document.querySelectorAll('#layers .ly')].find((r) => r.classList.contains('look') && r.querySelector('.nm').textContent.trim().toLowerCase() === x.toLowerCase()); }, o);
    await (await row(other)).evaluate((r) => r.click());
    assert.strictEqual(await parts.evaluate(() => shown.mouth), other);
    assert.strictEqual(await parts.evaluate(() => visible(layout[sel]) && nodeOf(file(layout[sel])).expr.group), 'mouth');
    assert.strictEqual(await def(), mouth.default);
    // Moved and saved: it says why nothing else changes.
    await parts.waitForFunction(() => $('save').disabled);
    await parts.evaluate(() => { layout[sel][1] -= 4; dirty = true; });
    await parts.waitForFunction(() => !$('save').disabled);
    // What goes on behind the scenes shows: on the button and in the header, until it's done.
    await page.evaluate(() => { window.SEEN = []; new MutationObserver(() => { const h = $('hWork'); if (!h.hidden) SEEN.push(h.innerText.trim()); }).observe($('hWork'), { attributes: true, childList: true, subtree: true }); });
    await parts.evaluate(() => { window.STAGES = []; new MutationObserver(() => STAGES.push($('save').textContent)).observe($('save'), { childList: true }); });
    await parts.click('#save');
    await parts.waitForFunction(() => /in every tab/.test($('status').textContent) && $('wearSaved'), null, { timeout: 15000 });
    assert.deepStrictEqual(await parts.evaluate(() => [STAGES[0], STAGES.includes('Updating every tab…')]), ['Saving…', true]);
    await page.waitForFunction(() => $('hWork').hidden && !$('hStatus').hidden && SEEN.some((x) => /Build|Updating/.test(x)), null, { timeout: 15000 });
    // Its dot makes it the one the character has: saved, and in the other tabs.
    await (await row(other)).evaluate((r) => r.querySelector('.tag').click());
    await until(async () => (await def()) === other, `the dot saves the usual mouth (${await parts.evaluate(() => $('status').textContent)})`);
    await page.evaluate(() => show('animate'));
    await page.waitForFunction((o) => tab === 'animate' && D && (D.switches || []).some((g) => g.name === 'mouth' && g.byState.idle === o), other, { timeout: 15000 });
    await page.evaluate(() => show('parts'));
    // A new one: a copy in every view, open to edit.
    await parts.waitForSelector('[data-do="newlook"]');
    await parts.click('[data-do="newlook"]');
    await parts.fill('[data-k="name"]', 'Big grin'); await parts.press('[data-k="name"]', 'Enter');
    await parts.waitForFunction(() => shown.mouth === 'bigGrin' && !!SE, null, { timeout: 20000 });
    const now = JSON.parse(await go('parts', 'pip', 'expressions', 'list', '--json')), m = now.mouth || now.groups.mouth;
    assert.strictEqual(m.options.bigGrin.length, m.options[other].length, 'one per view');
    assert.strictEqual(m.default, other, 'making one changes nothing yet');
    await go('build');
    // The command refuses what can't be.
    await assert.rejects(go('parts', 'pip', 'expressions', 'new', 'mouth', 'Big grin'), /already one/);
    await assert.rejects(go('parts', 'pip', 'expressions', 'new', 'nose', 'Red'), /no expression group/);
    // The copy sits exactly where the one it came from does.
    const boxes = await parts.evaluate(([a, b]) => [a, b].map((o) => { const e = layout[entriesOf(lookNode('mouth', o).files)[0]]; return e.slice(1, 5); }), [other, 'bigGrin']);
    assert.deepStrictEqual(boxes[0], boxes[1]);
    console.log('layer expressions: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
