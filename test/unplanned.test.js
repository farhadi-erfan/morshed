// What no tool could do (js/lib/unplanned.js): said by an agent, or noticed when something
// was changed by hand; the person decides on each in the Project tab, and the agent hears it.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFile } = require('child_process');
const BIN = path.join(__dirname, '..', 'bin', 'morshed.js'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-unplanned-')), env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
const go = (...a) => new Promise((ok, no) => execFile(process.execPath, ['--no-warnings', BIN, ...a], { cwd: dir, env }, (e, o, err) => (e ? no(new Error(err || o)) : ok(o))));
const until = async (f, what, ms = 15000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out: ' + what); await sleep(100); } };
let server, browser;
(async () => {
  await go('init', 'pip'); await go('draw', 'pip');
  const U = require('../js/lib/unplanned'), M = require('../js/lib/mcp');
  // What every agent is told: changes go through the tools; looking at what the person names needs no asking.
  assert.match(require('../js/lib/agent').HARNESS, /Looking is not changing: open, list and view the files and folders the person names/);
  const conf = path.join(dir, 'morshed.config.js'), name = require('../js/lib/config').load(conf).characters[0].name;

  // ---- an agent says what was missing, over MCP
  const c = M.core({ root: dir, config: conf }), call = async (tool, args) => (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } })).result;
  assert(/Work only through Morshed/.test(require('../js/lib/agent').HARNESS));
  let r = await call('morshed_unplanned', { action: 'add', need: 'Bend a part along a curve', why: 'the scarf', character: name });
  assert(!r.isError && /u1/.test(r.content[0].text), JSON.stringify(r));
  await call('morshed_unplanned', { action: 'add', need: 'bend a part along a curve', character: name });
  assert.strictEqual(U.list(dir).length, 1); assert.strictEqual(U.list(dir)[0].times, 2, 'the same need is counted');
  assert((await call('morshed_unplanned', { action: 'add', need: ' ' })).isError);
  assert(/Bend a part/.test(await go('unplanned')));

  // ---- a studio is open: a change by hand is noticed, a command's or the page's own isn't
  let out = ''; server = spawn(process.execPath, ['--no-warnings', BIN, 'editor', '--port', '0'], { cwd: dir, env }); server.stdout.on('data', (d) => (out += d)); server.stderr.on('data', (d) => (out += d));
  const url = await until(() => (out.match(/http:\/\/127\.0\.0\.1:\d+\//) || [])[0], 'the studio');
  const RD = require('../js/lib/render'), pw = RD.find('playwright-core', path.resolve(__dirname, '..')); if (!pw) return console.log('unplanned: ok (the studio part is skipped: morshed render --setup)');
  ({ browser } = await RD.launch(require(pw).chromium)); const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(url); await page.waitForFunction(() => typeof chars !== 'undefined' && chars.length && cur);
  await page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); return show('project'); });
  await page.waitForSelector('#pjTab-unplanned'); await page.evaluate(() => document.querySelector('#pjTab-unplanned').click());
  await page.waitForFunction(() => /Bend a part/.test(document.querySelector('#pjUnplanned').textContent));
  await sleep(1500);
  await go('parts', name, 'move', 'head', '--by', '2,0').catch((e) => { throw e; });
  await sleep(5500); assert.strictEqual(U.list(dir).length, 1, 'a command\'s own edit: ' + JSON.stringify(U.list(dir)));
  const py = path.join(path.dirname(require('../js/lib/config').load(conf).characters[0].rig), 'draw.py'); fs.appendFileSync(py, '\n# by hand\n');
  const e = await until(() => U.list(dir).find((x) => x.by === 'noticed'), 'noticing the hand edit');
  assert.strictEqual(e.character, name); assert(/the drawing by hand/.test(e.need), e.need);
  await page.waitForFunction(() => /\(2\)/.test(document.querySelector('#pjTab-unplanned').textContent), null, { timeout: 5000 });
  const words = await page.evaluate(() => document.querySelector('#pjUnplanned').innerText); assert(!/\.py|\.json|draw\.|[{}]/.test(words), words);

  // ---- the person decides; the agent hears it once, with its next answer
  const link = await page.evaluate(() => fetch(U('/studio/unplanned')).then((x) => x.json()).then((j) => j.list[0].url)); assert(/labels=unplanned/.test(link));
  await page.evaluate(() => [...document.querySelectorAll('#pjUnplanned .rrow')].find((x) => /Bend/.test(x.textContent)).querySelector('[data-set=dropped]').click());
  await until(() => U.list(dir).length === 1, 'dropped');
  r = await call('morshed_characters', {}); const told = r.content.map((x) => x.text).join('\n');
  assert(/Bend a part.*drop it/.test(told) && /outside Morshed's tools/.test(told), told);
  r = await call('morshed_characters', {}); assert.strictEqual(r.content.length, 1, 'said once');
  assert.deepStrictEqual(errs, []);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  console.log('unplanned: ok');
})().then(() => 0, (e) => { console.error(e); return 1; }).then(async (code) => { if (browser) await browser.close(); if (server) server.kill(); await sleep(300); fs.rmSync(dir, { recursive: true, force: true }); process.exit(code); });
