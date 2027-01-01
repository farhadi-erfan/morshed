// The studio's working copy from Git, for a hosted studio with no disk of its
// own (a free-tier instance that sleeps and loses its files):
//
//   morshed editor --repo <git url> --branch <base> [--draft-branch <name>] [--workdir <dir>]
//
// On start the project is cloned into temporary storage (and `npm ci` run if
// it has a lockfile). What the studio saves is written there, then committed
// and pushed to the draft branch (debounced, flushed when idle and on
// SIGTERM / SIGINT), and a pull request from the draft branch to the base is
// opened once and updated by every push. The base branch is never pushed to.
//
// The token: GITHUB_TOKEN (or MORSHED_GITHUB_TOKEN) from the environment. git
// gets it as a per-command header through its environment (never in a URL or
// a config file), and it is redacted from anything printed.
//
// Also here: running morshed verify on GitHub (dispatching the project's verify
// workflow, which calls morshed's reusable morshed-verify.yml, and reading its
// report artifact), and the Publish hook (a configured URL told the draft
// branch's commit and a channel).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const API = () => (process.env.MORSHED_GITHUB_API || 'https://api.github.com').replace(/\/$/, '');
// Secrets leave the environment on first use, so the studio's other children
// (npm ci, morshed build, draw.py, a project's commands) never inherit them;
// git gets the GitHub token as a header, the publish hook its own token.
const SECRETS = {};
function secret(...names) {
  for (const n of names) {
    if (process.env[n]) { SECRETS[n] = process.env[n]; delete process.env[n]; }
    if (SECRETS[n]) return SECRETS[n];
  }
  return '';
}
const tokenOf = () => secret('MORSHED_GITHUB_TOKEN', 'GITHUB_TOKEN');
const redact = (s) => { let out = String(s); for (const t of Object.values(SECRETS).concat(tokenOf())) if (t) out = out.split(t).join('<token>'); return out.replace(/(AUTHORIZATION: basic )\S+/gi, '$1<token>').replace(/\/\/[^/@\s]*@/g, '//<credentials>@'); };

// owner/repo of a GitHub URL (https or git@), else null.
function ghRepo(url) {
  // MORSHED_GITHUB_REPO=owner/name: the GitHub repository for the API when the remote URL doesn't say (a mirror, a test).
  const o = /^([\w.-]+)\/([\w.-]+)$/.exec(process.env.MORSHED_GITHUB_REPO || '');
  if (o) return { owner: o[1], repo: o[2] };
  const m = /github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(String(url));
  return m ? { owner: m[1], repo: m[2] } : null;
}

function gitEnv() {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  const t = tokenOf();
  if (t) {
    // A header for GitHub over https, passed through git's environment config.
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${t}`).toString('base64')}`;
  }
  return env;
}
const ident = () => ['-c', `user.name=${process.env.MORSHED_GIT_NAME || 'morshed studio'}`, '-c', `user.email=${process.env.MORSHED_GIT_EMAIL || 'morshed-studio@users.noreply.github.com'}`];
function git(cwd, args, { allowFail = false } = {}) {
  const r = spawnSync('git', args, { cwd, env: gitEnv(), encoding: 'utf8', maxBuffer: 64e6 });
  if (r.status !== 0 && !allowFail) throw new Error(`git ${args[0]} failed: ${redact((r.stderr || r.stdout || '').trim().slice(-600))}`);
  return r;
}
const gitAsync = (cwd, args) => new Promise((ok, no) => {
  const p = spawn('git', args, { cwd, env: gitEnv() });
  let err = '';
  p.stderr.on('data', (d) => (err += d));
  p.on('close', (code) => (code === 0 ? ok() : no(new Error(`git ${args[0]} failed: ${redact(err.trim().slice(-600))}`))));
});

async function gh(method, p, body) {
  const t = tokenOf();
  const r = await fetch(`${API()}${p}`, { method, headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'morshed-studio', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'follow' });
  if (r.status === 204) return null;
  const text = method === 'GET' && /\/zip$/.test(p) ? null : await r.text();
  if (!r.ok) throw new Error(`GitHub ${method} ${p.split('?')[0]}: ${r.status} ${redact((text || '').slice(0, 300))}`);
  return text ? JSON.parse(text) : null;
}

// A branch name git accepts, not an option in disguise.
function checkBranch(b) {
  if (!b || String(b).startsWith('-') || spawnSync('git', ['check-ref-format', '--branch', String(b)], { encoding: 'utf8' }).status !== 0) throw new Error(`"${b}" isn't a valid branch name`);
}

// Clone (or reuse) the working copy. -> {dir, base, draft, repo}
function clone({ repo, base = 'main', draft, workdir, log = console.log }) {
  if (!repo) throw new Error('--repo <git url> is needed');
  draft = draft || process.env.MORSHED_DRAFT_BRANCH;
  if (!draft) { // saves waiting on a branch from before the new name stay on it
    checkBranch(base);
    const old = spawnSync('git', ['ls-remote', '--heads', repo, `refs/heads/rigkit-studio/${base}`, `refs/heads/morshed-studio/${base}`], { env: gitEnv(), encoding: 'utf8', timeout: 60000 }).stdout || '';
    draft = /rigkit-studio/.test(old) && !/morshed-studio/.test(old) ? `rigkit-studio/${base}` : `morshed-studio/${base}`;
  }
  if (draft === base) throw new Error(`the draft branch can't be the base branch (${base}): the studio never pushes to it`);
  for (const b of [base, draft]) checkBranch(b);
  tokenOf(); // out of the environment before npm ci runs
  const dir = path.resolve(workdir || path.join(os.tmpdir(), `morshed-studio-${crypto.createHash('sha1').update(`${repo}#${base}#${draft}`).digest('hex').slice(0, 10)}`));
  if (fs.existsSync(path.join(dir, '.git'))) {
    log(`morshed: reusing the working copy in ${dir}`);
    git(dir, ['fetch', '--quiet', 'origin', base]);
  } else {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    log(`morshed: cloning ${redact(repo)} (${base}) into ${dir}`);
    git(path.dirname(dir), ['clone', '--quiet', '--branch', base, '--single-branch', repo, dir]);
  }
  // Carry on from an earlier draft, if the draft branch exists; else start it from the base.
  const remoteDraft = git(dir, ['ls-remote', '--heads', 'origin', draft]).stdout.trim();
  if (remoteDraft) {
    git(dir, ['fetch', '--quiet', 'origin', `+refs/heads/${draft}:refs/remotes/origin/${draft}`]);
    git(dir, ['checkout', '--quiet', '-B', draft, `origin/${draft}`]);
  } else git(dir, ['checkout', '--quiet', '-B', draft, `origin/${base}`]);
  gitForProjectFiles(dir);
  const caught = catchUp(dir, base, log);
  // Output and per-machine state never go into a commit, .gitignore or not.
  const ex = path.join(dir, '.git', 'info', 'exclude');
  const have = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
  const want = ['morshed-verify/', 'morshed-render/', '.morshed/', 'rigkit-verify/', 'rigkit-render/', '.rigkit/', 'node_modules/', '.env', '.env.*', '*.barare-wal', '*.barare-shm'].filter((l) => !have.split('\n').includes(l));
  if (want.length) { fs.mkdirSync(path.dirname(ex), { recursive: true }); fs.appendFileSync(ex, `${have && !have.endsWith('\n') ? '\n' : ''}# Morshed studio\n${want.join('\n')}\n`); }
  // The project's packages, when it has a lockfile. Dev dependencies too,
  // whatever NODE_ENV or npm's config say: projects keep morshed (whose presets
  // morshed.config.js requires) in devDependencies, and a host's production mode
  // would leave it out.
  if (fs.existsSync(path.join(dir, 'package-lock.json')) && (!fs.existsSync(path.join(dir, 'node_modules')) || caught.files.includes('package-lock.json'))) npmCi(dir, log);
  ensureMorshed(dir, log);
  drawParts(dir, log, { redraw: caught.files });
  return { dir, base, draft, repo };
}

// A project kept as one file merges document by document (gitview.js), in this
// clone only: its attributes go in .git/info, never into a commit.
function gitForProjectFiles(dir) {
  const run = `"${process.execPath}" "${path.join(KIT, 'bin', 'morshed.js')}" git`;
  git(dir, ['config', 'merge.barare.name', 'morshed project file merge']);
  git(dir, ['config', 'merge.barare.driver', `${run} merge %O %A %B %P`]);
  const f = path.join(dir, '.git', 'info', 'attributes'), line = '*.barare merge=barare -text';
  const had = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  if (!had.split('\n').includes(line)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `${had && !had.endsWith('\n') ? had + '\n' : had}${line}\n`); }
}

function npmCi(dir, log) {
  log('morshed: npm ci --include=dev');
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--include=dev', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit', env: npmEnv() });
  if (r.error || r.status !== 0) log(`morshed: warning: npm ci failed in the working copy (${r.error ? r.error.message : `exit ${r.status}`}); the project's own packages may be missing`);
}

// The draft branch follows its base: once its edits are merged (or it has
// none), it moves up to the base; with edits of its own still open, the base
// is merged in when that's clean, and left alone on a conflict (the pull
// request shows it). Never with unsaved changes in the working copy.
// -> {how: 'current'|'fast-forward'|'merged'|'conflict'|'unsaved'|'failed', files: [changed paths]}
function catchUp(dir, base, log) {
  const none = (how) => ({ how, files: [] });
  if (git(dir, ['fetch', '--quiet', 'origin', `+refs/heads/${base}:refs/remotes/origin/${base}`], { allowFail: true }).status !== 0) return none('failed');
  const ref = `origin/${base}`;
  const has = (a, b) => git(dir, ['merge-base', '--is-ancestor', a, b], { allowFail: true }).status === 0;
  if (has(ref, 'HEAD')) return none('current');
  if (git(dir, ['status', '--porcelain']).stdout.trim()) return none('unsaved'); // new files too (ignored ones, like drawn parts, don't count)
  const before = git(dir, ['rev-parse', 'HEAD']).stdout.trim();
  let how;
  if (has('HEAD', ref)) {
    git(dir, ['merge', '--quiet', '--ff-only', ref]);
    how = 'fast-forward';
  } else {
    const r = git(dir, [...ident(), 'merge', '--quiet', '--no-edit', '-m', `studio: merge ${base}`, ref], { allowFail: true });
    if (r.status !== 0) {
      git(dir, ['merge', '--abort'], { allowFail: true });
      log(`morshed: warning: ${base} moved on and doesn't merge cleanly into the draft branch; the studio stays on the draft's own version until the pull request is resolved`);
      return none('conflict');
    }
    how = 'merged';
  }
  const files = git(dir, ['diff', '--name-only', before, 'HEAD']).stdout.split('\n').filter(Boolean);
  log(`morshed: the draft branch caught up with ${base} (${how}, ${files.length} file${files.length === 1 ? '' : 's'})`);
  return { how, files };
}

// A character's drawn parts (characters/<name>/parts/, from draw.py --parts) are
// usually git-ignored, so a fresh clone has none and the Parts tab would be
// empty: draw the missing ones. draw.py also rewrites its rig.json; anything it
// changes that Git tracks is put back, so a start never becomes a commit.
// Python: MORSHED_PYTHON, else python3 (morshed's drawing needs shapely).
// only: a character folder, to draw just that one (the CLI's parts commands).
function drawParts(dir, log, { redraw = [], only = null } = {}) {
  const missing = [];
  const changedDirs = new Set(redraw.filter((f) => /(^|\/)draw\.py$/.test(f) || /\.py$/.test(f)).map((f) => path.dirname(path.join(dir, f))));
  const walk = (d, depth) => {
    if (depth > 4) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.') || ['node_modules', 'parts', 'source', 'build', 'morshed-build', 'morshed-verify', 'morshed-render', 'rigkit-build', 'rigkit-verify', 'rigkit-render'].includes(e.name)) continue;
      const sub = path.join(d, e.name), py = path.join(sub, 'draw.py');
      if (fs.existsSync(py) && !fs.readFileSync(py, 'utf8').includes('__NAME__') && (!fs.existsSync(path.join(sub, 'parts', 'layout.json')) || changedDirs.has(sub))) missing.push(py);
      walk(sub, depth + 1);
    }
  };
  walk(dir, 0);
  if (only) missing.splice(0, missing.length, ...missing.filter((py) => path.dirname(py) === path.resolve(only)));
  if (!missing.length) return { drawn: [], failed: [] };
  const changed = () => new Set(git(dir, ['diff', '--name-only'], { allowFail: true }).stdout.split('\n').filter(Boolean));
  const before = changed();
  const python = process.env.MORSHED_PYTHON || 'python3';
  const drawn = [], failed = [];
  for (const py of missing) {
    const rel = path.relative(dir, py).split(path.sep).join('/');
    log(`morshed: drawing the parts: ${rel} --parts`);
    const r = spawnSync(python, [py, '--parts'], { cwd: dir, encoding: 'utf8', env: npmEnv(), timeout: 180000 });
    if (r.error || r.status !== 0) {
      const why = r.error ? r.error.message : (String(r.stderr || '').trim().split('\n').pop() || `exit ${r.status}`);
      log(`morshed: warning: ${rel} --parts failed (${why}); the Parts tab stays empty until From drawing works${/shapely/.test(why) ? " (pip install 'shapely>=2')" : ''}`);
      failed.push(rel);
    } else drawn.push(rel);
  }
  const touched = [...changed()].filter((f) => !before.has(f));
  if (touched.length) {
    git(dir, ['checkout', '--', ...touched], { allowFail: true });
    log(`morshed: drawing changed ${touched.join(', ')}; put back as committed (this start saves nothing)`);
  }
  return { drawn, failed };
}

// npm runs the project's install scripts: it gets no secrets (the GitHub and
// publish tokens, AI keys, passwords). A registry's own token (NPM_TOKEN,
// NODE_AUTH_TOKEN) stays, for private packages.
function npmEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k in SECRETS || (/TOKEN|SECRET|PASSWORD|_API_KEY$|^(MORSHED|RIGKIT)_ACCESS/i.test(k) && !/^(NPM_TOKEN|NODE_AUTH_TOKEN)$/.test(k))) continue;
    env[k] = v;
  }
  return env;
}

// The morshed a working copy's require('morshed/...') finds: {root, version} or null.
function morshedFrom(dir) {
  let main;
  // From the working copy itself (require.resolve here would find this morshed by its own name first).
  const from = require('module').createRequire(require('./oldname').config(dir));
  for (const n of require('./oldname').PKG) { try { main = from.resolve(n); break; } catch (e) { /* the other name */ } }
  if (!main) return null;
  for (let d = path.dirname(main); path.dirname(d) !== d; d = path.dirname(d)) {
    const pj = path.join(d, 'package.json');
    if (fs.existsSync(pj)) {
      try { const j = JSON.parse(fs.readFileSync(pj, 'utf8')); if (require('./oldname').isPkg(j.name)) return { root: d, version: j.version }; } catch (e) { /* keep looking */ }
    }
  }
  return null;
}
const KIT = path.join(__dirname, '..', '..');
const KIT_VERSION = require('../../package.json').version;
// morshed.config.js requires morshed's presets: make sure the working copy finds a
// morshed. Not installed there (no lockfile, not listed, npm failed): link the
// running one into its node_modules, and say so. Another version: say so too.
function ensureMorshed(dir, log) {
  let found = morshedFrom(dir);
  if (!found) {
    // Under the name its settings ask for.
    let pkg = 'morshed'; try { if (/['"]rigkit(\/|['"])/.test(fs.readFileSync(require('./oldname').config(dir), 'utf8'))) pkg = 'rigkit'; } catch (e) { /* the new one */ }
    const nm = path.join(dir, 'node_modules'), at = path.join(nm, pkg);
    try {
      fs.mkdirSync(nm, { recursive: true });
      if (fs.existsSync(at) || isLink(at)) fs.rmSync(at, { recursive: true, force: true }); // a broken install
      fs.symlinkSync(KIT, at, process.platform === 'win32' ? 'junction' : 'dir');
      found = morshedFrom(dir);
      log(`morshed: the working copy has no morshed installed (not in its package.json or package-lock.json, or npm failed): using this morshed ${KIT_VERSION}, linked at node_modules/${pkg}`);
    } catch (e) {
      log(`morshed: warning: the working copy has no morshed installed, and linking this one failed (${e.message}): its morshed.config.js won't load`);
      return { linked: false, version: null };
    }
    return { linked: true, version: found ? found.version : KIT_VERSION };
  }
  if (found.version !== KIT_VERSION) log(`morshed: warning: the project uses morshed ${found.version} and this studio is ${KIT_VERSION}: the studio's build may not match the project's own (morshed build there)`);
  return { linked: false, version: found.version };
}
function isLink(p) { try { return fs.lstatSync(p).isSymbolicLink(); } catch (e) { return false; } }

// The sync loop: mark() after a write; commits and pushes after `debounceMs`
// of quiet (at most `maxWaitMs` after the first unsynced write).
// project: for a project kept as one file, {settle(), release(),
// reload()} (bin/morshed.js): settle saves the working copy into the file and
// closes it, so git reads a whole file; release only closes it; reload lays
// out what git brought in.
function syncer({ dir, base, draft, repo, project = null, debounceMs = 15000, maxWaitMs = 60000, followMs = +(process.env.MORSHED_FOLLOW_MS || 60000), log = console.log }) {
  if (draft === base) throw new Error('the draft branch can\'t be the base branch');
  const gr = ghRepo(repo);
  const st = { repo: redact(repo), base, draft, state: 'clean', lastSync: null, error: null, pr: null, commit: null, pending: false };
  let timer = null, first = 0, running = null, exiting = false;
  st.commit = git(dir, ['rev-parse', 'HEAD']).stdout.trim();
  const findPr = async () => {
    if (!gr || st.pr || !tokenOf()) return;
    try {
      const list = await gh('GET', `/repos/${gr.owner}/${gr.repo}/pulls?state=open&head=${encodeURIComponent(`${gr.owner}:${draft}`)}&base=${encodeURIComponent(base)}`);
      if (list && list[0]) st.pr = { number: list[0].number, url: list[0].html_url };
    } catch (e) { /* no token or no network: fine for now */ }
  };
  findPr();
  // Commit what changed, put it on top of the remote draft branch (someone
  // else may have pushed), push; retry if the branch moved meanwhile. A real
  // conflict: the local work goes to a rescue branch instead (never a force
  // push), and the header says where.
  async function pushWork() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const remoteHas = git(dir, ['ls-remote', '--heads', 'origin', draft]).stdout.trim();
      if (remoteHas) {
        git(dir, ['fetch', '--quiet', 'origin', `+refs/heads/${draft}:refs/remotes/origin/${draft}`]);
        const behind = git(dir, ['rev-list', '--count', `HEAD..origin/${draft}`]).stdout.trim();
        if (behind !== '0') {
          if (project) project.release(); // git replaces the file; what's saved is committed already
          const r = git(dir, [...ident(), 'rebase', '--quiet', `origin/${draft}`], { allowFail: true });
          if (r.status !== 0) {
            git(dir, ['rebase', '--abort'], { allowFail: true });
            if (project) project.reload();
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
            const rescue = st.rescue ? st.rescue.branch : `${draft}-rescue-${stamp}`; // later saves join the same rescue branch
            await gitAsync(dir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${rescue}`]);
            st.rescue = { branch: rescue, at: new Date().toISOString() };
            throw new Error(`${draft} changed on GitHub in a way that conflicts with the studio's edits: they were pushed to ${rescue} instead (nothing was overwritten). Merge them by hand, then restart the studio.`);
          }
          if (project) project.reload();
        }
      }
      const head = git(dir, ['rev-parse', 'HEAD']).stdout.trim();
      const remote = git(dir, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${draft}`], { allowFail: true }).stdout.trim();
      if (head === remote) return head;
      try {
        await gitAsync(dir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${draft}`]); // only ever the draft branch, never forced
        git(dir, ['update-ref', `refs/remotes/origin/${draft}`, head]);
        return head;
      } catch (e) {
        if (attempt === 2 || !/rejected|non-fast-forward|fetch first|stale/i.test(e.message)) throw e;
      }
    }
  }
  // The pull request: opened once, a new one after it's merged or closed. Its trouble doesn't stop saving.
  async function prFor(head) {
    if (!gr || !tokenOf()) return;
    try {
      if (st.pr) {
        const pr = await gh('GET', `/repos/${gr.owner}/${gr.repo}/pulls/${st.pr.number}`);
        if (pr && pr.state !== 'open') st.pr = null;
      }
      if (!st.pr && head !== git(dir, ['rev-parse', `origin/${base}`]).stdout.trim()) {
        await findPr();
        if (!st.pr) {
          const pr = await gh('POST', `/repos/${gr.owner}/${gr.repo}/pulls`, { title: `Studio edits (${draft})`, head: draft, base, body: 'Edits saved in the Morshed studio. Each save pushes to this branch.\n\nMerge to take them into the base branch.', draft: false });
          st.pr = { number: pr.number, url: pr.html_url };
        }
      }
      st.prError = null;
    } catch (e) { st.prError = redact(e.message); }
  }
  async function sync() {
    if (running) return running;
    running = (async () => {
      clearTimeout(timer); timer = null; first = 0;
      st.state = 'syncing'; st.error = null;
      try {
        if (project) project.settle();
        git(dir, ['add', '-A']);
        const changed = git(dir, ['diff', '--cached', '--name-only']).stdout.trim().split('\n').filter(Boolean);
        if (changed.length) {
          const summary = changed.length <= 3 ? changed.join(', ') : `${changed.slice(0, 3).join(', ')} and ${changed.length - 3} more`;
          git(dir, [...ident(), 'commit', '--quiet', '-m', `studio: ${summary}`, '-m', 'Saved in the Morshed studio.']);
        }
        const head = await pushWork();
        st.commit = head;
        st.rescue = null;
        await prFor(head);
        st.state = st.pending ? 'pending' : 'synced';
        st.lastSync = new Date().toISOString();
      } catch (e) {
        st.state = 'error'; st.error = redact(e.message);
        log(`morshed: sync failed: ${st.error}`);
      } finally { running = null; }
      if (st.pending && !exiting) { st.pending = false; schedule(); }
    })();
    return running;
  }
  function schedule() {
    if (running) { st.pending = true; return; }
    if (!first) first = Date.now();
    st.state = 'pending';
    clearTimeout(timer);
    timer = setTimeout(sync, Math.max(0, Math.min(debounceMs, first + maxWaitMs - Date.now())));
  }
  // Flush on shutdown (a sleeping free-tier instance gets SIGTERM): wait for
  // a sync in flight, then always a final one, which commits a dirty tree and
  // pushes unpushed commits whatever state it was in (an earlier failed push
  // included); a second try if that fails; all within about 25 s.
  const flushAndExit = async (sig) => {
    if (exiting) return; exiting = true;
    log(`morshed: ${sig}: saving to ${draft} first`);
    const done = (code) => process.exit(code);
    setTimeout(() => { log(`morshed: gave up saving after 25 s (state ${st.state})`); done(1); }, 25000).unref();
    clearTimeout(timer); timer = null;
    try { if (running) await running; } catch (e) { /* the final sync reports */ }
    st.pending = false;
    await sync();
    if (st.state === 'error') { log('morshed: retrying the save once'); await sync(); }
    done(st.state === 'error' ? 1 : 0);
  };
  const hook = () => { process.on('SIGTERM', () => flushAndExit('SIGTERM')); process.on('SIGINT', () => flushAndExit('SIGINT')); };
  // Follow the base while running (merged pull requests, other pushes): every
  // followMs, when nothing is waiting to be saved. The open page sees the new
  // files through its live updates.
  function follow() {
    if (running || timer || exiting || st.state === 'error') return { how: 'busy', files: [] };
    let r;
    if (project) project.settle();
    try { r = catchUp(dir, base, log); } catch (e) { log(`morshed: following ${base} failed: ${redact(e.message)}`); return { how: 'failed', files: [] }; }
    st.follow = { how: r.how, at: new Date().toISOString() };
    if (r.how === 'fast-forward' || r.how === 'merged') {
      if (r.files.includes('package-lock.json')) npmCi(dir, log);
      if (project) project.reload(); else drawParts(dir, log, { redraw: r.files });
      st.commit = git(dir, ['rev-parse', 'HEAD']).stdout.trim();
      schedule(); // the draft branch on GitHub moves up too
    }
    return r;
  }
  const followTimer = followMs > 0 ? setInterval(follow, followMs) : null;
  if (followTimer && followTimer.unref) followTimer.unref();
  return { status: () => ({ ...st }), mark: schedule, sync, hook, follow, dir, repoUrl: repo };
}

// ---- verify on GitHub --------------------------------------------------------
// The project's verify workflow (verify.workflow in morshed.config.js, default
// "verify.yml"; it should call morshed-verify.yml and allow workflow_dispatch),
// run on the draft branch.
async function verifyStart({ repo, ref, workflow = 'verify.yml' }) {
  const gr = ghRepo(repo);
  if (!gr) throw new Error('verify on GitHub needs a github.com repository');
  const since = new Date(Date.now() - 5000).toISOString();
  await gh('POST', `/repos/${gr.owner}/${gr.repo}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, { ref });
  return { workflow, ref, since };
}
// The latest run of the workflow on ref since `since`, its state, and (when done) its report.
async function verifyStatus({ repo, ref, workflow = 'verify.yml', since, extractTo }) {
  const gr = ghRepo(repo);
  const runs = await gh('GET', `/repos/${gr.owner}/${gr.repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?branch=${encodeURIComponent(ref)}&event=workflow_dispatch&per_page=5`);
  const run = (runs.workflow_runs || []).find((r) => !since || r.created_at >= since.slice(0, 19));
  if (!run) return { state: 'queued' };
  const out = { state: run.status, conclusion: run.conclusion, url: run.html_url, id: run.id };
  if (run.status !== 'completed' || !extractTo) return out;
  const arts = await gh('GET', `/repos/${gr.owner}/${gr.repo}/actions/runs/${run.id}/artifacts`);
  const art = (arts.artifacts || []).find((a) => /^(morshed|rigkit)-verify$/.test(a.name));
  if (!art) return { ...out, note: 'the run made no morshed-verify artifact' };
  const t = tokenOf();
  const r = await fetch(`${API()}/repos/${gr.owner}/${gr.repo}/actions/artifacts/${art.id}/zip`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'morshed-studio', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, redirect: 'follow' });
  if (!r.ok) return { ...out, note: `couldn't download the report (${r.status})` };
  const files = unzip(Buffer.from(await r.arrayBuffer()));
  fs.rmSync(extractTo, { recursive: true, force: true });
  for (const [name, data] of Object.entries(files)) {
    const f = path.join(extractTo, name);
    if (!f.startsWith(path.resolve(extractTo) + path.sep)) continue; // no ../ in a zip
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, data);
  }
  let report = null;
  try { report = JSON.parse(fs.readFileSync(path.join(extractTo, 'report.json'), 'utf8')); } catch (e) { /* none */ }
  return { ...out, report };
}
// A zip's files (stored or deflated), by name.
function unzip(buf) {
  const out = {};
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extra + comment;
    if (name.endsWith('/')) continue;
    const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.slice(lh, lh + size);
    out[name] = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null;
    if (!out[name]) delete out[name];
  }
  return out;
}

// ---- publish ----------------------------------------------------------------
// publish: { url, tokenEnv (default MORSHED_PUBLISH_TOKEN), channel (default "beta") }
// in morshed.config.js, or MORSHED_PUBLISH_URL / MORSHED_PUBLISH_TOKEN. -> settings or null
function publishSettings(cfg) {
  const p = (cfg && cfg.publish) || {};
  const url = process.env.MORSHED_PUBLISH_URL || p.url;
  if (!url) return null;
  if (!/^https?:\/\//.test(url)) throw new Error('publish.url must be an http(s) URL');
  const tokenEnv = p.tokenEnv || 'MORSHED_PUBLISH_TOKEN';
  return { url, tokenEnv, channel: p.channel || 'beta', channels: p.channels || [p.channel || 'beta'], ready: !!secret(tokenEnv) };
}
// POST {repo, branch, commit, channel, character?} with the bearer token. -> {status, body}
async function publish(settings, payload) {
  const token = secret(settings.tokenEnv);
  if (!token) throw new Error(`${settings.tokenEnv} isn't set: the publish hook needs its bearer token`);
  const r = await fetch(settings.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'User-Agent': 'morshed-studio' }, body: JSON.stringify(payload) });
  const text = (await r.text()).slice(0, 2000).split(token).join('<token>');
  let body = text; try { body = JSON.parse(text); } catch (e) { /* text */ }
  return { ok: r.ok, status: r.status, body };
}

module.exports = { secret, checkBranch, clone, catchUp, ensureMorshed, drawParts, morshedFrom, npmEnv, syncer, ghRepo, verifyStart, verifyStatus, unzip, publishSettings, publish, redact, git };
