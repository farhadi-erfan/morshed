// A project's own morshed, updated from the studio (the Update button): which
// version runs, whether a newer one is out, and putting it in with a way back.
// It stays with where the project got it: GitHub, or npm. The desktop app's own
// copy is updated by desktop/update.js.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const KIT = path.join(__dirname, '..', '..');
const REPO = 'farhadi-erfan/morshed';
const VERSION = /^\d+\.\d+\.\d+$/;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const real = (p) => { try { return fs.realpathSync(p); } catch (e) { return null; } };
const older = (a, b) => { const x = String(a || '0').split('-')[0].split('.').map(Number), y = String(b || '0').split('-')[0].split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

// -> {version, from: 'github' | 'npm' | null, dev}. from is null when this morshed isn't the
// project's own, or is a linked folder or somebody's fork: nothing to update here then.
function about(dir, { kit = KIT } = {}) {
  const version = (readJson(path.join(kit, 'package.json')) || {}).version || null;
  const own = path.join(dir, 'node_modules', 'morshed'), pkg = readJson(path.join(dir, 'package.json')) || {};
  const dev = !(pkg.dependencies || {}).morshed && !!(pkg.devDependencies || {}).morshed;
  const spec = String((pkg.dependencies || {}).morshed || (pkg.devDependencies || {}).morshed || '');
  let linked = true; try { linked = fs.lstatSync(own).isSymbolicLink(); } catch (e) { /* not installed */ }
  let from = null;
  if (!linked && real(own) === real(kit)) {
    if (new RegExp(`^(github:|git\\+https://github\\.com/|git\\+ssh://git@github\\.com/|https://github\\.com/)?${REPO}(\\.git)?(#.*)?$`).test(spec)) from = 'github';
    else if (/^(latest|[~^]?\d+\.\d+\.\d+)$/.test(spec)) from = 'npm';
  }
  return { version, from, dev };
}

async function ask(url, fetcher, headers = {}) {
  const r = await fetcher(url, { headers, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r) throw new Error('Couldn\u2019t look for a newer Morshed. Check the internet connection, then try again.');
  if (!r.ok) throw new Error(`Couldn\u2019t look for a newer Morshed (answer ${r.status}). Try again in a few minutes.`);
  return r;
}
async function newest(from, { fetcher = fetch } = {}) {
  const v = (await (await ask(from === 'npm' ? 'https://registry.npmjs.org/morshed/latest' : `https://raw.githubusercontent.com/${REPO}/main/package.json`, fetcher)).json()).version;
  if (!VERSION.test(v || '')) throw new Error('The answer didn\u2019t say which Morshed is newest.');
  return v;
}

// What the studio shows: {version, newest, can}. Asked at most every few hours, unless `now`.
const HOURS = 6 * 3600 * 1000;
let asked = null;
async function state(dir, { now = false, kit = KIT, fetcher = fetch } = {}) {
  const a = about(dir, { kit });
  if (!a.from) return { version: a.version, newest: null, can: false };
  if (now || !asked || asked.from !== a.from || Date.now() - asked.at > HOURS) asked = { from: a.from, at: Date.now(), newest: await newest(a.from, { fetcher }) };
  return { version: a.version, newest: asked.newest, can: older(a.version, asked.newest) };
}

const runs = (cmd, args, cwd) => new Promise((ok, no) => {
  const c = require('./tools').start(cmd, args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { said = (said + d).slice(-4000); });
  c.on('error', (e) => no(e.code === 'ENOENT' ? new Error('npm isn\u2019t on this computer. Install Node.js, then try again.') : e));
  c.on('close', (code) => (code === 0 ? ok(said) : no(new Error(said.trim().split('\n').filter((l) => !/complete log|^npm error\s*$/.test(l)).pop() || `${cmd} stopped`))));
});

// Puts the newest one in, checks that it starts, and builds the project with it. Anything that
// fails before the build puts the project back as it was. -> {version, built}
let busy = false;
async function update(dir, { kit = KIT, fetcher = fetch, run = runs } = {}) {
  const a = about(dir, { kit });
  if (!a.from) throw new Error('This project doesn\u2019t have its own Morshed to update.');
  if (busy) throw new Error('Already updating.');
  busy = true;
  const own = path.join(dir, 'node_modules', 'morshed');
  const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-before-'));
  const files = ['package.json', 'package-lock.json', path.join('node_modules', '.package-lock.json')];
  try {
    const want = await newest(a.from, { fetcher });
    if (!older(a.version, want)) return { version: a.version, built: true };
    let spec = `morshed@^${want}`;
    if (a.from === 'github') {
      const sha = (await (await ask(`https://api.github.com/repos/${REPO}/commits/main`, fetcher, { Accept: 'application/vnd.github.sha' })).text()).trim();
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('GitHub didn\u2019t say which Morshed is newest. Try again in a few minutes.');
      spec = `github:${REPO}#${sha}`;
    }
    files.forEach((f, i) => { if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(keep, String(i))); });
    fs.cpSync(own, path.join(keep, 'morshed'), { recursive: true });
    try {
      await run('npm', ['install', spec, a.dev ? '--save-dev' : '--save', '--ignore-scripts', '--no-audit', '--no-fund'], dir);
      const got = (readJson(path.join(own, 'package.json')) || {}).version;
      if (!got || older(got, want)) throw new Error('The newest Morshed didn\u2019t arrive. Try again in a few minutes.');
      await run(process.execPath, ['-e', 'require(process.argv[1])', path.join(own, 'js', 'lib', 'serve.js')], dir).catch((e) => { throw new Error(`Morshed ${got} doesn\u2019t start here: ${e.message}`); });
    } catch (e) {
      fs.rmSync(own, { recursive: true, force: true }); fs.cpSync(path.join(keep, 'morshed'), own, { recursive: true });
      files.forEach((f, i) => { const k = path.join(keep, String(i)); if (fs.existsSync(k)) fs.copyFileSync(k, path.join(dir, f)); else fs.rmSync(path.join(dir, f), { force: true }); });
      throw e;
    }
    // npm writes GitHub addresses that need an SSH key: the plain one works for everybody.
    const lock = path.join(dir, 'package-lock.json');
    if (fs.existsSync(lock)) { const t = fs.readFileSync(lock, 'utf8'), u = t.split(`git+ssh://git@github.com/${REPO}`).join(`git+https://github.com/${REPO}`); if (u !== t) fs.writeFileSync(lock, u); }
    const built = await run(process.execPath, [path.join(own, 'bin', 'morshed.js'), 'build'], dir).then(() => true, () => false);
    return { version: readJson(path.join(own, 'package.json')).version, built };
  } finally { busy = false; fs.rmSync(keep, { recursive: true, force: true }); }
}

module.exports = { about, newest, state, update, older };
