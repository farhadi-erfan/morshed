// An open studio follows commands to the tab where each edit shows: pictures,
// names, settings, undo. In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('follow tabs: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-tabs-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip', 'bob']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k]; // a person's commands
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('build'); await go('scenario', 'new', 'intro');
  await go('project', 'set', '{"description":"Friends"}'); // set up: its first-time window would hold the studio where it is
  // As one project file: edits are laid out and saved back around every command.
  await go('migrate', '--out', 'art.barare');
  for (const f of ['characters', 'scenarios', 'morshed.config.js', 'morshed-build']) fs.rmSync(path.join(tmp, f), { recursive: true, force: true });
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => show('scenarios'));
    const at = async (want, name, what) => {
      try { await page.waitForFunction(([t, n]) => tab === t && (!n || cur.name === n), [want, name], { timeout: 12000 }); }
      catch (e) { assert.fail(`${what}: at ${await page.evaluate(() => tab + ' ' + cur.name)}, not ${want} ${name || ''}`); }
    };
    const gen = () => page.frame({ url: /\/source/ });
    const D = '.morshed/work/characters/pip';
    await page.evaluate(() => pickByName('bob', 'scenarios'));
    await go('source', 'generate', D, '--provider', 'placeholder', '--count', '1', '--prompt', 'a hat');
    await at('generate', 'pip', 'a new picture');
    const shown = (id) => gen().waitForFunction((x) => VIEW === 'gallery' && document.querySelector(`.gcard[data-id="${x}"]`), id, { timeout: 12000 });
    await shown('g1');
    // Already there: the next one still shows.
    await go('source', 'generate', D, '--provider', 'placeholder', '--count', '1', '--prompt', 'a taller hat');
    await shown('g2');
    await go('source', 'choose', D, 'g2:1');
    await gen().waitForFunction(() => VIEW === 'chosen' && S.base && /g2/.test(S.base.file), null, { timeout: 12000 });
    await go('label', 'state', 'bob', 'idle', 'Waiting'); await at('animate', 'bob', 'a renamed animation');
    await go('project', 'set', '{"description":"Two friends"}'); await at('project', null, 'the settings');
    await go('label', 'part', 'pip', 'head', 'Noggin'); await at('parts', 'pip', 'a renamed part');
    // The part is picked, not opened for editing: that would hold the studio there and keep it from redrawing.
    await page.frame({ url: /\/parts|\/edit/ }).waitForFunction(() => sel >= 0 && !SE && !dirty, null, { timeout: 12000 });
    await go('label', 'scenario', 'intro', 'The start'); await at('scenarios', null, 'a renamed scenario');
    await go('source', 'mark', D, 'g1', '--note', 'too short'); await at('generate', 'pip', 'a note on a picture'); await shown('g1');
    // Following needs no switch, and one turned off in an older studio doesn't matter.
    assert.strictEqual(await page.evaluate(() => { localStorage.setItem('morshed-follow', 'off'); return $('agentBack').hidden && !document.getElementById('agentFollow'); }), true);
    await go('label', 'state', 'bob', 'idle', 'Resting'); await at('animate', 'bob', 'an old "off" setting');
    // You go to look at something: it stays with you, and offers the way back.
    await page.click('[data-tab="project"]');
    await go('label', 'part', 'pip', 'head', 'Head');
    await page.waitForSelector('#agentBack:not([hidden])', { timeout: 12000 });
    assert.strictEqual(await page.evaluate(() => tab), 'project');
    await page.click('#agentBack'); await at('parts', 'pip', 'back to the assistant');
    await page.waitForSelector('#agentBack', { state: 'hidden', timeout: 5000 });
    // And it follows again.
    await page.evaluate(() => { TOUCHED = 0; });
    await go('label', 'state', 'bob', 'idle', 'Waiting'); await at('animate', 'bob', 'following again');
    console.log('follow tabs: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
