// Many edits in a row from outside an open studio: the Scenarios tab keeps up,
// ends on the last one, and its messages don't pile up. Needs `morshed render --setup`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const KIT = path.resolve(__dirname, '..');
const C = require('../js/lib/cli');

// A crowd's exit takes a value; a behavior's --exit stays a flag.
assert.strictEqual(C.parseArgs(['crowd', 's', 'set', 'c', '--exit', 'state=fall,for=2,fade=true']).opt.exit, 'state=fall,for=2,fade=true');
assert.strictEqual(C.parseArgs(['hero', 'step', 'n', 'add', '--exit', 'set', 'a=1']).opt.exit, true);

const pw = require('../js/lib/render').find('playwright-core', KIT);
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-fast-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  const run = (...a) => { const r = spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), ...a], { cwd: tmp, encoding: 'utf8' }); assert.strictEqual(r.status, 0, `${a.join(' ')}: ${r.stderr || r.stdout}`); return r.stdout; };
  // An action played once: after its last key a part stays there; in a loop it comes back.
  for (const [st, how, end] of [['once', '--no-loop', 5], ['round', '--loop', 0]]) {
    run('anim', 'pip', 'new-state', st, '--frames', '60', how);
    run('anim', 'pip', 'key', st, 'head', '--at', '0', '--x', '0');
    run('anim', 'pip', 'key', st, 'head', '--at', '20', '--x', '5');
    const k = JSON.parse(run('anim', 'pip', 'show', st, '--json')).parts.head.x;
    assert.strictEqual(k[k.length - 1].v, end, `${st}: ${JSON.stringify(k)}`);
  }
  run('build');
  run('scenario', 'new', 'busy', '--duration', '20');
  run('scenario', 'crowd', 'busy', 'add', 'pip', '--id', 'many', '--rows', '6', '--gap', '90', '--exit', 'state=idle,for=1,drop=300');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'scenarios/busy.json'))).crowds[0].exit.drop, 300);
  if (!pw) { console.log('fast edits: the page part skipped (run `morshed render --setup` to test it)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = require('child_process').spawn(process.execPath, [path.join(KIT, 'bin/morshed.js'), 'editor', '--port', '0'], { cwd: tmp });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser: b } = await require('../js/lib/render').launch(require(pw).chromium);
  try {
    const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url);
    await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur);
    await page.evaluate(() => show('scenarios'));
    const f = await (await page.waitForSelector('#scFrame')).contentFrame();
    await f.waitForFunction(() => typeof S !== 'undefined' && S && MON && document.querySelector('#mon').contentDocument.querySelector('.rk-actor'), null, { timeout: 20000 });
    await f.evaluate(() => { window.mounts = 0; const m = MON.mount; MON.mount = (...a) => { window.mounts++; return m(...a); }; });
    // Commands run beside the page, as an agent's do.
    const cp = require('child_process'), go = (...a) => new Promise((ok, no) => cp.execFile(process.execPath, [path.join(KIT, 'bin/morshed.js'), ...a], { cwd: tmp }, (e) => (e ? no(e) : ok())));
    const N = 40;
    await go('scenario', 'actor', 'busy', 'add', 'pip', '--id', 'one');
    for (let i = 1; i <= N; i++) await go('scenario', 'key', 'busy', 'one', 'x', String(i / 4), String(i * 10));
    const at = Date.now();
    await f.waitForFunction((n) => (S.actors[0] || { keys: { x: [] } }).keys.x.length >= n && !OUT, N, { timeout: 15000 });
    const took = Date.now() - at;
    const seen = await f.evaluate(() => ({ t: T, sel: SEL, mounts: window.mounts }));
    assert.strictEqual(seen.t, N / 4, 'the playhead is at the last edit');
    assert.strictEqual(seen.sel && seen.sel.actor, 'one', 'and what it changed is selected');
    assert.ok(seen.mounts >= 2 && seen.mounts <= N, `drawn ${seen.mounts} times for ${N} edits`);
    assert.ok(await page.evaluate(() => document.querySelectorAll('#toasts .toast').length) <= 4, 'messages don\'t pile up');
    await page.waitForFunction(() => !document.querySelector('#toasts .toast'), null, { timeout: 15000 });
    console.log(`fast edits: ok (${N} edits, drawn ${seen.mounts} times, caught up ${took} ms after the last)`);
  } finally { await b.close(); ed.kill(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
