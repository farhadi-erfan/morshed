// Live updates: changes on disk, rebuilt and told to every open page.
'use strict';
const path = require('path');
const fs = require('fs');
const { JOBS, KIT, PAGE } = require('./common');

const BOOT = `${process.pid}-${Date.now()}`;
// Live updates for an open studio: GET /studio/events is a server-sent stream
// of {files: [...]} whenever a character's edit files, rig, parts layout or a
// behavior file change on disk (a CLI, MCP or other edit; the studio's own
// writes come through too and the page ignores those), and {agent} when the
// agent's activity or pause changes. Polled once a second while someone listens.
function liveEvents(root, config, onChange, agentRoot = root) {
  const clients = new Set();
  let timer = null, last = null;
  const L = require('../agentlive');
  const watched = () => L.watchedFiles(config);
  // The agent's activity and pause (agentlive.js), sent when they change.
  let agentKey = null;
  const agentNow = () => { const a = L.status(agentRoot); return { a, key: JSON.stringify([a.paused, a.since, a.working, a.last && a.last.at]) }; };
  // The project's change log (actions.js): what any process did, by type.
  const A = require('../actions');
  let logAt = A.end(agentRoot);
  // Parts linked to the drawing code follow it (redraw.js): a saved draw.py is drawn
  // again, one character at a time; the change log tells every studio.
  const drawing = new Set();
  const redrawChanged = (files) => {
    let cfg; try { cfg = require('../config').load(config); } catch (e) { return; }
    for (const f of files) {
      if (path.basename(f) !== 'draw.py') continue;
      const c = cfg.characters.find((x) => path.join(path.dirname(x.rig), 'draw.py') === f);
      const RD = require('../redraw');
      if (!c || drawing.has(c.name) || !RD.stale(c)) continue;
      drawing.add(c.name);
      A.record(agentRoot, { type: 'redrawing', character: c.name, by: 'drawing' });
      RD.redrawAsync(c, { cfg }).then((r) => {
        drawing.delete(c.name);
        A.record(agentRoot, r.ok ? { type: 'redrawn', character: c.name, renamed: r.renamed, by: 'drawing' } : { type: 'redraw-failed', character: c.name, error: r.error, by: 'drawing' });
      });
    }
  };
  // Whatever changed a character (a save in any tab, a command, an agent, another
  // program) is built, so what plays the built character (Scenarios, Assets, the
  // app) has it too; then every page is told: {built: [names], failed?}.
  const due = new Set();
  let soon = null, building = false, known = [];
  try { known = require('../config').load(config).characters; } catch (e) { /* not yet */ }
  const buildSoon = () => { clearTimeout(soon); soon = setTimeout(buildDue, 700); soon.unref(); };
  const rebuild = (files) => {
    try { known = require('../config').load(config).characters; } catch (e) { /* that change broke it: the build says how */ }
    for (const f of files) {
      if (path.basename(f) === 'behavior.json') continue; // read as it is; its own build is in the Built window
      const c = known.find((x) => f.startsWith(path.dirname(x.rig) + path.sep));
      if (c && fs.existsSync(c.rig)) due.add(c.name);
    }
    if (due.size) { for (const res of clients) res.write(`data: ${JSON.stringify({ building: [...due] })}\n\n`); buildSoon(); } // the pages show it's on its way
  };
  const buildDue = () => {
    if (!due.size) return;
    // One at a time, not while its drawing is being redone, and not in the middle of an agent's quick steps.
    const step = L.status(agentRoot).last;
    if (building || (step && Date.now() - step.at < 3000) || [...due].some((n) => drawing.has(n)) || [...JOBS.values()].some((j) => !j.done)) return buildSoon();
    let names = [...due]; due.clear();
    const cfgNow = () => require('../config').load(config);
    let built = [];
    try { const off = new Set(require('../stamp').check(cfgNow()).filter((r) => r.problem).map((r) => r.character || r.name)); built = names.filter((n) => !off.has(n)); names = names.filter((n) => off.has(n)); } catch (e) { /* build them all */ }
    const tell = (m) => { for (const res of clients) res.write(`data: ${JSON.stringify(m)}\n\n`); };
    if (!names.length) return tell({ built }); // the studio's own Build was first
    building = true;
    const next = (i, failed) => {
      if (i === names.length) { building = false; tell({ built: [...built, ...names.filter((n) => !failed.some((x) => x.name === n))], ...(failed.length ? { failed } : {}) }); if (due.size) buildSoon(); return; }
      require('child_process').execFile(process.execPath, [path.join(KIT, 'bin', 'morshed.js'), 'build', '--config', config, '--only', names[i]], { cwd: path.dirname(config), env: { ...process.env, MORSHED_INSIDE: '1' }, maxBuffer: 1 << 26 },
        (e, so, se) => next(i + 1, e ? [...failed, { name: names[i], error: String(se || e.message).trim().split('\n').pop().slice(0, 300) }] : failed));
    };
    next(0, []);
  };
  // Files to tell the pages about: {files, by?} (by: who saved them elsewhere).
  const tellFiles = (changed, by) => {
    if (onChange) onChange(changed);
    redrawChanged(changed);
    rebuild(changed);
    const msg = `data: ${JSON.stringify({ files: changed.map((f) => path.relative(root, f).split(path.sep).join('/')), ...(by && by.length ? { by } : {}) })}\n\n`;
    for (const res of clients) res.write(msg);
  };
  // Edited from outside the studio: the studios go there (place.js). A command
  // says where itself, so its files wait a moment for that.
  const PLACE = require('../place');
  // Changed by hand, outside every tool: listed for the person (unplanned.js). It waits until
  // whatever might have written it has said so.
  const U = require('../unplanned');
  const byHand = (changed) => {
    const at = Date.now(), files = changed.map((f) => path.relative(root, f).split(path.sep).join('/')).filter(U.isSource);
    if (!files.length || at - PAGE.wrote < 4000) return;
    setTimeout(() => {
      try {
        if (PAGE.wrote > at - 4000 || U.byTool(agentRoot, at - 4000)) return;
        let cfg = null; try { cfg = require('../config').load(config); } catch (e) { /* that change broke it */ }
        U.noticed(agentRoot, cfg, files);
      } catch (e) { /* read-only */ }
    }, 3000).unref();
  };
  const showFiles = (changed) => {
    if (Date.now() - PAGE.wrote < 2500) return;
    setTimeout(() => {
      try {
        if (PLACE.last(agentRoot, Date.now() - PLACE.RECENT) || L.status(agentRoot).working) return;
        const at = PLACE.ofFiles(require('../config').load(config), agentRoot, changed);
        if (at) PLACE.note(agentRoot, at, 'files');
      } catch (e) { /* the settings don't load just now */ }
    }, 1500).unref();
  };
  // A project file's changes laid out here (follow.js): told at once, not at the next look.
  require('../follow').bus.on('laid-out', ({ files, by }) => {
    if (!(by || []).every((b) => b === 'studio' || b === 'undo' || b === 'back')) showFiles(files);
    if (!clients.size) return;
    tellFiles(files, by);
    last = watched();
  });
  let hereAt = 0;
  const gone = require('../here').here(root);
  const tick = () => {
    if (gone()) return; // serve.js says so
    if (Date.now() - hereAt > 8000) { hereAt = Date.now(); try { U.studioHere(agentRoot); } catch (e) { /* read-only */ } }
    const ch = A.since(agentRoot, logAt);
    logAt = ch.offset;
    for (const c of ch.changes) { const msg = `data: ${JSON.stringify({ change: c })}\n\n`; for (const res of clients) res.write(msg); }
    const now = watched();
    if (last) {
      const changed = [];
      for (const [f, t] of now) if (last.get(f) !== t) changed.push(f);
      for (const f of last.keys()) if (!now.has(f)) changed.push(f);
      if (changed.length) { tellFiles(changed); showFiles(changed); byHand(changed); }
    }
    last = now;
    const { a, key } = agentNow();
    if (key !== agentKey) { agentKey = key; const msg = `data: ${JSON.stringify({ agent: a })}\n\n`; for (const res of clients) res.write(msg); }
  };
  const stream = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': morshed live updates\n\n');
    res.write(`data: ${JSON.stringify({ hello: BOOT })}\n\n`); // which run of the studio's server this is
    res.write(`data: ${JSON.stringify({ agent: agentNow().a })}\n\n`);
    clients.add(res);
    // Back on screen: the last place edited while it wasn't listening.
    const away = +new URL(req.url, 'http://x').searchParams.get('since') || 0;
    if (away) { const c = PLACE.last(agentRoot, away); if (c) res.write(`data: ${JSON.stringify({ change: c })}\n\n`); }
    if (!timer) { last = last || watched(); logAt = A.end(agentRoot); timer = setInterval(tick, 1000); }
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clients.delete(res); clearInterval(ping); if (!clients.size) { clearInterval(timer); timer = null; } });
  };
  stream.tell = (m) => { for (const res of clients) res.write(`data: ${JSON.stringify(m)}\n\n`); };
  return stream;
}

// Who a save by the studio's server is by: a page's own, or an agent's that it only took in.
const wroteBy = (root) => { try { const l = require('../agentlive').status(root).last; return Date.now() - PAGE.wrote > 5000 && l && Date.now() - l.at < 10000 ? 'agent' : 'studio'; } catch (e) { return 'studio'; } };

module.exports = { liveEvents, wroteBy };
