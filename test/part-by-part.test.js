// What an agent draws is drawn on the stage as a person would: each part's outline, then its colour,
// one part after the other, in the view it's in; the ones still to come aren't there yet.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-bypart-'))), env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); return r.stdout; };
  go('init'); go('draw', 'mobarak'); go('build'); go('project', 'set', JSON.stringify({ name: 'T', ai: { mode: 'harness', harness: 'claude' } }), '--yes');
  const M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: path.join(tmp, 'morshed.config.js') });
  const call = async (name, args, bad) => { const r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.strictEqual(!!r.isError, !!bad, r.content[0].text); return r.content[0].text; };
  const box = (part, x, y, w, h, fill) => ({ part, new: false, parent: '', group: '', option: '', base_part: '', base_option: '', paths: [{ d: `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`, fill, stroke: '#221111', stroke_width: 4 }] });
  // Looking first says what there is to draw on; a view it doesn't have is the person's to decide.
  assert.match(await call('morshed_draw', { character: 'mobarak', view: 'front', look: true }), /hat/);
  assert.match(await call('morshed_draw', { character: 'mobarak', view: 'quarter', shapes: [box('hat', 1, 1, 9, 9, '#aa0000')] }, true), /[Aa]sk the person/);

  const pw = R.find('playwright-core', KIT);
  if (!pw) { console.log('part by part: ok (the page part skipped)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (x) => { o += x; const u = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (u) ok(u[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const g = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = []; g.setDefaultTimeout(15000); g.on('pageerror', (x) => errs.push(x.message));
    await g.goto(url); await g.waitForFunction(() => typeof cur !== 'undefined' && cur && AgentPointer.ready);
    await g.evaluate(() => { window.SEEN = []; setInterval(() => { const f = $('partsFrame').contentWindow; let h = null; try { h = [...f.eval('HELD')].map(([k, v]) => [k, v ? (v.fill > 0 ? 'fill' : 'line') : 'not yet']); } catch (e) { return; }
      const d = (document.querySelector('#agentPointer.on .say') || {}).textContent || '', tip = f.drawTip && f.drawTip(), k = JSON.stringify([d, tab, PARTS_VIEW, h, !!tip]); if (k !== SEEN.last) { SEEN.last = k; SEEN.push(JSON.parse(k)); } }, 25); });
    const text = await call('morshed_draw', { character: 'mobarak', view: 'front', shapes: [box('torso', 300, 480, 420, 400, '#3366aa'), box('hat', 330, 40, 360, 120, '#cc9922'), box('nose', 460, 300, 60, 60, '#aa2266')] });
    assert.match(text, /torso|hat/);
    await g.waitForFunction(() => SEEN.some((x) => x[4] && x[3].some((y) => y[1] === 'line')), null, { timeout: 12000 });
    if (process.env.SHOTS) { await g.waitForTimeout(250); await g.screenshot({ path: path.join(process.env.SHOTS, 'draw-line.png') }); }
    await g.waitForFunction(() => SEEN.length > 3 && !AgentPointer.playing && !$('partsFrame').contentWindow.eval('HELD.size'), null, { timeout: 30000 });
    const seen = await g.evaluate(() => [...SEEN]), lines = (p) => seen.filter((x) => x[3].some(([k, v]) => k === p && v === 'line'));
    for (const p of ['torso', 'hat', 'nose']) assert.ok(lines(p).length, `${p} is drawn line by line: ${JSON.stringify(seen).slice(0, 1500)}`);
    assert.ok(lines('torso').every((x) => x[3].some(([k, v]) => k === 'nose' && v === 'not yet')), 'the nose is still to come while the body is drawn');
    assert.ok(seen.every((x) => x[3].filter(([, v]) => v !== 'not yet').length <= 1), 'one at a time');
    assert.ok(seen.filter((x) => x[4]).every((x) => x[1] === 'parts' && /drawing/.test(x[0])), 'in Parts, and it says so');
    if (process.env.SHOTS) await g.screenshot({ path: path.join(process.env.SHOTS, 'draw-done.png') });
    // In another view: Parts goes there first.
    await g.evaluate(() => { SEEN.length = 0; });
    await call('morshed_draw', { character: 'mobarak', view: 'side', shapes: [box('sTorso', 320, 480, 380, 400, '#3366aa')] });
    await g.waitForFunction(() => SEEN.some((x) => x[4]) && !AgentPointer.playing, null, { timeout: 20000 });
    assert.ok((await g.evaluate(() => SEEN.filter((x) => x[4]).map((x) => x[2]))).every((v) => v === 'side'), 'drawn in the side view');
    // Your own hand on it stops the playing: everything is there at once.
    assert.strictEqual(await g.evaluate(() => $('partsFrame').contentWindow.eval('HELD.size')), 0);
    assert.match(await g.evaluate(async () => JSON.stringify(await (await fetch(U('/studio/mobarak/partset'))).json())), /cc9922/i); assert.deepStrictEqual(errs, []);
  } catch (e) { const p = browser.contexts()[0] && browser.contexts()[0].pages()[0]; if (p) console.error(await p.evaluate(() => JSON.stringify({ tab, cur: cur && cur.name, seen: SEEN.slice(-12), agl: AGL, place: AgentPointer.place, playing: AgentPointer.playing }))); throw e;
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('part by part: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
