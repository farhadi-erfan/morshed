// The assistant's edits are played in the studio (editor/agent-pointer.js): to the tab, the part
// in its list, then the change itself moves from how it was; the next edit waits for it.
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
    // What it passes over, and where the head and its key stand on the way.
    await page.evaluate(() => {
      window.SAW = []; let last = '';
      setInterval(() => {
        const e = document.getElementById('agentPointer'); if (!e || !e.classList.contains('on')) return;
        const m = new DOMMatrix(getComputedStyle(e).transform), x = m.e, y = m.f, at = (d, px, py) => { const t = d.elementFromPoint(px, py); return t ? (t.closest('[data-name]') || t.closest('[data-layer]') || t.closest('[data-tab]') || t) : null; };
        let t = at(document, x, y); if (t && t.tagName === 'IFRAME') { const r = t.getBoundingClientRect(); t = at(t.contentDocument, x - r.left, y - r.top); }
        const k = t ? t.dataset.name ? `row ${t.dataset.name}` : t.dataset.layer ? `layer ${t.dataset.layer}` : t.dataset.tab ? `tab ${t.dataset.tab}` : t.id || t.tagName : '';
        if (k !== last) { last = k; SAW.push(k); }
      }, 30);
      window.AT = []; setInterval(() => { try { const p = $('partsFrame').contentWindow.partPoint('head'); if (p && tab === 'parts') AT.push(Math.round(p.x)); } catch (e) { /* loading */ } }, 30);
    });
    const shots = process.env.SHOTS, shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
    const played = () => page.waitForFunction(() => !AgentPointer.playing, null, { timeout: 12000 });
    await page.waitForFunction(() => AgentPointer.ready); await page.waitForTimeout(500);
    await call('morshed_parts', { character: 'pip', args: ['move', 'head', '--dx', '60', '--dy', '0'] });
    await page.waitForFunction(() => tab === 'parts', null, { timeout: 6000 }); await page.waitForTimeout(1500); await shot('parts-row');
    // The next edit waits until this one has been shown.
    const held = await call('morshed_parts', { character: 'pip', args: ['rotate', 'head', '--by', '20'] }); assert(held > 600, `waited ${held} ms`);
    const doing = (w) => page.waitForFunction((x) => AgentPointer.place && (AgentPointer.place.args || [])[0] === x && AgentPointer.playing, w, { timeout: 8000 });
    await doing('rotate'); await played();
    await page.evaluate(() => { AT.length = 0; }); await call('morshed_parts', { character: 'pip', args: ['move', 'head', '--dx', '-80', '--dy', '0'] }); await doing('move'); await page.waitForFunction(() => document.querySelector('#agentPointer.drag'), null, { timeout: 8000 }); await page.waitForTimeout(250); await shot('parts-drag'); await played();
    const saw = await page.evaluate(() => SAW); assert(saw.includes('tab parts') && saw.includes('row head') && saw.indexOf('tab parts') < saw.indexOf('row head'), `tab, then the part in its list: ${saw}`);
    const xs = await page.evaluate(() => [...new Set(AT.filter((x) => x === x))]); assert(xs.length > 6, `the head moves across, not in one jump: ${xs}`);
    // A key: its animation, its row, and the arm swings there.
    await page.evaluate(() => { SAW.length = 0; });
    await call('morshed_anim', { character: 'pip', args: ['key', 'idle', 'armL', '--at', '0.5t', '--rot', '70'] });
    await page.waitForFunction(() => tab === 'animate' && AgentPointer.playing, null, { timeout: 8000 });
    await page.waitForFunction(() => document.querySelector('#agentPointer.drag'), null, { timeout: 9000 }); await shot('animate-drag');
    const arm = () => page.evaluate(() => document.querySelector('#aHold .p-armL').getAnimations().some((a) => a.effect && a.effect.composite === 'add')); assert(await arm(), 'the arm swings from how it was');
    assert(!(await page.$('#agentVeil')), 'nothing of Parts is left over it');
    await played(); const rows = await page.evaluate(() => SAW); assert(rows.includes('layer armL'), `its row in the timeline: ${rows}`);
    assert(Math.abs(await page.evaluate(() => A.t) - 0.5) < 0.02, 'at the key');
    // Pointing something out, in words, with a circle.
    await call('morshed_agent_show', { tab: 'animate', character: 'pip', part: 'head', mark: 'circle', words: 'this tilts too far' });
    await page.waitForSelector('#agentMark', { state: 'attached', timeout: 9000 }); await page.waitForTimeout(700); await shot('circle');
    assert(/this tilts too far/.test(await page.evaluate(() => document.querySelector('#agentPointer .say').textContent)));
    // At once: nothing waits, nothing is played.
    await page.evaluate(() => { $('asstPace').value = 'instant'; $('asstPace').onchange(); }); await page.waitForTimeout(400);
    await call('morshed_parts', { character: 'pip', args: ['move', 'head', '--dx', '-10', '--dy', '0'] });
    const quick = await call('morshed_parts', { character: 'pip', args: ['move', 'head', '--dx', '5', '--dy', '0'] }); assert(quick < 2500, `at once: ${quick} ms`);
    assert.deepStrictEqual(errs, []);
    console.log('agent moves: ok');
  } catch (e) { const p = browser.contexts()[0] && browser.contexts()[0].pages()[0]; if (p) console.error(await p.evaluate(() => JSON.stringify({ tab, at: AgentPointer.place, playing: AgentPointer.playing, t: A.t, state: A.state, paused: AGL && AGL.paused, touched: Date.now() - TOUCHED }))); throw e;
  } finally { await browser.close(); ed.kill(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(process.exitCode || 0); }, 300); }
})().catch((e) => { console.error(e); process.exit(1); });
