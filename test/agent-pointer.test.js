// The assistant's pointer goes to what an agent or a command is working on, in
// every tab, and never takes a click. In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('agent pointer: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-point-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip', 'bob']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE;
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('build'); await go('scenario', 'new', 'intro'); await go('project', 'set', '{"description":"Friends"}');
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    const L = require('../js/lib/agentlive');
    const did = (tool, character, ...args) => L.record(tmp, tool, { character, args }, true);
    const shots = process.env.SHOTS;
    // Where it is, what it says, and what's under it.
    const see = async (text, what, near) => {
      try { await page.waitForFunction((x) => { const e = document.getElementById('agentPointer'); return e && e.classList.contains('on') && e.querySelector('.say').textContent.includes(x); }, text, { timeout: 9000 }); }
      catch (e) { assert.fail(`${what}: ${await page.evaluate(() => { const x = document.getElementById('agentPointer'); return `${x && x.className} "${x && x.innerText}" ${JSON.stringify(AgentPointer.place)} at ${tab}`; })}`); }
      await page.waitForTimeout(1300);
      // It goes from spot to spot as it plays an edit: read it when it has come to rest on this one.
      if (near) await page.waitForFunction((sel) => {
        const e = document.getElementById('agentPointer'), m = new DOMMatrix(getComputedStyle(e).transform), to = new DOMMatrix(e.style.transform), t = document.querySelector(sel); if (!t) return false;
        const r = t.getBoundingClientRect();
        return Math.hypot(m.e - to.e, m.f - to.f) < 1 && m.e >= r.left - 2 && m.e <= r.right + 2 && m.f >= r.top - 2 && m.f <= r.bottom + 2;
      }, near, { timeout: 6000, polling: 30 }).catch(() => {}); // not there in time: said below, with where it is
      const p = await page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.getElementById('agentPointer')).transform); return { x: m.e, y: m.f }; });
      if (shots) await page.screenshot({ path: path.join(shots, `${what.replace(/\W+/g, '-')}.png`) });
      if (near) { const ok = await page.evaluate(([q, sel]) => { const r = document.querySelector(sel).getBoundingClientRect(); return q.x >= r.left - 2 && q.x <= r.right + 2 && q.y >= r.top - 2 && q.y <= r.bottom + 2; }, [p, near]); assert.ok(ok, `${what}: at ${JSON.stringify(p)}, not on ${near}`); }
      return p;
    };
    await page.evaluate(() => pickByName('pip', 'behavior'));
    did('morshed_parts', 'pip', 'label', 'head', 'Head');
    const a = await see('naming', 'a part', '#partsFrame');
    const want = await page.evaluate(() => { const f = $('partsFrame'), r = f.getBoundingClientRect(), p = f.contentWindow.partPoint('head'); return { x: r.left + p.x, y: r.top + p.y }; });
    assert.ok(Math.hypot(a.x - want.x, a.y - want.y) < 4, `on the head: ${JSON.stringify([a, want])}`);
    did('morshed_rig', 'pip', 'pivot', 'head', '1', '2'); await see('joint', 'a joint', '#jHold .p-head');
    did('morshed_anim', 'pip', 'key', 'idle', 'head'); await see('animating', 'an animation', '#aHold .p-head');
    did('morshed_behavior', 'pip', 'add'); await see('behavior', 'the behavior', '#tab-behavior');
    // Commands too, and whose they are.
    process.env.CLAUDECODE = env.CLAUDECODE = '1';
    await go('source', 'generate', '.morshed/work/characters/pip'.replace('.morshed/work/', ''), '--provider', 'placeholder', '--count', '1', '--prompt', 'a hat');
    await see('Assistant: working on pictures', 'a picture', '#genFrame');
    await go('label', 'scenario', 'intro', 'The start'); await see('scenario', 'a scenario', '#scFrame');
    // You're busy somewhere else (going there would pause it): it points at the tab, and lets clicks through.
    await page.evaluate(async () => { TOUCHED = Date.now() + 5000; await show('project'); });
    did('morshed_parts', 'pip', 'label', 'head', 'Head');
    await see('naming', 'work in another tab', '[data-tab="parts"]');
    await page.evaluate(async () => { TOUCHED = Date.now() + 5000; await show('parts'); });
    did('morshed_parts', 'bob', 'label', 'head', 'Head'); await see('(Bob)', 'work on another character', '#char');
    // Paused: gone.
    await page.evaluate(() => pickByName('pip', 'parts')); did('morshed_parts', 'pip', 'label', 'head', 'Head'); await see('naming', 'again');
    await page.evaluate(() => agentToggle());
    await page.waitForFunction(() => !document.getElementById('agentPointer').classList.contains('on'), null, { timeout: 3000 });
    console.log('agent pointer: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
