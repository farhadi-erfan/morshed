// The studio's requests (/studio/...): each answered here or in one of the studio-*.js files.
'use strict';
const PL = require('../plain');
const fs = require('fs');
const path = require('path');
const OPS = require('../ops');
const {
  statusRoute, coordinateRoute, editCommandRoute, runRoute, charactersRoute, relinkRoute, rekeyRoute,
  labelsRoute, historyRoute, versionsRoute, projectRoute, aiRoute, behaviorRoute,
} = require('./studio-project');
const {
  shareRoute, behaviorFileRoute, limbsFileRoute, animationsFileRoute, motionUploadRoute,
  mocapListRoute, mocapSearchRoute, previewsRoute, moodboardRoute, assetsRoute, pictureRoute, assetPictureRoute,
} = require('./studio-files');
const { JOBS, PASS } = require('./common');
const { scenarioRoutes } = require('./studio-scenarios');
const { libraryMotionRoute, applyAnimationRoute, variantRoute, shapeKeyRoute, partSetRoute, partsAssistRoute } = require('./studio-character');

async function studio(req, res, p, configFile, root) {
  const { load, readRig, setupFor } = require('../config');
  const E = require('../edits');
  const rive = require('../rive');
  const svg = require('../svg');
  const { resolve, partsOf } = require('../states');
  const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(PL.deep(o))); };
  if (!configFile || !fs.existsSync(configFile)) throw new Error('no morshed.config.js in this folder: the Rig joints and Animate tabs need one (morshed init makes it)');
  const cfg = load(configFile);
  const rel = (f) => path.relative(root, f).split(path.sep).join('/');
  if (p === '/studio/status') return statusRoute({ cfg, json, rel });
  if (p === '/studio/rive-status') return json(rive.status());
  if (p === '/studio/export' || p === '/studio/import' || p === '/studio/chats') return shareRoute({ configFile, json, p, req, res });
  // Motion files for Import motion: kept in the temp folder, named by a token.
  const motionDir = path.join(require('os').tmpdir(), 'morshed-motion');
  if (p === '/studio/coordinate' || p === '/studio/new-character') return coordinateRoute({ cfg, configFile, json, motionDir, p, req });
  let jm = p.match(/^\/studio\/job\/(\d+)$/);
  if (jm) {
    const j = JOBS.get(+jm[1]);
    if (!j) throw new Error('no such job');
    return json({ label: j.label, done: j.done, code: j.code, log: j.log.join('') });
  }
  if (p === '/studio/behavior-file') return behaviorFileRoute({ cfg, configFile, json, req, res });
  if (p === '/studio/limbs-file') return limbsFileRoute({ cfg, configFile, req, res });
  if (p === '/studio/animations-file') return animationsFileRoute({ cfg, configFile, req, res });
  if (p === '/studio/motion-upload') return motionUploadRoute({ json, motionDir, req });
  if (p === '/studio/mocap-list') return mocapListRoute({ json });
  if (p === '/studio/mocap-search') return mocapSearchRoute({ configFile, json, req });
  if (p === '/studio/edit-cmd') return editCommandRoute({ cfg, configFile, json, motionDir, req });
  if (p.startsWith('/studio/scenario')) { const r = await scenarioRoutes({ cfg, configFile, json, p, rel, req, res }); if (r !== PASS) return r; }
  if (p === '/studio/run') return runRoute({ cfg, configFile, json, req });
  if (p.startsWith('/studio/previews/')) return previewsRoute({ cfg, json, p, rel });
  if (p === '/studio/moodboard') return moodboardRoute({ cfg, configFile, json, req, root: path.dirname(configFile) });
  if (p === '/studio/assets') return assetsRoute({ cfg, configFile, json, rel, req });
  if (p === '/studio/picture') return pictureRoute({ configFile, json, req });
  if (p === '/studio/asset-picture') return assetPictureRoute({ cfg, req, res });
  if (p === '/studio/characters') return charactersRoute({ cfg, configFile, json, rel });
  const readBody = () => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); });
  if (p === '/studio/relink') return relinkRoute({ cfg, configFile, json, readBody, req });
  if (p === '/studio/rekey') return rekeyRoute({ cfg, configFile, json, readBody, req });
  if (p === '/studio/labels') return labelsRoute({ cfg, configFile, json, readBody, req });
  if (p === '/studio/history') return historyRoute({ configFile, json, readBody, req });
  if (p === '/studio/versions') return versionsRoute({ configFile, json, readBody, req });
  if (p === '/studio/project' || p === '/studio/project/remove' || p === '/studio/project/start' || p === '/studio/rules' || p === '/studio/unplanned' || p === '/studio/keys') return projectRoute({ configFile, json, load, p, readBody, req });
  if (p === '/studio/ai') return aiRoute({ cfg, configFile, json, rel, root });
  if (p === '/studio/behavior' || p === '/studio/behavior/save' || p === '/studio/behavior/assist') return behaviorRoute({ cfg, json, p, readBody, rel, req });
  const m = p.match(/^\/studio\/([\w-]+)(?:\/(edits\/(?:pivots|poses|inputs|labels|paint)|assist|preview|parts-assist|parts-draft|partset|apply-anim|variant|shapekey|ours))?$/);
  const ch = m && cfg.characters.find((c) => c.name === m[1]);
  if (!ch) throw new Error('no such character');
  if (m[2] && m[2].startsWith('edits/')) {
    if (req.method !== 'POST') throw new Error('POST the edits');
    const f = E.write(ch, m[2].slice(6), JSON.parse((await readBody()) || '{}'));
    return json({ saved: f ? rel(f) : null });
  }
  if (!fs.existsSync(ch.rig)) throw new Error(`${rel(ch.rig)} doesn't exist yet: run the character's draw.py`);
  if (m[2] === 'ours') return libraryMotionRoute({ ch, json, readRig, req });
  if (m[2] === 'apply-anim') return applyAnimationRoute({ ch, configFile, json, readBody, req });
  if (m[2] === 'variant') return variantRoute({ cfg, ch, json, readBody, req });
  if (m[2] === 'shapekey') return shapeKeyRoute({ cfg, ch, json, readBody, readRig, req });
  // ---- Parts: the assistant, and the whole parts-edit set (apply / undo) ----
  const PA = require('../partassist');
  const charDir = path.dirname(ch.rig);
  if (m[2] === 'partset') return partSetRoute({ PA, charDir, json, readBody, req });
  if (m[2] === 'parts-draft') return json(OPS.draftOf(path.dirname(configFile), cfg, ch, String(new URL(req.url, 'http://x').searchParams.get('task') || '')));
  if (m[2] === 'parts-assist') return partsAssistRoute({ cfg, ch, json, readBody, req });
  // A proposal (poses / inputs edits on top of the saved ones), unsaved: the
  // preview and the assistant's view of the character.
  let proposal = null;
  let ask = null;
  if (m[2] === 'preview' || m[2] === 'assist') {
    if (req.method !== 'POST') throw new Error('POST it');
    const a = JSON.parse((await readBody()) || '{}');
    if (m[2] === 'preview') proposal = a.proposal ? OPS.mergeAnim({ poses: E.read(ch, 'poses'), inputs: E.read(ch, 'inputs') }, a.proposal) : { poses: a.poses || {}, inputs: a.inputs || {} };
    else ask = a;
  }
  const rig = readRig(ch);
  let setup = setupFor(cfg, ch);
  if (proposal) {
    E.validate('poses', proposal.poses);
    E.validate('inputs', proposal.inputs);
    setup = E.applyInputs(E.applyPoses(setup, proposal.poses), proposal.inputs);
  }
  const { rml, frame } = rive.scene(rig, setup, ch);
  setup = { ...setup, everyView: true };
  const art = svg.build(rig, setup, ch, frame, null);
  const R = resolve(rig, setup, ch.options);
  const raw = readRig(ch, { edits: false });
  const pivotsOf = (r) => Object.fromEntries(Object.entries(partsOf(r)).map(([k, v]) => [k, v.pivot]));
  // Which view each part is in, and the parts tree (for the joints list).
  const viewOf = {};
  const tree = {};
  const pv = pivotsOf(rig);
  for (const [v, rootNode] of Object.entries(rig.views)) {
    const walk = (n, depth) => {
      if (n.kind !== 'part') return;
      viewOf[n.name] = v;
      (tree[v] = tree[v] || []).push({ name: n.name, depth, art: n.children.some((c) => c.kind !== 'part' && !c.maskName) });
      n.children.forEach((c) => walk(c, depth + 1));
    };
    walk(rootNode, 0);
  }
  // view: the view a state plays on (a stand-in when the one it asks for isn't drawn);
  // asked: the one it asks for; alias: a played part -> the part whose keys it plays.
  // moves: the views it has movement in.
  const { movesIn } = require('../cli/anim-views');
  const states = R.states.map((s) => ({ name: s.name, frames: s.entry.frames, loop: s.entry.loop, view: s.view, asked: s.asked, moves: movesIn(viewOf, s), alias: s.alias, parts: s.entry.parts }));
  const VK = require('../viewkinds');
  if (ask) return json(await OPS.askAnim(cfg, ch, ask.message, { history: ask.history || [], state: ask.state, expect: ask.expect })); // one paid call (ops.js)
  const riv = path.join(cfg.out, `${ch.name}.riv`);
  const riveUrl = fs.existsSync(riv) && riv.startsWith(root + path.sep) ? '/' + rel(riv) : null;
  return json({
    name: ch.name,
    art,
    pivots: pv,
    drawnPivots: pivotsOf(raw),
    views: Object.keys(rig.views),
    // What each view shows (front, quarter, side, back, down, up, downQuarter, upQuarter).
    viewKinds: Object.fromEntries(Object.keys(rig.views).map((v) => [v, VK.kindOf(v, setup.viewKinds || {})])),
    viewOf,
    tree,
    labels: require('../labels').all(rig, E.read(ch, 'labels')),
    // The labels of its animations and expressions (naming.js): what the studio shows; keys stay in files.
    names: (() => { try { const N = require('../naming'), all = N.all({ cfg, cfgFile: configFile }, ch.name); return { states: Object.fromEntries(all.state.map((x) => [x.key, x.label])), expressions: Object.fromEntries(all.expression.map((x) => [x.key, x.label])), options: all.option.reduce((o, x) => ((o[x.expression] = o[x.expression] || {})[x.key] = x.label, o), {}) }; } catch (e) { return { states: {}, expressions: {}, options: {} }; } })(),
    variants: OPS.variantList(cfg, ch),
    // Each part run's paths as drawn (before edits/paint.json), for Appearance.
    paths: require('../paint').list(readRig(ch, { paint: false })),
    states,
    // Which parts each input moves (the Animate pane shows an input only on the views it moves).
    inputParts: Object.fromEntries(Object.entries(R.inputs || {}).map(([n, d]) => [n, [...new Set([...(d.toggle ? [...Object.keys(d.toggle.on || {}), ...Object.keys(d.toggle.off || {})] : []), ...(d.blend ? (d.blend.poses || []).flatMap((x) => Object.keys(x || {})) : [])])]])),
    switches: Object.entries(setup.switches || {}).map(([name, d]) => ({ name, options: Object.keys(d.options), parts: d.options, ...(d.turn ? { turns: true } : {}), ...(d.sides ? { sides: Object.keys(d.sides) } : {}), ...(d.turn ? { made: require('../hands').madeOf(ch) } : {}), variant: OPS.variantList(cfg, ch).some((v) => v.group === name), byState: Object.fromEntries(R.names.map((n) => { const s = R.states.find((x) => x.name === n); return [n, (!d.sides && s && s.looks && s.looks[name]) || (setup.states[n] || {})[name] || d.default]; })) })),
    // Views copied from a drawn one (Rig adds and removes them).
    copies: Object.fromEntries(Object.entries(require('../views').read(E, ch)).map(([n, e]) => [n, { from: e.from }])),
    edits: { pivots: E.read(ch, 'pivots'), poses: E.read(ch, 'poses'), inputs: E.read(ch, 'inputs'), labels: E.read(ch, 'labels'), paint: E.read(ch, 'paint'), dir: rel(E.dirOf(ch)) },
    newStates: Object.keys(setup.states).filter((s) => !(s in setupFor(cfg, ch, { edits: false }).states)),
    riv: riveUrl,
    preview: !!proposal,
    scene: 'sha256:' + require('crypto').createHash('sha256').update(rml).digest('hex'),
  });
}

module.exports = { studio };
