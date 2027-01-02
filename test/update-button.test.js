// The Update button: a project's own morshed is replaced by the newest from where it came
// (npm or GitHub), put back whole when anything fails, and the studio comes back on the new one.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), SU = require('../js/lib/selfupdate'), R = require('../js/lib/render');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-update-')));
const SHA = 'a'.repeat(40);
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const fetcher = (v, seen = []) => async (u) => { seen.push(u); return { ok: true, json: async () => ({ version: v }), text: async () => SHA }; };
const small = (dir, version, serve = '') => { write(path.join(dir, 'package.json'), JSON.stringify({ name: 'morshed', version })); write(path.join(dir, 'js/lib/serve.js'), serve); write(path.join(dir, 'bin/morshed.js'), ''); };
const project = (name, spec, dev) => { const d = path.join(tmp, name); write(path.join(d, 'package.json'), JSON.stringify({ [dev ? 'devDependencies' : 'dependencies']: { morshed: spec } })); write(path.join(d, 'package-lock.json'), `{"x":"git+ssh://git@github.com/farhadi-erfan/morshed.git#1"}`); const kit = path.join(d, 'node_modules/morshed'); small(kit, '1.0.0'); return { d, kit }; };
const version = (k) => JSON.parse(fs.readFileSync(path.join(k, 'package.json'), 'utf8')).version;
// npm's part is played by `put`; the rest (does it start, the build) really runs.
const npm = (put, asked = []) => async (cmd, args, cwd) => { if (cmd === 'npm') { asked.push(args); return put(cwd); } const r = cp.spawnSync(cmd, args, { cwd, encoding: 'utf8' }); if (r.status) throw new Error('it stopped'); return ''; };

(async () => {
  // Where it came from decides where the newest comes from; a folder, a fork or the app's own isn't updated here.
  for (const [spec, from] of [['^1.0.0', 'npm'], ['latest', 'npm'], [`github:farhadi-erfan/morshed#${SHA}`, 'github'], ['git+https://github.com/farhadi-erfan/morshed.git', 'github'], ['github:someone/morshed', null], ['file:../morshed', null]]) {
    const { d, kit } = project(`from-${Math.random().toString(36).slice(2)}`, spec); assert.strictEqual(SU.about(d, { kit }).from, from, spec);
  }
  { const { d } = project('app', '^1.0.0'); assert.strictEqual(SU.about(d).from, null); await assert.rejects(SU.update(d), /its own Morshed/); }
  // From GitHub: the exact newest, in the same list of dependencies, with an address that needs no key.
  { const { d, kit } = project('gh', `github:farhadi-erfan/morshed#${'b'.repeat(40)}`, true), asked = [];
    assert.deepStrictEqual(await SU.state(d, { kit, fetcher: fetcher('1.2.0') }), { version: '1.0.0', newest: '1.2.0', can: true });
    const r = await SU.update(d, { kit, fetcher: fetcher('1.2.0'), run: npm(() => small(kit, '1.2.0'), asked) });
    assert.deepStrictEqual(r, { version: '1.2.0', built: true }); assert(asked[0].includes(`github:farhadi-erfan/morshed#${SHA}`) && asked[0].includes('--save-dev'));
    assert(/git\+https:/.test(fs.readFileSync(path.join(d, 'package-lock.json'), 'utf8'))); }
  // From npm; asked once in a while, not each time.
  { const { d, kit } = project('npm', '^1.0.0'), seen = [], f = fetcher('1.0.0', seen); await SU.state(d, { kit, fetcher: f }); await SU.state(d, { kit, fetcher: f }); assert.strictEqual(seen.length, 1); assert(/registry\.npmjs\.org/.test(seen[0])); await SU.state(d, { kit, fetcher: f, now: true }); assert.strictEqual(seen.length, 2); }
  // npm stops halfway, the old one arrives, or the new one doesn't start: everything is as it was.
  for (const [put, says] of [[(d) => { fs.rmSync(path.join(d, 'node_modules/morshed'), { recursive: true }); fs.writeFileSync(path.join(d, 'package.json'), '{}'); fs.rmSync(path.join(d, 'package-lock.json')); throw new Error('no space'); }, /no space/], [() => {}, /didn.t arrive/], [(d) => small(path.join(d, 'node_modules/morshed'), '1.2.0', 'throw 1'), /doesn.t start here/]]) {
    const { d, kit } = project(`bad-${Math.random().toString(36).slice(2)}`, '^1.0.0'), was = ['package.json', 'package-lock.json'].map((f) => fs.readFileSync(path.join(d, f), 'utf8'));
    await assert.rejects(SU.update(d, { kit, fetcher: fetcher('1.2.0'), run: npm(put) }), says);
    assert.strictEqual(version(kit), '1.0.0'); assert.deepStrictEqual(['package.json', 'package-lock.json'].map((f) => fs.readFileSync(path.join(d, f), 'utf8')), was);
  }

  // In the studio, opened from the home page: the button, the question, the studio back on the new one.
  const pw = R.find('playwright-core', KIT);
  if (!pw || process.platform === 'win32') { console.log('update button: ok (the page part skipped)'); return; }
  const d = path.join(tmp, 'studio'), kit = path.join(d, 'node_modules/morshed'), next = path.join(tmp, 'next');
  for (const [to, v] of [[kit, '90.0.0'], [next, '90.1.0']]) { for (const f of ['bin', 'js', 'python', 'editor', 'templates', 'package.json']) if (fs.existsSync(path.join(KIT, f))) fs.cpSync(path.join(KIT, f), path.join(to, f), { recursive: true }); const p = JSON.parse(fs.readFileSync(path.join(to, 'package.json'), 'utf8')); p.version = v; fs.writeFileSync(path.join(to, 'package.json'), JSON.stringify(p)); }
  write(path.join(d, 'package.json'), JSON.stringify({ dependencies: { morshed: '^90.0.0' } }));
  write(path.join(tmp, 'bin/npm'), `#!/bin/sh\nrm -rf node_modules/morshed && cp -R '${next}' node_modules/morshed\n`); fs.chmodSync(path.join(tmp, 'bin/npm'), 0o755);
  write(path.join(tmp, 'net.js'), 'const f = globalThis.fetch; globalThis.fetch = async (u, o) => (/registry\\.npmjs\\.org/.test(String(u)) ? { ok: true, json: async () => ({ version: "90.1.0" }) } : f(u, o));');
  const env = { ...process.env, PATH: `${path.join(tmp, 'bin')}${path.delimiter}${process.env.PATH}`, NODE_OPTIONS: `--require ${path.join(tmp, 'net.js')}`, MORSHED_CONFIG_DIR: path.join(tmp, 'config') };
  for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [path.join(kit, 'bin/morshed.js'), ...a], { cwd: d, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); };
  go('init', 'pip'); go('draw', 'pip'); go('build'); go('project', 'set', '{"description":"A friend"}');
  write(path.join(tmp, 'home.js'), `const H = require(${JSON.stringify(path.join(KIT, 'js/lib/home'))}); const id = H.record(${JSON.stringify(d)}); const s = H.serveHome({ port: 0, log: () => {} }); s.on('listening', () => console.log('http://127.0.0.1:' + s.address().port + '/p/' + id + '/'));`);
  const home = cp.spawn(process.execPath, [path.join(tmp, 'home.js')], { env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [home.stdout, home.stderr]) s.on('data', (x) => { o += x; const m = /http:\S+/.exec(o); if (m) ok(m[0]); }); home.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const errs = [], p = await browser.newPage({ viewport: { width: 1400, height: 900 } }); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url); await p.waitForSelector('#hUpdate:not([hidden])', { timeout: 15000 });
    await p.evaluate(() => document.querySelector('[data-tab=project]').click()); await p.waitForSelector('.pjVersion button:has-text("Update to 90.1.0")', { timeout: 8000 });
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'upd1.png') });
    // Unsaved changes in another tab would hold the page back: asked for first, by name.
    await p.evaluate(() => document.querySelector('[data-tab=parts]').click()); await p.waitForFunction(() => { try { return document.getElementById('partsFrame').contentWindow.eval('layout.length') > 0; } catch (e) { return false; } });
    await p.evaluate(() => { document.getElementById('partsFrame').contentWindow.eval('dirty = true'); document.querySelector('[data-tab=project]').click(); });
    await p.click('#hUpdate'); await p.waitForSelector('text=Save first: the parts have unsaved changes', { timeout: 6000 }); assert.strictEqual(version(kit), '90.0.0');
    await p.evaluate(() => { document.getElementById('partsFrame').contentWindow.eval('dirty = false'); });
    await p.click('#hUpdate'); await p.waitForSelector('text=Update Morshed to 90.1.0?', { timeout: 6000 }).catch(async (e) => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'bad.png') }); throw new Error(`${e.message} ${await p.evaluate(() => `${unsavedHere()} / ${agentWorks()} / ${(document.querySelector('.toast') || {}).textContent}`)} ${errs}`); });
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'upd2.png') });
    const back = p.waitForNavigation({ timeout: 60000 });
    await p.click('dialog button:has-text("Update"), .win button:has-text("Update"), [role=dialog] button:has-text("Update")');
    await p.waitForFunction(() => document.querySelector('#hUpdate').textContent === 'Updating\u2026'); if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'upd3.png') });
    await back; await p.waitForFunction(() => typeof UPD !== 'undefined' && UPD.project, null, { timeout: 15000 });
    assert.deepStrictEqual(await p.evaluate(() => [UPD.project.version, document.querySelector('#hUpdate').hidden]), ['90.1.0', true]); assert.strictEqual(version(kit), '90.1.0');
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); home.kill(); }
  console.log('update button: ok');
})().then(() => { fs.rmSync(tmp, { recursive: true, force: true }); }).catch((e) => { console.error(e); process.exit(1); });
