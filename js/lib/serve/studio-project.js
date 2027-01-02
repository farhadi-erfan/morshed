// The studio's project requests: status, builds, commands, characters, names, history, versions, settings, AI, behaviors.
'use strict';
const path = require('path');
const fs = require('fs');
const OPS = require('../ops');
const source = require('../source');
const { JOBS, ENV } = require('./common');

let JOB_ID = 0;
// ---- project steps, as buttons: an allow-list of morshed's own commands ----
function statusRoute({ cfg, json, rel }) {
  const stamp = require('../stamp');
  // Every output, per character and for the project (as morshed check sees them).
  const names = new Set(cfg.characters.map((c) => c.name));
  const rows = [...stamp.check(cfg), ...require('../checks').extraRows(cfg)];
  const per = {};
  const project = [];
  for (const r of rows) {
    const k = r.character || (names.has(r.name) ? r.name : null);
    const c = k && cfg.characters.find((x) => x.name === k);
    const what = !c ? r.name : r.behavior ? 'behavior' : /renames$/.test(r.name) ? 'renames' : /\.riv$/.test(r.riv) ? (r.riv === c.riv ? 'Rive (app)' : 'Rive export') : r.riv === c.art ? 'app copy' : r.riv === c.rig ? 'rig' : 'art';
    const row = { what, file: rel(r.riv), problem: r.problem || null, note: r.note || null };
    if (!k) { project.push(row); continue; }
    (per[k] = per[k] || { ok: true, problems: [], notes: [], rows: [] });
    per[k].rows.push(row);
    if (r.problem) { per[k].ok = false; per[k].problems.push(`${what}: ${r.problem}`); }
    if (r.note) per[k].notes.push(`${what}: ${r.note}`);
  }
  return json({ characters: per, project, projectOk: project.every((r) => !r.problem), running: [...JOBS.values()].filter((j) => !j.done).map((j) => j.label) });
}

async function coordinateRoute({ cfg, configFile, json, motionDir, p, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(JSON.parse(Buffer.concat(c).toString('utf8') || '{}'))); });
  if (p === '/studio/new-character') return json(require('../actions').newCharacter({ config: configFile, root: path.dirname(configFile), by: 'studio' }, { name: a.name, kind: a.kind, from: a.from || null }));
  // Motion to import: a library clip, or a file uploaded to motion-upload (its path, for the agent's tools).
  let motion = null;
  if (a.motion && typeof a.motion.id === 'string') {
    const id = a.motion.id;
    const file = id.startsWith('upload:') && /^[\w.-]+$/.test(id.slice(7)) && fs.existsSync(path.join(motionDir, id.slice(7))) ? path.join(motionDir, id.slice(7)) : /^[\w-]+$/.test(id) ? id : null;
    if (file) motion = { clip: file, label: String(a.motion.label || id).slice(0, 80), state: a.motion.state ? String(a.motion.state).slice(0, 60) : null };
  }
  return json(await OPS.coordinate(cfg, { message: a.message, character: a.character, tab: a.tab, state: a.state, history: Array.isArray(a.history) ? a.history : [], expect: a.expect, motion, pictures: (Array.isArray(a.pictures) ? a.pictures : []).slice(0, 12).map(String) }));
}

async function editCommandRoute({ cfg, configFile, json, motionDir, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); })) || '{}');
  const args = (a.args || []).map(String);
  // from-mocap: a library clip / CMU id, or a file uploaded to motion-upload (upload:<token>).
  // A shared limb mapping, uploaded: limbs import upload:<token>.
  if (a.tool === 'anim' && args[0] === 'limbs' && args[1] === 'import') {
    const t = String(args[2] || '').replace(/^upload:/, '');
    if (!/^[\w.-]+\.ayish$/.test(t) || !fs.existsSync(path.join(motionDir, t))) throw new Error('that upload has gone: choose the file again');
    args[2] = path.join(motionDir, t);
  }
  if (a.tool === 'anim' && (args[0] === 'from-mocap' || args[0] === 'import')) {
    const src = args[1] || '';
    if (src.startsWith('upload:')) { const t = src.slice(7); if (!/^[\w.-]+$/.test(t) || !fs.existsSync(path.join(motionDir, t))) throw new Error('that upload has gone: choose the file again'); args[1] = path.join(motionDir, t); }
    else if (args[0] === 'import' || !/^[\w-]+$/.test(src)) throw new Error(args[0] === 'import' ? 'an uploaded animation file' : 'a library clip, a CMU id or an uploaded file');
  }
  const ok = (a.tool === 'anim' && ['copy', 'from-mocap', 'new-state', 'limbs', 'import', 'view', 'start-view'].includes(args[0])) || (a.tool === 'parts' && (['slot', 'slots', 'far', 'colours', 'hands'].includes(args[0]) || (args[0] === 'expressions' && ['new', 'set-default', 'detach', 'link'].includes(args[1])))) || (a.tool === 'rig' && args[0] === 'view' && ['add', 'rm'].includes(args[1]));
  if (!ok || !cfg.characters.some((c) => c.name === a.character)) throw new Error('anim copy / from-mocap / new-state / view / start-view / limbs / import, parts slot / slots / far / colours / hands, or rig view add / rm, for a character in the project');
  if (a.tool === 'anim' && args[0] === 'from-mocap' && args.includes('--apply')) { try { require('../versions').save(path.dirname(configFile), cfg.characters.find((c) => c.name === a.character), { note: `before importing motion into ${args[args.indexOf('--state') + 1] || 'a state'}`, by: 'studio', auto: true }); } catch (e) { /* nothing to save yet */ } }
  if (a.tool === 'parts' && args[0] === 'hands') { try { require('../versions').save(path.dirname(configFile), cfg.characters.find((c) => c.name === a.character), { note: args[1] === 'remove' ? 'before taking the hands out' : 'before changing the hands', by: 'studio', auto: true }); } catch (e) { /* nothing to keep */ } }
  const kit = path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js');
  const r = require('child_process').spawnSync(process.execPath, [kit, a.tool, a.character, ...args, '--config', configFile, ...(a.json ? ['--json'] : [])], { cwd: path.dirname(configFile), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(((r.stderr || r.stdout || '').trim().replace(/^morshed: /, '')) || 'failed');
  const pr = path.dirname(configFile);
  const looked = a.tool === 'anim' && ((args[0] === 'from-mocap' && !args.includes('--apply')) || (args[0] === 'limbs' && !(args[1] && !String(args[1]).startsWith('--')))); // a preview or a look: nothing written
  if (a.tool === 'anim' && !looked) for (const n of (a.touched || [a.character])) require('../actions').record(pr, { type: 'edited', character: n, tab: 'animate', by: 'studio' });
  let out = r.stdout; try { out = JSON.parse(r.stdout); } catch (e) { /* text */ }
  return json({ out });
}

async function runRoute({ cfg, configFile, json, req }) {
  if (req.method !== 'POST') throw new Error('POST a step');
  const a = JSON.parse((await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); })) || '{}');
  const kit = path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js');
  const cfgDir = path.dirname(configFile);
  const char = a.character && cfg.characters.find((c) => c.name === a.character);
  if (a.character && !char) throw new Error('no such character');
  const drawPy = char && path.join(path.dirname(char.rig), 'draw.py');
  let cmd, args, label;
  if (a.step === 'build') { cmd = process.execPath; args = [kit, 'build', '--config', configFile, ...(char ? ['--only', char.name] : [])]; label = `Build ${char ? char.name : 'all'}`; }
  else if (a.step === 'rive') { cmd = process.execPath; args = [kit, 'build', '--rive', '--config', configFile, ...(char ? ['--only', char.name] : [])]; label = `Export Rive ${char ? char.name : 'all'}`; }
  else if (a.step === 'draw') {
    if (!char || !fs.existsSync(drawPy)) throw new Error('this character has no draw.py next to its rig.json');
    const flags = (a.flags || []).filter((f) => ['--parts', '--preview', '--turn'].includes(f));
    cmd = require('../tools').python(); args = [drawPy, ...flags]; label = flags.includes('--preview') || flags.includes('--turn') ? `Previews of ${char.name}` : flags.includes('--parts') ? `From drawing: ${char.name}` : `Draw ${char.name}`;
  } else if (a.step === 'init') {
    const name = String(a.name || '').toLowerCase();
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(name)) throw new Error('a name of lowercase letters, digits and -');
    if (fs.existsSync(path.join(cfgDir, 'characters', name))) throw new Error(`characters/${name} exists already`);
    cmd = process.execPath; args = [kit, 'init', name, ...(a.topdown ? ['--topdown'] : [])]; label = `New character ${name}`;
  } else if (a.step === 'scenario-video') {
    const SC = require('../scenario');
    SC.read(configFile, a.name);
    fs.mkdirSync(path.join(cfgDir, 'exports'), { recursive: true });
    cmd = process.execPath; args = [kit, 'scenario', 'export', a.name, '--mp4', path.join(cfgDir, 'exports', a.name + '.mp4'), '--config', configFile]; label = `Video of ${a.name}`;
  } else throw new Error('unknown step (build, rive, draw, init, scenario-video)');
  const id = ++JOB_ID;
  const shown = cmd === process.execPath ? ['morshed', ...args.slice(1)] : [path.basename(cmd), ...args];
  const job = { label, log: [`$ ${shown.map((x) => (x.includes(path.sep) ? path.relative(cfgDir, x) : x)).join(' ')}\n`], done: false, code: null };
  JOBS.set(id, job);
  const { spawn } = require('child_process');
  const child = spawn(cmd, args, { cwd: cfgDir, env: { ...process.env, FORCE_COLOR: '0' } });
  child.stdout.on('data', (d) => job.log.push(d.toString()));
  child.stderr.on('data', (d) => job.log.push(d.toString()));
  child.on('error', (e) => { job.log.push(`\n${e.message}\n`); job.done = true; job.code = -1; });
  child.on('close', (code) => {
    job.done = true; job.code = code;
    // A new character gets its first rig, so the studio can show it.
    if (a.step === 'init' && code === 0) {
      const py = path.join(cfgDir, 'characters', String(a.name).toLowerCase(), 'draw.py');
      const r = require('child_process').spawnSync(require('../tools').python(), [py, '--parts'], { cwd: cfgDir, encoding: 'utf8' });
      job.log.push(r.stdout || '', r.stderr || '');
    }
  });
  return json({ job: id, label });
}

function charactersRoute({ cfg, configFile, json, rel }) {
  const said = require('../assets').read(configFile);
  return json(cfg.characters.map((ch) => {
    const dir = path.dirname(ch.rig);
    // rive: the project opted in to the Rive export (a fallback; the SVG art is the output).
    let label = ch.name; try { label = require('../naming').list({ cfg, cfgFile: configFile }, 'character').find((x) => x.key === ch.name).label; } catch (e) { /* the key */ }
    return { name: ch.name, label, kind: require('../assets').kindOfChar(configFile, ch, said), dir: rel(dir), rig: rel(ch.rig), built: fs.existsSync(ch.rig), parts: fs.existsSync(path.join(dir, 'parts', 'layout.json')), draw: fs.existsSync(path.join(dir, 'draw.py')), rive: ch.rive != null ? !!ch.rive : !!cfg.rive };
  }));
}

// A part the drawing code renamed (redraw.js): POST {character, from, to} keeps its key.
async function relinkRoute({ cfg, configFile, json, readBody, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  const ch = cfg.characters.find((c) => c.name === a.character);
  if (!ch) throw new Error('no such character');
  const r = require('../redraw').relink(ch, String(a.from || ''), String(a.to || ''));
  require('../actions').record(path.dirname(configFile), { type: 'relinked', character: ch.name, by: 'studio' });
  return json(r);
}

// Changing a key on purpose (naming.js, charkey.js): POST {kind, key, to, character?, ...}.
async function rekeyRoute({ cfg, configFile, json, readBody, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  const r = require('../naming').rekey({ cfg, cfgFile: configFile }, a.kind, a.key, a.to, { character: a.character, expression: a.expression, scenario: a.scenario, behavior: a.behavior });
  require('../actions').record(path.dirname(configFile), { type: 'labels', character: a.kind === 'character' ? r.to : a.character || null, by: 'studio' });
  return json(r);
}

// Keys and labels (naming.js): GET every label (?character=), POST {kind, key, label, character?, ...} renames.
async function labelsRoute({ cfg, configFile, json, readBody, req }) {
  const N = require('../naming'), ctx = { cfg, cfgFile: configFile };
  if (req.method !== 'POST') return json(N.all(ctx, new URL(req.url, 'http://x').searchParams.get('character') || undefined));
  const a = JSON.parse((await readBody()) || '{}');
  const r = N.setLabel(ctx, a.kind, a.key, a.label == null ? '' : a.label, { character: a.character, expression: a.expression, scenario: a.scenario, behavior: a.behavior });
  require('../actions').record(path.dirname(configFile), { type: 'labels', character: a.character || null, by: 'studio' });
  return json(r);
}

// A project file's history (history.js): its edits; undo one, or go back to just after one.
async function historyRoute({ configFile, json, readBody, req }) {
  const HI = require('../history'), file = HI.fileFor(path.dirname(configFile));
  if (req.method !== 'POST') return json({ file: !!file, edits: file ? HI.run(file, ['list'], { limit: 60 }).data : [] });
  const a = JSON.parse((await readBody()) || '{}');
  const r = HI.run(file, a.undo != null ? ['undo', String(a.undo)] : ['back', String(a.back)], { by: 'studio' });
  return json({ text: r.text, data: r.data });
}

// Character versions: list, save, compare (two renders), restore.
async function versionsRoute({ configFile, json, readBody, req }) {
  const V = require('../versions'), pr = path.dirname(configFile);
  const a = req.method === 'POST' ? JSON.parse((await readBody()) || '{}') : { character: new URL(req.url, 'http://x').searchParams.get('character'), args: ['list'] };
  const r = await V.run(configFile, [String(a.character || ''), ...((a.args || ['list']).map(String))], { by: 'you', size: 360 });
  if ((a.args || [])[0] === 'restore') require('../actions').record(pr, { type: 'drawn', character: a.character, tab: 'parts', by: 'studio' });
  return json({ text: r.text, data: r.data, states: r.states, images: (r.images || []).map((b) => b.toString('base64')) });
}

// The project's settings (morshed.project.json): the studio's setup/info dialog.
async function projectRoute({ configFile, json, load, p, readBody, req }) {
  const P = require('../project'), pr = path.dirname(configFile);
  const ctx = { config: configFile, root: pr, by: 'studio' };
  // What the tools couldn't do (unplanned.js): the list, and what the person decided on one.
  if (p === '/studio/unplanned') {
    const U = require('../unplanned');
    if (req.method === 'POST') { const a = JSON.parse((await readBody()) || '{}'); U.settle(pr, String(a.id), String(a.state)); }
    return json({ list: U.list(pr, { every: true }).slice(0, 60).map((e) => ({ ...e, url: U.issueUrl(e) })) });
  }
  // The project's rules (rules.js): the list, and one turned on, off or taken away.
  if (p === '/studio/rules') {
    const R = require('../rules');
    if (req.method === 'POST') { const a = JSON.parse((await readBody()) || '{}'); R.change(load(configFile), configFile, a.id, { on: a.on, remove: a.remove }); require('../actions').record(pr, { type: 'project', by: 'studio' }); }
    return json({ rules: R.list(load(configFile), configFile) });
  }
  if (p === '/studio/project' && req.method !== 'POST') {
    // The variables the config (and its preset) define, for the Project tab: what each moves; settings.inputs says which are dropped.
    let variables = [];
    try {
      const c0 = load(configFile), base = typeof c0.inputs === 'function' ? c0.inputs({}) : c0.inputs || {};
      variables = Object.entries(base).map(([name, d]) => ({ name, kind: d.views ? 'view' : d.blend ? 'slider' : d.type === 'boolean' ? 'switch' : 'toggle', default: d.default,
        parts: [...new Set([...(d.toggle ? [...Object.keys(d.toggle.on || {}), ...Object.keys(d.toggle.off || {})] : []), ...(d.blend ? d.blend.poses.flatMap((x) => Object.keys(x)) : [])])] }));
    } catch (e) { /* no config yet */ }
    const pviews = P.viewsOf(configFile);
    return json({ views: pviews, viewSet: P.setOf(pviews), viewSets: require('../viewkinds').SETS, variables, exists: P.exists(configFile), settings: P.read(configFile) || {}, check: P.check(configFile), keys: P.keys(), harness: P.harnesses(pr), perspectives: P.PERSPECTIVES, file: path.basename(P.fileOf(configFile)), folder: (() => {
      // A project kept as one file is opened through its working copy (.morshed/work): show the file's name.
      if (path.basename(pr) === 'work' && require('../oldname').isState(path.dirname(pr))) { const d = path.dirname(path.dirname(pr)); const f = fs.readdirSync(d).find((x) => /\.barare$/i.test(x)); if (f) return f.replace(/\.barare$/i, ''); }
      return path.basename(pr);
    })() });
  }
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  if (p === '/studio/keys') return json(P.saveKey(pr, a.provider, a.value)); // the value is never sent back or logged
  if (p === '/studio/project/start') { const r = require('../newchar').start(configFile, String(a.character || '')); require('../actions').record(pr, { type: 'drawn', character: r.name, tab: 'parts', by: 'studio' }); return json(r); }
  if (p === '/studio/project/remove') { const r = P.removeCharacter(configFile, String(a.character || '')); require('../actions').record(pr, { type: 'removed', character: a.character, by: 'studio' }); return json(r); }
  const next = P.validate({ ...(P.read(configFile) || {}), ...(a.settings || {}) });
  const warn = P.warnings(configFile, next);
  if (warn.length && !a.confirm) return json({ warnings: warn, saved: false });
  const saved = P.write(configFile, next);
  require('../actions').record(pr, { type: 'project', by: 'studio' });
  return json({ saved: true, settings: saved, warnings: warn, check: P.check(configFile) });
}

// Which AI the studio uses (never the keys).
function aiRoute({ cfg, configFile, json, rel, root }) {
  const A = require('../assistant');
  const G = require('../generate');
  const conf = source.generator(path.dirname(configFile));
  const gp = conf.command && G.PROVIDERS[conf.command];
  return json({
    chat: A.settings(cfg.chat),
    // What a "send it to the keys instead" would use (only when a key is set).
    keys: (() => { const k = A.withUse('keys', () => A.settings(cfg.chat)); return k.kind === 'provider' && k.ready ? (k.provider === 'openai' ? 'OpenAI' : 'Gemini') : null; })(),
    generate: conf.command ? (gp ? { provider: conf.command, model: (G.available().find((x) => x.name === conf.command) || {}).model, ready: !gp.key || !!process.env[gp.key], needs: gp.key } : { command: true }) : null,
    env: (ENV.files || []).map((f) => (f.startsWith(root + path.sep) ? rel(f) : f.replace(require('os').homedir(), '~'))), // where the keys come from (file names only)
  });
}

// ---- Behavior: the project's behavior files (state machines), the tab's data ----
async function behaviorRoute({ cfg, json, p, readBody, rel, req }) {
  const BH = require('../behavior');
  const ctx = BH.context(cfg);
  const sp = BH.spec(cfg);
  const entries = BH.files(cfg);
  if (p === '/studio/behavior') {
    return json({
      files: entries.map((e) => {
        let doc = null, error = null;
        try { doc = e.exists ? BH.read(e) : BH.blank(e); } catch (err) { error = err.message; }
        return { id: e.id, name: e.name, project: e.project, exists: e.exists, file: rel(e.file), actors: e.actors, doc, error, problems: doc ? BH.validate(doc, ctx) : null };
      }),
      actions: sp.actions, events: sp.events, eventDocs: sp.eventDocs, vars: sp.vars, states: ctx.states,
      characters: cfg.characters.map((c) => c.name),
    });
  }
  if (req.method !== 'POST') throw new Error('POST it');
  const a = JSON.parse((await readBody()) || '{}');
  const e = entries.find((x) => x.id === a.id);
  if (!e) throw new Error('no such behavior file');
  if (p === '/studio/behavior/save') {
    OPS.saveBehavior(e, a.doc);
    return json({ saved: rel(e.file), problems: BH.validate(a.doc, ctx) });
  }
  return json(await OPS.askBehavior(cfg, e, a.doc, a.message, { history: a.history || [], expect: a.expect }));
}

module.exports = {
  statusRoute, coordinateRoute, editCommandRoute, runRoute, charactersRoute, relinkRoute, rekeyRoute,
  labelsRoute, historyRoute, versionsRoute, projectRoute, aiRoute, behaviorRoute,
};
