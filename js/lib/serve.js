// A small localhost server for the demo page and the parts editor.
//
//   GET  /                      the demo page (demo/index.html), or the editor with `editor`
//   GET  /morshed/...            morshed's own files (runtime, demo, editor)
//   GET  /characters            editor: folders under the project with parts/layout.json
//   GET  /edit/<id>/<file>      editor: <project>/<id>/parts/<file>
//   GET  /edit/<id>/layout.json editor: draw.py's parts/layout.json with <id>/edits/parts.json on top
//   POST /save/<id>             editor: the layout's changes -> <id>/edits/parts.json (parts/ untouched)
//   POST /svg/<id>/<part>       editor: a part's edited shapes -> <id>/edits/parts/<part>.svg (?from=<part> for a split)
//   GET  /edit/<id>/drawing.json editor: the parts with edited shapes, and whether draw.py's drawing changed since
//   POST /drawing/<id>/<part>?do=revert|keep   editor: Revert to drawing, or keep the edit on today's drawing
//   GET  /parts                 studio: the parts layout editor (editor/editor.html)
//   GET  /studio/characters     studio: the config's characters
//   GET  /studio/<name>         studio: the character's art (built in memory, with
//                               its edits), pivots, poses, edits, and its .riv if any
//   POST /studio/<name>/edits/<pivots|poses>   studio: write <char>/edits/<kind>.json
//   GET  /studio/status         studio: every character's outputs up to date? (morshed check)
//   POST /studio/run            studio: run one of morshed's steps (build, rive, draw, init; nothing else)
//   GET  /studio/job/<n>        studio: that run's log and exit code
//   GET  /studio/rive-status    studio: is the Rive CLI installed and signed in?
//   GET  /source                editor: the Source page (reference artwork)
//   GET  /source-dirs           editor: folders under the project with a draw.py or source/
//   GET  /source/<id>           editor: <id>/source/source.json (+ whether a generator is set)
//   POST /source/<id>/<step>    editor: import (raw file, ?name=), frame, generate, choose, use, mark (JSON)
//   GET  /built                 demo: the characters in the build folder
//   GET  /<anything else>       the project's files
// Listens on 127.0.0.1 unless --host says otherwise. With --base /x every
// route above is served under /x (and still without it, for a proxy that
// strips the prefix); X-Forwarded-Prefix is honoured only with --trust-proxy.
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const source = require('./source');
const PE = require('./partedits');
const OPS = require('./ops');
const PL = require('./plain');
const ACT = require('./actions');
const { ENV, KIT, PAGE } = require('./serve/common');
const ON = require('./oldname');
const { liveEvents, wroteBy } = require('./serve/live');
const { studio } = require('./serve/studio');

const TYPES = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/mp4', '.webp': 'image/webp', '.gif': 'image/gif', '.jpeg': 'image/jpeg', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.riv': 'application/octet-stream', '.css': 'text/css', '.wasm': 'application/wasm' };

function inside(root, rel) {
  const p = path.resolve(root, '.' + path.sep + rel);
  return p === root || p.startsWith(root + path.sep) ? p : null;
}
// A file the server may hand out from the project or morshed's folder: inside
// it, no dotfile or dot-directory on the way (.env, .git, .morshed), and a
// type the pages use (art, images, video, pages, scripts, data, Rive).
const PUBLIC = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.mov', '.webm', '.m4v', '.mp3', '.wav', '.ogg', '.m4a', '.riv', '.wasm', '.map']);
function publicFile(root, rel) {
  const segs = String(rel).split(/[\\/]+/).filter(Boolean);
  if (segs.some((x) => x.startsWith('.'))) return null;
  const p = inside(root, rel);
  return p && PUBLIC.has(path.extname(p).toLowerCase()) ? p : null;
}

function findParts(root) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
      const d = path.join(dir, e.name);
      if (e.name === 'parts' && fs.existsSync(path.join(d, 'layout.json'))) out.push(path.relative(root, dir).split(path.sep).join('/'));
      else walk(d, depth + 1);
    }
  };
  walk(root, 0);
  return out;
}

// Folders that hold a character (a draw.py) or its source record.
function findSources(root) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.') || ['node_modules', 'parts', 'source', 'build', 'morshed-build', 'rigkit-build', 'imported'].includes(e.name)) continue;
      const d = path.join(dir, e.name);
      const draw = path.join(d, 'draw.py');
      const template = fs.existsSync(draw) && fs.readFileSync(draw, 'utf8').includes('__NAME__'); // Morshed's own starter templates
      if ((fs.existsSync(draw) && !template) || fs.existsSync(path.join(d, 'source', 'source.json'))) out.push(path.relative(root, d).split(path.sep).join('/'));
      walk(d, depth + 1);
    }
  };
  walk(root, 0);
  return out;
}
// The project's API (the studio's and the CLI's): its .env, `env:` in the
// config, --env files, and the provider / model choices. -> the env files read.
function projectEnv({ root, config, env = [], provider, model, chatProvider, chatModel }) {
  const G = require('./generate');
  const cfgDir = config ? path.dirname(config) : root;
  let cfgEnv = [];
  // On a project file's working copy, env files are read from the folder beside the project file.
  const beside = require('./secrets').projectFolder();
  try { if (config && fs.existsSync(config)) { cfgEnv = [].concat(require('./config').requireConfig(config).env || []).flatMap((e) => [path.resolve(cfgDir, e), ...(beside ? [path.resolve(beside, e)] : [])]); } } catch (e) { /* config errors are reported elsewhere */ }
  const files = [...new Set([...env.map((e) => path.resolve(e)), ...cfgEnv, path.join(cfgDir, '.env'), ...(beside ? [path.join(beside, '.env')] : [])])].filter((f) => fs.existsSync(f));
  for (const f of files) G.loadEnvFile(f);
  if (provider) process.env.MORSHED_GENERATE = provider;
  if (model) { const p = G.PROVIDERS[provider || 'openai']; if (p && p.model) process.env[p.model] = model; }
  if (chatProvider) process.env.MORSHED_CHAT = chatProvider;
  if (chatModel) process.env.MORSHED_CHAT_MODEL = chatModel;
  return files;
}

// A base path ("/admin-morshed"): "" for none; one or more /segments, no trailing slash.
function normBase(b) {
  if (b == null || b === '' || b === '/') return '';
  const s = '/' + String(b).trim().replace(/^\/+|\/+$/g, '');
  if (!/^(\/[A-Za-z0-9._~-]+)+$/.test(s)) throw new Error(`bad base path "${b}": use something like /admin-morshed`);
  return s;
}
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

// base: the path the studio is served under (its pages, fetches and assets
// all follow it); host: the interface to listen on (127.0.0.1 unless asked);
// trustProxy: honour X-Forwarded-Prefix (the base a proxy strips) - off unless asked.
// The access check for a studio a proxy fronts (morshed editor --access-token-env):
// every request must carry X-Morshed-Access: <token>. -> (req) => allowed?
function accessCheck(token) {
  if (!token) return () => true;
  if (token.length < 16) throw new Error('the access token must be 16+ characters');
  const want = Buffer.from(token);
  return (req) => {
    const got = Buffer.from(String(req.headers['x-morshed-access'] || req.headers['x-rigkit-access'] || ''));
    return got.length === want.length && require('crypto').timingSafeEqual(got, want);
  };
}

function serve({ root, out, port, page, config, env = [], provider, model, chatProvider, chatModel, base = '', host = '127.0.0.1', trustProxy = false, mcp = null, git = null, accessToken = '', onGone = null }) {
  const allowed = accessCheck(accessToken);
  ENV.files = projectEnv({ root, config, env, provider, model, chatProvider, chatModel });
  const BASE = normBase(base);
  const projectRootOf = () => (config ? path.dirname(config) : root);
  const mcpHandler = mcp ? require('./mcp').httpHandler({ root, config, token: mcp.token, allowOrigins: mcp.allowOrigins }) : null;
  const events = liveEvents(root, config, git ? () => git.mark() : null, projectRootOf());
  // The project's folder moved or deleted while it's open (here.js): the pages say so, and nothing more is written.
  const HR = require('./here'), gone = HR.here(require('./home').projectDirOf(projectRootOf()));
  if (onGone) {
    let twice = 0;
    const t = setInterval(() => { twice = gone() ? twice + 1 : 0; if (twice === 2) { clearInterval(t); events.tell({ gone: HR.SAYS }); console.error(`morshed: ${HR.SAYS}`); setTimeout(onGone, 1200); } }, 500); t.unref();
  }
  // The studio sends its AI work to a connected agent (morshed mcp), keys otherwise.
  const AG = require('./agent');
  const projectRoot = config ? path.dirname(config) : root;
  if (config && fs.existsSync(config)) AG.enable(projectRoot);
  // Note the project in this computer's list (morshed home), unless it's a throwaway or hosted copy.
  if (!git) { try { const H = require('./home'), d = H.projectDirOf(projectRoot); if (H.worthNoting(d)) { H.record(d); H.close(); } } catch (e) { /* the list is a convenience */ } }
  // The base for one request: the configured one, or (only with trustProxy) the proxy's X-Forwarded-Prefix.
  const baseOf = (req) => {
    if (trustProxy && req.headers['x-forwarded-prefix']) { try { return normBase(req.headers['x-forwarded-prefix']); } catch (e) { /* ignored */ } }
    return BASE;
  };
  // An HTML page, told its base: window.MORSHED_BASE for its scripts, and its
  // own absolute src / href attributes moved under the base.
  const pageFile = (res, f, B) => {
    if (!fs.existsSync(f)) return send(res, 404, 'not found');
    let html = fs.readFileSync(f, 'utf8');
    html = html.replace(/<head>/i, `<head>\n<script>window.MORSHED_BASE = ${JSON.stringify(B)};${process.env.MORSHED_HOME_URL ? ` window.MORSHED_HOME = ${JSON.stringify(process.env.MORSHED_HOME_URL)};` : ''}</script>`);
    if (B) html = html.replace(/(\s(?:src|href)=")\/(?!\/)/g, `$1${B}/`);
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
    res.end(html);
  };
  // Errors reach the studio in plain words (plain.js); raw: as they are (MCP).
  const send = (res, code, body, type = 'text/plain', raw = false) => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(code >= 400 && type === 'text/plain' && !raw ? PL.plain(body) : body);
  };
  const file = (res, p, req) => {
    if (!p || !fs.existsSync(p) || !fs.statSync(p).isFile()) return send(res, 404, 'not found');
    const type = TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';
    const size = fs.statSync(p).size;
    const m = req && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m) { // ranges, so a <video> can seek
      const start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
      const end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
      if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' });
      return fs.createReadStream(p, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size, 'Cache-Control': 'no-store' });
    fs.createReadStream(p).pipe(res);
  };
  const raw = (req) => new Promise((ok) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => ok(Buffer.concat(chunks)));
  });
  const body = async (req) => (await raw(req)).toString('utf8');
  const sourceDir = (id) => {
    const d = inside(root, decodeURIComponent(id));
    return d && d !== root && fs.existsSync(d) && fs.statSync(d).isDirectory() ? d : null;
  };
  // The page sees which providers are ready, never a key.
  const state = (d) => {
    const G = require('./generate');
    const conf = source.generator(d);
    G.loadEnv(conf.root);
    const configured = conf.command ? (G.PROVIDERS[conf.command] ? conf.command : 'command') : null;
    const agent = require('./agent').reachable(projectRootOf());
    // An agent that may have an image model of its own (Claude has none) comes before the paid key.
    const ai = require('./project').aiOf(conf.root || projectRootOf()), paints = !!agent && (ai.harness || 'claude') !== 'claude' && ai.images !== 'provider';
    const s = source.read(d);
    return { ...s, fresh: source.isFresh(d, s), paints, generator: !!conf.command || !!agent, configured, agent, providers: G.available() };
  };
  const partsDir = (id) => {
    const d = inside(root, decodeURIComponent(id));
    return d && fs.existsSync(path.join(d, 'parts', 'layout.json')) ? path.join(d, 'parts') : null;
  };

  // The working copy, verify on GitHub, publish.
  const GS = require('./gitsync');
  // The publish hook's token leaves the environment now, before any job runs.
  try { if (config && fs.existsSync(config)) GS.publishSettings(require('./config').load(config)); } catch (e) { /* reported when used */ }
  let verifyJob = null;
  const verifyDir = path.join(require('os').tmpdir(), `morshed-verify-${process.pid}`);
  const sendJson = (res, o) => send(res, 200, JSON.stringify(o), 'application/json');
  // The Update button (selfupdate.js). A hosted studio is updated by whoever hosts it.
  async function updateRoute(req, res, url) {
    const SU = require('./selfupdate'), dir = require('./home').projectDirOf(projectRoot);
    try {
      if (git) return sendJson(res, { version: SU.about(dir).version, newest: null, can: false });
      if (req.method !== 'POST') return sendJson(res, await SU.state(dir, { now: url.searchParams.has('now') }));
      const again = !!process.env.MORSHED_HOME_URL, done = await SU.update(dir);
      sendJson(res, { ...done, again });
      // Opened from the home page or the app: it starts this studio again, on the new one.
      if (again) setTimeout(() => process.exit(0), 300);
    } catch (e) { send(res, 400, e.message); }
  }
  async function gitRoutes(req, res, p) {
    const cfg = config && fs.existsSync(config) ? require('./config').load(config) : null;
    if (p === '/studio/git' ) return sendJson(res, git ? { enabled: true, ...git.status(), verifyWorkflow: (cfg && cfg.verify && cfg.verify.workflow) || 'verify.yml' } : { enabled: false });
    if (p === '/studio/publish') {
      const ps = GS.publishSettings(cfg);
      if (req.method !== 'POST') return sendJson(res, ps ? { enabled: true, host: new URL(ps.url).host, channel: ps.channel, channels: ps.channels, ready: ps.ready, tokenEnv: ps.tokenEnv } : { enabled: false });
      if (!ps) throw new Error('no publish hook: set publish.url in morshed.config.js (or MORSHED_PUBLISH_URL)');
      const a = JSON.parse((await body(req)) || '{}');
      // The draft branch first, so the hook builds what was saved.
      let info = {};
      if (git) { await git.sync(); const st = git.status(); if (st.state === 'error') throw new Error(`saving to ${st.draft} failed first: ${st.error}`); info = { repo: st.repo, branch: st.draft, base: st.base, commit: st.commit, pr: st.pr ? st.pr.url : null }; }
      else { const r = GS.git(root, ['rev-parse', 'HEAD'], { allowFail: true }); info = { commit: r.status === 0 ? r.stdout.trim() : null, branch: (GS.git(root, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }).stdout || '').trim() || null }; }
      const channel = /^[\w.-]{1,40}$/.test(a.channel || '') ? a.channel : ps.channel;
      const r = await GS.publish(ps, { ...info, channel, characters: Array.isArray(a.characters) ? a.characters : undefined, requestedAt: new Date().toISOString() });
      return sendJson(res, { ...r, sent: { ...info, channel } });
    }
    if (!git) throw new Error('the studio isn\'t on a Git working copy (morshed editor --repo)');
    if (p === '/studio/git/sync') { await git.sync(); return sendJson(res, git.status()); }
    if (p === '/studio/git/verify') {
      const st = git.status();
      const workflow = (cfg && cfg.verify && cfg.verify.workflow) || 'verify.yml';
      if (req.method === 'POST') {
        await git.sync();
        if (git.status().state === 'error') throw new Error(`saving to ${st.draft} failed first: ${git.status().error}`);
        verifyJob = { ...(await GS.verifyStart({ repo: git.repoUrl, ref: st.draft, workflow })), commit: git.status().commit };
        return sendJson(res, { state: 'queued', ...verifyJob });
      }
      if (!verifyJob) return sendJson(res, { state: 'none' });
      const v = await GS.verifyStatus({ repo: git.repoUrl, ref: verifyJob.ref, workflow: verifyJob.workflow, since: verifyJob.since, extractTo: verifyDir });
      if (v.state === 'completed') verifyJob.done = v;
      return sendJson(res, { ...verifyJob, ...v });
    }
    const fm = p.match(/^\/studio\/git\/verify\/file\/(.+)$/);
    if (fm) return file(res, inside(verifyDir, decodeURIComponent(fm[1])));
    return send(res, 404, 'not found');
  }

  // The Layers panel: the character's parts as a tree per view (final names,
  // the editor's files for each), and renaming a part. -> handled?
  async function layersRoute(p, req, res) {
    const m = p.match(/^\/edit\/([^/]+)\/(layers\.json|rename)$/);
    if (!m) return false;
    {
      // The Layers panel: the character's parts as a tree per view (final
      // names, the editor's files for each), and renaming a part.
      const d = inside(root, decodeURIComponent(m[1]));
      try {
        const { load, setupFor } = require('./config');
        const cfg = config && fs.existsSync(config) ? load(config) : null;
        const ch = cfg && d && cfg.characters.find((c) => path.resolve(path.dirname(c.rig)) === path.resolve(d));
        if (!ch) { send(res, 404, 'this character isn\'t in morshed.config.js: add it to rename parts'); return true; }
        const N = require('./names');
        if (m[2] === 'rename') {
          if (req.method !== 'POST') { send(res, 400, 'POST it'); return true; }
          const a = JSON.parse((await body(req)) || '{}');
          { send(res, 200, JSON.stringify(N.rename(cfg, ch, String(a.from || ''), a.to)), 'application/json'); return true; }
        }
        { const L = OPS.layers(cfg, ch); try { const all = require('./naming').all({ cfg, cfgFile: config }, ch.name); L.names = { expressions: Object.fromEntries(all.expression.map((x) => [x.key, x.label])), options: all.option.reduce((o, x) => ((o[x.expression] = o[x.expression] || {})[x.key] = x.label, o), {}) }; } catch (e) { /* the keys, then */ }
          send(res, 200, JSON.stringify(L), 'application/json'); return true; }
      } catch (e) { { send(res, 400, e.message); return true; } }
    }
  }

  const handle = async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const B = baseOf(req);
    let p = url.pathname;
    // /health stays open (a host's health check; nothing in it), under the base or not.
    if (p === '/health' || p === `${B}/health`) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end('{"ok":true}'); }
    // Everything else (pages, assets, the live stream, MCP) needs the proxy's header when an access token is set.
    if (!allowed(req)) { res.writeHead(403); return res.end(); }
    // Under a base: /base -> /base/; /base/x is served as /x. A path without the
    // base is served too, for a proxy that strips it.
    if (B) {
      if (p === B) { res.writeHead(301, { Location: B + '/' + url.search }); return res.end(); }
      if (p.startsWith(B + '/')) p = p.slice(B.length);
    }
    // A Git working copy (morshed editor --repo): every successful write is saved to the draft branch, debounced.
    if (git && req.method === 'POST' && !p.startsWith('/studio/git') && p !== '/studio/publish') res.on('finish', () => { if (res.statusCode < 400) git.mark(); });
    if (req.method !== 'GET' && gone()) return send(res, 410, HR.SAYS);
    if (p.startsWith('/studio/git') || p === '/studio/publish') return gitRoutes(req, res, p).catch((e) => send(res, 400, e.message));
    // MCP for a remote harness (morshed editor --mcp): <base>/mcp, bearer token.
    if (p === '/mcp' && mcpHandler) return mcpHandler(req, res).catch((e) => send(res, 500, e.message, 'text/plain', true)); // checks its token before reading the body
    if (p === '/studio/events') return events(req, res);
    // Its agent is started only from this computer, and only from the studio's own page.
    const notOwnPage = () => {
      const from = req.socket.remoteAddress || '', site = req.headers['sec-fetch-site'], origin = req.headers.origin;
      if (trustProxy || !/^(::1|127\.|::ffff:127\.)/.test(from)) return 'only the computer the studio runs on can start its agent';
      if ((site && site !== 'same-origin') || (origin && origin.replace(/^https?:\/\//, '') !== req.headers.host)) return 'only the studio can start the agent';
      return null;
    };
    const goOn = (asked) => { if (!notOwnPage()) try { require('./agentwake').goOn(projectRoot, { asked }); } catch (e) { /* it can't be started: the studio shows the work waiting */ } };
    // The connected agent and its tasks (the studio shows them).
    // Pause and resume the agent's edits (agentlive.js); the studio locks editing while it works.
    if (p === '/studio/agent/pause' && req.method === 'POST') return send(res, 200, JSON.stringify(require('./agentlive').setPaused(projectRoot, true, config, { soft: /[?&]soft=1/.test(req.url) })), 'application/json');
    if (p === '/studio/agent/cancel' && req.method === 'POST') {
      for (const t of AG.list(projectRoot)) if (['open', 'claimed'].includes(t.state)) try { AG.stop(projectRoot, t.id); } catch (e) { /* done meanwhile */ }
      return send(res, 200, JSON.stringify(require('./agentlive').setPaused(projectRoot, true, config, { cancelled: true })), 'application/json');
    }
    // Continue. An agent that ended its turn while it was paused is started again for what it left
    // (not when the page only lets go of its pause as it closes).
    if (p === '/studio/agent/resume' && req.method === 'POST') {
      const now = require('./agentlive').setPaused(projectRoot, false, config);
      if (!/[?&]leaving=1/.test(req.url)) goOn(false);
      return send(res, 200, JSON.stringify(now), 'application/json');
    }
    if (p === '/studio/agent/go-on' && req.method === 'POST') { const no = notOwnPage(); if (no) return send(res, 403, no); try { return send(res, 200, JSON.stringify(require('./agentwake').goOn(projectRoot, { asked: true })), 'application/json'); } catch (e) { return send(res, 400, e.message); } }
    // The coordinator's import step: a style reference from a link.
    if (p === '/studio/import-ref' && req.method === 'POST') {
      try {
        const a = JSON.parse((await body(req)) || '{}');
        const r = await require('./actions').importRef({ config, root: projectRoot, by: 'studio' }, { character: a.character, url: a.url, note: a.note, licence: a.licence });
        return send(res, 200, JSON.stringify(r), 'application/json');
      } catch (e) { return send(res, 400, e.message); }
    }
    // Stop waiting for a task (the agent went quiet).
    if (p === '/studio/agent/pace' && req.method === 'POST') { require('./agentlive').pace(projectRoot, JSON.parse((await body(req)) || '{}')); return send(res, 200, '{}', 'application/json'); }
    if (p === '/studio/agent/stop' && req.method === 'POST') {
      try { const a = JSON.parse((await body(req)) || '{}'); AG.stop(projectRoot, String(a.id || '')); return send(res, 200, '{"stopped":true}', 'application/json'); } catch (e) { return send(res, 400, e.message); }
    }
    // Start the person's own agent for the work that waits (agentwake.js).
    if (p === '/studio/agent/one-chat' && req.method === 'POST') { try { return send(res, 200, JSON.stringify(require('./agentwake').allowInApp(projectRoot)), 'application/json'); } catch (e) { return send(res, 400, e.message); } }
    if (p === '/studio/agent/wake' && req.method === 'POST') {
      const no = notOwnPage(); if (no) return send(res, 403, no);
      try { return send(res, 200, JSON.stringify(require('./agentwake').wake(projectRoot)), 'application/json'); } catch (e) { return send(res, 400, e.message); }
    }
    // A message to the coordinator's running task (the chat stays open while it works).
    if (p === '/studio/agent/tell' && req.method === 'POST') {
      const a = JSON.parse((await body(req)) || '{}');
      const t = AG.list(projectRoot).filter((x) => x.kind === 'chat' && /^coordinator/.test(x.title || '')).pop();
      if (!t) return send(res, 200, JSON.stringify({ delivered: null }), 'application/json');
      AG.tell(projectRoot, t.id, String(a.text || ''));
      goOn(true); // it had stopped: sending is asking it
      return send(res, 200, JSON.stringify({ delivered: t.id }), 'application/json');
    }
    if (p === '/studio/agent') return send(res, 200, JSON.stringify({ live: require('./agentlive').status(projectRoot), connected: AG.connected(projectRoot), where: AG.whereIs(projectRoot).state, wake: (() => { try { const W = require('./agentwake'); return { can: W.can(projectRoot), last: W.last(projectRoot) }; } catch (e) { return null; } })(), harness: AG.harness(projectRoot), tasks: ((gone) => AG.list(projectRoot, { all: true }).slice(-8).map((t) => ({ id: t.id, left: gone.has(t.id), kind: t.kind, title: t.title, state: t.state, created: t.created, claimedBy: t.claimedBy || null, progress: (t.progress[t.progress.length - 1] || {}).message || null, lastAt: (t.progress[t.progress.length - 1] || {}).at || t.created || null, error: t.error || null, created: t.created, unread: AG.unread(t), steps: t.state === 'claimed' ? t.progress.filter((x) => x.message !== 'claimed').map((x) => x.message).slice(-30) : [] })))(new Set((() => { try { return require('./agentwake').left(projectRoot).map((t) => t.id); } catch (e) { return []; } })())) }), 'application/json');
    if (req.method === 'POST') {
      let m = p.match(/^\/save\/([^/]+)$/);
      if (m) {
        const d = partsDir(m[1]);
        if (!d) return send(res, 404, 'no such character');
        let layout;
        try {
          layout = JSON.parse(await body(req));
          if (!Array.isArray(layout)) throw new Error();
        } catch (e) {
          return send(res, 400, 'expected a JSON list');
        }
        // parts/layout.json stays what draw.py --parts wrote; the editor's
        // changes go to edits/parts.json, which morshed build merges in (ops.js, shared with the CLI).
        const out = OPS.saveLayout(path.dirname(d), layout, { seen: true });
        const stuck = OPS.unplaced(path.dirname(d));
        if (stuck.length) res.setHeader('x-not-placed', encodeURIComponent(JSON.stringify(stuck)));
        return send(res, 200, out ? `saved to ${path.relative(root, out)}` : 'saved (no changes from draw.py)');
      }
      m = p.match(/^\/svg\/([^/]+)\/([a-zA-Z0-9_-]+)$/);
      if (m) {
        const d = partsDir(m[1]);
        if (!d) return send(res, 404, 'no such character');
        const svg = await body(req);
        // edits/parts/<part>.svg (parts/ keeps draw.py's); ops.js, shared with the CLI.
        try { OPS.saveSvg(path.dirname(d), m[2], svg, url.searchParams.get('from')); } catch (e) { return send(res, 400, e.message); }
        return send(res, 200, 'saved');
      }
      m = p.match(/^\/drawing\/([^/]+)\/([a-zA-Z0-9_-]+)$/);
      if (m) {
        const d = partsDir(m[1]);
        if (!d) return send(res, 404, 'no such character');
        const act = url.searchParams.get('do');
        try {
          if (act === 'revert') OPS.revertShapes(path.dirname(d), m[2]);
          else if (act === 'keep') OPS.keepShapes(path.dirname(d), m[2], url.searchParams.get('hash'));
          else return send(res, 400, 'do=revert or do=keep');
        } catch (e) { return send(res, 400, e.message); }
        return send(res, 200, JSON.stringify(PE.drawing(path.dirname(d))), 'application/json');
      }
      if (p === '/studio/update') return updateRoute(req, res, url);
      if (p.startsWith('/studio/')) return studio(req, res, p, config, root).catch((e) => (e.status === 409 ? send(res, 409, JSON.stringify({ error: e.message, fallback: e.fallback, fallbackKind: e.fallbackKind }), 'application/json') : send(res, e.configError ? 422 : 400, e.message)));
      m = p.match(/^\/source\/([^/]+)\/(import|import-url|frame|generate|choose|use|mark|ref-add|ref-remove)$/);
      if (m) {
        const d = sourceDir(m[1]);
        const act = { config, root: projectRootOf(), by: 'studio' };
        if (!d) return send(res, 404, 'no such folder');
        try {
          if (m[2] === 'import-url') {
            const a = JSON.parse((await body(req)) || '{}');
            const r = await source.importUrl(d, a.url);
            return send(res, 200, JSON.stringify({ ...state(d), note: r.note }), 'application/json');
          }
          // The project's references: an image or a link added, or one taken out.
          if (m[2] === 'ref-remove') require('./refs').remove(path.dirname(path.resolve(config)), JSON.parse((await body(req)) || '{}').file);
          else if (m[2] === 'ref-add') {
            const name = path.basename(url.searchParams.get('name') || '');
            if (!name) throw new Error('give ?name=<file name>');
            const tmp = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'morshed-ref-')), 'image');
            try { fs.writeFileSync(tmp, await raw(req)); require('./refs').add(path.dirname(path.resolve(config)), tmp, name); } finally { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }
          } else if (m[2] === 'import') {
            const name = path.basename(url.searchParams.get('name') || '');
            if (!name) return send(res, 400, 'give ?name=<file name>');
            const tmp = path.join(require('os').tmpdir(), `morshed-${process.pid}-${Date.now()}-${name.replace(/[^\w.-]/g, '_')}`);
            fs.writeFileSync(tmp, await raw(req));
            try { source.importMedia(d, tmp, name); } finally { fs.rmSync(tmp, { force: true }); }
          } else {
            const a = JSON.parse((await body(req)) || '{}');
            if (m[2] === 'frame') source.pickFrame(d, { index: a.index, time: a.time });
            if (m[2] === 'generate') {
              const provider = a.provider && a.provider !== 'command' && a.provider !== 'agent' ? String(a.provider) : undefined;
              const agent = a.provider === 'agent' ? (require('./agent').reachable(projectRootOf()) ? projectRootOf() : null) : null;
              if (a.provider === 'agent' && !agent) throw new Error('no agent is connected (morshed mcp); pick a provider');
              await ACT.generate(act, { character: d, agent, prompt: a.prompt, count: Math.max(1, Math.min(8, +a.count || 2)), reference: a.reference || null, provider, model: a.model || undefined, turnaround: a.turnaround || undefined });
            }
            if (m[2] === 'choose') ACT.choose(act, { character: d, pick: a.pick });
            if (m[2] === 'mark') ACT.mark(act, { character: d, id: String(a.id || ''), notes: a.notes, picked: a.picked });
            if (m[2] === 'use') ACT.reference(act, { character: d, view: a.view || null, stage: a.stage || [700, 1000], column: Array.isArray(a.column) ? a.column.map(Number) : null, row: Array.isArray(a.row) ? a.row.map(Number) : null, crop: Array.isArray(a.crop) ? a.crop.map(Number) : null });
          }
          return send(res, 200, JSON.stringify(state(d)), 'application/json');
        } catch (e) {
          return send(res, 400, e.message);
        }
      }
      if (await layersRoute(p, req, res)) return;
      return send(res, 404, 'not found');
    }
    if (p === '/') return pageFile(res, path.join(KIT, page), B);
    if (p === '/source') return pageFile(res, path.join(KIT, 'editor', 'source.html'), B);
    if (p === '/parts') return pageFile(res, path.join(KIT, 'editor', 'editor.html'), B);
    if (p === '/scenarios') return pageFile(res, path.join(KIT, 'editor', 'scenarios.html'), B);
    if (p === '/scenario-monitor') return pageFile(res, path.join(KIT, 'editor', 'scenario-monitor.html'), B);
    if (p === '/studio/update') return updateRoute(req, res, url);
    if (p.startsWith('/studio/')) return studio(req, res, p, config, root).catch((e) => (e.status === 409 ? send(res, 409, JSON.stringify({ error: e.message, fallback: e.fallback, fallbackKind: e.fallbackKind }), 'application/json') : send(res, e.configError ? 422 : 400, e.message)));
    if (p === '/source-dirs') return send(res, 200, JSON.stringify(findSources(root)), 'application/json');
    let s = p.match(/^\/source\/([^/]+)$/);
    if (s) {
      const d = sourceDir(s[1]);
      return d ? send(res, 200, JSON.stringify(state(d)), 'application/json') : send(res, 404, 'no such folder');
    }
    { const own = /^\/(?:morshed|rigkit)\/(.*)$/.exec(p); if (own) return file(res, publicFile(KIT, own[1])); }
    if (p === '/characters') return send(res, 200, JSON.stringify(findParts(root)), 'application/json');
    if (await layersRoute(p, req, res)) return;
    let m = p.match(/^\/edit\/([^/]+)\/(.+)$/);
    if (m) {
      const d = inside(root, decodeURIComponent(m[1]));
      const partsD = d && path.join(d, 'parts');
      const name = decodeURIComponent(m[2]);
      // The editor sees draw.py's parts with the edits on top.
      if (d && name === 'layout.json' && fs.existsSync(path.join(partsD, 'layout.json'))) {
        const fresh = JSON.parse(fs.readFileSync(path.join(partsD, 'layout.json'), 'utf8'));
        const { layout, warnings } = PE.merge(fresh, PE.read(d));
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Morshed-Warnings': encodeURIComponent(PL.all(warnings).join('\n')) });
        return res.end(JSON.stringify(layout));
      }
      if (d && name === 'drawing.json') return send(res, 200, JSON.stringify(PE.drawing(d)), 'application/json');
      // The reference under the parts: reference.json's image, which usually sits
      // outside parts/ (../reference-front.png), where a URL with ../ can't reach.
      // ?view=: that view's reference (its own, else reference-<view>.png beside
      // the drawing); with none, the first view's.
      if (d && name === 'reference-image') {
        let r = {};
        try { r = JSON.parse(fs.readFileSync(path.join(partsD, 'reference.json'), 'utf8')); } catch (e) { /* none */ }
        const v = /^[\w-]+$/.test(url.searchParams.get('view') || '') ? url.searchParams.get('view') : null;
        const beside = v && fs.existsSync(path.resolve(partsD, '..', `reference-${v}.png`)) ? `../reference-${v}.png` : null;
        const img = (v && ((r.views || {})[v] || beside)) || (v ? null : r.image);
        return file(res, img ? publicFile(root, path.relative(root, path.resolve(partsD, img))) : null);
      }
      const svgM = name.match(/^([a-zA-Z0-9_-]+)\.svg$/);
      if (d && svgM && fs.existsSync(PE.svgOf(d, svgM[1]))) return file(res, PE.svgOf(d, svgM[1]));
      return file(res, d && publicFile(partsD, name));
    }
    if (p === '/built') {
      const names = fs.existsSync(out) ? fs.readdirSync(out).filter((f) => ON.ART.test(f)).sort((a, b) => /rigkit\.js$/.test(a) - /rigkit\.js$/.test(b)).filter((f, i, all) => all.findIndex((g) => g.replace(ON.ART, '') === f.replace(ON.ART, '')) === i) : [];
      const rel = path.relative(root, out).split(path.sep).join('/');
      const stampOf = (n) => { try { return JSON.parse(fs.readFileSync(path.join(out, n + '.riv.json'), 'utf8')); } catch (e) { return null; } };
      const list = names.map((f) => [f, f.replace(ON.ART, '')]).map(([f, n]) => ({ name: n, art: `/${rel}/${f}`, riv: fs.existsSync(path.join(out, n + '.riv')) ? `/${rel}/${n}.riv` : null, stamp: stampOf(n) }));
      return send(res, 200, JSON.stringify(list), 'application/json');
    }
    return file(res, publicFile(root, decodeURIComponent(p.slice(1))), req);
  };
  // A request that fails answers with its error; it never takes the server down.
  // The assistant's effort for this request (the studio's per-area setting): read by assistant.ask.
  const server = http.createServer((req, res) => { if (req.method !== 'GET' && !/^\/(mcp|studio\/agent)/.test(req.url.slice(BASE.length))) PAGE.wrote = Date.now(); return require('./assistant').withEffort(req.headers['x-morshed-effort'], () => require('./assistant').withUse(req.headers['x-morshed-use'], () => handle(req, res))).catch((e) => {
    console.error(`morshed: ${req.method} ${req.url.split('?')[0]}: ${e.message}`);
    if (res.headersSent) return res.destroy();
    send(res, e.configError ? 422 : 500, e.message);
  }); });
  if (!LOOPBACK.has(host)) console.warn(`morshed: listening on ${host}: the studio has no login of its own and can run morshed's steps and write files, so keep it behind an authenticating proxy.`);
  server.listen(port, host, () => {
    console.log(`morshed: http://${host.includes(':') ? `[${host}]` : host}:${server.address().port}${BASE}/  (Ctrl+C to stop)`);
    // "localhost" is ::1 first in some browsers (Brave, Safari): answer there too,
    // on the same port, when the studio is on the IPv4 loopback.
    if (host !== '127.0.0.1') return;
    const v6 = http.createServer((req, res) => server.emit('request', req, res));
    v6.on('error', () => {}); // no IPv6 here, or the port is taken there: IPv4 still works
    v6.listen(server.address().port, '::1');
    const close = server.close.bind(server);
    server.close = (cb) => { v6.close(); return close(cb); };
  });
  return server;
}
module.exports = { wroteBy, serve, projectEnv, normBase, accessCheck, findParts, findSources };
