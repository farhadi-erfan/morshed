// A view added to the project is added to the characters it has: in the drawing itself, so every tab has it,
// starting as a copy of the nearest view with what was changed by hand, and nothing already drawn changes.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-addviews-'))), env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); return r.stdout; };
  const views = (...n) => ({ views: { drawn: n.map((name) => ({ name, kind: name })) } });
  go('init'); go('draw', 'mobarak'); go('project', 'set', JSON.stringify({ name: 'T', ai: { mode: 'harness', harness: 'claude' }, ...views('front', 'side') }), '--yes');
  // One whose drawing has its own code (no list of views), one from the starter; one changed by hand.
  const N = require('../js/lib/newchar'), cfgFile = path.join(tmp, 'morshed.config.js'), C = require('../js/lib/config'); N.create(cfgFile, { name: 'pip' });
  const own = path.join(tmp, 'characters/pip/draw.py'), py = fs.readFileSync(own, 'utf8'); fs.writeFileSync(own, py.replace(/^VIEWS = .*$/m, "VIEWS = list(zip(('front', 'side'), ('front', 'side')))"));
  go('draw', 'pip'); go('parts', 'mobarak', 'move', 'hat', '--dx', '30'); go('parts', 'mobarak', 'hands', '--style', 'round'); go('rig', 'mobarak', 'pivot', 'armL', '30', '60'); go('build');
  const load = () => { delete require.cache[require.resolve(cfgFile)]; const cfg = C.load(cfgFile); return Object.fromEntries(cfg.characters.map((ch) => [ch.name, { ch, rig: C.readRig(ch) }])); };
  const was = load();
  // In words that fit any view's names.
  const plain = (rig, v, pre = '') => JSON.stringify(rig.views[v]).split(`"${pre}`).join('"');

  const M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: cfgFile });
  const call = async (name, args, bad) => { const r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.strictEqual(!!r.isError, !!bad, r.content[0].text); return r.content[0].text; };
  assert.match(await call('morshed_project', { action: 'set', settings: views('front', 'quarter', 'side') }), /They get those too/);
  assert.ok(!load().pip.rig.views.quarter, 'nothing before the person agrees');
  const said = JSON.parse(await call('morshed_project', { action: 'set', settings: views('front', 'quarter', 'side'), confirm: true }));
  assert.strictEqual(said.added.length, 2, JSON.stringify(said)); assert.match(said.added[0], /copy of front, to redraw/);
  const now = load();
  for (const n of ['mobarak', 'pip']) {
    for (const v of ['front', 'side']) assert.strictEqual(JSON.stringify(now[n].rig.views[v]), JSON.stringify(was[n].rig.views[v]), `${n}: ${v} is as it was`);
    assert.strictEqual(plain(now[n].rig, 'quarter', 'quarter_'), plain(now[n].rig, 'front'), `${n}: the new view looks like the front`);
    assert.match(go('parts', n, 'list', '--view', 'quarter'), /quarter_head/, 'Parts has it');
  }
  const hands = JSON.parse(fs.readFileSync(path.join(tmp, 'characters/mobarak/edits/expressions.json'), 'utf8')).handL;
  assert.ok(hands.options.fist.some((p) => p.startsWith('quarter_')) && hands.turn.some((t) => t.part === 'quarter_foreL'), 'its hands have their shapes and turn');
  go('build'); go('check');
  assert.deepStrictEqual(N.addViews(cfgFile), [], 'once');
  for (const tab of ['moodboard', 'assets', 'scenarios']) await call('morshed_agent_show', { tab });

  const pw = R.find('playwright-core', KIT);
  if (!pw) { console.log('add views: ok (the page part skipped)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (x) => { o += x; const u = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (u) ok(u[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const g = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = []; g.setDefaultTimeout(20000); g.on('console', (m) => m.type() === 'warning' && console.log(m.text())); g.on('pageerror', (x) => errs.push(x.message));
    await g.goto(url); await g.waitForFunction(() => typeof cur !== 'undefined' && cur && AgentPointer.ready);
    // The agent adds another view: the studio goes to the settings, then to the character, in that view.
    await g.evaluate(() => { window.WENT = []; setInterval(() => { const w = `${tab} ${tab === 'project' ? PROJECT_AT : ''}`; if (WENT[WENT.length - 1] !== w) WENT.push(w); }, 30); });
    await call('morshed_project', { action: 'set', settings: views('front', 'quarter', 'side', 'back'), confirm: true });
    await g.waitForFunction(() => tab === 'parts' && $('partsFrame').contentWindow.eval('curView()') === 'back', null, { timeout: 15000 }).catch(async (e) => { throw new Error(JSON.stringify(await g.evaluate(() => [WENT, tab, cur.name, AGL, $('pView').textContent, $('partsFrame').contentDocument.body.innerText.slice(0, 300), $('say') && $('say').textContent]))); });
    assert.ok((await g.evaluate(() => WENT)).includes('project views'), JSON.stringify(await g.evaluate(() => WENT)));
    if (process.env.SHOTS) { await g.waitForTimeout(1500); await g.screenshot({ path: path.join(process.env.SHOTS, 'addview.png') }); }
    // A picture of a view there is goes to it; one of a view there isn't asks you first, once for all the steps.
    const steps = (v, pick) => g.evaluate(([v, pick]) => { window.DONE = null; const m = { steps: [] }; runActions([...(pick ? [{ do: 'use', character: 'mobarak', view: v }] : []), { do: 'ask', area: 'parts', character: 'mobarak', view: v, message: 'draw it from the picture' }], m).then(() => { window.DONE = m.steps; }, (e) => { window.DONE = [String(e)]; }); }, [v, pick]);
    const asked = async () => { const t = JSON.parse(await call('morshed_agent_wait', { seconds: 20 })).pop(); await call('morshed_agent_claim', { id: t.id }); await call('morshed_agent_fail', { id: t.id, error: 'enough' }); await g.waitForFunction(() => window.DONE); return t.input; };
    await steps('quarter'); let t = await asked(); assert.match(t.prompt, /quarter_head/); assert.strictEqual(t.about.view, 'quarter');
    await g.evaluate(async (b) => { const r = await fetch(U('/studio/project'), { method: 'POST', body: b }); if (!r.ok) throw new Error(await r.text()); }, JSON.stringify({ settings: views('front', 'side'), confirm: true }));
    const drawn = async () => (await g.evaluate(async () => (await (await fetch(U('/studio/project'))).json()).views.map((v) => v.name))).join();
    assert.ok((await g.evaluate(() => viewsIn('mobarak'))).includes('quarter')); await g.evaluate(() => { viewsIn = async () => ['front', 'side']; }); // (it keeps the one it was given)
    await steps('quarter'); await g.waitForSelector('dialog.win[open]'); assert.match(await g.textContent('dialog.win[open]'), /Add a three-quarter view\?/);
    if (process.env.SHOTS) await g.screenshot({ path: path.join(process.env.SHOTS, 'askview.png') });
    await g.click('dialog.win[open] .wx'); await g.waitForFunction(() => window.DONE); assert.match((await g.evaluate(() => DONE)).join(), /Nothing was drawn/); assert.strictEqual(await drawn(), 'front,side', 'not added without a yes');
    await steps('quarter'); await g.click('dialog.win[open] >> text=Use it for Front'); t = await asked(); assert.strictEqual(t.about.view, 'front'); assert.match(t.prompt, /drawn as the front view/); assert.strictEqual(await drawn(), 'front,side');
    await steps('quarter'); await g.click('dialog.win[open] >> text=Add the view'); t = await asked(); assert.strictEqual(t.about.view, 'quarter'); assert.strictEqual(await drawn(), 'front,quarter,side');
    assert.match(await call('morshed_reference', { character: 'mobarak', view: 'upQuarter' }, true), /Ask the person/);
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('add views: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
