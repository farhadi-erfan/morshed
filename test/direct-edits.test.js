// A chat with no agent (a key, or a command): what it answers is done at once where it belongs, played like
// an agent's edits, and "Undo this" takes it back. In one conversation: Parts, Animate, Behavior, Scenarios.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('direct edits: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-direct-')));
  const env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('init', 'pip'); await go('draw', 'pip'); await go('build'); await go('behavior', 'pip', 'node', 'add', 'rest');
  const fake = path.join(tmp, 'chat.js');
  fs.writeFileSync(fake, `const r = JSON.parse(require('fs').readFileSync(process.env.MORSHED_CHAT_REQUEST, 'utf8')), p = r.schema.properties, out = (x) => process.stdout.write(JSON.stringify(x));
const act = (area, message) => ({ do: 'ask', name: area === 'scenarios' ? 'hello' : null, kind: null, character: area === 'scenarios' ? null : 'pip', prompt: null, count: null, reference: null, references: [], url: null, licence: null, pick: null, view: area === 'parts' ? 'front' : null, column: null, row: null, area, message });
if (p.actions) { const m = ['parts', 'animate', 'behavior', 'scenarios'].sort((a, b) => r.prompt.lastIndexOf('please ' + b) - r.prompt.lastIndexOf('please ' + a))[0]; out({ reply: 'On it.', changed: [], choices: [], actions: [act(m, 'do it')] }); }
else if (p.shapes) out({ reply: 'A box.', transforms: [], restyles: [], key_shapes: [], splits: [], shapes: [{ part: 'head', new: false, parent: '', group: '', option: '', base_part: '', base_option: '', paths: [{ d: 'M200 100 L400 100 L400 300 L200 300 Z', fill: '#123456', stroke: '#221111', stroke_width: 4 }] }] });
else if (p.states) out({ reply: 'Bigger.', inputs: [], states: [{ name: 'idle', existing: true, view: '', expressions: [], frames: 0, loop: true, channels: [{ part: 'head', channel: 'rot', keys: [{ t: 0, v: 9, ease: 'inout' }, { t: 1, v: 9, ease: 'inout' }] }] }] });
else if (p.ops_json) out({ reply: 'Pip stands.', changed: true, ops_json: JSON.stringify([{ do: 'actor-add', character: 'pip', id: 'pip', x: 300, y: 900, state: 'idle' }]), missing: [], beats: [] });
else { const n = (name) => ({ name, priority: 0, group: '', steps: [], exit: [] }); out({ reply: 'A nap.', changed: true, start: 'rest', vars_json: '{}', nodes: [n('rest'), n('nap')], edges: [] }); }
`);
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env: { ...env, MORSHED_CHAT: `"${process.execPath}" "${fake}"`, MORSHED_CHAT_AGENT: '0' } });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errs = []; page.setDefaultTimeout(15000); page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(url); await page.waitForFunction(() => typeof cur !== 'undefined' && cur && AI && AI.chat && AgentPointer.ready);
    await page.evaluate(async () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); window.HIT = []; addEventListener('agent-press', () => HIT.push(tab)); await asstOpen(); });
    const beh = () => page.evaluate(async () => { const d = await (await fetch(U('/studio/behavior'))).json(); return d.files.find((f) => f.doc).doc; }), get = (u) => page.evaluate(async (x) => JSON.stringify(await (await fetch(U(x))).json()), u);
    const see = { parts: async () => /123456/.test(await get('/studio/pip/partset')), animate: async () => { const e = JSON.parse(await get('/studio/pip')).edits.poses; return !!(e && e.idle && JSON.stringify(e.idle).includes('head')); }, behavior: async () => !!(await beh()).nodes.nap, scenarios: async () => /"character":"pip"/.test(await get('/studio/scenario?name=hello')) };
    for (const [area, tab] of [['parts', 'parts'], ['animate', 'animate'], ['behavior', 'behavior'], ['scenarios', 'scenarios']]) {
      await page.evaluate(() => { HIT.length = 0; }); await page.fill('#xChatIn', `please ${area}`); await page.click('#xChatSend');
      await page.waitForFunction(() => BUSY); await page.waitForFunction(() => !BUSY && !AgentPointer.playing, null, { timeout: 25000 });
      const said = await page.evaluate(() => XCHAT[XCHAT.length - 1]); assert.ok((said.steps || []).some((x) => /^✓/.test(x)) && !(said.steps || []).some((x) => /^✗/.test(x)), `${area}: ${JSON.stringify(said)}`);
      assert.ok(await see[area](), `${area}: done, with nothing to apply`); assert.ok((await page.evaluate(() => HIT)).includes(tab), `${area}: played in its tab`);
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `direct-${area}.png`) });
      if (area === 'scenarios') continue; // (its own Undo)
      await page.click('#xChatLog .mpick button:has-text("Undo this")'); await page.waitForFunction(() => (XCHAT[XCHAT.length - 1].steps || []).includes('Undone'));
      assert.ok(!(await see[area]()), `${area}: taken back`);
    }
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('direct edits: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
