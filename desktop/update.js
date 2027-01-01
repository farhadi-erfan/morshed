// The installed app's morshed: the one it carries, or a newer one it downloaded
// (Update the app). A download goes beside the person's settings, never into the
// app, so the app's signature and macOS's folder permissions stay as they are.
// The app's own morshed is always there to fall back on. Plain Node, no Electron.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

// Under its new name first, then the old one.
const REPOS = ['farhadi-erfan/morshed', 'farhadi-erfan/rigkit'];
const LATEST = (repo) => `https://raw.githubusercontent.com/${repo}/main/package.json`;
const TARBALL = (repo) => `https://codeload.github.com/${repo}/tar.gz/refs/heads/main`;
const PARTS = ['bin', 'js', 'python', 'editor', 'demo', 'skill', 'templates', 'mocap', 'desktop', 'package.json', 'README.md', 'LICENSE'];
// (rigkit: its name before 0.34, kept where it's already used)
const first = (under, names) => path.join(under, names.find((n) => fs.existsSync(path.join(under, n))) || names[0]);
const settings = () => process.env.MORSHED_CONFIG_DIR || process.env.RIGKIT_CONFIG_DIR || first(path.join(os.homedir(), '.config'), ['morshed', 'rigkit']);
const kitsDir = () => first(settings(), ['app-morshed', 'app-rigkit']);
const notesFile = () => path.join(settings(), 'app-notes.json');

function cmpVersion(a, b) {
  const n = (v) => String(v || '0').split('-')[0].split('.').map(Number), pa = n(a), pb = n(b);
  for (let i = 0; i < 3; i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x !== y) return x < y ? -1 : 1; }
  return 0;
}
const versionAt = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version; } catch (e) { return null; } };
const whole = (dir) => ['js/lib/home.js', 'js/lib/serve.js', 'editor/studio.html', 'package.json'].every((f) => fs.existsSync(path.join(dir, f)));
const VERSION = /^\d+\.\d+\.\d+$/; // also the folder's name: a downloaded one is finished only once it has it

// The morshed to run: the newest downloaded one that's newer than the app's own, else the app's own.
function choose(own) {
  let best = own, dirs = [];
  try { dirs = fs.readdirSync(kitsDir()).filter((d) => VERSION.test(d)); } catch (e) { /* none downloaded */ }
  for (const d of dirs) { const dir = path.join(kitsDir(), d); if (whole(dir) && versionAt(dir) === d && cmpVersion(d, versionAt(best)) > 0) best = dir; }
  return best;
}
// A downloaded morshed that doesn't start is put aside, so the next start uses the one before it.
function reject(dir) {
  if (path.dirname(dir) !== kitsDir()) return false;
  try { fs.renameSync(dir, `${dir}.broken-${Date.now()}`); return true; } catch (e) { return false; }
}

async function get(address, fetcher) {
  let r = null;
  for (const repo of REPOS) { r = await fetcher(address(repo), { signal: AbortSignal.timeout(180000) }).catch(() => null); if (!r || r.status !== 404) break; }
  if (!r) throw new Error('Couldn\u2019t reach GitHub. Check the internet connection, then try again.');
  if (!r.ok) throw new Error(`GitHub didn\u2019t send the update (answer ${r.status}). Try again in a few minutes.`);
  return r;
}
// -> the newest version, e.g. "0.33.0".
async function latest({ fetcher = fetch } = {}) {
  const v = (await (await get(LATEST, fetcher)).json()).version;
  if (!VERSION.test(v || '')) throw new Error('GitHub\u2019s answer didn\u2019t say which version is newest.');
  return v;
}
// Downloads the newest morshed, checks that it runs, and only then puts it where choose() finds it. -> {dir, version}
async function download({ fetcher = fetch, node = process.execPath } = {}) {
  fs.mkdirSync(kitsDir(), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(kitsDir(), 'new-'));
  try {
    const tgz = path.join(tmp, 'morshed.tgz'), at = path.join(tmp, 'morshed');
    fs.writeFileSync(tgz, Buffer.from(await (await get(TARBALL, fetcher)).arrayBuffer()));
    fs.mkdirSync(at);
    const run = (cmd, args, opts = {}) => new Promise((ok, no) => cp.execFile(cmd, args, { timeout: 60000, maxBuffer: 1 << 24, ...opts }, (e, out, err) => (e ? no(new Error(String(err || e.message).trim().split('\n').pop())) : ok(out))));
    await run('tar', ['-xzf', tgz, '--strip-components', '1', '-C', at]);
    for (const f of fs.readdirSync(at)) if (!PARTS.includes(f)) fs.rmSync(path.join(at, f), { recursive: true, force: true });
    const version = versionAt(at);
    if (!whole(at) || !VERSION.test(version || '')) throw new Error('The download isn\u2019t complete. Try again.');
    await run(node, ['-e', 'require(process.argv[1]); require(process.argv[2])', path.join(at, 'js', 'lib', 'home.js'), path.join(at, 'js', 'lib', 'serve.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).catch((e) => { throw new Error(`The new version doesn\u2019t start here, so the app keeps the one it has. (${e.message})`); });
    const dir = path.join(kitsDir(), version);
    if (fs.existsSync(dir)) fs.renameSync(dir, path.join(tmp, 'before'));
    fs.renameSync(at, dir);
    // Older downloads aren't needed any more (the app still carries its own).
    for (const d of fs.readdirSync(kitsDir())) if (VERSION.test(d) && cmpVersion(d, version) < 0) fs.rmSync(path.join(kitsDir(), d), { recursive: true, force: true });
    return { dir, version };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// "Not now" is remembered for that version, so the note doesn't come back each time the project opens.
const notes = () => { try { return JSON.parse(fs.readFileSync(notesFile(), 'utf8')); } catch (e) { return {}; } };
const skipped = (version) => cmpVersion(version, notes().skipped) <= 0;
function skip(version) { fs.mkdirSync(settings(), { recursive: true }); fs.writeFileSync(notesFile(), JSON.stringify({ ...notes(), skipped: version }, null, 2)); }

module.exports = { choose, reject, latest, download, skipped, skip, cmpVersion, versionAt, kitsDir };
