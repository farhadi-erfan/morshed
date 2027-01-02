// A hosted studio (morshed editor --repo) on a project kept as one file: a save
// lands in the project file on the draft branch and nothing else does, other
// people's pushes merge into it document by document, a real clash goes to a
// rescue branch, the base's changes are followed live, and SIGTERM saves first.
//   node test/hostedproject.test.js
'use strict';
if (process.platform === 'win32') { console.log('hostedproject: skipped (a hosted studio runs on Linux; Windows has no SIGTERM to save on)'); process.exit(0); }
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), BIN = path.join(ROOT, 'bin', 'morshed.js');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const G = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ID = ['-c', 'user.name=t', '-c', 'user.email=t@t'];
const RK = (cwd, ...a) => execFileSync(process.execPath, [BIN, ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-hosted-')));
const folder = path.join(tmp, 'folder'), seed = path.join(tmp, 'seed'), bare = path.join(tmp, 'remote.git');
const FILE = 'art.barare', PARTS = 'characters/cat/edits/parts.json', PIVOTS = 'cat/edits/pivots';
fs.mkdirSync(path.join(folder, 'characters'), { recursive: true }); fs.mkdirSync(seed);
fs.cpSync(path.join(ROOT, 'examples', 'cat'), path.join(folder, 'characters', 'cat'), { recursive: true, filter: (f) => !/[/\\]edits([/\\]|$)/.test(f) });
fs.writeFileSync(path.join(folder, 'morshed.config.js'), "module.exports = { ...require('morshed/presets/biped'), characters: [{ rig: 'characters/cat/cat.rig.json' }], out: 'morshed-build' };\n");
RK(folder, 'migrate', '.', '--out', path.join(seed, FILE));
G(tmp, 'init', '--quiet', '--bare', bare);
fs.writeFileSync(path.join(seed, 'README.md'), 'one file\n');
G(seed, 'init', '--quiet', '-b', 'main'); G(seed, 'add', '-A'); G(seed, ...ID, 'commit', '--quiet', '-m', 'seed');
G(seed, 'remote', 'add', 'origin', bare); G(seed, 'push', '--quiet', 'origin', 'main');

// Someone else's edit of one document in the project file, pushed to a branch.
let n = 0;
function otherEdit(branch, change) {
  const o = path.join(tmp, `other-${n++}`);
  G(tmp, 'clone', '--quiet', '--branch', branch, bare, o);
  execFileSync(process.execPath, ['-e', `
    const B = require(${JSON.stringify(path.join(ROOT, 'js/lib/barare.js'))}), p = B.open(${JSON.stringify(path.join(o, FILE))});
    let j = {}; try { j = JSON.parse(p.get(${JSON.stringify(PARTS)}, { as: 'buffer' }).data); } catch (e) { j = { 'morshed-parts': 1, parts: {} }; }
    (${change})(j); p.put(${JSON.stringify(PARTS)}, JSON.stringify(j, null, 2) + '\\n', { by: 'other' }); p.close();`]);
  G(o, 'add', '-A'); G(o, ...ID, 'commit', '--quiet', '-m', 'other'); G(o, 'push', '--quiet', 'origin', branch);
}
// A branch's project file, read from the remote.
function read(branch) {
  const f = path.join(tmp, `read-${n++}.barare`);
  fs.writeFileSync(f, execFileSync('git', ['show', `${branch}:${FILE}`], { cwd: bare, maxBuffer: 1 << 28 }));
  return JSON.parse(RK(tmp, 'barare', f, 'cat', PARTS)).pivots;
}
// (Run from a folder with a project file of its own: the clone's is the one opened.)
async function editor(draft, { debounce = 600000, follow = 0 } = {}) {
  const port = 20000 + Math.floor(Math.random() * 5000);
  const p = spawn(process.execPath, [BIN, 'editor', '--repo', bare, '--branch', 'main', '--draft-branch', draft, '--workdir', path.join(tmp, 'wc-' + draft.replace(/\W/g, '-')), '--port', String(port)], { env: { ...process.env, GITHUB_TOKEN: '', MORSHED_GITHUB_TOKEN: '', MORSHED_SYNC_DEBOUNCE_MS: String(debounce), MORSHED_FOLLOW_MS: String(follow) }, cwd: seed, stdio: ['ignore', 'pipe', 'pipe'] });
  const e = { p, out: '', url: `http://127.0.0.1:${port}`, dir: path.join(tmp, 'wc-' + draft.replace(/\W/g, '-')) };
  p.stdout.on('data', (d) => (e.out += d)); p.stderr.on('data', (d) => (e.out += d));
  e.exit = new Promise((ok) => p.on('exit', ok));
  for (let i = 0; i < 150 && !e.out.includes('Ctrl+C'); i++) await sleep(100);
  e.save = async (body) => { const r = await fetch(`${e.url}/studio/${PIVOTS}`, { method: 'POST', body: JSON.stringify(body) }); assert.ok(r.ok, await r.text()); };
  e.sync = async () => { await fetch(`${e.url}/studio/git/sync`, { method: 'POST' }); return (await fetch(`${e.url}/studio/git`)).json(); };
  e.stop = async () => { p.kill('SIGTERM'); return e.exit; };
  return e;
}
const running = [];
(async () => {
  const main = G(bare, 'rev-parse', 'main');
  let e = await editor('studio/a'); running.push(e);
  // Opening the project commits nothing.
  let st = await e.sync();
  assert.strictEqual(st.state, 'synced', JSON.stringify(st) + e.out);
  assert.strictEqual(G(bare, 'rev-parse', 'studio/a'), main, 'opening it made a commit');

  // 1. A save: only the project file is committed, whole (no side files needed).
  await e.save({ tail: [20, 100] });
  st = await e.sync();
  assert.strictEqual(st.state, 'synced', JSON.stringify(st) + e.out);
  assert.deepStrictEqual(G(bare, 'diff', '--name-only', 'main', 'studio/a').split('\n').filter((f) => !f.startsWith('morshed-build/')), [FILE]);
  assert.deepStrictEqual(read('studio/a').tail, [20, 100]);
  assert.strictEqual(G(bare, 'rev-parse', 'main'), main);

  // 2. Someone else edits another field on the draft branch: both edits stay, and the studio has theirs.
  otherEdit('studio/a', '(j) => { j.pivots.head = [60, 50]; }');
  await e.save({ tail: [21, 100] });
  st = await e.sync();
  assert.strictEqual(st.state, 'synced', JSON.stringify(st) + e.out);
  let got = read('studio/a');
  assert.deepStrictEqual([got.tail, got.head], [[21, 100], [60, 50]]);
  const local = () => JSON.parse(fs.readFileSync(path.join(e.dir, '.morshed', 'work', PARTS), 'utf8')).pivots;
  assert.deepStrictEqual(local().head, [60, 50], 'the studio kept its old copy');

  // 3. The same field changed on both sides: a rescue branch, nothing overwritten.
  otherEdit('studio/a', '(j) => { j.pivots.tail = [1, 1]; }');
  const theirs = G(bare, 'rev-parse', 'studio/a');
  await e.save({ tail: [22, 100], head: [60, 50] });
  st = await e.sync();
  assert.strictEqual(st.state, 'error'); assert.ok(st.rescue, JSON.stringify(st));
  assert.strictEqual(G(bare, 'rev-parse', 'studio/a'), theirs);
  assert.deepStrictEqual(read(st.rescue.branch).tail, [22, 100]);
  assert.deepStrictEqual(local().tail, [22, 100], 'the studio lost its own edit');
  await e.stop();

  // 4. The base moves: the open studio follows it. SIGTERM pushes a waiting save.
  e = await editor('studio/b', { follow: 700 }); running.push(e);
  otherEdit('main', '(j) => { j.pivots = { ...j.pivots, head: [70, 50] }; }');
  for (let i = 0; i < 80; i++) { try { if (local().head[0] === 70) break; } catch (x) { /* not there yet */ } await sleep(100); }
  assert.deepStrictEqual(local().head, [70, 50], 'the base was not followed\n' + e.out);
  await e.save({ head: [70, 50], tail: [30, 100] });
  assert.strictEqual(await e.stop(), 0, e.out);
  got = read('studio/b');
  assert.deepStrictEqual([got.head, got.tail], [[70, 50], [30, 100]]);

  // 5. Started again, the base having moved while it was away: merged into the draft.
  otherEdit('main', '(j) => { j.pivots.earL = [5, 5]; }');
  e = await editor('studio/b'); running.push(e);
  assert.deepStrictEqual([local().head, local().tail, local().earL], [[70, 50], [30, 100], [5, 5]], e.out);
  await e.stop();
  console.log('hosted studio on a project file: ok');
})().then(() => 0, (x) => { console.error(x); return 1; }).then((code) => { for (const e of running) e.p.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code); });
