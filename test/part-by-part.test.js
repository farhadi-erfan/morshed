// A drawing an agent is making shows part by part: each part it sends comes onto the stage, with the
// rest of the old look faint; the answer then needs only what wasn't sent, and is the whole drawing.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-bypart-'))), env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); return r.stdout; };
  go('init'); go('draw', 'mobarak'); go('build'); go('project', 'set', JSON.stringify({ name: 'T', ai: { mode: 'harness', harness: 'claude' } }), '--yes');
  const AG = require('../js/lib/agent'), M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: path.join(tmp, 'morshed.config.js') });
  const call = async (name, args, bad) => { const r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.strictEqual(!!r.isError, !!bad, r.content[0].text); return r.content[0].text; };
  const box = (part, x, y, w, h, fill) => ({ part, new: false, parent: '', group: '', option: '', base_part: '', base_option: '', paths: [{ d: `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`, fill, stroke: '#221111', stroke_width: 4 }] });
  const rest = { reply: 'Drawn.', changed: [], transforms: [], restyles: [], key_shapes: [], splits: [] };
  // Only a drawing task takes parts as it goes.
  AG.enable(tmp); const other = AG.submit(tmp, 'chat', { prompt: 'x', schema: {}, name: 'morshed_change' }, 'other'); await call('morshed_agent_claim', { id: other });
  assert.match(await call('morshed_agent_progress', { id: other, message: 'a', json: { shapes: [box('hat', 1, 1, 9, 9, '#aa0000')] } }, true), /only a drawing task/); AG.stop(tmp, other);

  const pw = R.find('playwright-core', KIT);
  if (!pw) { console.log('part by part: ok (the page part skipped)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (x) => { o += x; const u = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (u) ok(u[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const g = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = []; g.setDefaultTimeout(15000); g.on('pageerror', (x) => errs.push(x.message));
    await g.goto(url); await g.waitForFunction(() => typeof cur !== 'undefined' && cur && AgentPointer.ready);
    await g.evaluate(async () => { await asstOpen('parts'); await show('parts'); await pOpen(); });
    await g.fill('#pChatIn', 'draw a box person'); await g.evaluate(() => { $('pChatSend').onclick(); });
    const t = JSON.parse(await call('morshed_agent_wait', { seconds: 20 })).pop(); assert.match(t.input.prompt, /let them see it drawn/); assert.strictEqual(t.input.schema.required.includes('shapes'), true);
    await call('morshed_agent_claim', { id: t.id });
    const title = (re) => g.waitForFunction((x) => !$('pPreview').hidden && new RegExp(x).test($('pPrevTitle').textContent), re);
    await call('morshed_agent_progress', { id: t.id, message: 'the body', json: { shapes: [box('torso', 300, 480, 420, 400, '#3366aa')] } }); await title('Drawing \\(Front\\): 1 part so far');
    assert.ok(await g.locator('#pPrevYes').isHidden(), 'nothing to apply yet');
    await g.waitForFunction(() => DRAWN.has('torso'));
    assert.deepStrictEqual(await g.evaluate(() => [$('pPrevArt').querySelector('[data-part="torso"]').style.opacity, $('pPrevArt').querySelector('[data-part="hat"]').style.opacity]), ['', '0.12'], 'the old look is faint');
    await call('morshed_agent_progress', { id: t.id, message: 'the hat', json: { shapes: [box('hat', 330, 40, 360, 120, '#cc9922')] } }); await title('2 parts so far');
    await g.waitForFunction(() => /the hat/.test((document.querySelector('#agentPointer.on .say') || {}).textContent));
    if (process.env.SHOTS) { await g.waitForTimeout(700); await g.screenshot({ path: path.join(process.env.SHOTS, 'bypart.png') }); }
    await call('morshed_agent_progress', { id: t.id, message: 'the side', json: { shapes: [box('sTorso', 320, 480, 380, 400, '#3366aa')] } }); await title('Drawing \\(Side\\): 3 parts');
    // Sent all at once, they still come on one after the other, with the pointer on each.
    await g.evaluate(() => { window.SEEN = []; new MutationObserver(() => { const d = document.querySelector('#agentPointer .say').textContent, n = [...$('pPrevArt').querySelectorAll('g.chg')].filter((x) => x.style.opacity === '0').length; if (d !== (SEEN[SEEN.length - 1] || [])[0]) SEEN.push([d, n]); }).observe(document.querySelector('#agentPointer .say'), { childList: true, characterData: true, subtree: true }); });
    for (const [i, p] of ['nose', 'earL', 'earR', 'browL'].entries()) await call('morshed_agent_progress', { id: t.id, message: 'x', json: { shapes: [box(p, 340 + i * 60, 260, 50, 50, '#aa2266')] } });
    await g.waitForFunction(() => $('pPrevArt').querySelectorAll('g.chg').length >= 6 && ![...$('pPrevArt').querySelectorAll('g.chg')].some((x) => x.style.opacity === '0' || x.style.clipPath), null, { timeout: 15000 });
    const seen = await g.evaluate(() => SEEN); assert.ok(seen.length >= 4, JSON.stringify(seen)); assert.ok(seen.some(([, n]) => n >= 1), 'some are still to come while one is drawn');
    // The answer leaves out what was sent, and redraws one of them.
    await call('morshed_agent_complete', { id: t.id, json: { ...rest, shapes: [box('hat', 330, 40, 360, 120, '#118833'), box('head', 340, 160, 340, 300, '#eebb99')] } });
    await title("assistant's proposal \\(Front"); assert.ok(await g.locator('#pPrevYes').isVisible());
    const prop = await g.evaluate(() => PPROP.summary); assert.strictEqual(prop.filter((x) => /^redraw/.test(x)).length, 8, prop.join());
    assert.match(await g.evaluate(() => PPROP.set.svgs.hat), /#118833/); assert.deepStrictEqual(errs, []);
    // One that fails leaves no half drawing behind.
    await g.click('#pPrevNo'); await g.fill('#pChatIn', 'again'); await g.evaluate(() => { $('pChatSend').onclick(); });
    const u = JSON.parse(await call('morshed_agent_wait', { seconds: 20 })).pop(); await call('morshed_agent_claim', { id: u.id });
    await call('morshed_agent_progress', { id: u.id, message: 'x', json: { shapes: [box('hat', 330, 40, 360, 120, '#cc9922')] } }); await title('1 part so far'); await call('morshed_agent_fail', { id: u.id, error: 'no' });
    await g.waitForFunction(() => $('pPreview').hidden);
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('part by part: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
