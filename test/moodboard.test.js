// The moodboard: every reference on one board; added from a file, a link or a folder, noted, put in
// order and taken out; picked ones go to the assistant, to Generate, or become a character's image.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), http = require('http');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-mood-'))), cf = path.join(tmp, 'morshed.config.js');
  const env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); return r.stdout; };
  go('init', 'pip'); go('draw', 'pip'); go('build');
  const pics = ['examples', 'topdown'].map((n) => fs.readFileSync(path.join(KIT, `docs/${n}.png`)));
  const files = pics.map((b, i) => { const f = path.join(tmp, `pic ${i + 1}.png`); fs.writeFileSync(f, b); return f; });
  const site = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'image/png' }); r.end(Buffer.concat([pics[0], Buffer.from('z')])); }); await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  const link = `http://127.0.0.1:${site.address().port}/theatre.png`;
  // Commands.
  assert.match(go('moodboard'), /nothing on the moodboard yet/);
  assert.match(go('moodboard', 'add', files[0], files[1], '--note', 'for the hats'), /references\/pic_1\.png +for the hats/);
  const l = () => JSON.parse(go('moodboard', 'list', '--json'));
  assert.deepStrictEqual(l().map((r) => r.name), ['pic 1', 'pic 2']);
  go('moodboard', 'note', 'pic 2', 'the', 'coat'); go('moodboard', 'order', 'pic_2.png', '--before', 'pic_1.png');
  assert.deepStrictEqual(l().map((r) => r.note), ['the coat', 'for the hats']);
  assert.notStrictEqual(cp.spawnSync(process.execPath, [BIN, 'moodboard', 'remove', '../morshed.config.js'], { cwd: tmp, env }).status, 0); assert.ok(fs.existsSync(cf));
  // An agent's tool, with the file to look at; the studio hears of it.
  const M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: cf });
  const call = async (args) => { const r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'morshed_moodboard', arguments: { args } } })).result; assert(!r.isError, r.content[0].text); return r.content[0].text; };
  await call(['add', link, '--licence', 'CC0', '--note', 'a theatre']);
  const th = JSON.parse(await call(['list'])).find((r) => r.url === link); assert.strictEqual(th.licence, 'CC0'); assert.ok(fs.existsSync(th.abs));
  // What the assistant is told: the board, and the picked ones to look at.
  { const cfg = require('../js/lib/config').load(cf), A = require('../js/lib/agent'); A.enable(tmp); A.beat(tmp, 'codex');
    fs.writeFileSync(path.join(tmp, 'morshed.project.json'), JSON.stringify({ ...JSON.parse(fs.existsSync(path.join(tmp, 'morshed.project.json')) ? fs.readFileSync(path.join(tmp, 'morshed.project.json'), 'utf8') : '{}'), ai: { mode: 'harness', harness: 'codex', images: 'auto', provider: 'openai' } }));
    const asked = require('../js/lib/ops').coordinate({ ...cfg, root: tmp }, { message: 'what do these share?', tab: 'moodboard', pictures: [th.id, 'gone.png'], character: 'pip' });
    asked.catch(() => {}); await new Promise((ok) => setTimeout(ok, 200));
    const t = A.list(tmp).find((x) => x.kind === 'chat'); assert.ok(t, 'it went to the agent');
    { const ST = require('../js/lib/state'); ST.set(tmp, 'agent.heartbeat', { at: 1, client: 'claude-code' }); assert.strictEqual(A.whereIs(tmp).client === 'claude-code', false, 'away: named for the agent that is set, not the last one here'); A.beat(tmp, 'codex'); }
    assert.ok(t.input.prompt.includes(th.abs) && /for the hats/.test(t.input.prompt) && /morshed_moodboard add/.test(t.input.prompt)); A.stop(tmp, t.id); }
  const pw = R.find('playwright-core', KIT);
  if (!pw) { console.log('moodboard: the page part skipped (run `morshed render --setup` to test it)'); site.close(); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  const shot = (p, n) => (process.env.SHOTS ? p.screenshot({ path: path.join(process.env.SHOTS, `mood-${n}.png`) }) : null);
  try {
    const p = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url); await p.waitForFunction(() => typeof cur !== 'undefined' && cur && chars.length);
    await p.click('nav button[data-tab=moodboard]'); await p.waitForFunction(() => document.querySelectorAll('.mbcard').length === 3);
    await shot(p, 1);
    // Added here; a note is kept; the board follows an agent's change.
    await p.fill('#mbLink', link.replace('theatre', 'stage')); await p.click('#mbLinkGo'); await p.waitForFunction(() => document.querySelectorAll('.mbcard').length === 3 || document.querySelectorAll('.mbcard').length === 4);
    await p.evaluate(async () => { const b = await (await fetch(document.querySelector('.mbcard img').src)).blob(); await moodFiles([new File([b, 'more'], 'mine.png', { type: 'image/png' })]); });
    await p.waitForSelector('[data-id="references/mine.png"]');
    await p.fill('[data-id="references/mine.png"] figcaption input', 'the curtain'); await p.keyboard.press('Enter');
    for (let i = 0; i < 40 && l().find((r) => r.name === 'mine').note !== 'the curtain'; i++) await p.waitForTimeout(50);
    assert.strictEqual(l().find((r) => r.name === 'mine').note, 'the curtain');
    await call(['note', 'pic 1', 'for his hat']); await p.waitForFunction(() => document.querySelector('[data-id="references/pic_1.png"] input').value === 'for his hat');
    // Picked: the assistant is asked about them, and its message shows them.
    await p.click('[data-id="references/pic_2.png"] .mbpick'); await p.click('[data-id="references/mine.png"] .mbpick');
    assert.strictEqual(await p.textContent('#mbSel b'), '2 picked'); assert.ok(await p.isDisabled('#mbSel [data-k=base]'));
    await p.evaluate(() => { window.SENT = null; askServer = async (u, b) => { window.SENT = b; return { reply: 'Both are red.' }; }; });
    await p.click('#mbSel [data-k=ask]'); await p.waitForSelector('#xAbout img'); await p.fill('#xChatIn', 'What do these share?'); await shot(p, 2); await p.click('#xChatSend');
    await p.waitForFunction(() => SENT && XCHAT.some((m) => m.text === 'Both are red.'));
    assert.deepStrictEqual(await p.evaluate(() => [SENT.tab, SENT.pictures]), ['moodboard', ['references/pic_2.png', 'references/mine.png']]);
    assert.strictEqual(await p.locator('#xChatLog .msg.you .mimg').count(), 2); await p.evaluate(() => asstClose());
    // Into Generate, in the order picked.
    await p.click('#mbSel [data-k=gen]'); await p.waitForFunction(() => tab === 'generate' && document.querySelector('#genFrame').contentWindow.document.querySelectorAll('#refs .thumb.sel').length === 2);
    assert.match(await p.evaluate(() => document.querySelector('#genFrame').contentWindow.eval('REFSEL[0]')), /pic_2\.png$/); await shot(p, 3);
    // With a key set up too, pictures are still the agent's to make first; the key is for when it can't.
    assert.strictEqual(await p.evaluate(() => document.querySelector('#genFrame').contentDocument.getElementById('provider').value), 'agent');
    // A character drawn from one.
    await p.click('nav button[data-tab=moodboard]'); await p.click('#mbSel [data-k=none]'); await p.click('[data-id="references/pic_1.png"] .mbpick'); await p.click('#mbSel [data-k=base]');
    await p.waitForFunction(() => tab === 'generate' && /pic_1/.test((document.querySelector('#genFrame').contentWindow.document.querySelector('#base img') || {}).src || ''));
    assert.strictEqual(require('../js/lib/source').read(path.join(tmp, 'characters/pip')).base.file, 'source/media/pic_1.png');
    // Taken out, after asking.
    await p.click('nav button[data-tab=moodboard]'); await p.click('#mbSel [data-k=rm]'); await p.click('button:has-text("Take out") >> nth=-1');
    await p.waitForFunction(() => !document.querySelector('[data-id="references/pic_1.png"]')); assert.ok(!fs.existsSync(path.join(tmp, 'references/pic_1.png')));
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); ed.kill(); site.close(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('moodboard: ok');
})().catch((e) => { console.error(e); process.exit(1); });
