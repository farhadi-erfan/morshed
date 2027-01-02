// The project's settings, one versioned file beside morshed.config.js
// (morshed.project.json, or the file morshed.config.js names as `project`),
// shared by the studio, the CLI and MCP:
//
//   { "morshed-project": 1,
//     "name": "My game",
//     "perspective": "side" | "topdown" | "mixed",
//     "ai": { "mode": "harness" | "keys" | "none",       how the assistant is answered
//             "harness": "claude" | "codex" | "other" | null,
//             "images": "auto" | "harness" | "provider" | "none",
//             "provider": "openai" | "gemini" | null },
//     "views": { "required": ["down", "up", "right", "left"],   directions every character must have
//                "optional": ["downRight"],
//                "map": { "right": "side", "left": "side:mirror" },   direction -> authored view[:mirror]
//                "fallbacks": { "downRight": "down" } },             allowed stand-ins, reported as such
//     "characters": { "hen": { "views": {...the same, for this one},
//                              "eyes": [ { "views": ["downRight"], "near": "eyeN", "far": "eyeF",
//                                          "occluder": "beak", "expect": "partial" } ] } } }
//
// Everything is optional; a project without the file works as before (the
// studio asks once).
// The project's own copy of the settings lives beside morshed.config.js. check() reports which required directions each
// character lacks; eyes() renders the far eye with and without its occluder.
'use strict';
const fs = require('fs');
const path = require('path');

const VERSION = 1;
const PERSPECTIVES = ['side', 'topdown', 'mixed'];
const AI_MODES = ['harness', 'keys', 'none'];
const HARNESSES = ['claude', 'codex', 'other'];
const IMAGES = ['auto', 'harness', 'provider', 'none'];
// Names people use for camera-relative directions, and the view they usually mean.
const DEFAULT_MAP = { front: 'front', back: 'back', down: 'down', up: 'up', side: 'side', right: 'side', left: 'side:mirror' };

// The views every character of the project is drawn in: [{name, kind}]
// ("views.drawn"; else from the perspective: top-down or front and side).
const VK = require('./viewkinds');
function viewsOfSettings(p) {
  const d = p && p.views && p.views.drawn;
  if (Array.isArray(d) && d.length) return d.map((v) => ({ name: v.name, kind: v.kind || VK.kindOf(v.name) }));
  return VK.SETS[p && p.perspective === 'topdown' ? 'topdown' : 'front-side'].views.map((v) => ({ ...v }));
}
const viewsOf = (cfgFile) => viewsOfSettings(read(cfgFile) || {});
const viewsOfRoot = (root) => viewsOfSettings(readRoot(root) || {});
// Which view set a list is (its key in viewkinds SETS), or 'custom'.
const setOf = (list) => Object.keys(VK.SETS).find((k) => JSON.stringify(VK.SETS[k].views) === JSON.stringify(list.map((v) => ({ name: v.name, kind: v.kind })))) || 'custom';
const fileOf = (cfgFile) => require('./oldname').settings(path.dirname(cfgFile));
// The settings by project folder (the assistant and Generate know the root, not the config).
function readRoot(root) { try { return read(require('./oldname').config(root)); } catch (e) { return null; } }
const aiOf = (root) => ({ mode: null, harness: null, images: 'auto', provider: null, ...((root && (readRoot(root) || {}).ai) || {}) });
const exists = (cfgFile) => fs.existsSync(fileOf(cfgFile));
function read(cfgFile) {
  const f = fileOf(cfgFile);
  if (!fs.existsSync(f)) return null;
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  const at = require('./oldname').mark(p, 'project');
  if (at > VERSION) throw new Error(`${path.basename(f)} is version ${at}; this morshed reads up to ${VERSION}: update morshed`);
  return p;
}

const viewsSpec = (v, where) => {
  if (v == null) return;
  if (typeof v !== 'object') throw new Error(`${where}: an object`);
  for (const k of ['required', 'optional']) if (v[k] != null && !(Array.isArray(v[k]) && v[k].every((x) => /^[\w-]+$/.test(x)))) throw new Error(`${where}.${k}: a list of direction names`);
  if (v.drawn != null) {
    if (!Array.isArray(v.drawn) || !v.drawn.length) throw new Error(`${where}.drawn: a list of views, [{"name": "front", "kind": "front"}, ...]`);
    const seen = new Set();
    for (const [i, x] of v.drawn.entries()) {
      if (!x || !/^[A-Za-z][\w]*$/.test(x.name || '')) throw new Error(`${where}.drawn[${i}].name: a view name (letters, digits, _)`);
      if (x.kind != null && !VK.KINDS.includes(x.kind)) throw new Error(`${where}.drawn[${i}].kind: ${VK.KINDS.join(', ')}`);
      if (seen.has(x.name)) throw new Error(`${where}.drawn: "${x.name}" twice`);
      seen.add(x.name);
    }
    if (v.drawn.filter((x) => (x.kind || VK.kindOf(x.name)) === 'side').length > 1) throw new Error(`${where}.drawn: one side view (the other side is its mirror)`);
  }
  for (const k of ['map', 'fallbacks']) if (v[k] != null) {
    if (typeof v[k] !== 'object') throw new Error(`${where}.${k}: {direction: view}`);
    for (const [d, t] of Object.entries(v[k])) if (!/^[\w-]+$/.test(d) || !/^[\w-]+(:mirror)?$/.test(String(t))) throw new Error(`${where}.${k}.${d}: a view name, or "<view>:mirror"`);
  }
};
function validate(p) {
  if (!p || typeof p !== 'object') throw new Error('the project settings are an object');
  if (p.perspective != null && !PERSPECTIVES.includes(p.perspective)) throw new Error(`perspective is ${PERSPECTIVES.join(', ')}`);
  if (p.ai != null) {
    if (p.ai.mode != null && !AI_MODES.includes(p.ai.mode)) throw new Error(`ai.mode is ${AI_MODES.join(', ')}`);
    if (p.ai.harness != null && !HARNESSES.includes(p.ai.harness)) throw new Error(`ai.harness is ${HARNESSES.join(', ')}`);
    if (p.ai.images != null && !IMAGES.includes(p.ai.images)) throw new Error(`ai.images is ${IMAGES.join(', ')}`);
    if (p.ai.provider != null && !['openai', 'gemini'].includes(p.ai.provider)) throw new Error('ai.provider is openai or gemini');
  }
  if (p.make != null && !(typeof p.make === 'string' && p.make.length <= 500)) throw new Error('make: the command that makes the rigs from the drawings (at most 500 characters)');
  viewsSpec(p.views, 'views');
  require('./naming').validateLabels(p.labels);
  require('./rules').validate(p.rules, 'rules');
  if (p.inputs != null) {
    if (typeof p.inputs !== 'object' || Array.isArray(p.inputs)) throw new Error('inputs: {name: null} drops a variable the config defines');
    for (const [n, d] of Object.entries(p.inputs)) {
      if (!/^[A-Za-z_][\w]*$/.test(n)) throw new Error(`inputs: "${n}" isn't a variable name`);
      if (d !== null) throw new Error(`inputs.${n}: null (dropped); variables with motion are defined in morshed.config.js or a character's edits/inputs.json`);
    }
    for (const [n, d] of Object.entries(p.inputs)) if (d === undefined) delete p.inputs[n];
  }
  if (p.accepted != null) {
    if (!Array.isArray(p.accepted)) throw new Error('accepted: a list of findings marked as intended');
    for (const [i, x] of p.accepted.entries()) if (!x || typeof x.character !== 'string' || !['eyes', 'gait', 'views'].includes(x.check)) throw new Error(`accepted[${i}]: {check: eyes|gait|views, character, view?, kind?, note?}`);
  }
  for (const [name, c] of Object.entries(p.characters || {})) {
    viewsSpec(c.views, `characters.${name}.views`);
    require('./rules').validate(c.rules, `characters.${name}.rules`);
    if (c.scale != null && !(Number.isFinite(c.scale) && c.scale > 0)) throw new Error(`characters.${name}.scale: how big it is in the game, a number above 0 (1: as drawn)`);
    if (c.eyes != null) {
      if (!Array.isArray(c.eyes)) throw new Error(`characters.${name}.eyes: a list`);
      c.eyes.forEach((e, i) => {
        for (const k of ['near', 'far', 'occluder']) if (e[k] != null && !/^[\w-]+$/.test(e[k])) throw new Error(`characters.${name}.eyes[${i}].${k}: a part name`);
        if (!e.far) throw new Error(`characters.${name}.eyes[${i}]: name the far eye (far)`);
        if (e.expect != null && !['partial', 'visible', 'hidden'].includes(e.expect)) throw new Error(`characters.${name}.eyes[${i}].expect is partial, visible or hidden`);
        if (e.views != null && !(Array.isArray(e.views) && e.views.every((x) => /^[\w-]+$/.test(x)))) throw new Error(`characters.${name}.eyes[${i}].views: direction names`);
      });
    }
  }
  return p;
}

// What changing the settings would do, before it's done: a different
// perspective for a project with characters drawn for another one.
function warnings(cfgFile, next) {
  if (!exists(cfgFile)) return []; // the first setup changes nothing yet
  const was = read(cfgFile) || {}, out = [];
  if (next.perspective && was.perspective && next.perspective !== was.perspective) {
    const cfg = require('./config').load(cfgFile);
    const odd = cfg.characters.filter((c) => { const s = setupOf(c); return next.perspective !== 'mixed' && s !== next.perspective; }).map((c) => c.name);
    out.push(`The perspective changes from ${was.perspective} to ${next.perspective}.${odd.length ? ` These characters are drawn for another one: ${odd.join(', ')}. Their drawings stay as they are and can still be viewed; the views the new perspective needs show as missing here until they're drawn.` : ''} Required directions may need updating too.`);
  }
  const drawn = (p) => JSON.stringify(viewsOfSettings(p));
  if (next.views && next.views.drawn && drawn(next) !== drawn(was)) {
    const names = viewsOfSettings(next).map((v) => v.name);
    const cfg = require('./config').load(cfgFile);
    const A = require('./assets'), said = A.read(cfgFile);
    const lack = cfg.characters.filter((c) => fs.existsSync(c.rig) && A.kindOfChar(cfgFile, c, said) !== 'prop').map((c) => { const have = Object.keys(rigOf(c).views || {}); const miss = names.filter((n) => !have.includes(n)); return miss.length ? `${c.name} (no ${miss.join(', ')})` : null; }).filter(Boolean);
    out.push(`The project's views become ${names.join(', ')}. New characters are drawn in these.${lack.length ? ` Drawn already, without some of them: ${lack.join('; ')}. They get those too, each starting as a copy of the view nearest to it, to redraw in Parts. What they have drawn stays.` : ''}`);
  }
  const req = (p) => JSON.stringify(((p.views || {}).required) || []);
  if (next.views && req(next) !== req(was)) out.push('The required directions change: morshed project check reports which characters are missing them.');
  return out;
}

// The settings saved from the Project tab, a command or an agent: the characters get the project's views too.
// -> {settings, added}
function save(cfgFile, p, by) {
  const settings = write(cfgFile, p), added = p.views && p.views.drawn ? require('./newchar').addViews(cfgFile) : [], A = require('./actions'), root = path.dirname(cfgFile);
  A.record(root, { type: 'project', by });
  return { settings, added };
}
const addedWords = (added) => added.map((a) => a.failed ? `${a.character} couldn't get the ${a.view} view: its drawing didn't run (${a.failed})` : `${a.character} has a ${a.view} view now: still ${a.from ? `a copy of ${a.from}` : 'the starter figure'}, to redraw in Parts`);
function write(cfgFile, p) {
  validate(p);
  const f = fileOf(cfgFile);
  const out = { 'morshed-project': VERSION, ...p, 'morshed-project': VERSION };
  delete out['rigkit-project'];
  // The perspective follows the drawn views (older readers and the setup checks use it).
  if (p.views && Array.isArray(p.views.drawn) && p.views.drawn.length) out.perspective = viewsOfSettings(p).some((v) => require('./viewkinds').TOPDOWN.includes(v.kind)) ? 'topdown' : 'side';
  fs.writeFileSync(f, JSON.stringify(out, null, 2) + '\n');
  return out;
}

// A character's views as drawn, and the directions its inputs can show
// (a views input's choices: "side", "side:mirror").
function rigOf(ch) { return JSON.parse(fs.readFileSync(ch.rig, 'utf8')); }
// The project's setup: its settings' perspective, else what most characters are.
function setupOfProject(cfgFile) {
  const p = read(cfgFile) || {};
  if (p.perspective === 'side' || p.perspective === 'topdown') return p.perspective;
  if (p.perspective === 'mixed') return 'mixed';
  try {
    const s = require('./config').load(cfgFile).characters.filter((c) => fs.existsSync(c.rig)).map(setupOf);
    if (!s.length) return null;
    return s.filter((x) => x === 'topdown').length > s.length / 2 ? 'topdown' : 'side';
  } catch (e) { return null; }
}

// The project's own step that makes rigs from drawings (projects like that:
// the config's rig is made from <name>.rig.json by a script). Runs in the
// project folder with MORSHED_CHARACTER set. -> {ran, ok, log}
function runMake(cfgFile, name) {
  const cmd = (read(cfgFile) || {}).make;
  if (!cmd) return { ran: false, ok: true, log: '' };
  const r = require('child_process').spawnSync(cmd, { cwd: path.dirname(cfgFile), shell: true, encoding: 'utf8', env: require('./oldname').both({ ...process.env, MORSHED_CHARACTER: name || '' }), timeout: 180000 });
  return { ran: true, ok: r.status === 0, log: ((r.stdout || '') + (r.stderr || '')).trim() };
}

// Why a character's rig isn't there, in words. w: newchar.where().
function rigNote(cfgFile, w) {
  const root = path.dirname(cfgFile), r = (f) => path.relative(root, f).split(path.sep).join('/');
  if (!fs.existsSync(w.py)) return `${w.ch.name} isn't drawn for this project yet: start a drawing (the studio's Parts tab, or morshed project start ${w.ch.name}), or ask the assistant.`;
  if (path.resolve(w.rig) !== path.resolve(w.drawn)) return `This project uses ${r(w.rig)} for ${w.ch.name}, which its draw.py doesn't write (it writes ${r(w.drawn)}). ${(read(cfgFile) || {}).make ? "The project's build step didn't make it: add this character to it." : "Set the project's build step (ⓘ → Build step: the command that makes it), or make it yourself."}`;
  return `${r(w.rig)} isn't there: run ${w.ch.name}'s draw.py.`;
}

// top-down when a view is seen from above, by kind (whatever it's called).
function setupOf(ch, kinds = {}) { try { return Object.keys(rigOf(ch).views || {}).some((v) => VK.TOPDOWN.includes(VK.kindOf(v, kinds))) ? 'topdown' : 'side'; } catch (e) { return 'side'; } }
function shownOf(cfg, ch) {
  let rig; try { rig = require('./config').readRig(ch); } catch (e) { rig = rigOf(ch); } // with its cloned views
  const views = new Set(Object.keys(rig.views || {}));
  const shown = new Set(views);
  try {
    const setup = require('./config').setupFor(cfg, ch);
    const inputs = setup && setup.inputs ? (typeof setup.inputs === 'function' ? setup.inputs(ch.options || {}) : setup.inputs) : {};
    for (const d of Object.values(inputs || {})) for (const c of (d && d.views) || []) shown.add(c.mirror ? `${c.view}:mirror` : c.view);
  } catch (e) { /* views only */ }
  return { views, shown };
}
const merged = (a = {}, b = {}) => ({
  // With drawn views and no required list, every drawn view is required.
  required: b.required || a.required || (Array.isArray(a.drawn) && a.drawn.length ? a.drawn.map((v) => v.name) : []),
  optional: b.optional || a.optional || [],
  map: { ...(a.map || {}), ...(b.map || {}) },
  fallbacks: { ...(a.fallbacks || {}), ...(b.fallbacks || {}) },
});
// -> [{character, setup, directions: [{direction, need: 'required'|'optional', view, ok, fallback?}], missing, unverified}]
function check(cfgFile, p = read(cfgFile)) {
  const cfg = require('./config').load(cfgFile);
  p = p || {};
  const A = require('./assets'), said = A.read(cfgFile);
  return cfg.characters.map((ch) => {
    // A prop is seen one way: the project's views aren't asked of it.
    const prop = A.kindOfChar(cfgFile, ch, said) === 'prop';
    const wants = prop ? () => ({ required: [], optional: [], map: {}, fallbacks: {} }) : merged;
    if (!fs.existsSync(ch.rig)) {
      // Not drawn for this project yet, or made by the project's own step: a
      // state with a note, and every required direction missing.
      const w = { ch, dir: path.dirname(ch.rig), rig: ch.rig, drawn: path.join(path.dirname(ch.rig), `${ch.name}.rig.json`), py: path.join(path.dirname(ch.rig), 'draw.py') };
      const req = wants(p.views, ((p.characters || {})[ch.name] || {}).views).required;
      return { character: ch.name, setup: null, state: fs.existsSync(w.py) ? 'needs-rig' : 'not-drawn', note: rigNote(cfgFile, w), views: [], directions: req.map((d) => ({ direction: d, need: 'required', ok: false })), missing: req, unverified: [] };
    }
    try {
    const spec = wants(p.views, ((p.characters || {})[ch.name] || {}).views);
    const { views, shown } = shownOf(cfg, ch);
    // A direction's view by name, else the character's view of that kind (a
    // profile view called "walkSide" answers "right").
    const kinds = (require('./config').setupFor(cfg, ch).viewKinds) || {};
    const byKind = (v) => (views.has(v) ? v : [...views].find((x) => VK.kindOf(x, kinds) === v) || v);
    const has = (t) => { const [v0, m] = String(t).split(':'); const v = byKind(v0); return m ? shown.has(`${v}:mirror`) : views.has(v); };
    const dirs = [];
    for (const [need, list] of [['required', spec.required], ['optional', spec.optional]]) for (const d of list) {
      const view = spec.map[d] || DEFAULT_MAP[d] || d;
      if (has(view)) { dirs.push({ direction: d, need, view, ok: true }); continue; }
      const fb = spec.fallbacks[d];
      if (fb && has(fb)) dirs.push({ direction: d, need, view: fb, ok: true, fallback: true });
      else dirs.push({ direction: d, need, view, ok: false });
    }
    const eyes = ((p.characters || {})[ch.name] || {}).eyes || [];
    const quarter = [...views].filter((v) => ['quarter', 'downQuarter', 'upQuarter'].includes(VK.kindOf(v, kinds)));
    return {
      character: ch.name, setup: setupOf(ch, kinds), views: [...views], directions: dirs,
      missing: dirs.filter((x) => !x.ok && x.need === 'required').map((x) => x.direction),
      unverified: quarter.length && !eyes.length ? quarter : [],
    };
  } catch (e) {
    // One broken character doesn't hide the rest: report it.
    return { character: ch.name, setup: null, views: [], directions: [], missing: [], unverified: [], error: String(e.message || e).replace(path.dirname(cfgFile) + path.sep, '') };
  } });
}

// The far eye in each annotated view, rendered: its pixels with the occluder
// hidden (U) and as drawn (V). Missing: U = 0. Hidden: V = 0. Exposed: V = U.
// expect "partial" (the default when an occluder is named) needs 0 < V < U.
// samples: frames of each state to check. -> [{character, view, state, frame, far, occluder, visible, total, share, ok, problem}]
async function eyes(cfgFile, { characters = null, states = null, frames = [0, 15, 30], size = 320, open } = {}) {
  const cfg = require('./config').load(cfgFile);
  const p = read(cfgFile) || {};
  const R = require('./render');
  const page = open ? await open() : await R.open({ root: path.dirname(cfgFile), size });
  const out = [];
  try {
    for (const ch of cfg.characters) {
      if (characters && !characters.includes(ch.name)) continue;
      const list = ((p.characters || {})[ch.name] || {}).eyes || [];
      if (!list.length) continue;
      const art = require('./oldname').art(cfg, ch.name);
      if (!fs.existsSync(art)) throw new Error(`${ch.name} isn't built: morshed build ${ch.name}`);
      await page.load(ch.name, art);
      delete require.cache[path.resolve(art)];
      const meta = require(path.resolve(art)).meta || {};
      const spec = merged(p.views, ((p.characters || {})[ch.name] || {}).views);
      const inputFor = (dir) => {
        // A direction -> the views input value that shows it.
        const target = spec.map[dir] || DEFAULT_MAP[dir] || dir;
        for (const [name, d] of Object.entries(meta.inputs || {})) {
          if (!d.views) continue;
          const i = d.views.findIndex((c) => (c.mirror ? `${c.view}:mirror` : c.view) === target);
          if (i >= 0) return { [name]: i };
        }
        return {};
      };
      for (const e of list) {
        for (const dir of e.views && e.views.length ? e.views : [null]) {
          for (const state of states || [meta.states[0]]) {
            for (const f of frames) {
              const inputs = dir ? inputFor(dir) : {};
              // Only the far eye's own shapes: parts drawn inside it (pupils in an eye) aren't it.
              const own = (part) => `.p-${part} :is(path,circle,ellipse,rect,polygon,polyline,line,use):not(.p-${part} [class^="p-"] *)`;
              const tint = `${own(e.far)} { fill: #ff00ff !important; stroke: #ff00ff !important; }`;
              const hide = e.occluder ? `${own(e.occluder)} { visibility: hidden !important; }` : '';
              const shot = (css) => page.frame(ch.name, state, f, { inputs, css });
              const [a, b, c, d] = [await shot(''), await shot(tint), await shot(hide), await shot(hide + tint)];
              const visible = (await page.compare(a, b, { tolerance: 40 })).pixels;
              const total = (await page.compare(c, d, { tolerance: 40 })).pixels;
              // The near eye is clear of what covers the far one.
              let near = null;
              if (e.near && e.occluder) {
                const nt = `${own(e.near)} { fill: #ff00ff !important; stroke: #ff00ff !important; }`;
                const seen = (await page.compare(a, await shot(nt), { tolerance: 40 })).pixels, all = (await page.compare(c, await shot(hide + nt), { tolerance: 40 })).pixels;
                near = all ? +(seen / all).toFixed(2) : 0;
              }
              const expect = e.expect || (e.occluder ? 'partial' : 'visible');
              let problem = null;
              if (!total) problem = 'the far eye is missing';
              else if (expect === 'partial' && visible === 0) problem = `the far eye is fully hidden${e.occluder ? '' : ''}`;
              else if (expect === 'partial' && visible >= total * 0.98) problem = `the far eye is fully exposed: ${e.occluder || 'the occluder'} doesn't cover it`;
              else if (expect === 'visible' && visible < total * 0.5) problem = 'the far eye is mostly hidden';
              else if (expect === 'hidden' && visible > 0) problem = 'the far eye shows';
              if (!problem && near === 0) problem = 'the near eye is missing or fully hidden';
              else if (!problem && near != null && near < 0.95) problem = `the near eye is partly covered by ${e.occluder}`;
              const mark = problem && isAccepted(p, { check: 'eyes', character: ch.name, view: dir || '(as set)' });
              out.push({ character: ch.name, view: dir || '(as set)', state, frame: f, far: e.far, occluder: e.occluder || null, visible, total, share: total ? +(visible / total).toFixed(2) : 0, ok: !problem || !!mark, problem, ...(near != null ? { near: e.near, nearShare: near } : {}), ...(mark ? { asIntended: mark.note || true } : {}) });
            }
          }
        }
      }
    }
  } finally { if (!open && page.close) await page.close(); }
  return out;
}

// How big the characters are next to each other: each one's drawn bounds (its
// shadow left out) in rig units times its scale in the game
// (characters.<name>.scale, 1 by default), against a reference character, and
// a sheet of them all at one scale, `px` pixels tall for the reference.
// -> {reference, characters: [{character, view, scale, width, height, ratio}], sheet: PNG}
async function sizes(cfgFile, { characters = null, reference = null, view = null, state = null, frame = 0, px = 96, open } = {}) {
  const C = require('./config'), cfg = C.load(cfgFile), p = read(cfgFile) || {}, R = require('./render'), PNG = require('./png');
  const names = cfg.characters.map((c) => c.name);
  for (const n of [...(characters || []), ...(reference ? [reference] : [])]) if (!names.includes(n)) throw new Error(`no character "${n}" (${names.join(', ')})`);
  const list = cfg.characters.filter((c) => (!characters || characters.includes(c.name) || c.name === reference) && fs.existsSync(require('./oldname').art(cfg, c.name)));
  if (!list.length) throw new Error('nothing is built yet: morshed build');
  const page = open ? await open() : await R.open({ root: path.dirname(cfgFile), size: 480 });
  const none = '[class*="shadow" i] { visibility: hidden !important; }';
  const found = [];
  try {
    for (const ch of list) {
      const art = require('./oldname').art(cfg, ch.name);
      await page.load(ch.name, art);
      delete require.cache[art];
      const meta = require(art).meta || {}, box = C.readRig(ch).box;
      const inputs = {};
      let shown = null;
      if (view) for (const [n, d] of Object.entries(meta.inputs || {})) { const i = (d.views || []).findIndex((c) => (c.mirror ? `${c.view}:mirror` : c.view) === view); if (i >= 0) { inputs[n] = i; shown = view; break; } }
      const st = state && meta.states.includes(state) ? state : meta.states[0];
      const im = PNG.decode(await page.frame(ch.name, st, frame, { inputs, css: none }));
      let x0 = im.width, y0 = im.height, x1 = -1, y1 = -1;
      for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) { const i = (y * im.width + x) * 4; if (im.data[i + 3] > 20 && (im.data[i] < 245 || im.data[i + 1] < 245 || im.data[i + 2] < 245)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      const scale = ((p.characters || {})[ch.name] || {}).scale || 1, unit = (boxWidth(box) / im.width) * scale;
      found.push({ character: ch.name, view: shown, state: st, scale, width: x1 < 0 ? 0 : +((x1 - x0 + 1) * unit).toFixed(1), height: y1 < 0 ? 0 : +((y1 - y0 + 1) * unit).toFixed(1), art: boxWidth(box) * scale, inputs });
    }
    const ref = (reference && found.find((f) => f.character === reference)) || found.reduce((a, b) => (b.height > a.height ? b : a));
    const per = ref.height ? px / ref.height : 1, was = page.size, cells = [];
    for (const f of found) {
      page.size = Math.max(8, Math.round(f.art * per));
      cells.push({ label: `${f.character} ${ref.height ? Math.round((100 * f.height) / ref.height) : 0}%`, png: await page.frame(f.character, f.state, frame, { inputs: f.inputs }) });
    }
    page.size = was;
    const rows = []; for (let i = 0; i < cells.length; i += 8) rows.push({ label: '', cells: cells.slice(i, i + 8) });
    return { reference: ref.character, characters: found.map(({ art, inputs, ...f }) => ({ ...f, ratio: ref.height ? +(f.height / ref.height).toFixed(3) : 0 })), sheet: await page.sheet(`Next to ${ref.character}, ${px} px tall${view ? ` (${view})` : ''}`, rows, { floor: true }) };
  } finally { if (!open && page.close) await page.close(); }
}
const boxWidth = (b) => (Array.isArray(b) ? (b.length === 4 ? b[2] : b[0]) : b.w || b.width);

// Findings marked "as intended": later checks list them as such, and agents
// leave that art alone. A mark matches by check and character, and by view and
// kind when it names them.
const REPORT_ONLY = 'Report only: checks don\'t decide art. Before changing art that may be deliberate (or across many characters), ask the user and save a version (morshed versions <char> save). Mark a finding as intended: morshed project accept <char> --check <eyes|gait> [--view v] [--kind k].';
function isAccepted(p, { check, character, view, kind }) {
  return ((p && p.accepted) || []).find((x) => x.check === check && x.character === character && (!x.view || x.view === view || (view && String(view).includes(x.view))) && (!x.kind || x.kind === kind)) || null;
}
function accept(cfgFile, mark, { remove = false } = {}) {
  const p = read(cfgFile) || {};
  const same = (x) => x.check === mark.check && x.character === mark.character && (x.view || null) === (mark.view || null) && (x.kind || null) === (mark.kind || null);
  const list = (p.accepted || []).filter((x) => !same(x));
  if (!remove) list.push({ check: mark.check, character: mark.character, ...(mark.view ? { view: mark.view } : {}), ...(mark.kind ? { kind: mark.kind } : {}), ...(mark.note ? { note: String(mark.note).slice(0, 300) } : {}), at: new Date().toISOString() });
  write(cfgFile, validate({ ...p, accepted: list }));
  return list;
}

// A character out of the project: its folder to .morshed/trash (kept, to
// restore by hand), its line out of morshed.config.js. -> {moved, config}
// The config without one character's entry: its own object line
// ({ rig: '…' } on one line), or its name in a list of names that the config
// maps to entries (['a', 'b'].map(actor), as import and New character
// extend). null when neither is there exactly once.
function withoutEntry(src, name, rel) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const line = new RegExp(`^[ \\t]*\\{[^\\n]*rig:\\s*['"\`](?:\\./)?${esc(rel)}['"\`][^\\n]*\\},?[ \\t]*\\r?\\n`, 'gm');
  const lines = src.match(line) || [];
  if (lines.length === 1) return src.replace(line, '');
  // A list made only of quoted names, holding this one exactly once.
  const lists = [...src.matchAll(/\[(\s*(?:(['"])[\w-]+\2\s*,\s*)*(['"])[\w-]+\3\s*,?\s*)\]/g)]
    .filter((m) => [...m[1].matchAll(/(['"])([\w-]+)\1/g)].some((x) => x[2] === name));
  if (lists.length !== 1) return null;
  const m = lists[0], items = [...m[1].matchAll(/(['"])([\w-]+)\1/g)];
  const keep = items.filter((x) => x[2] !== name);
  if (keep.length !== items.length - 1) return null;
  // Keep the list's own layout: one line stays one line, one-per-line stays so.
  const body = m[1];
  const multi = /\n/.test(body);
  const indent = multi ? (body.match(/\n([ \t]*)['"]/) || [, ''])[1] : '';
  const closing = multi ? (body.match(/\n([ \t]*)$/) || [, ''])[1] : '';
  const trailing = /,\s*$/.test(body);
  const inner = multi
    ? '\n' + keep.map((x) => indent + x[0]).join(',\n') + (trailing ? ',' : '') + '\n' + closing
    : keep.map((x) => x[0]).join(', ');
  return src.slice(0, m.index) + '[' + inner + ']' + src.slice(m.index + m[0].length);
}

// The character names a config yields, read in a fresh process (no cache).
function namesIn(cfgFile) {
  const r = require('child_process').spawnSync(process.execPath, ['-e', `process.stdout.write(JSON.stringify(require(${JSON.stringify(path.join(__dirname, 'config'))}).load(${JSON.stringify(cfgFile)}).characters.map((c) => c.name)))`], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || 'the config did not load').trim().split('\n').pop());
  return JSON.parse(r.stdout);
}

// Take a character out of the project: its config entry, then (if no other
// character shares it) its folder to .morshed/trash, then its settings. The
// config is changed first and checked by loading it again: if that doesn't
// leave every other character in place, nothing is changed and nothing moves.
function removeCharacter(cfgFile, name) {
  const cfg = require('./config').load(cfgFile);
  const ch = cfg.characters.find((c) => c.name === name);
  if (!ch) throw new Error(`no character "${name}"`);
  const root = path.dirname(cfgFile);
  const dir = path.dirname(ch.rig);
  const rel = path.relative(root, ch.rig).split(path.sep).join('/');
  if (!path.resolve(dir).startsWith(path.resolve(root) + path.sep)) throw new Error(`${name}'s folder is outside the project; not moving it`);
  const src = fs.readFileSync(cfgFile, 'utf8');
  const next = withoutEntry(src, name, rel);
  if (next == null) throw new Error(`${path.basename(cfgFile)} doesn't list ${name} as a one-line { rig: '${rel}' } entry or as a name in a list of names, so morshed can't take it out safely (an entry built by other code, or over several lines). Nothing was changed: remove it there by hand.`);
  const before = cfg.characters.map((c) => c.name);
  fs.writeFileSync(cfgFile, next);
  let after;
  try { after = namesIn(cfgFile); } catch (e) { fs.writeFileSync(cfgFile, src); throw new Error(`taking ${name} out broke ${path.basename(cfgFile)} (${e.message}); nothing was changed`); }
  const want = before.filter((x) => x !== name);
  if (JSON.stringify(after) !== JSON.stringify(want)) {
    fs.writeFileSync(cfgFile, src);
    throw new Error(`taking ${name} out of ${path.basename(cfgFile)} would also change other characters (${after.join(', ')}); nothing was changed: remove it there by hand.`);
  }
  try { delete require.cache[require.resolve(cfgFile)]; } catch (e) { /* not loaded */ }
  const shared = cfg.characters.some((c) => c !== ch && path.dirname(c.rig) === dir);
  let moved = null;
  if (!shared && fs.existsSync(dir)) {
    const trash = path.join(require('./oldname').state(root), 'trash');
    fs.mkdirSync(trash, { recursive: true });
    moved = path.join(trash, `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    fs.renameSync(dir, moved);
  }
  require('./assets').moved(cfgFile, `char:${name}`, null);
  // Its project settings go too.
  const p = read(cfgFile);
  if (p && p.characters && p.characters[name]) { delete p.characters[name]; write(cfgFile, p); }
  return { moved: moved && path.relative(root, moved), config: path.basename(cfgFile), shared };
}

// The image and chat keys: which are set (never their values), and saving
// one the user pasted into the studio to the project's .env (kept out of git).
const KEY_NAMES = { openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY' };
const KEY_PAGES = { openai: 'https://platform.openai.com/api-keys', gemini: 'https://aistudio.google.com/apikey' };
const keys = () => Object.fromEntries(Object.entries(KEY_NAMES).map(([p, k]) => [p, { name: k, set: !!process.env[k], page: KEY_PAGES[p] }]));
function saveKey(root, provider, value) {
  const name = KEY_NAMES[provider];
  if (!name) throw new Error('a key for openai or gemini');
  const v = String(value || '').trim();
  if (!v || /[\s'"#]/.test(v) || v.length < 20 || v.length > 400) throw new Error("that doesn't look like an API key (one line, no spaces)");
  const env = path.join(root, '.env');
  const lines = fs.existsSync(env) ? fs.readFileSync(env, 'utf8').split(/\r?\n/) : [];
  const i = lines.findIndex((l) => new RegExp(`^\\s*(export\\s+)?${name}\\s*=`).test(l));
  if (i >= 0) lines[i] = `${name}=${v}`; else { if (lines.length && lines[lines.length - 1] === '') lines.pop(); lines.push(`${name}=${v}`, ''); }
  fs.writeFileSync(env, lines.join('\n'), { mode: 0o600 });
  try { fs.chmodSync(env, 0o600); } catch (e) { /* not on every system */ }
  // Kept out of git: .env joins .gitignore (made if the project is a git repo without one).
  let ignored = false;
  const gi = path.join(root, '.gitignore');
  if (fs.existsSync(gi) || fs.existsSync(path.join(root, '.git'))) {
    const was = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
    if (!/^\/?\.env\s*$/m.test(was)) fs.writeFileSync(gi, was + (was && !was.endsWith('\n') ? '\n' : '') + '.env\n');
    ignored = true;
  }
  process.env[name] = v; // works now, without a restart
  return { saved: name, file: '.env', gitignored: ignored };
}

// The harnesses on this computer and how to connect each to this project.
function harnesses(root) {
  const on = require('./tools').has;
  const AG = require('./agent');
  const live = AG.connected(root);
  const abs = root.replace(/"/g, '\\"');
  return {
    connected: live ? { client: live.client } : (AG.presence(root) ? { client: AG.presence(root).client, idle: true } : null),
    list: [
      { id: 'claude', label: 'Claude Code', installed: on('claude'), connect: `cd "${abs}" && claude mcp add morshed -- npx morshed mcp .`, images: false, note: 'Claude makes no images itself: Generate uses your image key.' },
      { id: 'codex', label: 'Codex', installed: on('codex'), connect: `codex mcp add morshed -- npx morshed mcp "${abs}"`, images: null, note: 'If your Codex can make images it does; otherwise Generate uses your image key.' },
      { id: 'other', label: 'Another MCP harness', installed: null, connect: `{ "mcpServers": { "morshed": { "command": "npx", "args": ["morshed", "mcp", "${abs}"] } } }`, images: null, note: "Add this to its MCP config. Once it's connected, ask it to watch morshed_agent_tasks." },
    ],
  };
}

module.exports = { save, addedWords, sizes, viewsOf, viewsOfRoot, viewsOfSettings, setOf, REPORT_ONLY, isAccepted, accept, setupOfProject, runMake, rigNote, KEY_NAMES, KEY_PAGES, keys, saveKey, harnesses, readRoot, aiOf, VERSION, PERSPECTIVES, AI_MODES, HARNESSES, IMAGES, fileOf, exists, read, write, validate, warnings, check, eyes, removeCharacter, setupOf };
