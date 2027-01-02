// An agent that's paused says it's waiting and ends its turn. Continue starts it again for what it
// left; stopped for another reason it's the person who says go on. Never the real agent here: a
// stand-in that takes the work, and ends or finishes as it's told. Needs `morshed render --setup`.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw || process.platform === 'win32') { console.log('continue starts again: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-again-'))), cf = path.join(tmp, 'morshed.config.js'), bin = path.join(tmp, 'bin'), runs = path.join(tmp, 'runs'), how = path.join(tmp, 'how');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  for (const a of [['build'], ['project', 'set', '{"description":"Friends"}']]) cp.execFileSync(process.execPath, [BIN, ...a], { cwd: tmp });
  const pj = path.join(tmp, 'morshed.project.json'); fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, 'utf8')), ai: { mode: 'harness', harness: 'claude' } }));
  // The stand-in: "pause" ends once it's paused, "late" a moment after it may go on, "stop" at once; else it finishes the work.
  fs.mkdirSync(bin); fs.writeFileSync(runs, ''); fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}
const fs = require('fs'), AG = require(${JSON.stringify(path.join(KIT, 'js/lib/agent'))}), L = require(${JSON.stringify(path.join(KIT, 'js/lib/agentlive'))}), root = ${JSON.stringify(tmp)};
const how = fs.readFileSync(${JSON.stringify(how)}, 'utf8'); fs.appendFileSync(${JSON.stringify(runs)}, how + '\\n'); fs.writeFileSync(${JSON.stringify(how)}, 'finish');
const wait = async (f) => { while (!f()) await new Promise((ok) => setTimeout(ok, 50)); };
(async () => {
  const t = AG.list(root).find((x) => x.state === 'open'); if (!t) return;
  AG.claim(root, t.id, 'claude-code'); AG.progress(root, t.id, 'Moving the arm');
  if (how === 'pause' || how === 'late') await wait(() => L.control(root).paused);
  if (how === 'late') { await wait(() => !L.control(root).paused); await new Promise((ok) => setTimeout(ok, 400)); }
  if (how !== 'finish') return console.log('waiting for you');
  const said = AG.takeInbox(root, t.id);
  AG.complete(root, t.id, { json: { reply: 'The hand is done' + (t.again ? ', from where I stopped' : '') + (said.length ? ': ' + said.join() : '') + '.', actions: [], choices: [], changed: [] } });
})();
`); fs.chmodSync(path.join(bin, 'claude'), 0o755);
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH }; delete env.MORSHED_INSIDE;
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium), W = require('../js/lib/agentwake');
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.setDefaultTimeout(12000);
    await page.goto(url); await page.waitForFunction(() => typeof cur !== 'undefined' && cur && xLoaded && AI && AI.chat && AI.chat.kind === 'agent'); await page.evaluate(() => asstOpen());
    const ran = () => fs.readFileSync(runs, 'utf8').trim().split('\n').filter(Boolean), post = (p, headers = {}) => fetch(new URL(p, url), { method: 'POST', body: '{}', headers });
    const say = async (text, as) => { fs.writeFileSync(how, as); fs.writeFileSync(runs, ''); await page.fill('#xChatIn', text); await page.click('#xChatSend'); await page.waitForFunction(() => BUSY); };
    const until = async (f, what) => { for (let i = 0; i < 160; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 75)); } assert.fail(what); };
    const answer = async (re) => { await page.waitForFunction((x) => !BUSY && new RegExp(x).test(XCHAT[XCHAT.length - 1].text), re); };
    const stopped = () => until(() => W.left(tmp).length === 1, 'it stopped with the work in hand');
    // The first time it's the person who wakes it.
    await say('Fix the far hand', 'pause'); await post('studio/agent/wake'); await until(() => ran().length === 1 && require('../js/lib/agent').list(tmp).some((t) => t.state === 'claimed'), 'taken');
    // Paused, it ends its turn. Another site can't have it started; Continue does, and it finishes.
    await post('studio/agent/pause'); await stopped(); await page.waitForFunction(() => /Press Continue/.test($('asstBusyText').textContent)); assert.strictEqual(ran().length, 1);
    await post('studio/agent/resume', { Origin: 'https://evil.example' }); await new Promise((ok) => setTimeout(ok, 400)); assert.strictEqual(ran().length, 1); await post('studio/agent/pause');
    await page.waitForFunction(() => AGL && AGL.paused); await page.evaluate(() => agentToggle()); await answer('from where I stopped'); assert.deepStrictEqual(ran(), ['pause', 'finish']);
    // You press Continue before its turn is over: the same.
    await say('And the near one', 'late'); await until(() => ran().length === 1 && require('../js/lib/agent').list(tmp).some((t) => t.state === 'claimed'), 'taken'); await post('studio/agent/pause'); await new Promise((ok) => setTimeout(ok, 200)); await post('studio/agent/resume');
    await answer('from where I stopped'); assert.deepStrictEqual(ran(), ['late', 'finish']);
    // It stopped by itself: it says so, and starts when you say, or with your next message.
    await say('Now the feet', 'stop'); await stopped(); await page.waitForSelector('#agentAsleep [data-k=on]'); await new Promise((ok) => setTimeout(ok, 500)); assert.strictEqual(ran().length, 1, 'not by itself');
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'stopped.png') });
    await page.click('#agentAsleep [data-k=on]'); await answer('from where I stopped'); await page.waitForSelector('#agentAsleep', { state: 'hidden' });
    await say('And the hat', 'stop'); await stopped(); await page.fill('#xChatIn', 'make it red'); await page.click('#xChatSend'); await answer('make it red'); assert.deepStrictEqual(ran(), ['stop', 'finish']);
    assert.deepStrictEqual(errs, []); console.log('continue starts again: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
