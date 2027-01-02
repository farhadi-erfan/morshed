// What Parts shows and can undo: a shape coloured in Animate, and expressions linked and detached.
// In a real page; needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('parts more: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-more-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  for (const name of ['pip']) require('../js/lib/newchar').create(cf, { name });
  const env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k]; // a person's commands
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('build');
  await go('project', 'set', '{"description":"Friends"}'); // set up: its first-time window would hold the studio where it is
  const rig = JSON.parse(fs.readFileSync(path.join(tmp, 'characters/pip/pip.rig.json'), 'utf8'));
  // Behind the part it hangs from, when it's alone there; and between two layers of another limb.
  const rows = async () => (await go('parts', 'pip', 'list')).split('\n').reduce((o, l) => { const m = l.match(/^\s+(\w+)\s.*layer ([\d,]+)/); return m ? { ...o, [m[1]]: m[2].split(',').map(Number) } : o; }, {});
  const was0 = await rows(); assert(was0.foreL[0] < was0.armL[0]);
  await go('parts', 'pip', 'order', 'foreL', '--front'); assert((await rows()).foreL[0] > (await rows()).armL[0], 'in front of the arm it hangs from');
  await go('parts', 'pip', 'order', 'foreL', '--back'); assert((await rows()).foreL[0] < (await rows()).armL[0], 'and behind it again');
  await go('parts', 'pip', 'order', 'armR', '--between', 'legL,shinL'); { const r = await rows(); assert(r.legL[0] < r.armR[0] && r.armR[0] < r.shinL[0], JSON.stringify(r)); }
  await assert.rejects(go('parts', 'pip', 'order', 'armR', '--between', 'shinL,legL'), /isn't behind/);
  { const said = await go('build'); assert(!/between layers/.test(said), said); }
  // As one project file: edits are laid out and saved back around every command.
  await go('migrate', '--out', 'art.barare');
  for (const f of ['characters', 'morshed.config.js', 'morshed-build']) fs.rmSync(path.join(tmp, f), { recursive: true, force: true });
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => show('parts'));
    await page.waitForFunction(() => { const f = document.getElementById('partsFrame'); return f && f.contentWindow && f.contentWindow.document.querySelector('#layers .ly.src'); }, null, { timeout: 15000 });
    const parts = () => page.frame({ url: /\/parts|\/edit/ });
    const settled = () => parts().waitForFunction(() => typeof LY !== 'undefined' && LY.tree && layout.length && $('save').disabled, null, { timeout: 15000 });
    await settled();
    // One shape coloured in Animate shows on this stage, and only that shape.
    const PT = require('../js/lib/paint'), all = PT.list(rig);
    const run = 'vest', at = all.vest.filter((p) => /^#/.test(p.fill || '')).sort((a, b) => b.area - a.area)[0].i;
    const sent = await page.evaluate(async ([f, i, p]) => { const r = await fetch(U('/studio/pip/edits/paint'), { method: 'POST', body: JSON.stringify({ palette: {}, paths: { [f]: { [i]: { fill: '#12ab34', was: { fill: p.fill, stroke: p.stroke, width: p.width } } } } }) }); return r.ok ? '' : r.text(); }, [run, at, all[run][at]]);
    assert.strictEqual(sent, '');
    await page.reload(); await page.waitForFunction(() => typeof cur !== 'undefined' && cur); await page.evaluate(() => show('parts'));
    await page.waitForFunction(() => { const f = document.getElementById('partsFrame'); return f && f.contentWindow && f.contentWindow.document.querySelector('#layers .ly.src'); }, null, { timeout: 15000 }); await settled();
    const green = await parts().waitForFunction((f) => { const c = $('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x12) < 4 && Math.abs(d[i + 1] - 0xab) < 4 && Math.abs(d[i + 2] - 0x34) < 4) n++; return n > 20 && LY.tree.paints[f] ? n : false; }, run, { timeout: 8000 });
    assert(await green.jsonValue() > 20);
    // The usual look, and an expression detached from its source: Undo and Redo go back and forth.
    const g = 'mouth';
    const groups = async () => { const x = JSON.parse(await go('parts', 'pip', 'expressions', 'list', '--json')); return (x.groups || x)[g]; };
    const first = await groups(), other = Object.keys(first.options).find((o) => o !== first.default);
    const until = async (f, what) => { for (let i = 0; i < 40; i++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 200)); } assert.fail(`${what}: ${await parts().evaluate(() => $('status').textContent)}`); };
    const linked = () => parts().evaluate(([a, b]) => lookNode(a, b).expr.loose !== true, [g, other]);
    const was = await linked();
    await parts().evaluate(([a, b, on]) => { selectLook(a, b); return setLink({ group: a, option: b }, !on); }, [g, other, was]);
    await until(async () => (await linked()) !== was, 'changed');
    await parts().evaluate(() => undo()); await until(async () => (await linked()) === was, 'undone');
    await parts().evaluate(() => undo(true)); await until(async () => (await linked()) !== was, 'redone');
    await parts().evaluate(() => undo()); await until(async () => (await linked()) === was, 'undone again');
    assert.strictEqual(await parts().evaluate(() => past.length), 0);
    // Dropped in Layers between two layers of a leg, and saved: it stays there.
    await parts().evaluate(() => { const all = [], w = (n) => { all.push(n); n.children.forEach(w); }; w(LY.tree.views[curView()]); const at = (n) => all.find((x) => x.name === n); restack(at('armL'), at('shinR'), false, true); });
    await parts().click('#save');
    await until(async () => { const r = await rows(); return r.legR[0] < r.armL[0] && r.armL[0] < r.shinR[0]; }, 'between the leg and the shin');
    // (The other arm is in the other leg: both stay where they were put.) The status says so once every tab has it.
    await until(() => parts().evaluate(() => /^Saved, in every tab/.test($('status').textContent)), 'saved in every tab');
    assert(!/can\u2019t be drawn/.test(await parts().evaluate(() => $('status').textContent)));
    console.log('parts more: ok');
  } finally { await browser.close(); ed.kill(); await new Promise((ok) => setTimeout(ok, 300)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
