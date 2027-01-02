// Waking an agent for the studio's work: the background watch that ends when
// work comes, and the studio starting the person's agent itself (a stand-in
// program here, never the real one): morshed's tools only, no API keys given,
// one at a time, only from the studio's own page.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), RK = path.join(ROOT, 'bin', 'morshed.js');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-wake-')));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, ms = 8000) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out: ' + f); await sleep(50); } };
fs.writeFileSync(path.join(tmp, 'morshed.config.js'), `module.exports = { ...require(${JSON.stringify(path.join(ROOT, 'js/presets/biped'))}), out: 'morshed-build', characters: [] };\n`);
fs.writeFileSync(path.join(tmp, 'morshed.project.json'), JSON.stringify({ 'morshed-project': 1, ai: { mode: 'harness', harness: 'claude' } }));

(async () => {
  const AG = require('../js/lib/agent'), W = require('../js/lib/agentwake'), ST = require('../js/lib/state');
  AG.enable(tmp);
  // 1. On call: the command ends when work comes, naming it; meanwhile the studio knows.
  const w = spawn(process.execPath, [RK, 'agent', 'watch'], { cwd: tmp }); let out = ''; w.stdout.on('data', (d) => { out += d; }); w.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((ok) => w.on('close', ok));
  await until(() => AG.whereIs(tmp).state === 'oncall');
  const t = AG.submit(tmp, 'chat', { prompt: 'x', schema: {}, name: 'n' }, 'Parts: a hat');
  assert.strictEqual(await ended, 0); assert.match(out, /morshed_agent_tasks.*Parts: a hat/s);
  assert.strictEqual(AG.whereIs(tmp).state, 'oncall', 'called: on its way');
  AG.beat(tmp, 'claude-code'); assert.strictEqual(AG.whereIs(tmp).state, 'active');
  ST.del(tmp, 'agent.oncall'); ST.del(tmp, 'agent.heartbeat');
  assert.deepStrictEqual(await W.watch(tmp, { minutes: 0.0001, every: 10 }).then((l) => l.length), 1, 'work already there: at once');
  AG.stop(tmp, t.id || t); ST.del(tmp, 'agent.oncall');
  assert.deepStrictEqual(await W.watch(tmp, { minutes: 0.001, every: 10 }), []);
  assert.strictEqual(AG.whereIs(tmp).state, 'away');

  // 2. The studio starts it: a stand-in "claude" that writes down what it was given.
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}\nrequire('fs').writeFileSync(${JSON.stringify(path.join(tmp, 'got.json'))}, JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env), cwd: process.cwd() }));\nsetTimeout(() => { console.log('no work found'); process.exit(0); }, 600);\n`, { mode: 0o755 });
  if (process.platform === 'win32') { // as npm installs it: a script, and a .cmd that runs it
    fs.renameSync(path.join(bin, 'claude'), path.join(bin, 'claude.js'));
    fs.writeFileSync(path.join(bin, 'claude.js'), fs.readFileSync(path.join(bin, 'claude.js'), 'utf8').replace(/^#!.*\n/, ''));
    fs.writeFileSync(path.join(bin, 'claude.cmd'), `@"${process.execPath}" "%~dp0\\claude.js" %*\r\n`);
  }
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  Object.assign(process.env, { OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', CLAUDECODE: '1', GH_TOKEN: 'x' });
  assert.deepStrictEqual(W.can(tmp), { label: 'Claude Code' });
  const a = W.wake(tmp), b = W.wake(tmp);
  assert.strictEqual(a.state, 'running'); assert.strictEqual(a.at, b.at, 'one at a time');
  const got = await until(() => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'got.json'), 'utf8')); } catch (e) { return null; } });
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'CLAUDECODE', 'GH_TOKEN']) assert.ok(!got.env.includes(k), `${k} isn't given to it`);
  assert.ok(got.env.some((k) => /^path$/i.test(k)) && got.env.includes(process.platform === 'win32' ? 'USERPROFILE' : 'HOME'));
  assert.strictEqual(got.cwd, tmp);
  assert.strictEqual(got.args[got.args.indexOf('--allowedTools') + 1], 'mcp__morshed');
  assert.ok(got.args.includes('--strict-mcp-config') && !got.args.some((x) => /bypass|dangerously/.test(x)));
  assert.deepStrictEqual(JSON.parse(got.args[got.args.indexOf('--mcp-config') + 1]).mcpServers.morshed.args.slice(1), ['mcp', tmp]);
  await until(() => W.last(tmp).state === 'ended' && W.last(tmp).said); assert.strictEqual(W.last(tmp).said, 'no work found');
  // A project kept as one file: the server is given that file.
  process.env.MORSHED_PROJECT_FILE = path.join(tmp, 'p.barare');
  assert.deepStrictEqual(JSON.parse(W.command(tmp, 'claude').args[4]).mcpServers.morshed.args.slice(1), ['mcp', tmp, '--project', path.join(tmp, 'p.barare')]);
  delete process.env.MORSHED_PROJECT_FILE;
  assert.strictEqual(W.command(tmp, 'other'), null);

  // 3. Over the studio: another site can't start it, its own page can.
  const port = 20000 + (process.pid % 20000);
  const s = spawn(process.execPath, [RK, 'editor', tmp, '--port', String(port)], { cwd: tmp, env: process.env, stdio: 'ignore' });
  const req = (method, p, headers = {}) => new Promise((ok, no) => { const r = http.request({ port, host: '127.0.0.1', path: p, method, headers }, (x) => { let d = ''; x.on('data', (c) => { d += c; }); x.on('end', () => ok({ code: x.statusCode, text: d })); }); r.on('error', no); r.end(method === 'POST' ? '{}' : undefined); });
  try {
    for (let i = 0; ; i++) { try { await req('GET', '/studio/agent'); break; } catch (e) { if (i > 80) throw e; await sleep(100); } }
    assert.strictEqual((await req('POST', '/studio/agent/wake', { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' })).code, 403);
    assert.strictEqual((await req('POST', '/studio/agent/wake', { Origin: 'https://evil.example' })).code, 403);
    const r = await req('POST', '/studio/agent/wake', { Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });
    assert.strictEqual(r.code, 200, r.text); assert.strictEqual(JSON.parse(r.text).label, 'Claude Code');
    assert.strictEqual(JSON.parse((await req('GET', '/studio/agent')).text).wake.can.label, 'Claude Code');
    await sleep(900);
  } finally { s.kill(); }
  // In the app the page is one address and the project's studio another: its own button works there too, another site's doesn't.
  process.env.MORSHED_CONFIG_DIR = path.join(tmp, 'settings');
  const id = require('../js/lib/home').add(tmp); require('../js/lib/home').close();
  await until(() => W.last(tmp).state !== 'running');
  const app = spawn(process.execPath, [RK, 'home', '--port', String(port + 1)], { cwd: tmp, env: process.env, stdio: 'ignore' });
  const ask = (headers) => fetch(`http://127.0.0.1:${port + 1}/p/${id}/studio/agent/wake`, { method: 'POST', body: '{}', headers });
  try {
    for (let i = 0; ; i++) { try { await fetch(`http://127.0.0.1:${port + 1}/`); break; } catch (e) { if (i > 80) throw e; await sleep(100); } }
    assert.strictEqual((await ask({ Origin: 'https://evil.example' })).status, 403);
    const r = await ask({ Origin: `http://127.0.0.1:${port + 1}` }); assert.strictEqual(r.status, 200, await r.clone().text());
    assert.strictEqual((await r.json()).label, 'Claude Code');
    await until(() => W.last(tmp).state !== 'running');
  } finally { app.kill(); }
  // Of two Codexes the newest is started; one that doesn't answer is passed over.
  if (process.platform !== 'win32') {
    const fake = (n, v) => { const f = path.join(bin, n); fs.writeFileSync(f, `#!${process.execPath}\n${v ? `console.log('codex-cli ${v}')` : 'process.exit(1)'};\n`); fs.chmodSync(f, 0o755); return f; };
    const old = fake('c1', '0.144.3'), now = fake('c2', '0.180.0-alpha.5.1'), bad = fake('c3', null);
    assert.strictEqual(W.newest([old, now, bad]), now); assert.strictEqual(W.newest([now, old]), now); assert.strictEqual(W.newest([bad, path.join(bin, 'none')]), null);
  }
  assert.strictEqual(W.why('x\nERROR: {"type":"error","error":{"message":"The \'m\' model isn\'t supported.","code":"no"}}'), "The 'm' model isn't supported.");
  assert.strictEqual(W.why(' no work found\n'), 'no work found');
  // Codex is started as an ordinary chat (a stand-in here that talks as its app-server does), and the same one goes on for the same chat.
  if (process.platform !== 'win32') {
    const log = path.join(tmp, 'codex.log');
    fs.writeFileSync(path.join(bin, 'codexfake'), `#!${process.execPath}
const fs = require('fs'); let b = ''; const out = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
process.stdin.on('data', (d) => { b += d; const l = b.split('\\n'); b = l.pop(); for (const x of l) { const m = JSON.parse(x); fs.appendFileSync(${JSON.stringify(log)}, x + '\\n');
  if (m.method === 'initialize') out({ id: m.id, result: {} });
  if (m.method === 'thread/start') out({ id: m.id, result: { thread: { id: 't1' } } });
  if (m.method === 'thread/resume' && m.params.threadId === 'open') return out({ id: m.id, error: { message: 'thread open already has an active writer' } });
  if (m.method === 'thread/fork') out({ id: m.id, result: { thread: { id: 't1' } } });
  if (m.method === 'thread/turns/list') { global.n = (global.n || 0) + 1; out({ id: m.id, result: { data: [{ id: n > 1 ? 'b' : 'a', status: n === 2 ? 'inProgress' : 'completed' }] } }); }
  if (m.method === 'thread/queue/add') out({ id: m.id, result: { queuedSubmission: { id: 'q1' } } });
  if (m.method === 'thread/queue/list') { global.k = (global.k || 0) + 1; out({ id: m.id, result: { data: k > 1 && process.argv[2] !== 'deaf' ? [] : [{ id: 'q1' }] } }); }
  if (m.method === 'thread/queue/delete') out({ id: m.id, result: {} });
  if (m.method === 'thread/resume') m.params.threadId === 't1' ? out({ id: m.id, result: { thread: { id: 't1' } } }) : out({ id: m.id, error: { message: 'gone' } });
  if (m.method === 'turn/start') { out({ id: m.id, result: {} }); out({ id: 90, method: 'item/commandExecution/requestApproval', params: {} }); out({ method: 'item/completed', params: { threadId: 't1', item: { type: 'agentMessage', text: 'all done' } } }); setTimeout(() => out({ method: 'turn/completed', params: { threadId: 't1', turn: process.argv[2] === 'bad' ? { status: 'failed', error: { message: 'no such model' } } : { status: 'completed' } } }), 50); }
} });`); fs.chmodSync(path.join(bin, 'codexfake'), 0o755);
    const X = require('../js/lib/codexrun'), run = (o = {}, a = []) => X.turn(spawn(path.join(bin, 'codexfake'), a, { stdio: ['pipe', 'pipe', 'pipe'] }), { cwd: tmp, text: 'work', name: 'Morshed: hats', ...o });
    assert.deepStrictEqual(await run(), { thread: 't1', said: 'all done' });
    let l = fs.readFileSync(log, 'utf8'); assert.match(l, /"thread\/name\/set".*hats/); assert.match(l, /"sandbox":"read-only"/); assert.match(l, /"id":90,"result":\{"decision":"decline"\}/, 'nothing is approved for the person');
    fs.rmSync(log); await run({ thread: 't1' }); l = fs.readFileSync(log, 'utf8'); assert.ok(/thread\/resume/.test(l) && !/thread\/start|name\/set/.test(l));
    fs.rmSync(log); await run({ thread: 'deleted' }); assert.match(fs.readFileSync(log, 'utf8'), /thread\/start/, 'a chat deleted there: a new one');
    // Open in the Codex app: the app runs it in that chat; when it can't, a copy goes on, never an empty chat.
    fs.rmSync(log); assert.deepStrictEqual(await run({ thread: 'open', inApp: true, every: 10 }), { thread: 'open', said: '', inApp: true }); assert.ok(!/turn\/start|thread\/start|thread\/fork/.test(fs.readFileSync(log, 'utf8')));
    for (const [o, a] of [[{}, []], [{ inApp: true, every: 10, patience: 50 }, ['deaf']]]) { fs.rmSync(log); assert.deepStrictEqual(await run({ thread: 'open', ...o }, a), { thread: 't1', said: 'all done', copied: true }); l = fs.readFileSync(log, 'utf8'); assert.ok(!/thread\/start/.test(l)); assert.strictEqual(/queue\/delete/.test(l), !!o.inApp, 'not left in the queue to run twice'); }
    await assert.rejects(run({}, ['bad']), /no such model/);
  }
  // The one setting of Codex's own, for this project only, when the person says yes.
  const ch = path.join(tmp, 'codexhome'), conf = path.join(ch, 'config.toml'), had = process.env.CODEX_HOME; process.env.CODEX_HOME = ch; fs.mkdirSync(ch);
  assert.strictEqual(W.inApp(tmp), false); assert.strictEqual(W.allowInApp(tmp).ready, true); assert.ok(W.inApp(tmp)); assert.match(fs.readFileSync(conf, 'utf8'), /^\[mcp_servers\.morshed-/);
  const was = `model = "m"\n[mcp_servers.other]\ncommand = "x"\n[mcp_servers.mine]\ncommand = "node"\nargs = ["morshed.js", "mcp", ${JSON.stringify(path.resolve(tmp))}]\n\n[tui]\na = 1\n`; fs.writeFileSync(conf, was);
  assert.strictEqual(W.inApp(tmp), false); W.allowInApp(tmp); assert.strictEqual(fs.readFileSync(conf, 'utf8'), was.replace('[mcp_servers.mine]\n', '[mcp_servers.mine]\ndefault_tools_approval_mode = "approve"\n')); assert.strictEqual(fs.readFileSync(`${conf}.before-morshed`, 'utf8'), was); assert.ok(W.inApp(tmp));
  if (had === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = had;
  // Codex may use Morshed's tools without asking: nobody is there to answer.
  assert.ok(W.command(tmp, 'codex').args.includes('mcp_servers.morshed.default_tools_approval_mode="approve"'));
  await sleep(200);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('agent wake ok');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
