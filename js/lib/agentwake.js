// Waking an agent for the studio's work. An agent only acts while it takes a
// turn, so work sent between turns used to wait for a message in its own chat.
// Two ways round that:
//
//   on call   `morshed agent watch`, left running in the background when the
//             agent's turn ends: it exits when the studio sends work, and a
//             harness that resumes when a background command ends (Claude Code)
//             takes its next turn, in the same session. Costs nothing meanwhile.
//   started   the studio's "Wake my agent" (a click, and after it what the person sends):
//             runs the person's own agent (Claude Code or Codex) once, without
//             a window, for the work that waits. It is signed in as the person
//             and gets morshed's tools only. The project's API keys are taken
//             out of what it's given, so it can't quietly bill them.
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const ST = require('./state');

const KIT = path.join(__dirname, '..', '..', 'bin', 'morshed.js');
const AS_NODE = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : null; // in the desktop app, morshed runs on the app's own binary
const CALL_MS = 10000; // the watch reports every 2 s
const SAY = 'The Morshed studio has work waiting for you. Call morshed_agent_tasks, then claim and finish each open task the way it says, until none is left. '
  + 'Then call morshed_agent_wait once (seconds: 60) in case the person follows up, and stop when nothing comes. This one time, don\'t keep waiting after that.';

// ---- on call -------------------------------------------------------------------
const setOnCall = (root, client) => ST.set(root, 'agent.oncall', { at: Date.now(), client: client || 'your agent', pid: process.pid });
const COMING_MS = 45000; // called: the harness takes a moment to start its turn
function onCall(root) { const h = ST.get(root, 'agent.oncall'); return h && Date.now() - h.at < (h.called ? COMING_MS : CALL_MS) ? { client: h.client, called: !!h.called } : null; }
// Until the studio sends work (-> its open tasks) or `minutes` pass (-> []).
async function watch(root, { minutes = 480, client, every = 1000 } = {}) {
  const AG = require('./agent'), until = Date.now() + minutes * 60000;
  for (let i = 0; ; i++) {
    if (i % 2 === 0) setOnCall(root, client);
    const open = AG.list(root).filter((t) => t.state === 'open');
    if (open.length) { ST.set(root, 'agent.oncall', { at: Date.now(), client: client || 'your agent', called: true }); return open; }
    if (Date.now() >= until) { ST.del(root, 'agent.oncall'); return []; }
    await new Promise((r) => setTimeout(r, every));
  }
}

// ---- started ---------------------------------------------------------------------
// The project's folder as an agent is given it: beside the project file, when it's kept as one.
function serverArgs(root) {
  const file = process.env.MORSHED_PROJECT_FILE;
  return file ? { cwd: path.dirname(file), args: [KIT, 'mcp', path.dirname(file), '--project', file] } : { cwd: path.resolve(root), args: [KIT, 'mcp', path.resolve(root)] };
}
// A Mac can hold two Codexes: the command, and a newer one inside the ChatGPT app, whose settings
// (the model) they share. An old one is refused the newer models, so the newest is started.
const IN_APPS = process.platform === 'darwin' ? ['/Applications', path.join(require('os').homedir(), 'Applications')].flatMap((d) => ['ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex', 'ChatGPT.app/Contents/Resources/codex', 'Codex.app/Contents/Resources/codex'].map((f) => path.join(d, f))) : [];
const versionOf = (bin) => { try { const r = require('child_process').spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true }); const m = r.status === 0 && /(\d+)\.(\d+)\.(\d+)/.exec(r.stdout || ''); return m ? m.slice(1).map(Number) : null; } catch (e) { return null; } };
function newest(bins) {
  let best = null;
  for (const bin of bins) { const v = versionOf(bin); if (v && (!best || (v[0] - best.v[0] || v[1] - best.v[1] || v[2] - best.v[2]) > 0)) best = { bin, v }; }
  return best && best.bin;
}
const appCodex = () => IN_APPS.filter((f) => require('fs').existsSync(f));
// Why it stopped, in its own words, without the code around them.
function why(said) {
  const m = [...String(said).matchAll(/"message":\s*"((?:[^"\\]|\\.)*)"/g)].pop();
  if (!m) return String(said).trim();
  try { return JSON.parse(`"${m[1]}"`); } catch (e) { return m[1]; }
}
// The command for a harness, or null (one morshed can't start).
function command(root, harness) {
  const s = serverArgs(root);
  if (harness === 'claude') {
    return { bin: 'claude', cwd: s.cwd, label: 'Claude Code', args: ['-p', SAY, '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { morshed: { command: process.execPath, args: s.args, ...(AS_NODE ? { env: AS_NODE } : {}) } } }), '--allowedTools', 'mcp__morshed'] };
  }
  if (harness === 'codex') {
    const set = (k, v) => ['-c', `mcp_servers.morshed.${k}=${JSON.stringify(v)}`];
    return { bin: 'codex', cwd: s.cwd, label: 'Codex', chat: true, args: ['app-server', ...set('command', process.execPath), ...set('args', s.args), ...set('default_tools_approval_mode', 'approve'), ...(AS_NODE ? ['-c', 'mcp_servers.morshed.env={ELECTRON_RUN_AS_NODE="1"}'] : [])] };
  }
  return null;
}
// Its environment: this one without API keys and tokens (the studio reads the
// project's .env into its own), and without the marks of an agent we may be running in.
function cleanEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/(_API_KEY|_AUTH_TOKEN|_ACCESS_TOKEN|_SECRET|_TOKEN)$/i.test(k) && !/^(CLAUDECODE|CLAUDE_CODE_|MORSHED_|RIGKIT_|ELECTRON_RUN_AS_NODE)/.test(k)));
}
const FOUND = {}; // looked up once a minute: the studio asks every few seconds
const installed = (bin) => {
  const f = FOUND[bin];
  if (f && Date.now() - f.at < 60000) return f.ok;
  const ok = require('./tools').has(bin);
  FOUND[bin] = { ok, at: Date.now() };
  return ok;
};
const there = (bin) => installed(bin) || (bin === 'codex' && appCodex().length > 0);
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };
const harnessOf = (root) => { try { return require('./project').aiOf(root).harness || 'claude'; } catch (e) { return 'claude'; } };

// Can the studio start it? -> {label} or null
function can(root) { const c = command(root, harnessOf(root)); return c && there(c.bin) ? { label: c.label } : null; }
// How the last start went: {label, state: 'running' | 'ended' | 'failed', at, said?}
function last(root) {
  const w = ST.get(root, 'agent.woken');
  if (!w) return null;
  return { label: w.label, at: w.at, state: w.ended ? (w.code ? 'failed' : 'ended') : running(w.pid) ? 'running' : 'ended', ...(w.said ? { said: w.said } : {}), ...(w.copied ? { copied: true, inApp: inApp(root) } : {}) };
}
// What the chat is called in the agent's own list: the project, and what it's about.
function chatName(root) {
  let l = []; try { l = require('./golzar').loadChats(root, null).coordinator; } catch (e) { /* none yet */ }
  return `Morshed: ${require('./chats').titleOf(l)}`.slice(0, 100);
}
// Codex's own settings: whether its app, with a chat of ours open, has this project's tools and may use them
// without asking each time (nobody answers while it works for the studio). -> {file, text, at, ready}
function codexSettings(root) {
  const file = path.join(process.env.CODEX_HOME || path.join(require('os').homedir(), '.codex'), 'config.toml');
  let text = ''; try { text = require('fs').readFileSync(file, 'utf8'); } catch (e) { /* none yet */ }
  const dir = JSON.stringify(serverArgs(root).args[2]), heads = [...text.matchAll(/^[ \t]*\[.*$/gm)];
  for (const [i, h] of heads.entries()) {
    if (!/^\s*\[mcp_servers\.(?:"[^"]+"|[\w-]+)\]/.test(h[0])) continue;
    const body = text.slice(h.index, heads[i + 1] ? heads[i + 1].index : undefined);
    if (body.includes(dir) && /["']mcp["']/.test(body) && !/^\s*enabled\s*=\s*false/m.test(body)) return { file, text, at: h.index + h[0].length, mode: /^\s*default_tools_approval_mode\s*=.*$/m.exec(body), ready: /^\s*default_tools_approval_mode\s*=\s*["']approve["']/m.test(body) };
  }
  return { file, text, at: -1, ready: false };
}
const inApp = (root) => { try { return codexSettings(root).ready; } catch (e) { return false; } };
// The person said yes: that one setting, for this project's tools only. The file as it was is kept beside it.
function allowInApp(root) {
  const c = codexSettings(root), fs = require('fs'); if (c.ready) return { ready: true };
  const line = 'default_tools_approval_mode = "approve"', t = JSON.stringify;
  let next;
  if (c.at >= 0) { const head = c.text.slice(0, c.at), tail = c.text.slice(c.at); next = head + (c.mode ? tail.replace(c.mode[0], `\n${line}`) : `\n${line}${tail}`); }
  else { const a = serverArgs(root), name = `morshed-${path.basename(a.args[2]).replace(/[^\w-]/g, '-')}`; next = `${c.text.replace(/\n*$/, c.text ? '\n\n' : '')}[mcp_servers.${name}]\ncommand = ${t(process.execPath)}\nargs = ${t(a.args)}\n${AS_NODE ? 'env = { ELECTRON_RUN_AS_NODE = "1" }\n' : ''}${line}\n`; }
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  const mode = c.text ? fs.statSync(c.file).mode & 0o777 : 0o600;
  if (c.text) fs.writeFileSync(`${c.file}.before-morshed`, c.text, { mode });
  const tmp = `${c.file}.${process.pid}.new`; fs.writeFileSync(tmp, next, { mode }); fs.renameSync(tmp, fs.existsSync(c.file) ? fs.realpathSync(c.file) : c.file);
  return { ready: inApp(root) };
}
// Work it took and stopped in the middle of: it was started here, and that run is over.
function left(root) {
  const AG = require('./agent'), w = ST.get(root, 'agent.woken');
  if (!w || !(w.ended || !running(w.pid))) return [];
  return AG.list(root).filter((t) => t.state === 'claimed' && AG.claimedAt(t) >= w.at - 1000 && AG.claimedAt(t) <= (w.ended || Date.now()));
}
// Started again for what it left. By itself only when a pause was in the way: an agent that's paused
// says it's waiting and ends its turn, so Continue alone would reach nobody. `asked`: the person
// said so. Once for each run, so it never goes round by itself. -> as wake, or null
function goOn(root, { asked = false } = {}) {
  const c = require('./agentlive').pauseOf(root), w = ST.get(root, 'agent.woken'), work = c.paused ? [] : left(root);
  if (!work.length || !(asked || w.paused || (c.pausedAt && c.pausedAt <= (w.ended || Date.now()) && c.resumedAt >= w.at))) return null;
  for (const t of work) require('./agent').reopen(root, t.id);
  return wake(root);
}
function wake(root) {
  const was = last(root);
  if (was && was.state === 'running') return was;
  const c = command(root, harnessOf(root));
  if (!c) throw new Error('morshed can start Claude Code or Codex; send yours a message in its own chat');
  if (!there(c.bin)) throw new Error(`${c.label} isn't installed on this computer`);
  if (c.bin === 'codex') { const apps = appCodex(); if (apps.length) c.bin = newest(['codex', ...apps]) || c.bin; }
  const rec = { at: Date.now(), pid: 0, label: c.label };
  const end = (code, said) => { try { ST.set(root, 'agent.woken', { ...rec, ended: Date.now(), code: code || 0, said: why(said).slice(-600), paused: require('./agentlive').pauseOf(root).paused }); if (!code) goOn(root); } catch (e) { /* the project closed, or it can't be started: the studio says so */ } };
  const p = require('./tools').start(c.bin, c.args, { cwd: c.cwd, env: cleanEnv(), stdio: [c.chat ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  rec.pid = p.pid;
  ST.set(root, 'agent.woken', rec);
  if (c.chat) { // Codex: an ordinary chat of its app's, the same one for the same chat here
    const CH = require('./chats'), here = CH.currentId(root), was = (ST.get(root, 'codex.chats') || {})[here];
    const keep = (id) => ST.change(root, 'codex.chats', (m) => ({ ...(m || {}), [here]: id }), {});
    require('./codexrun').turn(p, { cwd: c.cwd, text: SAY, thread: was || null, name: chatName(root), inApp: inApp(root), onThread: keep, version: require('../../package.json').version })
      .then((r) => { if (r.copied) rec.copied = true; end(0, r.said); }, (e) => end(1, e.message));
    return last(root) || { label: c.label, at: rec.at, state: 'running' };
  }
  let said = '';
  const hear = (d) => { said = (said + d).slice(-2000); };
  p.stdout.on('data', hear); p.stderr.on('data', hear);
  p.on('error', (e) => { said = e.message; end(1, said); });
  p.on('close', (code) => end(code == null ? 1 : code, said));
  return last(root) || { label: c.label, at: rec.at, state: 'running' };
}

module.exports = { left, goOn, inApp, allowInApp, newest, why, watch, onCall, wake, can, last, command, cleanEnv, SAY };
