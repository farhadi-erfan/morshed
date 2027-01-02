// The assistant open beside each tab, in windows of several sizes: it covers nothing, and
// the stage keeps its room. In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('assistant room: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-room-'))), cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  for (const a of [['build'], ['project', 'set', '{"description":"Friends"}']]) cp.execFileSync(process.execPath, [BIN, ...a], { cwd: tmp });
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 800 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => asstOpen());
    for (const width of [1500, 1300, 1000, 900]) {
      await page.setViewportSize({ width, height: 800 });
      for (const t of ['project', 'moodboard', 'assets', 'generate', 'parts', 'rig', 'animate', 'behavior', 'scenarios']) {
        await page.evaluate((x) => show(x), t);
        if (t === 'parts') await page.waitForFunction(() => { const d = $('partsFrame').contentDocument; return d && d.getElementById('wrap') && d.getElementById('wrap').clientWidth; }, null, { timeout: 15000 });
        await page.waitForTimeout(120);
        const at = await page.evaluate((x) => {
          const a = $('asst').getBoundingClientRect(), s = $('tab-' + x).getBoundingClientRect();
          const stage = { parts: () => $('partsFrame').contentDocument.getElementById('wrap'), rig: () => document.querySelector('#tab-rig .stage'), animate: () => document.querySelector('#tab-animate .acol'), behavior: () => document.querySelector('#tab-behavior .acol') }[x];
          const cut = [...$('asst').querySelectorAll('button, select, textarea')].filter((e) => e.offsetWidth && (e.getBoundingClientRect().right > a.right + 1)).map((e) => e.id || e.textContent);
          return { covers: Math.round(s.right - a.left), out: Math.round(a.right - innerWidth), stage: stage ? Math.round(stage().getBoundingClientRect().width) : null, cut };
        }, t);
        const what = `${t} at ${width}: ${JSON.stringify(at)}`;
        assert.ok(at.covers <= 0 && at.out <= 0, `the assistant covers ${what}`);
        assert.ok(at.stage === null || at.stage >= 200, `too little room for ${what}`);
        assert.deepStrictEqual(at.cut, [], `cut off in ${what}`);
        if (process.env.SHOTS && ['parts', 'animate'].includes(t)) await page.screenshot({ path: path.join(process.env.SHOTS, `room-${width}-${t}.png`) });
      }
    }
    console.log('assistant room: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
