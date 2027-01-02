// The assistant's edits in Rig, Behavior and Scenarios are played too (editor/agent-pointer.js mover):
// a joint travels, steps of a behavior slide and appear, actors and keys move on the stage and the timeline.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('agent moves: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-moves-'))), cf = path.join(tmp, 'morshed.config.js');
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
    const shots = process.env.SHOTS, shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
    const played = () => page.waitForFunction(() => !AgentPointer.playing, null, { timeout: 15000 });
    const moving = (t) => page.waitForFunction((x) => tab === x && document.querySelector('#agentPointer.drag'), t, { timeout: 12000 });
    await page.waitForFunction(() => AgentPointer.ready); await page.waitForTimeout(500);
    // Each place, sampled all along.
    await page.evaluate(() => {
      window.GOT = {}; const put = (k, v) => { const l = GOT[k] = GOT[k] || []; if (v != null && l[l.length - 1] !== v) l.push(v); };
      const on = (k, f) => { try { put(k, f()); } catch (e) { /* loading */ } };
      setInterval(() => {
        if (!document.querySelector('#agentPointer.drag')) return;
        on('joint', () => tab === 'rig' ? +(+document.querySelector('#jHold .pv[data-part="armL"]').getAttribute('cx')).toFixed(2) : null);
        on('fresh', () => tab === 'behavior' ? +(+document.querySelector('#bGraph [data-node="nap"]').style.opacity || 1).toFixed(2) : null);
        const d = $('scFrame').contentDocument;
        on('stage', () => tab === 'scenarios' ? Math.round(d.getElementById('mon').contentDocument.querySelector('[data-actor="pip"]').getBoundingClientRect().left) : null);
        on('clip', () => tab === 'scenarios' ? Math.round(parseFloat([...d.querySelectorAll('[data-clip]')].pop().style.left)) : null);
      }, 25);
    });
    // Rig: the joint goes from where it was to where it is, and nothing is left unsaved.
    const pv = JSON.parse(JSON.stringify(await page.evaluate(async () => (await (await fetch(U('/studio/pip'))).json()).pivots.armL)));
    await call('morshed_rig', { character: 'pip', args: ['pivot', 'armL', String(pv[0] + 12), String(pv[1] + 5)] });
    await moving('rig'); await shot('rig'); await played();
    const joint = await page.evaluate(() => [GOT.joint, J.pivots.armL, J.dirty, $('jSave').disabled]);
    assert(joint[0].length > 5 && Math.abs(joint[0][0] - pv[0]) < 4, `the joint travels: ${joint[0]}`);
    assert(Math.abs(joint[1][0] - pv[0] - 12) < 0.02 && !joint[2] && joint[3], JSON.stringify(joint));
    // Behavior: a step that wasn't there appears, and is the one picked.
    await call('morshed_behavior', { target: 'pip', args: ['node', 'add', 'nap'] });
    await moving('behavior'); await shot('behavior'); await played();
    const beh = await page.evaluate(() => [GOT.fresh, BV.at, BV.sel, $('bSave').textContent, document.querySelector('#bGraph [data-node="nap"]').style.opacity]);
    assert(beh[0].length > 5, `it appears bit by bit: ${beh[0]}`); assert.deepStrictEqual(beh.slice(1), [null, { node: 'nap' }, 'Save', '']);
    // Scenarios: the actor walks across from where it stood; a clip slides along the timeline.
    await go('scenario', 'new', 'hello'); await go('scenario', 'actor', 'hello', 'add', 'pip');
    await page.evaluate(() => show('scenarios')); await page.waitForFunction(() => { try { return $('scFrame').contentDocument.getElementById('mon').contentDocument.querySelector('[data-actor="pip"]') && !AgentPointer.playing; } catch (e) { return false; } }, null, { timeout: 15000 });
    await page.waitForTimeout(3000); await page.evaluate(() => { GOT.stage = []; GOT.clip = []; });
    await call('morshed_scenario', { args: ['actor', 'hello', 'set', 'pip', '--x', '300'] });
    await moving('scenarios'); await shot('scenario'); await played();
    const st = await page.evaluate(() => GOT.stage); assert(st.length > 5, `the actor moves across the stage: ${st}`);
    await call('morshed_scenario', { args: ['clip', 'hello', 'pip', '1', 'idle'] }); await played(); await page.evaluate(() => { GOT.clip = []; });
    await call('morshed_scenario', { args: ['clip', 'hello', 'pip', '--move', '1', '--to', '2.5'] }); await moving('scenarios'); await shot('clip'); await played();
    const cl = await page.evaluate(() => GOT.clip); assert(cl.length > 5 && cl[cl.length - 1] > cl[0] + 30, `the clip slides: ${cl}`);
    assert.deepStrictEqual(errs, []);
    console.log('agent moves, other tabs: ok');
  } catch (e) { const p = browser.contexts()[0] && browser.contexts()[0].pages()[0]; if (p) console.error(await p.evaluate(() => JSON.stringify({ tab, at: AgentPointer.place, playing: AgentPointer.playing, got: window.GOT, t: A.t, state: A.state, paused: AGL && AGL.paused, touched: Date.now() - TOUCHED }))); throw e;
  } finally { await browser.close(); ed.kill(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(process.exitCode || 0); }, 300); }
})().catch((e) => { console.error(e); process.exit(1); });
