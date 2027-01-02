// An agent and a person on one project: the MCP server records each edit
// (the project's state database, state.js), so an open studio can show the agent working, follow
// it to the character, tab and state it's on; the studio pauses it while the
// person edits, or when they ask (the same database), which makes the agent's
// edits wait, and on resume the agent's next answer says what the person
// changed. Plain files, so it works whichever process runs the MCP server
// (stdio for Codex or Claude Code, or the studio's own /mcp).
'use strict';
const fs = require('fs');
const path = require('path');

const ACTIVE_MS = 60 * 1000; // a call this recent counts as working
const ST = require('./state');
const LAST = 'agent.last', CONTROL = 'agent.control';

// Calls that only read (they never wait for a pause).
const READ_TOOLS = new Set(['morshed_export', 'morshed_characters', 'morshed_status', 'morshed_render_frame', 'morshed_verify', 'morshed_gait', 'morshed_mocap', 'morshed_build', 'morshed_agent_tasks', 'morshed_agent_chat', 'morshed_agent_wait', 'morshed_agent_claim', 'morshed_agent_progress', 'morshed_agent_complete', 'morshed_agent_fail', 'morshed_agent_show', 'morshed_agent_say']);
const READ_ARGS = { morshed_moodboard: ['', 'list'], morshed_versions: ['', 'list', 'compare'], morshed_anim: ['states', 'show', 'timing', 'export'], morshed_parts: ['list', 'labels', 'paths', 'paints', 'slots', 'keys', 'variants', 'edited'], morshed_rig: ['show'], morshed_behavior: ['show', 'graph', 'validate', 'run'], morshed_scenario: ['', 'list', 'show', 'check', 'frame', 'export'] };
function isWrite(tool, args) {
  if (READ_TOOLS.has(tool) || tool === 'morshed_unplanned') return false;
  if (tool === 'morshed_project') return ['set', 'remove', 'start'].includes(args && args.action);
  if (tool === 'morshed_draw') return !(args && args.look);
  if (tool === 'morshed_labels') return ['label', 'rekey'].includes(args && args.action);
  if (tool === 'morshed_history') return ['undo', 'back'].includes(args && args.action);
  if (tool === 'morshed_files') return (args && args.action) === 'save'; // open, status and close don't change the project
  // morshed_source's status (as step or args) only reads; its other steps write.
  if (tool === 'morshed_source') return ((args && args.step) || ((args && args.args) || [])[0] || 'status') !== 'status';
  const a = (args && args.args) || [];
  const first = a[0] || (tool === 'morshed_rig' || tool === 'morshed_behavior' ? 'show' : '');
  if (tool === 'morshed_rig' && first === 'view') return a[1] && a[1] !== 'list';
  if (tool === 'morshed_parts' && first === 'expressions') return !!a[1] && a[1] !== 'list';
  if (tool === 'morshed_anim' && first === 'inputs') return a[1] && a[1] !== 'list';
  if (tool === 'morshed_anim' && first === 'limbs' && a[1] === 'export') return false;
  if (tool === 'morshed_behavior' && first === 'export') return false;
  if (tool === 'morshed_anim' && (first === 'from-clip' || first === 'from-mocap')) return a.includes('--apply');
  return !(READ_ARGS[tool] || []).includes(first);
}

// The files a person or an agent edits (what the studio's live stream watches).
function watchedFiles(config) {
  const files = [];
  try {
    const cfg = require('./config').load(config);
    const add = (f) => { try { files.push([f, fs.statSync(f).mtimeMs]); } catch (e) { /* gone */ } };
    for (const ch of cfg.characters) {
      const d = path.dirname(ch.rig);
      add(ch.rig); add(path.join(d, 'parts', 'layout.json')); add(path.join(d, 'behavior.json')); add(path.join(d, 'draw.py'));
      if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (/\.js$/.test(f)) add(path.join(d, f)); // motion written as code
      // The parts' drawings: draw.py --parts rewrites them without changing the layout.
      const pd = path.join(d, 'parts'); if (fs.existsSync(pd)) for (const f of fs.readdirSync(pd)) if (/\.svg$/.test(f)) add(path.join(pd, f));
      for (const sub of ['edits', path.join('edits', 'parts')]) { const e = path.join(d, sub); if (fs.existsSync(e)) for (const f of fs.readdirSync(e)) if (/\.(json|svg)$/.test(f)) add(path.join(e, f)); }
    }
    for (const e of require('./behavior').files(cfg)) if (e.project) add(e.file);
    // Scenarios (scenarios/<name>.json): the Scenarios tab follows outside edits.
    { const sd = path.join(path.dirname(config), 'scenarios'); if (fs.existsSync(sd)) for (const f of fs.readdirSync(sd)) if (f.endsWith('.json')) add(path.join(sd, f)); }
  } catch (e) { /* no config */ }
  return new Map(files);
}

const ago = (ms) => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60000)} min`);
// A cancelled piece of work stays refused until the agent has let go of it: a while without trying.
const LET_GO = 2 * 60 * 1000;
function control(root) {
  let c; try { c = ST.get(root, CONTROL) || { paused: false }; } catch (e) { return { paused: false }; }
  if (c.cancelled && Date.now() - (c.asked || c.since) > LET_GO) { c = { paused: false, pausedAt: c.since, resumedAt: Date.now(), told: false, files: c.files || null }; try { ST.set(root, CONTROL, c); } catch (e) { /* read-only */ } }
  return c;
}
// soft: the studio's own pause while the person works; it asks before going on, so an edit can wait for it.
// cancelled: the person stopped the work itself.
function setPaused(root, paused, config, { soft = false, cancelled = false } = {}) {
  const c = control(root);
  // The files as they were at the pause, to tell the agent what changed.
  const snap = () => Object.fromEntries([...watchedFiles(config)].map(([f, t]) => [path.relative(root, f).split(path.sep).join('/'), t]));
  if (paused) ST.set(root, CONTROL, { paused: true, soft: soft && (!c.paused || !!c.soft), cancelled, since: c.paused ? c.since : Date.now(), files: c.paused ? c.files : config ? snap() : null });
  else if (c.paused) ST.set(root, CONTROL, { paused: false, pausedAt: c.since, resumedAt: Date.now(), told: false, files: c.files || null });
  return status(root);
}

const pauseOf = (root) => { const c = control(root); return { paused: !!c.paused, pausedAt: c.pausedAt || null, resumedAt: c.resumedAt || null }; };
function status(root) {
  let a = null; try { a = ST.get(root, LAST); } catch (e) { /* no state yet */ }
  const c = control(root);
  return { paused: !!c.paused, soft: !!c.soft, cancelled: !!c.cancelled, since: c.since || null, last: a, working: !!(a && Date.now() - a.at < ACTIVE_MS) };
}

// Before a tool call: { blocked: text } while paused (for an edit), else
// { note: text|null } (once after a resume: what the person changed).
function gate(root, config, tool, args) {
  const c = control(root);
  const write = isWrite(tool, args);
  if (c.cancelled && write) {
    try { ST.set(root, CONTROL, { ...c, asked: Date.now() }); } catch (e) { /* read-only */ }
    return { cancelled: true, blocked: 'morshed: cancelled. The user stopped this work in the Morshed studio. Stop here: make no more edits and don\'t try again. Say what is done and what isn\'t, and wait for what they ask next.' };
  }
  if (c.paused && write) {
    return { blocked: `morshed: paused. The user paused you in the Morshed studio ${ago(Date.now() - c.since)} ago to edit by hand, so edits wait until they're done or press Continue there. Don't retry this edit now: carry on with reading (show, list, status, render), or if nothing else is left, say with morshed_agent_progress that you're waiting for them to press Continue. When they do, your next call says what they changed; if you've ended your turn, the studio starts you again for what's left.` };
  }
  if (!c.paused && c.resumedAt && !c.told) {
    ST.set(root, CONTROL, { ...c, told: true });
    const now = Object.fromEntries([...watchedFiles(config)].map(([f, t]) => [path.relative(root, f).split(path.sep).join('/'), t]));
    const before = c.files;
    const changed = before
      ? [...Object.keys(now).filter((f) => before[f] !== now[f]), ...Object.keys(before).filter((f) => !(f in now)).map((f) => `${f} (deleted)`)]
      : Object.entries(now).filter(([, t]) => t >= c.pausedAt - 500).map(([f]) => f);
    return { changed: changed.length, note: `Note: the user paused you in the studio for ${ago(c.resumedAt - c.pausedAt)} and ${changed.length ? `changed ${changed.join(', ')}` : 'changed nothing on disk'}. ${changed.length ? 'Re-read what you were working on (show/list) before you edit it again, and keep their changes.' : ''}`.trim() };
  }
  return { note: null };
}

// An edit while the studio holds the agent for the person's own work waits for them, up to a time.
// -> gate's answer; an edit that waited while they changed something isn't made (it may be out of date).
const NOT_MADE = (g) => ({ blocked: `morshed: not done yet. This edit waited while the user worked, and they changed something. ${g.note}` });
async function gateWait(root, config, tool, args, ms = 45000) {
  let g = gate(root, config, tool, args), waited = false;
  for (const end = Date.now() + ms; g.blocked && control(root).soft && Date.now() < end; waited = true) { await new Promise((ok) => setTimeout(ok, 300)); if (!control(root).paused || !control(root).soft) g = gate(root, config, tool, args); }
  return waited && g.changed ? NOT_MADE(g) : g;
}
// An open studio plays each edit where it happens (agent-pointer.js); the next one waits
// for that, so the person can follow them one by one. It never waits long: a studio that's
// closed, hidden or set to Instant doesn't hold anything up.
const PLAY_MS = 7000;
// Only edits with a movement to show are waited for; in a long run of them the waits get short,
// then stop, and the studio catches up.
// A new character, a picture brought in, an asset: each is shown before the next, however many
// there are (they come from a script, a few a second, and would only look like tabs flickering).
const PLAYED = /_(parts|draw|rig|anim|animate|behavior|scenario|new_character|source|reference|assets|moodboard|project)$/, BRIEF = /_(new_character|source|reference|assets|moodboard|project)$/, MANY = 8;
function patience(root) {
  const last = ST.get(root, LAST); if (last && BRIEF.test(last.tool || '')) return Date.now() + 3000;
  let n = 0;
  try { ST.change(root, 'agent.run', (r) => { const now = Date.now(), l = (r || []).filter((t) => now - t < 60000); n = l.length; return [...l, now].slice(-20); }, []); } catch (e) { /* the usual wait */ }
  return Date.now() + (n > MANY * 1.5 ? 0 : n > MANY ? 900 : PLAY_MS);
}
function toPlay(root) {
  try {
    const p = ST.get(root, 'agent.pace'), l = ST.get(root, LAST), now = Date.now();
    return !!(p && p.on && now - p.at < 15000 && l && l.write && l.ok && PLAYED.test(l.tool || '') && now - l.at < PLAY_MS && !((p.played || 0) >= l.at - 400) && !control(root).paused);
  } catch (e) { return false; }
}
async function watched(root) { const end = patience(root); while (Date.now() < end && toPlay(root)) await new Promise((ok) => setTimeout(ok, 120)); }
function watchedCommand(root) { const end = patience(root); while (Date.now() < end && toPlay(root)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); }
// From the studio: {on, played?}: whether it plays edits just now, and up to which one it has.
function pace(root, { on, played } = {}) { ST.change(root, 'agent.pace', (p) => ({ on: !!on, at: Date.now(), played: Math.max((p && p.played) || 0, +played || 0) }), {}); }

// The same for a command, which runs straight through.
function gateCommand(root, config, ms = 90000) {
  const ask = () => gate(root, config, 'morshed_command', {});
  let g = ask(), waited = false;
  for (const end = Date.now() + ms; g.blocked && control(root).soft && Date.now() < end; waited = true) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); if (!control(root).paused || !control(root).soft) g = ask(); }
  return waited && g.changed ? NOT_MADE(g) : g;
}
// An agent's edit made with a command: the studio shows it working too (it follows the command's own note).
function recordCommand(root, cmd, at, args) {
  try { ST.set(root, LAST, { at: Date.now(), tool: `morshed_${cmd}`, write: true, ok: true, cli: true, character: (at && at.character) || null, target: null, args: args.slice(0, 8).map((x) => String(x).slice(0, 80)) }); } catch (e) { /* read-only */ }
}

// After a tool call: what the agent is doing, for the studio.
function record(root, tool, args, ok) {
  // Only edits: reads and the bridge's task polling don't count as working.
  if (!isWrite(tool, args)) return;
  const a = tool === 'morshed_project' ? [args.action, ...Object.keys(args.settings || {})] : (args && args.args) || [], at = Date.now();
  // Every edit, for the studio to play one after the other (agent.last is only the newest).
  // A drawing: each part of it is its own step, in the view it's in.
  if (ok && tool === 'morshed_draw') for (const d of args.drawn || []) try { ST.logAdd(root, { at, type: 'did', tool: 'morshed_parts', character: args.character, args: [d.how, d.part], view: d.view, by: 'mcp' }); } catch (e) { /* read-only */ }
  if (ok && !/^morshed_(generate|agent_|draw$)/.test(tool)) try { ST.logAdd(root, { at, type: 'did', tool, character: typeof args.character === 'string' ? args.character : /_(new_character|import)$/.test(tool) && typeof args.name === 'string' ? args.name.toLowerCase() : null, ...(tool === 'morshed_source' && args.step ? { step: String(args.step) } : {}), target: typeof args.target === 'string' ? args.target : null, args: a.slice(0, 14).map((x) => String(x).slice(0, 80)), by: 'mcp' }); } catch (e) { /* read-only */ }
  for (const v of (ok && args && Array.isArray(args.added) && args.added) || []) if (!v.failed) try { ST.logAdd(root, { at, type: 'did', tool: 'morshed_rig', character: v.character, args: ['view', 'add', v.view], by: 'mcp' }); } catch (e) { /* a read-only project */ }
  try {
    ST.set(root, LAST, {
      at, tool, write: isWrite(tool, args), ok,
      character: args && typeof args.character === 'string' ? args.character : (tool === 'morshed_new_character' || tool === 'morshed_import') && args && typeof args.name === 'string' ? args.name.toLowerCase() : null,
      target: args && typeof args.target === 'string' ? args.target : null,
      args: a.slice(0, 8).map((x) => String(x).slice(0, 80)),
    });
  } catch (e) { /* a read-only project: no live view */ }
}

module.exports = { pauseOf, pace, watched, watchedCommand, isWrite, watchedFiles, control, setPaused, status, gate, gateWait, gateCommand, record, recordCommand, ACTIVE_MS };
