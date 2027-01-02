// A drawn hand replaced by the new one and given back; pictures that are never behind the
// edits; a saved drawing that shows at once; a project folder moved, closed and open; and
// Generate opening on pictures nobody has answered.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), BIN = path.join(ROOT, 'bin', 'morshed.js');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-small-')));
const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(MORSHED|CLAUDE|CODEX)/.test(k)) delete env[k];
const rk = (cwd, ...a) => execFileSync(process.execPath, ['--no-warnings', BIN, ...a], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---- a path cut along a line
{
  const { cutPath, cutSvg } = require('../js/lib/cutpath'), P = require('../js/lib/pathdata');
  const far = (p) => p[1] - 50, ys = (d) => P.parse(d).flatMap((s) => [s.start, ...s.segs.map((g) => g.p)]).map((p) => p[1]);
  const r = cutPath('M 0 0 L 100 0 L 100 100 L 0 100 Z', far);
  assert.ok(r.cut && Math.max(...ys(r.fill)) <= 50.01 && / Z$/.test(r.fill) && !/Z/.test(r.line), JSON.stringify(r));
  const c = cutPath('M 0 0 C 0 80 100 80 100 0 Z', far); // a curve that dips past it
  assert.ok(Math.max(...ys(c.fill)) <= 50.01 && Math.max(...ys(c.fill)) > 49.9, c.fill);
  assert.strictEqual(cutPath('M 0 60 L 10 90', far).fill, '');
  assert.strictEqual(cutSvg('<svg viewBox="0 0 9 9"><path d="M 0 0 L 9 9" stroke="#000"/></svg>', far), null, 'nothing past it');
}

// ---- hands: the old one goes, and comes back
const folder = path.join(tmp, 'folder'); fs.mkdirSync(folder);
rk(folder, 'init', 'pip'); rk(folder, 'draw', 'pip'); rk(folder, 'build');
const at = (...p) => path.join(folder, 'characters', 'pip', ...p), low = (f) => { const P = require('../js/lib/pathdata'); return Math.max(...[...fs.readFileSync(f, 'utf8').matchAll(/\sd="([^"]+)"/g)].flatMap((m) => P.parse(m[1]).flatMap((s) => s.segs.map((g) => g.p[1])))); };
const arms = ['foreL', 'foreR', 'sForeN', 'sForeF'];
rk(folder, 'parts', 'pip', 'hands', '--style', 'fingers');
for (const a of arms) assert.ok(low(at('edits', 'parts', `${a}.svg`)) < low(at('parts', `${a}.svg`)) - 15, `${a} ends at the wrist`);
rk(folder, 'parts', 'pip', 'hands', '--style', 'round');
for (const a of arms) assert.ok(low(at('edits', 'parts', `${a}.svg`)) < low(at('parts', `${a}.svg`)) - 15, `${a} still does, drawn another way`);
rk(folder, 'parts', 'pip', 'hands', 'remove');
for (const a of arms) assert.ok(!fs.existsSync(at('edits', 'parts', `${a}.svg`)), `${a} is whole again`);
// An arm drawn on by hand comes back as it was.
const mine = fs.readFileSync(at('parts', 'foreL.svg'), 'utf8').replace(/#9A5F30/g, '#123456');
fs.mkdirSync(at('edits', 'parts'), { recursive: true }); fs.writeFileSync(at('edits', 'parts', 'foreL.svg'), mine);
const pf = at('edits', 'parts.json'), PE = require('../js/lib/partedits');
{ const pe = PE.read(at()); pe.parts.foreL = { base: [0, 0, 1, 1], shapes: true, drawn: PE.drawnHash(at(), 'foreL') }; PE.write(at(), pe); }
rk(folder, 'parts', 'pip', 'hands');
assert.ok(/#123456/.test(fs.readFileSync(at('edits', 'parts', 'foreL.svg'), 'utf8')) && fs.readFileSync(at('edits', 'parts', 'foreL.svg'), 'utf8') !== mine);
rk(folder, 'parts', 'pip', 'hands', 'remove');
assert.strictEqual(fs.readFileSync(at('edits', 'parts', 'foreL.svg'), 'utf8'), mine);
assert.ok(JSON.parse(fs.readFileSync(pf, 'utf8')).parts.foreL.shapes);

// ---- pictures: built first when something changed since
{
  const F = require('../js/lib/freshen'), C = require('../js/lib/config'), file = require('../js/lib/oldname').config(folder);
  assert.deepStrictEqual(F.behind(C.load(file), ['pip']), ['pip']);
  assert.deepStrictEqual(F.freshen(C.load(file), file, ['pip']), ['pip']);
  assert.deepStrictEqual(F.behind(C.load(file), ['pip']), []);
  assert.deepStrictEqual(F.freshen(C.load(file), file, ['pip']), [], 'nothing to do twice');
}

(async () => {
  // ---- a saved drawing shows at once; then the whole folder moves
  const was = path.join(tmp, 'first'); fs.mkdirSync(was);
  rk(folder, 'migrate', '--out', path.join(was, 'pip.barare'));
  rk(was, 'files', 'open', 'pip');
  const view = path.join(was, '.morshed', 'files', 'pip'), work = (d, ...p) => path.join(d, '.morshed', 'work', 'characters', 'pip', ...p);
  const src = fs.readFileSync(path.join(view, 'draw.py'), 'utf8'), hex = ['#B3131B', '#C4151C', '#D9170F', '#DB1A10'].find((h) => src.includes(h)) || /#[0-9A-F]{6}/.exec(src)[0];
  fs.writeFileSync(path.join(view, 'draw.py'), src.split(hex).join('#12AB34'));
  const said = rk(was, 'files', 'save', 'pip');
  assert.match(said, /drawn again[\s\S]*is built/);
  const drawnIn = fs.readdirSync(work(was, 'parts')).filter((f) => f.endsWith('.svg') && /#12AB34/i.test(fs.readFileSync(work(was, 'parts', f), 'utf8')));
  assert.ok(drawnIn.length, 'the parts are drawn from it');
  const art = fs.readdirSync(path.join(was, '.morshed', 'work', 'morshed-build')).find((f) => f.startsWith('pip.'));
  assert.match(fs.readFileSync(path.join(was, '.morshed', 'work', 'morshed-build', art), 'utf8'), /#12AB34/i);
  rk(was, 'check');

  const now = path.join(tmp, 'moved here'); fs.renameSync(was, now);
  const log = rk(now, 'history');
  assert.match(rk(now, 'files', 'status'), /nothing changed/);
  rk(now, 'check');
  assert.strictEqual(rk(now, 'history'), log, 'moving changed nothing');
  const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(d, e.name)) : [e.name]));
  assert.ok(!all(path.join(now, '.morshed')).some((f) => /\.mine/.test(f)), 'and nothing clashed');

  // ---- moved while the studio has it open (Windows doesn't let a folder in use be moved)
  const port = 20000 + (process.pid % 20000);
  if (process.platform !== 'win32') {
  const p = spawn(process.execPath, ['--no-warnings', BIN, 'editor', '--port', String(port)], { cwd: now, env: { ...env, MORSHED_NO_OPEN: '1' }, stdio: 'ignore' });
  let over = false; p.on('exit', () => { over = true; });
  try {
    const url = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${url}/`)).ok) break; } catch (e) { await wait(150); } }
    const stream = await fetch(`${url}/studio/events`), reader = stream.body.getReader();
    const last = path.join(tmp, 'moved again'); fs.renameSync(now, last);
    const r = await fetch(`${url}/studio/agent/pause`, { method: 'POST' });
    assert.strictEqual(r.status, 410); assert.match(await r.text(), /moved, renamed or deleted/);
    let text = ''; const until = Date.now() + 6000;
    while (!/"gone"/.test(text) && Date.now() < until) { const c = await Promise.race([reader.read(), wait(6000).then(() => ({ done: true }))]); if (c.done) break; text += Buffer.from(c.value).toString(); }
    assert.match(text, /"gone":"This project/);
    for (let i = 0; i < 40 && !over; i++) await wait(150);
    assert.ok(over, 'the studio closes');
    assert.ok(!fs.existsSync(now), 'nothing is made again at the old place');
    const edits = (t) => t.split('\n').filter((l) => !/: \.gitignore$/.test(l)).join('\n'); // the studio's own list, written as it opens
    assert.strictEqual(edits(rk(last, 'history')), edits(log));
  } finally { if (!over) p.kill(); }
  }

  // ---- Generate: new pictures first, until one is chosen
  const R = require('../js/lib/render'), pw = R.find('playwright-core', ROOT);
  if (pw) {
    const S = require('../js/lib/source'), dir = at('source'), png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    fs.mkdirSync(path.join(dir, 'gen'), { recursive: true });
    const gen = (n) => { fs.writeFileSync(path.join(dir, 'gen', `g${n}-1.png`), png); return { id: `g${n}`, at: `2026-01-0${n}T10:00:00.000Z`, prompt: `look ${n}`, files: [`gen/g${n}-1.png`] }; };
    const write = (gens, base) => fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({ 'morshed-source': 1, media: null, frames: [], generations: gens, base, uses: {} }));
    write([gen(1), gen(2), gen(3)], { from: 'generation', generation: 'g1', n: 1, file: 'gen/g1-1.png' });
    const port2 = port + 1, q = spawn(process.execPath, ['--no-warnings', BIN, 'editor', '--port', String(port2)], { cwd: folder, env: { ...env, MORSHED_NO_OPEN: '1' }, stdio: 'ignore' });
    const { browser } = await R.launch(require(pw).chromium);
    try {
      const u2 = `http://127.0.0.1:${port2}`, errs = [];
      for (let i = 0; i < 80; i++) { try { if ((await fetch(`${u2}/`)).ok) break; } catch (e) { await wait(150); } }
      const open = async () => { const pg = await browser.newPage({ viewport: { width: 1400, height: 900 } }); pg.on('pageerror', (e) => errs.push(e.message)); await pg.goto(u2); await pg.waitForSelector('[data-tab=generate]', { timeout: 8000 }); await pg.click('[data-tab=generate]'); let f; for (let i = 0; i < 60 && !(f = pg.frames().find((x) => /\/source(\.html)?([?#/]|$)/.test(x.url()))); i++) await wait(150); await f.waitForFunction(() => S && S.generations.length, null, { timeout: 8000 }); await wait(500); return { pg, f }; };
      const see = (f) => f.evaluate(() => ({ cards: [...document.querySelectorAll('.gcard')].map((c) => [c.dataset.id, (c.querySelector('.chip.now, .chip.new') || {}).textContent || '']), shown: [...document.querySelectorAll('.gcard')].some((c) => c.offsetParent) }));
      const a = await open();
      assert.deepStrictEqual(await see(a.f), { cards: [['g3', 'New'], ['g2', 'New'], ['g1', 'Chosen']], shown: true });
      if (process.env.SHOTS) await a.pg.screenshot({ path: path.join(process.env.SHOTS, 'gen.png') });
      await a.pg.close();
      S.choose(at(), 'g2:1');
      const b = await open();
      assert.strictEqual((await see(b.f)).shown, false); await b.f.evaluate(() => setView('gallery'));
      assert.deepStrictEqual(await see(b.f), { cards: [['g3', ''], ['g2', 'Chosen'], ['g1', '']], shown: true }, 'chosen after them all: nothing is waiting');
      // A tab clicked before the characters are in opens once they are.
      const pg = await browser.newPage(); pg.on('pageerror', (e) => errs.push(e.message));
      await pg.route('**/studio/characters*', async (r) => { await wait(1200); await r.continue(); });
      await pg.goto(u2, { waitUntil: 'commit' }); await pg.waitForSelector('[data-tab=rig]'); await pg.waitForFunction(() => typeof show === 'function'); await pg.click('[data-tab=rig]');
      await pg.waitForSelector('#tab-rig.on', { timeout: 8000 });
      assert.deepStrictEqual(errs, []);
    } finally { await browser.close(); q.kill(); await wait(300); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('small-fixes.test.js: ok');
})().catch((e) => { console.error(e); process.exit(1); });
