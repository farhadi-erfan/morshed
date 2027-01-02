// The Parts tab as a person uses it, in a real page: layers that reorder by dragging
// (and stay so after a save), an expression as one row whose looks move with it or
// keep their own place, near and far limbs in their own shades, the Colours window,
// undo in the header, and panels that resize and reset. Needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js');
const R = require('../js/lib/render'), pw = R.find('playwright-core', KIT);
if (!pw) { console.log('parts tab: skipped (run `morshed render --setup` to test it)'); process.exit(0); }
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-partstab-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  const env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [BIN, ...a], { cwd: tmp, env, maxBuffer: 1 << 26 }, (e, o, x) => (e ? no(new Error(`${a.join(' ')}: ${x || o}`)) : ok(o))));
  await go('build'); await go('project', 'set', '{"description":"Friends"}');
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  const art = () => { const f = path.join(tmp, 'morshed-build', 'pip.morshed.js'); delete require.cache[f]; return require(f); };
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
    page.setDefaultTimeout(20000); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => show('parts'));
    const ready = async () => { const f = await (await page.waitForSelector('#partsFrame')).contentFrame(); await f.waitForSelector('#layers .ly.src', { timeout: 15000 }); return f; };
    const f = await ready();
    const names = () => f.evaluate(() => [...document.querySelectorAll('#layers .ly .nm')].map((n) => n.textContent));
    const drag = (a, b, above) => f.evaluate(([x, y, up]) => { // as the mouse does it, row to row
      const row = (t) => [...document.querySelectorAll('#layers .ly')].find((r) => r.querySelector('.nm').textContent === t), dt = new DataTransfer(), B = row(y), r = B.getBoundingClientRect();
      const ev = (el, k, at) => el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: at }));
      ev(row(x), 'dragstart', 0); ev(B, 'dragover', up ? r.top + 2 : r.bottom - 2); ev(B, 'drop', up ? r.top + 2 : r.bottom - 2);
    }, [a, b, above]);
    const before = (l, a, b) => l.indexOf(a) < l.indexOf(b);
    const saved = async () => { await f.click('#save'); await f.waitForFunction(() => !dirty && /Saved/.test(document.getElementById('status').textContent + document.getElementById('save').textContent), null, { timeout: 20000 }); await page.waitForTimeout(1500); };

    // ---- the top bar: icons, each with a name; nothing to press without a selection
    const bar = await f.evaluate(() => [...document.querySelectorAll('.tbar button')].filter((b) => b.offsetParent).map((b) => ({ name: b.getAttribute('aria-label') || b.textContent.trim(), icon: !!b.querySelector('svg'), off: b.disabled, y: Math.round(b.getBoundingClientRect().top) })));
    assert(bar.every((b) => b.name) && bar.filter((b) => b.icon).length >= 7, JSON.stringify(bar));
    assert.strictEqual(new Set(bar.map((b) => b.y)).size <= 2, true, 'the bar wraps');
    assert(bar.find((b) => b.name === 'Mirror').off, 'Mirror works on nothing');
    assert(!bar.some((b) => b.name === 'Undo'), 'undo is in the header, not here');

    // ---- layers reorder in the list at once, undo from the header, and a save keeps it
    let l = await names();
    const head = l.filter((n) => / ear$|brow|eyes|nose|mouth/i.test(n)), a = head[head.length - 1], b = head[0];
    assert(before(l, b, a), l.join());
    await drag(a, b, true); l = await names();
    assert(before(l, a, b), `dragging ${a} over ${b} shows at once: ${l.join()}`);
    await page.waitForFunction(() => !document.getElementById('hUndo').disabled);
    await page.click('#hUndo'); assert(before(await names(), b, a), 'undo puts the list back');
    await page.waitForFunction(() => !document.getElementById('hRedo').disabled);
    await page.click('#hRedo'); assert(before(await names(), a, b), 'redo');
    await saved();
    assert(before(await names(), a, b), `kept after a save: ${(await names()).join()}`);

    // On a layer of another limb: right there, between that limb's layers, which a save can keep.
    await drag('Left forearm', 'Nose', true);
    assert(/in front of Nose/.test(await f.evaluate(() => document.getElementById('status').textContent)), await f.evaluate(() => document.getElementById('status').textContent));
    l = await names(); assert(before(l, 'Left forearm', 'Nose'), l.join());
    await saved(); l = await names(); assert(before(l, 'Left forearm', 'Nose'), `kept after a save: ${l.join()}`);

    // ---- an expression: one row, its looks move with it, a detached one doesn't
    const spots = () => f.evaluate(() => Object.fromEntries(layout.filter((e) => e[5] === 'mouth' && (!e[6] || e[6] === curView())).map((e) => [e[0].split('|')[0], e[1]])));
    await f.evaluate(() => { [...document.querySelectorAll('#layers .ly.src')].find((r) => r.dataset.source === 'mouth').click(); });
    let p0 = await spots(); await f.evaluate(() => { for (let i = 0; i < 5; i++) act('ArrowRight'); }); let p1 = await spots();
    assert(Object.keys(p0).length > 2 && Object.keys(p0).every((k) => Math.abs(p1[k] - p0[k] - 5) < 0.02), JSON.stringify([p0, p1]));
    await f.evaluate(() => { for (let i = 0; i < 5; i++) undo(); });
    const loose = Object.keys(p0).find((k) => k !== 'smile');
    await f.evaluate((o) => setLink({ group: 'mouth', option: o }, false), loose);
    await f.waitForFunction((o) => { const n = lookNode('mouth', o); return n && n.expr.loose; }, loose); await page.waitForTimeout(1500);
    await f.evaluate(() => { selectLook('mouth', 'smile', true); });
    p0 = await spots(); await f.evaluate(() => act('ArrowRight')); p1 = await spots();
    assert.strictEqual(p1[loose], p0[loose], 'a detached look keeps its place');
    assert(Object.keys(p0).filter((k) => k !== loose).every((k) => Math.abs(p1[k] - p0[k] - 1) < 0.02), JSON.stringify([p0, p1]));
    // One look alone is moved alone.
    const other = Object.keys(p0).find((k) => k !== loose && k !== 'smile');
    await f.evaluate((o) => selectLook('mouth', o), other); p0 = await spots(); await f.evaluate(() => act('ArrowRight')); p1 = await spots();
    assert.deepStrictEqual(Object.keys(p0).filter((k) => p0[k] !== p1[k]), [other]);
    await saved();
    await go('parts', 'pip', 'expressions', 'link', 'mouth', loose);

    // ---- near and far, in the front view: built, and on the stage
    const C = JSON.parse(await go('parts', 'pip', 'colours', '--json')), pair = C.pairs.find((p) => p.view === 'front' && p.kind === 'sides');
    assert(pair, JSON.stringify(C.pairs)); assert(C.areas.length > 2 && C.areas.length < 20 && C.areas.every((x) => x.label), 'colours by area');
    const css0 = art().svg;
    const P = require('../js/lib/paint'), near = C.areas.flatMap((x) => x.colors), farCols = near.map((c) => P.farther(c)).filter((c) => !css0.toLowerCase().includes(c));
    const dark = () => farCols.some((c) => art().svg.toLowerCase().includes(c));
    // The rule is the view's: facing us, neither side is farther, until asked for.
    assert(/neither side is farther/.test(await go('parts', 'pip', 'far', pair.a))); await go('build'); assert(!dark(), 'a front view isn\'t shaded by itself');
    await go('parts', 'pip', 'far', pair.a, '--view', 'front'); await go('build'); assert(dark(), 'the far limb has its own shade');
    await page.reload(); await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur); await page.evaluate(() => show('parts'));
    const g = await ready();
    const mean = await g.evaluate(([x, y]) => { const of = (n) => { let hit; const w = (k) => { if (k.name === n) hit = k; k.children.forEach(w); }; w(LY.tree.views.front); const d = alpha[hit.files[0]].data; let s = 0, c = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s += d[i] + d[i + 1] + d[i + 2]; c++; } return s / c; }; return [of(x), of(y)]; }, [pair.a, pair.b]);
    assert(mean[0] < mean[1] - 20, `the stage shows the far one darker: ${mean}`);

    // ---- the Colours window: areas, both views, nothing of code, a look made with its far colour
    await page.evaluate(() => { colorsDialog('pip'); });
    await page.waitForSelector('.colwin .carea'); await page.waitForSelector('#cvPrev svg');
    const words = await page.evaluate(() => document.querySelector('.colwin').innerText);
    assert(/Near and far/.test(words) && /Looks/.test(words) && !/setColors|slot|\{|#[0-9a-f]{6}/i.test(words), words);
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#cvPrev figure').length), new Set(Object.values(art().meta.views || { idle: 'front' })).size, 'a picture of each view it moves in');
    assert.strictEqual(await page.evaluate(() => document.querySelector('.colwin [data-far="front|a"]').getAttribute('aria-pressed')), 'true', 'the view\'s rule shows');
    await page.click('.colwin [data-far="front|"]'); await page.waitForSelector('.colwin [data-far="front|"][aria-pressed=true]', { timeout: 30000 }); assert(!dark(), 'no shade in the front');
    await page.click('.colwin [data-far="front|a"]'); await page.waitForSelector('.colwin [data-far="front|a"][aria-pressed=true]', { timeout: 30000 }); assert(dark());
    await page.click('.colwin [data-open]'); await page.fill('#cvLook', 'Blue'); await page.evaluate(() => { const i = document.getElementById('cvNear'); i.value = '#2050c0'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('#cvAdd'); await page.waitForSelector('.colwin [data-look$="|blue"]', { timeout: 30000 });
    const sl = Object.values(art().meta.colors)[0]; assert.strictEqual(sl.options.blue[0], '#2050c0'); assert(sl.far && sl.far.blue[0], 'and its far colour');
    await page.evaluate(() => document.querySelectorAll('.wx').forEach((x) => x.click()));

    // ---- panels: dragged, kept after a reload, reset
    const h = await (await page.waitForSelector('#partsFrame')).contentFrame(); await h.waitForSelector('#layers .ly');
    const wide = () => h.evaluate(() => Math.round(document.getElementById('left').getBoundingClientRect().width));
    const w0 = await wide(), box = await (await h.$('.rz-right')).boundingBox();
    await page.mouse.move(box.x + 6, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 86, box.y + 200, { steps: 4 }); await page.mouse.up();
    assert(Math.abs((await wide()) - w0 - 80) < 3, `${w0} -> ${await wide()}`);
    await h.evaluate(() => location.reload()); await page.waitForTimeout(1200);
    const k = await ready(); const wide2 = () => k.evaluate(() => Math.round(document.getElementById('left').getBoundingClientRect().width));
    assert(Math.abs((await wide2()) - w0 - 80) < 3, 'kept after a reload');
    await page.click('#hPanels'); assert.strictEqual(await wide2(), w0, 'Reset panels');
    for (const t of ['rig', 'animate', 'behavior']) { await page.evaluate((x) => show(x), t); await page.waitForTimeout(400); assert(await page.evaluate((x) => [...document.querySelectorAll(`#tab-${x} .rz`)].some((e) => e.offsetParent), t), `${t}'s panels resize`); }
    assert.deepStrictEqual(errors, []);
    // No Build tab: the header's Built opens what's up to date, and From drawing and Previews are here.
    await page.evaluate(() => show('parts'));
    await page.evaluate(() => refreshStatus());
    await page.waitForFunction(() => !$('hStatus').hidden && $('hStatus').textContent === 'Built ✓', null, { timeout: 20000 });
    await page.click('#hStatus');
    await page.waitForFunction(() => buildOpen() && document.querySelectorAll('#bCards .bcard').length, null, { timeout: 8000 });
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-built.png' });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !buildOpen() && $('log') && $('bCards'), null, { timeout: 5000 }); // Esc closes it, and its contents stay
    await page.click('#hStatus'); await page.waitForFunction(() => buildOpen(), null, { timeout: 5000 }); await page.keyboard.press('Escape'); await page.waitForFunction(() => !buildOpen(), null, { timeout: 5000 }); // and it opens again
    await page.evaluate(() => show('build'));
    assert.strictEqual(await page.evaluate(() => tab), 'parts', 'an old link to the Build tab changes nothing');
    const steps = await page.evaluate(() => { const d = $('partsFrame').contentDocument; return ['drawBtn', 'previewBtn'].map((id) => !d.getElementById(id).hidden && !!d.getElementById(id).querySelector('svg')); });
    assert.deepStrictEqual(steps, [true, true], 'From drawing and Previews in Parts');
    await page.evaluate(() => $('partsFrame').contentDocument.getElementById('drawBtn').click());
    await page.waitForFunction(() => /done\./.test($('status').textContent) || /rew|wrote/.test($('log').textContent), null, { timeout: 25000 });
    console.log('parts tab: ok');
  } finally { await browser.close(); ed.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
