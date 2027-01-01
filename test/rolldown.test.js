// A change to a character, saved anywhere (a studio tab, a command, a file),
// is built while a studio is open, and every page is told (serve.js rebuild).
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const KIT = path.resolve(__dirname, '..');

(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-roll-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  const server = require('../js/lib/serve').serve({ root: tmp, config: cf, port: 0 });
  await new Promise((ok) => server.on('listening', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  const told = [], stop = new AbortController();
  const r = await fetch(`${url}/studio/events`, { signal: stop.signal });
  (async () => { let buf = ''; const d = new TextDecoder(); try { for await (const x of r.body) { buf += d.decode(x, { stream: true }); const l = buf.split('\n\n'); buf = l.pop(); for (const m of l) if (m.startsWith('data: ')) { const j = JSON.parse(m.slice(6)); if (j.built) told.push(j); } } } catch (e) { /* stopped */ } })();
  const until = async (n) => { for (let i = 0; i < 150 && told.length < n; i++) await new Promise((ok) => setTimeout(ok, 100)); assert.ok(told[n - 1], `build ${n} told`); return told[n - 1]; };
  const art = () => fs.readFileSync(path.join(tmp, 'morshed-build', 'pip.morshed.js'), 'utf8');
  const { spawnSync } = require('child_process');
  try {
    spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), 'build'], { cwd: tmp });
    const first = art();
    // A part moved by a command; the built art isn't touched by the command itself.
    const ed = path.join(tmp, 'characters/pip/edits');
    const mv = spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), 'parts', 'pip', 'move', 'head', '--dx', '9'], { cwd: tmp, encoding: 'utf8' });
    assert.strictEqual(mv.status, 0, mv.stderr);
    assert.deepStrictEqual((await until(1)).built, ['pip']);
    const second = art();
    assert.notStrictEqual(second, first, 'the built art has the moved part');
    // A layout saved in the Parts tab wins over a rule a command left on that part.
    const cmd = spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), 'parts', 'pip', 'order', 'armL', '--after', 'legR'], { cwd: tmp, encoding: 'utf8' });
    assert.ok(/draw rule/.test(cmd.stdout), cmd.stdout + cmd.stderr);
    await until(2);
    const PE = require('../js/lib/partedits'), OPS = require('../js/lib/ops'), cd = path.join(tmp, 'characters/pip');
    const list = OPS.layoutOf(cd).layout, i = list.findIndex((e) => /(^|\|)armL$/.test(e[0])), [arm] = list.splice(i, 1);
    list.splice(list.findIndex((e) => /(^|\|)legL$/.test(e[0])), 0, arm);
    const ruled = art();
    const saved = await fetch(`${url}/save/${encodeURIComponent('characters/pip')}`, { method: 'POST', body: JSON.stringify(list) });
    assert.ok(saved.ok && !saved.headers.get('x-not-placed'), 'saved, and drawn where it was put');
    assert.strictEqual((PE.read(cd).drawRules || {}).armL, undefined, 'the old rule gave way');
    await until(3);
    const third = art();
    assert.notStrictEqual(third, ruled, 'the animations have the new order');
    // One that doesn't build: said, and the last good art stays.
    fs.writeFileSync(path.join(ed, 'parts.json'), '{ not json');
    const bad = await until(4);
    assert.ok(bad.failed && bad.failed[0].name === 'pip' && bad.failed[0].error, JSON.stringify(bad));
    assert.strictEqual(art(), third);
    console.log('rolldown: ok');
  } finally { stop.abort(); server.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
