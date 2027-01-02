// morshed's own working state for a project, in one SQLite file:
// <project>/.morshed/state.db (per machine, kept out of git with the rest of
// .morshed/). The studio, the CLI and any MCP server for the project (stdio or
// HTTP: separate processes) share it; SQLite's locking replaces the lock files
// and many small JSON files this used to be.
//
//   kv        small values by key: the agent's heartbeat and presence, its
//             last edit (the studio's live view), the pause switch, the
//             coordinator chat
//   tasks     the studio's work for a connected agent (agent.js)
//   changes   the change log every action appends to (actions.js)
//   versions  character versions (versions.js); their files in blobs, each
//             stored once by content
//
// The project's content (drawings, rigs, parts, edits, behavior, scenarios,
// the config) stays in plain files: git, agents and people edit those directly.
// Old .morshed/ files from before this are read in once and removed.
'use strict';
const fs = require('fs');
const path = require('path');

let DatabaseSync = null;
function sqlite() {
  if (DatabaseSync) return DatabaseSync;
  // node:sqlite prints an "experimental" warning on load: not news for morshed's users.
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...a) { if (/SQLite/.test(String((w && w.message) || w))) return undefined; return orig.call(this, w, ...a); };
  try { ({ DatabaseSync } = require('node:sqlite')); }
  catch (e) { throw new Error(`morshed needs Node 22.13 or newer (this is ${process.version}): it keeps its working state with Node's built-in SQLite`); }
  finally { process.emitWarning = orig; }
  return DatabaseSync;
}

const KEPT_SCHEMA = `
CREATE TABLE IF NOT EXISTS work_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS work_versions (id TEXT NOT NULL, name TEXT NOT NULL, at TEXT NOT NULL, by TEXT, note TEXT, auto INTEGER NOT NULL DEFAULT 0, files TEXT NOT NULL, PRIMARY KEY (name, id));
CREATE TABLE IF NOT EXISTS work_blobs (hash TEXT PRIMARY KEY, data BLOB NOT NULL);
`;
const SCHEMA = `${KEPT_SCHEMA}
CREATE TABLE IF NOT EXISTS work_tasks (id TEXT PRIMARY KEY, state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS work_tasks_state ON work_tasks (state, created);
CREATE TABLE IF NOT EXISTS work_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, body TEXT NOT NULL);
`;

const DBS = new Map(); // project root -> open database
const KEPT = new Map(); // project root -> its project file, open for what's kept in it
const DEPTH = new Map(); // open database -> inside a transaction (on)
// Working state is this computer's: .morshed/state.db in the project's folder (a
// project file's is in its working copy). Opening a project must not change
// what git sees, so an agent's heartbeat, its tasks and the change log stay here.
const KNOWN = new Set(); // the projects opened by this run
const fileOf = (root) => path.join(require('./oldname').state(path.resolve(root)), 'state.db');
// What belongs to the project itself goes along with a project kept as one
// file: the saved versions and the chat (KEEP_KEYS) are in that file, in
// tables named work_*, apart from its content. It's written only when a
// version is saved or a message is sent.
// A hosted studio keeps these apart too (MORSHED_STATE_APART, bin/morshed.js):
// git commits and replaces its project file, and they'd make a commit by themselves.
const KEEP_KEYS = new Set(['coordinator', 'chats', 'unplanned']);
function projectFileOf(root) {
  if (process.env.MORSHED_STATE_APART) return null;
  if (path.basename(root) !== 'work' || !require('./oldname').isState(path.dirname(root))) return null;
  const d = path.dirname(path.dirname(root));
  try { const l = fs.readdirSync(d).filter((x) => /\.barare$/i.test(x)); return l.length === 1 ? path.join(d, l[0]) : null; } catch (e) { return null; }
}
const tablesOf = (d, schema = 'main') => new Set(d.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table'`).all().map((r) => r.name));

// The database that keeps versions and the chat: the project file, else the
// state's own. For reading, null when the file has none yet (nothing is made).
function kept(root, write = false) {
  const key = path.resolve(root), f = projectFileOf(key);
  if (!f) return db(root);
  let d = KEPT.get(key);
  if (d && !DEPTH.get(d) && !fs.existsSync(f)) { try { d.close(); } catch (e) { /* gone */ } KEPT.delete(key); d = null; }
  if (!d) {
    d = new (sqlite())(f);
    d.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    KEPT.set(key, d);
  }
  const have = tablesOf(d);
  if (!write) return have.has('work_kv') && have.has('work_versions') ? d : null;
  if (!have.has('work_kv') || !have.has('work_versions')) d.exec(KEPT_SCHEMA);
  // An earlier morshed kept the working state here too: it's in state.db now.
  if (have.has('work_tasks') || have.has('work_changes')) {
    db(root);
    on(d, () => d.exec(`DROP TABLE IF EXISTS work_tasks; DROP TABLE IF EXISTS work_changes; DELETE FROM work_kv WHERE key NOT IN (${[...KEEP_KEYS].map((k) => `'${k}'`).join(', ')})`));
  }
  return d;
}

function db(root) {
  const key = path.resolve(root);
  const f = fileOf(key);
  let d = DBS.get(key);
  // Someone removed .morshed/ while it was open: start a fresh file, as another process would.
  if (d && !DEPTH.get(d) && !fs.existsSync(f)) { try { d.close(); } catch (e) { /* gone */ } DBS.delete(key); d = null; }
  if (d) return d;
  if (KNOWN.has(key) && !fs.existsSync(key)) throw new Error(require('./here').SAYS); // not made again where it was
  KNOWN.add(key);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const DB = sqlite();
  d = new DB(f);
  d.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  // Tables from before they were named work_* (a state.db made by an earlier morshed).
  const have = tablesOf(d);
  for (const t of ['kv', 'tasks', 'changes', 'versions', 'blobs']) if (have.has(t) && !have.has('work_' + t)) d.exec(`ALTER TABLE ${t} RENAME TO work_${t}`);
  d.exec(SCHEMA);
  DBS.set(key, d);
  // An earlier morshed kept this inside the project file: copied from there once.
  const pf = projectFileOf(key);
  if (pf && fs.existsSync(pf) && d.prepare('PRAGMA user_version').get().user_version < 1) {
    try {
      d.exec(`ATTACH DATABASE '${pf.replace(/'/g, "''")}' AS pf`);
      try {
        const from = tablesOf(d, 'pf');
        on(d, () => {
          if (from.has('work_kv')) d.exec(`INSERT OR IGNORE INTO work_kv SELECT * FROM pf.work_kv WHERE key NOT IN (${[...KEEP_KEYS].map((k) => `'${k}'`).join(', ')})`);
          for (const t of ['work_tasks', 'work_changes']) if (from.has(t)) d.exec(`INSERT OR IGNORE INTO ${t} SELECT * FROM pf.${t}`);
        });
      } finally { d.exec('DETACH DATABASE pf'); }
    } catch (e) { /* the file is busy or unreadable: start afresh, it's only working state */ }
  }
  if (d.prepare('PRAGMA user_version').get().user_version < 1) {
    tx(key, () => { if (d.prepare('PRAGMA user_version').get().user_version < 1) { migrate(key, d); d.exec('PRAGMA user_version = 1'); } });
    cleanOld(key);
  }
  return d;
}
function close(root) { const k = path.resolve(root); for (const M of [DBS, KEPT]) { const d = M.get(k); if (d) { try { d.close(); } catch (e) { /* closed */ } M.delete(k); } } }

// One read-modify-write at a time across every process: BEGIN IMMEDIATE takes
// the write lock up front (other writers wait up to busy_timeout).
function on(d, fn) {
  if (DEPTH.get(d)) return fn(d);
  d.exec('BEGIN IMMEDIATE');
  DEPTH.set(d, 1);
  try { const r = fn(d); d.exec('COMMIT'); return r; }
  catch (e) { try { d.exec('ROLLBACK'); } catch (e2) { /* none open */ } throw e; }
  finally { DEPTH.delete(d); }
}
const tx = (root, fn) => on(DBS.get(path.resolve(root)) || db(root), fn);

// ---- kv ------------------------------------------------------------------------
function get(root, key, dflt = null) {
  const d = KEEP_KEYS.has(key) ? kept(root) : db(root);
  const r = d && d.prepare('SELECT value FROM work_kv WHERE key = ?').get(key);
  if (!r) return dflt;
  try { return JSON.parse(r.value); } catch (e) { return dflt; }
}
const kvOf = (root, key) => (KEEP_KEYS.has(key) ? kept(root, true) : db(root)); // for writing
// What's kept in the project file is written only when it differs: a studio page
// saves its chat back as it loads, and that alone mustn't change the file.
const unchanged = (root, key, value, dflt) => KEEP_KEYS.has(key) && JSON.stringify(value) === JSON.stringify(get(root, key, dflt));
function set(root, key, value) {
  if (unchanged(root, key, value, null)) return value;
  kvOf(root, key).prepare('INSERT INTO work_kv (key, value, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at').run(key, JSON.stringify(value), Date.now());
  return value;
}
function del(root, key) { kvOf(root, key).prepare('DELETE FROM work_kv WHERE key = ?').run(key); }
// Read, change, write one value under the write lock. fn(value) returns the new value (or mutates it).
function change(root, key, fn, dflt = null) {
  if (KEEP_KEYS.has(key)) { // tried on a copy first: nothing new, nothing written
    const v = structuredClone(get(root, key, dflt)), n = fn(v), out = n === undefined ? v : n;
    if (unchanged(root, key, out, dflt)) return out;
  }
  return on(kvOf(root, key), () => { const v = get(root, key, dflt); const n = fn(v); const out = n === undefined ? v : n; set(root, key, out); return out; });
}

// ---- tasks ---------------------------------------------------------------------
const rowTask = (r) => (r ? JSON.parse(r.body) : null);
function taskGet(root, id) { return rowTask(db(root).prepare('SELECT body FROM work_tasks WHERE id = ?').get(id)); }
function taskPut(root, t) {
  db(root).prepare('INSERT INTO work_tasks (id, state, created, updated, body) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated = excluded.updated, body = excluded.body')
    .run(t.id, t.state, t.created || Date.now(), t.updated || t.created || Date.now(), JSON.stringify(t));
  return t;
}
function taskList(root, { all = false } = {}) {
  const q = all ? 'SELECT body FROM work_tasks ORDER BY created' : "SELECT body FROM work_tasks WHERE state IN ('open', 'claimed') ORDER BY created";
  return db(root).prepare(q).all().map(rowTask);
}
function taskDrop(root, olderThan) { db(root).prepare("DELETE FROM work_tasks WHERE state NOT IN ('open', 'claimed') AND updated < ?").run(olderThan); }

// ---- the change log --------------------------------------------------------------
const KEEP = 400;
function logAdd(root, change) {
  const c = { at: Date.now(), ...change };
  const d = db(root);
  const r = d.prepare('INSERT INTO work_changes (at, body) VALUES (?, ?)').run(c.at, JSON.stringify(c));
  const seq = Number(r.lastInsertRowid);
  if (seq % 50 === 0) d.prepare('DELETE FROM work_changes WHERE seq <= ?').run(seq - KEEP);
  return c;
}
// Changes after `from` (a sequence number from logEnd or an earlier call).
function logSince(root, from = 0) {
  const rows = db(root).prepare('SELECT seq, body FROM work_changes WHERE seq > ? ORDER BY seq').all(from);
  return { changes: rows.map((r) => { try { return JSON.parse(r.body); } catch (e) { return null; } }).filter(Boolean), offset: rows.length ? Number(rows[rows.length - 1].seq) : logEnd(root, from) };
}
function logEnd(root, dflt = 0) { const r = db(root).prepare('SELECT MAX(seq) AS s FROM work_changes').get(); return r && r.s != null ? Number(r.s) : dflt; }

// ---- versions ----------------------------------------------------------------------
const rowVersion = (r) => (r ? { id: r.id, name: r.name, at: r.at, by: r.by || '', note: r.note || '', auto: !!r.auto, files: JSON.parse(r.files) } : null);
function versionList(root, name) { const d = kept(root); return d ? d.prepare('SELECT * FROM work_versions WHERE name = ? ORDER BY at DESC, id DESC').all(name).map(rowVersion) : []; }
function versionGet(root, name, id) { const d = kept(root); return d ? rowVersion(d.prepare('SELECT * FROM work_versions WHERE name = ? AND id = ?').get(name, id)) : null; }
// meta: {id, name, at, by, note, auto, files: {rel: hash}}; data: {hash: Buffer} for the files not stored yet.
function versionPut(root, meta, data = {}) {
  return on(kept(root, true), (d) => {
    const put = d.prepare('INSERT OR IGNORE INTO work_blobs (hash, data) VALUES (?, ?)');
    for (const [h, buf] of Object.entries(data)) put.run(h, buf);
    d.prepare('INSERT INTO work_versions (id, name, at, by, note, auto, files) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(name, id) DO UPDATE SET at = excluded.at, by = excluded.by, note = excluded.note, auto = excluded.auto, files = excluded.files')
      .run(meta.id, meta.name, meta.at, meta.by || '', meta.note || '', meta.auto ? 1 : 0, JSON.stringify(meta.files));
    return meta;
  });
}
// A character's key changed (charkey.js): its versions follow it.
function versionRename(root, from, to) { const k = kept(root); return k ? on(k, (d) => d.prepare('UPDATE work_versions SET name = ? WHERE name = ?').run(to, from).changes) : 0; }
function versionDrop(root, name, id) {
  const k = kept(root);
  if (k) on(k, (d) => { d.prepare('DELETE FROM work_versions WHERE name = ? AND id = ?').run(name, id); gcBlobs(d); });
}
function gcBlobs(d) {
  const used = new Set();
  for (const r of d.prepare('SELECT files FROM work_versions').all()) for (const h of Object.values(JSON.parse(r.files))) used.add(h);
  const del = d.prepare('DELETE FROM work_blobs WHERE hash = ?');
  for (const r of d.prepare('SELECT hash FROM work_blobs').all()) if (!used.has(r.hash)) del.run(r.hash);
}
function hasBlob(root, h) { const d = kept(root); return !!d && !!d.prepare('SELECT 1 AS x FROM work_blobs WHERE hash = ?').get(h); }
function blob(root, h) { const d = kept(root), r = d && d.prepare('SELECT data FROM work_blobs WHERE hash = ?').get(h); return r ? Buffer.from(r.data) : null; }

// ---- the files this used to be --------------------------------------------------------
const OLD = ['agent/heartbeat.json', 'agent/presence.json', 'agent/tasks', 'agent.json', 'agent-control.json', 'changes.jsonl', 'coordinator.json', 'versions'];
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
function migrate(root, d) {
  const dir = require('./oldname').state(root);
  const kvPut = d.prepare('INSERT OR REPLACE INTO work_kv (key, value, at) VALUES (?, ?, ?)');
  for (const [file, key] of [['agent/heartbeat.json', 'agent.heartbeat'], ['agent/presence.json', 'agent.presence'], ['agent.json', 'agent.last'], ['agent-control.json', 'agent.control'], ['coordinator.json', 'coordinator']]) {
    const v = readJson(path.join(dir, file));
    if (v != null) kvPut.run(key, JSON.stringify(v), Date.now());
  }
  const td = path.join(dir, 'agent', 'tasks');
  if (fs.existsSync(td)) {
    const put = d.prepare('INSERT OR REPLACE INTO work_tasks (id, state, created, updated, body) VALUES (?, ?, ?, ?, ?)');
    for (const f of fs.readdirSync(td).filter((x) => x.endsWith('.json'))) {
      const t = readJson(path.join(td, f));
      if (t && t.id) put.run(t.id, t.state || 'expired', t.created || Date.now(), t.updated || t.created || Date.now(), JSON.stringify(t));
    }
  }
  const log = path.join(dir, 'changes.jsonl');
  if (fs.existsSync(log)) {
    const put = d.prepare('INSERT INTO work_changes (at, body) VALUES (?, ?)');
    for (const l of fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).slice(-KEEP)) { try { const c = JSON.parse(l); put.run(c.at || Date.now(), JSON.stringify(c)); } catch (e) { /* a torn line */ } }
  }
  const vd = path.join(dir, 'versions');
  if (fs.existsSync(vd)) {
    const putB = d.prepare('INSERT OR IGNORE INTO work_blobs (hash, data) VALUES (?, ?)');
    const putV = d.prepare('INSERT OR REPLACE INTO work_versions (id, name, at, by, note, auto, files) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const name of fs.readdirSync(vd)) {
      const nd = path.join(vd, name);
      if (!fs.statSync(nd).isDirectory()) continue;
      for (const id of fs.readdirSync(nd)) {
        const m = readJson(path.join(nd, id, 'version.json'));
        if (!m || !m.files) continue;
        const files = {};
        for (const rel of Object.keys(m.files)) {
          let buf; try { buf = fs.readFileSync(path.join(nd, id, 'files', rel)); } catch (e) { continue; }
          const h = require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 12);
          putB.run(h, buf); files[rel] = h;
        }
        putV.run(m.id || id, m.name || name, m.at || new Date().toISOString(), m.by || '', m.note || '', m.auto ? 1 : 0, JSON.stringify(files));
      }
    }
  }
}
// After the move is committed: the old files go (morshed's own state, never the user's work).
function cleanOld(root) {
  const dir = require('./oldname').state(root);
  for (const rel of OLD) { try { fs.rmSync(path.join(dir, rel), { recursive: true, force: true }); } catch (e) { /* in use: next time */ } }
  try { if (!fs.readdirSync(path.join(dir, 'agent')).length) fs.rmdirSync(path.join(dir, 'agent')); } catch (e) { /* not there */ }
}

module.exports = { sqlite, db, kept, close, tx, fileOf, get, set, del, change, taskGet, taskPut, taskList, taskDrop, logAdd, logSince, logEnd, versionList, versionGet, versionPut, versionDrop, versionRename, hasBlob, blob, KEEP };
