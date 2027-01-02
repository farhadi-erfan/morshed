// The assistant's edits are shown as a person would make them, in every tab: the thing is picked in its list,
// the control is pressed, text is typed letter by letter, and Save is pressed at the end.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('agent presses: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-presses-'))), cf = path.join(tmp, 'morshed.config.js');
  const env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('init', 'pip'); await go('draw', 'pip'); await go('build'); await go('project', 'set', '{"description":"A friend"}');
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: cf });
  const call = async (name, args) => { const t = Date.now(), r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert(!r.isError, `${name} ${JSON.stringify(args)}: ${r.content[0].text}`); return Date.now() - t; };
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (/playing an edit/.test(m.text())) errs.push(m.text()); });
    await page.goto(url); await page.waitForFunction(() => typeof cur !== 'undefined' && cur);
    await page.evaluate(async () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); await show('project'); });
    const shots = process.env.SHOTS; await page.waitForFunction(() => AgentPointer.ready); await page.waitForTimeout(400);
    // Everything pressed, and everything typed.
    await page.evaluate(() => {
      window.HIT = []; window.TYPED = {};
      addEventListener('agent-press', (e) => {
        if (!e.detail) return; let { x, y } = e.detail, doc = document, el = null;
        for (;;) { el = doc.elementFromPoint(x, y); if (!el || el.tagName !== 'IFRAME') break; const r = el.getBoundingClientRect(); x -= r.left + el.clientLeft; y -= r.top + el.clientTop; doc = el.contentDocument; }
        const ids = []; for (let n = el; n && n.getAttribute; n = n.parentElement) { if (n.id) ids.push('#' + n.id); for (const k of ['data-name', 'data-state', 'data-layer', 'data-sw', 'data-key', 'data-rule', 'data-id', 'data-node']) if (n.getAttribute(k)) ids.push(`${k}=${n.getAttribute(k)}`); if (n.classList && n.classList.contains('lrow')) ids.push(n.title); }
        HIT.push([tab, ids.join(' ')]);
      });
      setInterval(() => { for (const [k, e] of [['prompt', $('genFrame').contentDocument.getElementById('prompt')], ['link', $('genFrame').contentDocument.getElementById('link')], ['mood', $('mbLink')]]) if (e && e.value) (TYPED[k] = TYPED[k] || new Set()).add(e.value); }, 20);
    });
    const miss = [], ACT = require('../js/lib/actions'), did = (tool, args, more = {}) => require('../js/lib/state').logAdd(tmp, { at: Date.now(), type: 'did', tool: `morshed_${tool}`, args, by: 'mcp', character: null, ...more });
    const step = async (what, run, t, ...want) => {
      await page.evaluate(() => { HIT.length = 0; }); await run();
      await page.waitForFunction((x) => HIT.some((h) => h[0] === x), t, { timeout: 12000 }).catch(() => {});
      if (shots) await page.screenshot({ path: path.join(shots, `press-${what}.png`) });
      await page.waitForFunction(() => !AgentPointer.playing, null, { timeout: 15000 });
      const hit = await page.evaluate(() => HIT); for (const w of want) if (!hit.some((h) => h[0] === t && h[1].includes(w))) miss.push(`${what}: presses ${w}. Pressed: ${JSON.stringify(hit)}`);
    };
    const pip = { character: 'pip' };
    await step('move', () => call('morshed_parts', { ...pip, args: ['move', 'head', '--dx', '-40', '--dy', '0'] }), 'parts', 'data-name=head', 'data-key=x', '#save');
    await step('turn', () => call('morshed_parts', { ...pip, args: ['rotate', 'head', '--by', '8'] }), 'parts', 'data-name=head', 'data-key=rot');
    await step('rig', () => call('morshed_rig', { ...pip, args: ['pivot', 'armL', '200', '300'] }), 'rig', 'armL', '#jSave');
    await step('new', () => call('morshed_anim', { ...pip, args: ['new-state', 'hop', '--from', 'idle'] }), 'animate', '#aNew', 'data-state=hop');
    await step('key', () => call('morshed_anim', { ...pip, args: ['key', 'hop', 'head', '--at', '10', '--rotate', '12'] }), 'animate', 'data-state=hop', 'data-layer=head', 'data-sw=head|rotation');
    await step('node', () => call('morshed_behavior', { target: 'pip', args: ['node', 'add', 'nap'] }), 'behavior', '#bAddNode', '#bSave');
    // A picture being made: what was asked for is typed, then Generate is pressed. What you had typed comes back.
    await page.evaluate(() => { $('genFrame').contentDocument.getElementById('prompt').value = 'mine'; });
    await step('generate', () => ACT.record(tmp, { type: 'show', tab: 'generate', character: 'pip', making: 1, prompt: 'a small round friend', by: 'mcp' }), 'generate', '#prompt', '#gen');
    await step('link', () => did('source', ['https://example.com/a.png'], { ...pip, step: 'import' }), 'generate', '#link', '#linkGo');
    await step('mood', () => did('moodboard', ['add', 'https://example.com/b.png']), 'moodboard', '#mbLink', '#mbLinkGo');
    await step('assets', () => did('assets', ['add', 'hill.png']), 'assets', '#asAdd');
    await step('rules', () => did('project', ['set', 'rules']), 'project', '#pjTab-rules', 'data-rule=');
    await step('views', () => did('project', ['set', 'views']), 'project', '#pjTab-views', '#pjAddView');
    await step('scene', () => call('morshed_scenario', { args: ['new', 'hello'] }), 'scenarios', '#new');
    assert.deepStrictEqual(miss, []);
    const typed = await page.evaluate(() => Object.fromEntries(Object.entries(TYPED).map(([k, v]) => [k, [...v]]))), all = { prompt: 'a small round friend', link: 'https://example.com/a.png', mood: 'https://example.com/b.png' };
    for (const [k, v] of Object.entries(all)) { const l = (typed[k] || []).filter((x) => x !== 'mine'); assert(l.length > 4 && l.every((x) => v.startsWith(x)) && l.includes(v), `${k} is typed letter by letter: ${JSON.stringify(typed[k])}`); }
    assert.deepStrictEqual(await page.evaluate(() => [$('genFrame').contentDocument.getElementById('prompt').value, $('mbLink').value]), ['mine', '']);
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('agent presses: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
