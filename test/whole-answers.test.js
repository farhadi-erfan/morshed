// An assistant's whole redraw comes through whole: every part, in every view, none cropped to the
// old part's box; the preview has its own Apply and Discard; what you send after waking your agent
// wakes it again; and new characters and pictures are shown one by one.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-whole-'))), env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); return r.stdout; };
  go('init'); go('draw', 'mobarak'); go('build'); go('project', 'set', JSON.stringify({ name: 'T', ai: { mode: 'harness', harness: 'claude' } }), '--yes');
  const C = require('../js/lib/config'), A = require('../js/lib/assistant'), PA = require('../js/lib/partassist'), PE = require('../js/lib/partedits'), OPS = require('../js/lib/ops'), AG = require('../js/lib/agent');
  const cf = path.join(tmp, 'morshed.config.js'), cfg = C.load(cf), ch = cfg.characters[0], d = path.dirname(ch.rig), su = C.setupFor(cfg, ch);
  const { ctx, state } = PA.context(d, ch, C.readRig(ch), 'front', su);
  assert.ok(ctx.others.length && ctx.others.every((p) => p.view !== 'front'), 'the other view is offered too'); assert.match(A.partsPrompt(ctx, 'x', []), /other views' parts/);
  // Every part of both views, each drawn bigger than its old box.
  const names = [...ctx.parts, ...ctx.others].filter((p) => p.box[2] && !p.of).map((p) => p.name), big = (n, i) => ({ part: n, new: false, parent: '', group: '', option: '', base_part: '', base_option: '', paths: [{ d: `M100 ${100 + i} L600 100 L600 900 L100 900 Z`, fill: '#aa3344', stroke: '#221111', stroke_width: 4 }] });
  const raw = { reply: 'all', changed: [], transforms: [], restyles: [], shapes: names.map(big), key_shapes: [], splits: [] };
  const n = A.partsNormalize(raw, ctx), p = PA.propose(n, d, state, su);
  assert.ok(names.length > 20 && n.shapes.length === names.length, `${n.shapes.length} of ${names.length}`); assert.deepStrictEqual(n.notes, []);
  assert.deepStrictEqual(Object.keys(p.previews), ['front', 'side']); assert.strictEqual(p.view, 'front');
  const t = names[0], box = p.set.parts.parts[t].box; assert.ok(box[0] <= 98 && box[0] + box[2] >= 602 && box[3] >= 800, String(box));
  for (const e of p.preview.entries) { const f = e[0].split('|').pop(), vb = p.preview.svgs[f] && /viewBox="([^"]+)"/.exec(p.preview.svgs[f])[1].split(' ').map(Number); if (vb) assert.ok(Math.abs(vb[0] - e[1]) < 0.2 && Math.abs(vb[1] - e[2]) < 0.2, `${f} sits where it's drawn`); }
  // More than it takes is said, not dropped in silence.
  assert.match(A.partsNormalize({ ...raw, shapes: [{ ...big(t, 0), paths: Array(230).fill(big(t, 0).paths[0]) }] }, ctx).notes.join(), /first 200 of 230/);
  // A part that was moved and turned stays so with a bigger box, moves on from there, and goes back.
  const near = (a, b) => assert.ok(['a', 'b', 'c', 'd', 'e', 'f'].every((k) => Math.abs(a[k] - b[k]) < 0.06), `${JSON.stringify(a)} ${JSON.stringify(b)}`);
  const e = { base: [200, 300, 80, 90], layout: [230, 310, [1.2, 0.9], 20] }, m = PE.moveOf(e), b = PE.setBox(JSON.parse(JSON.stringify(e)), [150, 250, 300, 200]); near(PE.moveOf(b), m); near(PE.moveOf(PE.setBox(b, null, e.base)), m);
  PA.writeSet(d, p.set); const lay = OPS.layoutOf(d).layout; OPS.saveLayout(d, lay); assert.ok(!PE.read(d).parts[t].layout, 'saved as it is: not moved');
  const i = lay.findIndex((x) => x[0].split('|').pop() === t); lay[i][1] += 10; OPS.saveLayout(d, lay); near(PE.moveOf(PE.read(d).parts[t]), { a: 1, b: 0, c: 0, d: 1, e: 10, f: 0 });
  assert.ok(Math.abs(OPS.layoutOf(d).layout[i][1] - lay[i][1]) < 0.06); go('build');
  const was = JSON.parse(fs.readFileSync(path.join(d, 'parts/layout.json'), 'utf8')).find((x) => x[0].split('|').pop() === t); OPS.revertShapes(d, t);
  assert.ok(Math.abs(OPS.layoutOf(d).layout[i][1] - was[1] - 10) < 0.06, 'its own drawing again, still moved'); fs.rmSync(path.join(d, 'edits'), { recursive: true, force: true });

  const pw = R.find('playwright-core', KIT);
  if (!pw || process.platform === 'win32') { console.log('whole answers: ok (the page part skipped)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  // A stand-in "claude" that only notes it was started.
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(path.join(tmp, 'woke'))}, 'x'); console.log('done');\n`); fs.chmodSync(path.join(bin, 'claude'), 0o755);
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env: { ...env, PATH: bin + path.delimiter + env.PATH } });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (x) => { o += x; const u = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (u) ok(u[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium), woke = () => { try { return fs.readFileSync(path.join(tmp, 'woke'), 'utf8').length; } catch (x) { return 0; } };
  const until = async (f, what) => { for (let k = 0; k < 300; k++) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error(`waited too long: ${what}`); };
  try {
    const g = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(), errs = []; g.setDefaultTimeout(15000); g.on('pageerror', (x) => errs.push(x.message));
    await g.goto(url); await g.waitForFunction(() => typeof cur !== 'undefined' && cur && AgentPointer.ready);
    // The proposal, on the stage: both views, and its own Apply.
    await g.evaluate(() => asstOpen('parts')); await g.evaluate(async (a) => { await show('parts'); await pOpen(); PCHATS[cur.name] = [{ role: 'ai', text: 'all', summary: ['x'], live: true, prop: a }]; await pDraw(a); pLog(); }, { ...p, reply: 'all' });
    assert.deepStrictEqual(await g.locator('#pPrevViews button').allTextContents(), ['Front', 'Side']); await g.click('#pPrevViews button:has-text("Side")'); await g.waitForFunction(() => /Side/.test($('pPrevTitle').textContent));
    if (process.env.SHOTS) { await g.waitForTimeout(900); await g.screenshot({ path: path.join(process.env.SHOTS, 'whole-1.png') }); }
    await g.click('#pPrevYes'); await until(() => PE.read(d).parts[t] && PE.read(d).parts[t].box, 'applied'); assert.ok(await g.locator('#pPreview').isHidden());
    // Work from before it was ever woken waits for the button; after that, sending wakes it.
    AG.enable(tmp); const ask = (w) => AG.submit(tmp, 'chat', { prompt: w, schema: {}, name: 'n' }, `coordinator: ${w}`); ask('one'); await g.waitForTimeout(3600); assert.strictEqual(woke(), 0, 'never by itself the first time');
    await g.evaluate(() => asstOpen('any')); await g.click('#agentAsleep [data-k=wake]'); await until(() => woke() === 1, 'the button'); await g.waitForFunction(() => AGENT.wake.last && AGENT.wake.last.state === 'ended');
    ask('two'); await until(() => woke() === 2, 'the next message'); await g.waitForTimeout(3600); assert.strictEqual(woke(), 2, 'once for each message');
    // Characters made in a row are each shown.
    const M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: cf }), call = async (name, args) => { const r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert(!r.isError, r.content[0].text); };
    await g.evaluate(() => { window.SEEN = []; setInterval(() => { const s = document.querySelector('#agentPointer.on .say'), v = s && `${tab}|${cur.name}|${s.textContent}`; if (v && SEEN[SEEN.length - 1] !== v) SEEN.push(v); }, 30); });
    const pic = path.join(KIT, 'docs/topdown.png');
    for (const who of ['ana', 'bo', 'cy']) { await call('morshed_new_character', { name: who }); await call('morshed_source', { step: 'import', character: who, file: pic }); }
    await g.waitForFunction(() => /cy\|Assistant: bringing in/.test(SEEN.join())).catch(() => {}); await g.waitForFunction(() => !AgentPointer.playing); const seen = (await g.evaluate(() => SEEN)).join('\n');
    for (const who of ['ana', 'bo', 'cy']) assert.match(seen, new RegExp(`generate\\|${who}\\|Assistant: bringing in`, 'i'), seen);
    assert.ok(!/^(parts|assets)\|/m.test(seen.split('\n').slice(1).join('\n')), `no jumping about: ${seen}`); assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); ed.kill(); }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('whole answers: ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
