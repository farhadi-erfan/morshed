// The project's state database (js/lib/state.js): old .morshed/ files move in
// once, several processes share it safely, and versions store each file once.
//   node test/state.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ST = require(path.join(ROOT, 'js/lib/state'));
const AG = require(path.join(ROOT, 'js/lib/agent'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-state-'));
const dot = path.join(tmp, '.morshed');
const write = (rel, v) => { const f = path.join(dot, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };

(async () => {
  // 1. A project from before: its .morshed/ files are read in once, then removed.
  write('agent/heartbeat.json', { at: 123, client: 'old agent' });
  write('agent/tasks/tabcdef123.json', { id: 'tabcdef123', kind: 'chat', title: 'old', state: 'done', created: 1, updated: 2, input: {}, progress: [] });
  write('agent-control.json', { paused: true, since: 5 });
  write('agent.json', { at: 7, tool: 'morshed_anim', write: true, ok: true });
  write('coordinator.json', [{ role: 'you', text: 'hello', character: 'cat' }]);
  write('changes.jsonl', `${JSON.stringify({ at: 1, type: 'character', name: 'cat' })}\n${JSON.stringify({ at: 2, type: 'chosen' })}\n{"torn`);
  write('versions/cat/20260101-000000-aaaa/version.json', { id: '20260101-000000-aaaa', name: 'cat', at: '2026-01-01T00:00:00.000Z', by: 'you', note: 'first', auto: false, files: { 'draw.py': 'x' } });
  write('versions/cat/20260101-000000-aaaa/files/draw.py', 'print(1)\n');
  write('versions/cat/20260102-000000-bbbb/version.json', { id: '20260102-000000-bbbb', name: 'cat', at: '2026-01-02T00:00:00.000Z', by: 'agent', note: '', auto: true, files: { 'draw.py': 'x' } });
  write('versions/cat/20260102-000000-bbbb/files/draw.py', 'print(1)\n');
  write('mocap/keep.bvh', 'not state'); // other .morshed/ folders are left alone

  assert.deepStrictEqual(ST.get(tmp, 'agent.heartbeat'), { at: 123, client: 'old agent' });
  assert.strictEqual(ST.get(tmp, 'agent.control').paused, true);
  assert.strictEqual(ST.get(tmp, 'agent.last').tool, 'morshed_anim');
  assert.strictEqual(ST.get(tmp, 'coordinator')[0].text, 'hello');
  assert.strictEqual(ST.taskGet(tmp, 'tabcdef123').title, 'old');
  assert.deepStrictEqual(ST.logSince(tmp, 0).changes.map((c) => c.type), ['character', 'chosen'], 'the torn last line is dropped');
  const vs = ST.versionList(tmp, 'cat');
  assert.deepStrictEqual(vs.map((v) => v.id), ['20260102-000000-bbbb', '20260101-000000-aaaa'], 'newest first');
  assert.strictEqual(ST.blob(tmp, vs[1].files['draw.py']).toString(), 'print(1)\n');
  assert.strictEqual(vs[0].files['draw.py'], vs[1].files['draw.py'], 'the same file is one blob');
  assert.strictEqual(ST.db(tmp).prepare('SELECT COUNT(*) AS n FROM work_blobs').get().n, 1);
  for (const gone of ['agent', 'agent-control.json', 'agent.json', 'coordinator.json', 'changes.jsonl', 'versions']) assert.ok(!fs.existsSync(path.join(dot, gone)), `${gone} removed`);
  assert.ok(fs.existsSync(path.join(dot, 'mocap/keep.bvh')), 'other files kept');
  assert.ok(fs.existsSync(ST.fileOf(tmp)));

  // 2. The change log: positions move forward; the old entries are trimmed.
  const at = ST.logEnd(tmp);
  ST.logAdd(tmp, { type: 'marked' });
  const s1 = ST.logSince(tmp, at);
  assert.deepStrictEqual(s1.changes.map((c) => c.type), ['marked']);
  assert.deepStrictEqual(ST.logSince(tmp, s1.offset).changes, []);
  for (let i = 0; i < ST.KEEP + 120; i++) ST.logAdd(tmp, { type: 'n', i });
  assert.ok(ST.db(tmp).prepare('SELECT COUNT(*) AS n FROM work_changes').get().n <= ST.KEEP + 50, 'trimmed');

  // 3. Two processes claim the same tasks at once: each task goes to exactly one.
  const ids = [];
  for (let i = 0; i < 30; i++) ids.push(AG.submit(tmp, 'chat', { prompt: `p${i}`, schema: {} }, `race ${i}`));
  const racer = (who) => new Promise((ok, no) => {
    const code = `const AG = require(${JSON.stringify(path.join(ROOT, 'js/lib/agent'))}); const got = [];
      for (const id of ${JSON.stringify(ids)}) { try { AG.claim(${JSON.stringify(tmp)}, id, ${JSON.stringify(who)}); got.push(id); } catch (e) { if (!/is claimed/.test(e.message)) { console.error(e.message); process.exit(2); } } }
      process.stdout.write(JSON.stringify(got));`;
    const p = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; });
    p.on('close', (c) => (c === 0 ? ok(JSON.parse(out)) : no(new Error(`racer ${who} exited ${c}`))));
  });
  const [a, b] = await Promise.all([racer('A'), racer('B')]);
  assert.strictEqual(a.length + b.length, ids.length, 'every task claimed once');
  assert.deepStrictEqual([...a, ...b].sort(), [...ids].sort());
  for (const id of ids) assert.strictEqual(AG.get(tmp, id).claimedBy, a.includes(id) ? 'A' : 'B');

  // 4. Versions store each file once, and dropping a version frees what nobody uses.
  ST.versionPut(tmp, { id: 'v3', name: 'cat', at: '2026-01-03T00:00:00.000Z', by: 'you', note: '', auto: false, files: { 'draw.py': 'h-new' } }, { 'h-new': Buffer.from('print(2)\n') });
  assert.strictEqual(ST.db(tmp).prepare('SELECT COUNT(*) AS n FROM work_blobs').get().n, 2);
  ST.versionDrop(tmp, 'cat', 'v3');
  assert.strictEqual(ST.db(tmp).prepare('SELECT COUNT(*) AS n FROM work_blobs').get().n, 1, 'its blob went with it');

  // 5. A state.db from before the tables were named work_* still opens, renamed.
  ST.close(tmp);
  const legacy = path.join(os.tmpdir(), `morshed-legacy-${process.pid}`);
  fs.mkdirSync(path.join(legacy, '.morshed'), { recursive: true });
  { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(path.join(legacy, '.morshed', 'state.db'));
    d.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL); INSERT INTO kv VALUES ('coordinator', '[{\"text\":\"kept\"}]', 1); PRAGMA user_version = 1;"); d.close(); }
  assert.strictEqual(ST.get(legacy, 'coordinator')[0].text, 'kept', 'old tables renamed, nothing lost');
  ST.close(legacy); fs.rmSync(legacy, { recursive: true, force: true });

  // 6. A project kept as one file: this computer's working state stays out of the file (opening a project
  // changes nothing git sees); what belongs to the project, its versions and chat, is in it.
  const B = require(path.join(ROOT, 'js/lib/barare'));
  const pdir = path.join(os.tmpdir(), `morshed-onefile-${process.pid}`), work = path.join(pdir, '.morshed', 'work');
  fs.mkdirSync(work, { recursive: true });
  const pf = path.join(pdir, 'art.barare');
  const bp = B.open(pf, { create: true }); bp.put('characters/a/edits/poses.json', { idle: {} }); bp.close();
  const bytes = fs.readFileSync(pf);
  ST.set(work, 'agent.heartbeat', { at: 1 }); ST.logAdd(work, { what: 'x' }); ST.taskPut(work, { id: 't1', state: 'open' });
  assert.deepStrictEqual([ST.get(work, 'coordinator', []), ST.versionList(work, 'a'), ST.versionGet(work, 'a', 'v1'), ST.hasBlob(work, 'h'), ST.versionRename(work, 'a', 'b')], [[], [], null, false, 0], 'nothing kept yet');
  ST.close(work);
  assert.ok(fs.readFileSync(pf).equals(bytes), 'working state changed the project file');
  assert.ok(fs.existsSync(path.join(work, '.morshed', 'state.db')));
  // A studio page saves its chat back as it loads: an empty one isn't written.
  ST.change(work, 'coordinator', (l) => [...l], []);
  assert.strictEqual(ST.kept(work), null, 'an unchanged chat adds nothing to the file');
  ST.set(work, 'coordinator', [{ text: 'hi' }]);
  ST.versionPut(work, { id: 'v1', name: 'a', at: '2026-01-01', files: { 'draw.py': 'h1' } }, { h1: Buffer.from('x') });
  ST.close(work);
  // Another computer has the file, not the working copy: the chat and the versions came along.
  fs.rmSync(path.join(work, '.morshed'), { recursive: true });
  assert.strictEqual(ST.get(work, 'coordinator')[0].text, 'hi');
  assert.strictEqual(ST.blob(work, ST.versionGet(work, 'a', 'v1').files['draw.py']).toString(), 'x');
  assert.strictEqual(ST.get(work, 'agent.heartbeat'), null);
  ST.close(work); fs.rmSync(path.join(work, '.morshed'), { recursive: true });
  // A file from a morshed that kept the working state in it: copied out, and gone from the file at its next save.
  { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(pf);
    d.exec(`INSERT INTO work_kv VALUES ('agent.control', '{"paused":true}', 1);
      CREATE TABLE work_tasks (id TEXT PRIMARY KEY, state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, body TEXT NOT NULL); INSERT INTO work_tasks VALUES ('t9', 'done', 1, 1, '{"id":"t9","state":"done"}');`); d.close(); }
  assert.strictEqual(ST.get(work, 'agent.control').paused, true);
  assert.strictEqual(ST.taskGet(work, 't9').state, 'done');
  {
    const at = () => ST.kept(work).prepare("SELECT at FROM work_kv WHERE key = 'coordinator'").get().at, was = at();
    ST.kept(work).prepare("UPDATE work_kv SET at = 5 WHERE key = 'coordinator'").run();
    ST.change(work, 'coordinator', (l) => [...l], []); ST.set(work, 'coordinator', ST.get(work, 'coordinator'));
    assert.ok(was > 5 && at() === 5, 'the same chat is not written again');
  }
  ST.change(work, 'coordinator', (l) => [...l, { text: 'more' }], []);
  ST.close(work);
  const bq = B.open(pf);
  assert.strictEqual(JSON.parse(bq.db.prepare("SELECT value FROM work_kv WHERE key = 'coordinator'").get().value)[0].text, 'hi');
  assert.strictEqual(bq.get('characters/a/edits/poses.json').rev, 1, 'the project\'s own entries are untouched');
  assert.deepStrictEqual(bq.db.prepare('SELECT key FROM work_kv').all().map((r) => r.key), ['coordinator']);
  assert.strictEqual(bq.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'work_tasks'").get().n, 0);
  bq.close();
  fs.rmSync(pdir, { recursive: true, force: true });

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('state: ok');
})().catch((e) => { console.error(e); process.exit(1); });
