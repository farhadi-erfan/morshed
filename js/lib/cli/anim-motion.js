// morshed anim: motion from a clip or a capture, and which limb moves each part.
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('../edits');
const { load, readRig, setupFor } = require('../config');
const { CH } = require('./anim-table');
const { num, out, rel } = require('./common');

// The shared limb mapping's format (.ayish).
const AYISH_FORMAT = 1;

// Timing from a reference clip: track a point, split its motion into moves, fit easings.
function fromClip({ ch, edits, opt, parts, pos, table }) {
  const C = require('../clip');
  const file = pos[2];
  if (!file || file === true || !fs.existsSync(file)) throw new Error('from-clip <video> --point x,y [--pivot x,y] (the video file to read)');
  if (!opt.point || opt.point === true) throw new Error('--point x,y: the spot to follow, in the video\'s pixels (or fractions: 0.5,0.4)');
  const want = opt.channel && opt.channel !== true ? CH[opt.channel] || opt.channel : 'auto';
  if (!['auto', 'rot', 'x', 'y'].includes(want)) throw new Error('--channel rot, x or y');
  if (want === 'rot' && (!opt.pivot || opt.pivot === true)) throw new Error('--channel rot needs --pivot x,y (the joint the point turns about)');
  const fps = opt.fps !== undefined ? num(opt.fps, 'fps') : 30;
  const ex = C.extract(file, { fps, width: opt.width !== undefined ? num(opt.width, 'width') : 320, from: opt.from !== undefined ? num(opt.from, 'from') : undefined, to: opt.to !== undefined ? num(opt.to, 'to') : undefined });
  const pt = C.point(opt.point, ex.info.width, ex.info.height);
  const pivot = opt.pivot && opt.pivot !== true ? C.point(opt.pivot, ex.info.width, ex.info.height, 'pivot') : null;
  const a = C.analyse(ex, { point: pt, pivot, channel: want });
  const scale = opt.scale !== undefined ? num(opt.scale, 'scale') : 1;
  const part = opt.part && opt.part !== true ? opt.part : '';
  let base = opt.base !== undefined ? num(opt.base, 'base') : null;
  const res = { clip: { file: path.basename(file), fps, frames: ex.frames.length, seconds: +(ex.frames.length / fps).toFixed(2), width: ex.info.width, height: ex.info.height }, channel: a.channel, tracking: a.quality, moves: a.segs.length };
  const lost = a.quality.worstError > 25;
  if (opt.apply) {
    const st = opt.state;
    const e = table[st];
    if (!e) throw new Error(`--apply needs --state <state> (morshed anim ${ch.name} states)`);
    if (!parts.has(part)) throw new Error(`--apply needs --part <part> (${ch.name} has no part "${part}")`);
    if (lost && !opt.force) throw new Error(`the tracking looks lost (worst match error ${a.quality.worstError} at clip frame ${a.quality.worstFrame}): pick a sharper --point, or --force`);
    const cur = ((e.parts || {})[part] || {})[a.channel];
    if (base === null) base = typeof cur === 'number' ? cur : Array.isArray(cur) && cur.length ? cur[0].v : 0;
    const keys = C.keysOf(a.segs, fps, a.values, e.frames, { scale, base });
    const poses = JSON.parse(JSON.stringify(edits));
    const pe = (poses[st] = poses[st] || {});
    pe.parts = pe.parts || {};
    (pe.parts[part] = pe.parts[part] || {})[a.channel] = keys;
    E.write(ch, 'poses', poses);
    res.applied = { state: st, part, channel: a.channel, keys };
    const clip60 = Math.round((ex.frames.length / fps) * 60);
    if (clip60 > e.frames) res.note = `the clip is ${clip60} frames at 60 fps and ${st} is ${e.frames}: the motion after frame ${e.frames} was cut (--from/--to pick a part of the clip)`;
  }
  res.rows = C.rows(a.segs, fps, a.values, { scale, base: base || 0, part, channel: a.channel });
  if (lost) res.warning = `the tracking may have lost the point around clip frame ${a.quality.worstFrame} (match error ${a.quality.worstError}): check with a sharper --point`;
  return out(res, opt.json, () => [
    `${res.clip.file}: ${res.clip.frames} frames at ${fps} fps (${res.clip.seconds}s), ${a.channel}${pivot ? ' about the pivot (degrees)' : scale !== 1 ? ` x${scale}` : ' (video pixels)'}; ${a.segs.length} move${a.segs.length === 1 ? '' : 's'}`,
    ...res.rows.map((r) => `  ${r.segment}. frames ${r.start}-${r.start + r.duration} (60 fps): ${r.from} -> ${r.to}, ${r.easing}${r.overshoot ? `, overshoots ${Math.round(r.overshoot * 100)}% at ${r.peak.frame}` : ''}${r.spring ? `, springs (${r.spring.oscillations} swings, damping ${r.spring.damping})` : ''}  [fit ${r.fitError}]`),
    ...(res.warning ? [`warning: ${res.warning}`] : []),
    ...(res.applied ? [`keyed ${part} ${a.channel} in ${res.applied.state} (${res.applied.keys.length} keys); saved to ${rel(path.join(E.dirOf(ch), 'poses.json'))}`] : ['(--apply --state S --part P writes these as keys)']),
    ...(res.note ? [`note: ${res.note}`] : []),
  ].join('\n'));
}

// Motion capture (BVH; FBX, glTF or DAE through the user's Blender) onto a side
// view, or a front view (--view front: sideways moves like a wave show).
// Which body part of a person (or a clip's skeleton) moves each part, per
// view: worked out from the parts' names, changed here, kept for every later
// capture and clip (edits/limbs.json).
function limbMap({ cfg, ch, opt, pos, say }) {
  const M = require('../mocap');
  const rig = readRig(ch);
  const vnames = Object.keys(rig.views);
  const view = opt.view && opt.view !== true ? opt.view : vnames.find((v) => /front/i.test(v)) || vnames[0];
  if (!rig.views[view]) throw new Error(`${ch.name} has no view "${view}" (${vnames.join(', ')})`);
  const file = path.join(path.dirname(ch.rig), 'edits', 'limbs.json');
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const list = [];
  const walk = (n, parent) => { if (n.kind === 'part') { list.push({ name: n.name, parent, pivot: n.pivot }); for (const c of n.children || []) walk(c, n.name); } };
  walk(rig.views[view], null);
  const name = (r) => (r ? `${r.role}${r.side ? ` ${r.side}` : ''}` : '');
  // A limb mapping as a shared file (.ayish): the choices made here, by view,
  // for a character built the same way (same part names, same kinds of view).
  const VKl = require('../viewkinds');
  const kindOfView = (c, v) => { try { return VKl.kindOf(v, setupFor(cfg, c).viewKinds || {}); } catch (e) { return v; } };
  if (pos[2] === 'export') {
    const views = opt.view && opt.view !== true ? [view] : Object.keys(saved).filter((v) => rig.views[v]);
    if (!views.length) throw new Error(`${ch.name} has no limb choices saved: the automatic mapping needs no file (set some with morshed anim ${ch.name} limbs <part> <limb>)`);
    const body = { ayish: AYISH_FORMAT, from: ch.name, views: {} };
    for (const v of views) {
      const l = []; const w = (n, parent) => { if (n.kind === 'part') { l.push({ name: n.name, parent, pivot: n.pivot }); for (const c of n.children || []) w(c, n.name); } }; w(rig.views[v], null);
      const eff = M.mapParts(l, { map: saved[v] || {} });
      body.views[v] = { kind: kindOfView(ch, v), saved: saved[v] || {}, follows: Object.fromEntries(l.map((p) => [p.name, name(eff[p.name])]).filter(([, r]) => r)) };
    }
    const outFile = path.resolve(String(opt.out || `${ch.name}-limbs.ayish`));
    fs.writeFileSync(outFile, require('../golzar').pack([{ name: 'ayish.json', data: JSON.stringify(body, null, 2) + '\n' }], { kind: 'ayish', name: `${ch.name} limbs` }));
    return say(`${ch.name}'s limb choices (${views.join(', ')}) saved to ${rel(outFile)}; morshed anim <character> limbs import ${path.basename(outFile)} uses them on another character`);
  }
  if (pos[2] === 'import') {
    const f = pos[3];
    if (!f || f === true || !fs.existsSync(f)) throw new Error('limbs import <file.ayish> [--replace]');
    const pk = require('../golzar').entries(fs.readFileSync(f));
    if (pk.kind !== 'ayish') throw new Error(`this is a ${pk.kind === 'project' ? 'whole project (.barare)' : `.${pk.kind}`} file, not a limb mapping (.ayish)`);
    const e0 = pk.files.find((x) => x.name === 'ayish.json'), body = e0 ? JSON.parse(e0.data.toString('utf8')) : {};
    if (!body.ayish || body.ayish > AYISH_FORMAT) throw new Error(`a limb mapping from a newer morshed (format ${body.ayish}): update morshed`);
    const res = [];
    for (const [v0, m] of Object.entries(body.views || {})) {
      // The same view by name, else one of the same kind (front, side…).
      const v = rig.views[v0] ? v0 : vnames.find((x) => kindOfView(ch, x) === m.kind);
      if (!v) { res.push({ from: v0, skipped: `${ch.name} has no ${m.kind || v0} view` }); continue; }
      const l = []; const w = (n, parent) => { if (n.kind === 'part') { l.push(n.name); for (const c of n.children || []) w(c, n.name); } }; w(rig.views[v], null);
      const have = new Set(l), set = {}, unknown = [];
      for (const [part, role] of Object.entries(m.saved || {})) (have.has(part) ? (set[part] = role) : unknown.push(part));
      saved[v] = { ...(opt.replace ? {} : saved[v] || {}), ...set };
      if (!Object.keys(saved[v]).length) delete saved[v];
      res.push({ from: v0, view: v, set: Object.keys(set), unknown });
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(saved, null, 2) + '\n');
    return out({ from: body.from, views: res }, opt.json, () => res.map((r) => (r.skipped ? `${r.from}: skipped, ${r.skipped}` : `${r.view}${r.view !== r.from ? ` (from ${r.from})` : ''}: ${r.set.length} part${r.set.length === 1 ? '' : 's'} set${r.unknown.length ? `; ${ch.name} has no ${r.unknown.join(', ')}` : ''}`)).join('\n'));
  }
  const keep = () => { if (saved[view] && !Object.keys(saved[view]).length) delete saved[view]; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved, null, 2) + '\n'); };
  if (pos[2] === 'setup') { // the whole view at once
    if (!pos[3] || pos[3] === true) throw new Error(`limbs setup <${M.SETUPS.join('|')}> [--view v]`);
    saved[view] = M.setupLimbs(list, String(pos[3]), saved[view] || {});
    keep();
  } else if (pos[2] && pos[2] !== true && /^whole /.test(String(pos[3] || ''))) { // a limb, from its top part down
    if (!list.some((p) => p.name === pos[2])) throw new Error(`${view} has no part "${pos[2]}" (morshed anim ${ch.name} limbs --view ${view} lists them)`);
    saved[view] = { ...(saved[view] || {}), ...M.wholeLimb(list, pos[2], String(pos[3])) };
    keep();
  } else if (pos[2] && pos[2] !== true) {
    const part = pos[2], to = pos[3] === undefined || pos[3] === true ? null : String(pos[3]);
    if (!list.some((p) => p.name === part)) throw new Error(`${view} has no part "${part}" (morshed anim ${ch.name} limbs --view ${view} lists them)`);
    if (to === null) throw new Error(`limbs ${part} <${M.LIMBS.concat(M.WHOLE).join('|')}|none|auto>`);
    const v = (saved[view] = saved[view] || {});
    if (to === 'auto') delete v[part];
    else if (to === 'none') v[part] = '';
    else if (M.roleOf(to)) v[part] = name(M.roleOf(to));
    else throw new Error(`"${to}": one of ${M.LIMBS.join(', ')}, none or auto`);
    keep();
  }
  const auto = M.mapParts(list, {});
  const mine = M.mapParts(list, { map: saved[view] || {} });
  const rows = list.map((p) => ({ part: p.name, auto: name(auto[p.name]), saved: (saved[view] || {})[p.name], follows: name(mine[p.name]), parent: p.parent, chain: M.chainOf(list, p.name) }));
  return out({ view, views: vnames, limbs: M.LIMBS, whole: M.WHOLE, setups: M.SETUPS, rows }, opt.json, () => `${ch.name} ${view}: which part of a person moves each part (captures and clips)\n` + rows.map((r) => `  ${r.part.padEnd(14)}${(r.follows || '- (keeps its own motion)').padEnd(26)}${r.saved !== undefined ? '(set; auto: ' + (r.auto || 'none') + ')' : ''}`).join('\n') + `\nchange: morshed anim ${ch.name} limbs <part> <${M.LIMBS.slice(0, 4).join('|')}|...|none|auto> --view ${view}`);
}

function fromMocap({ cfg, ch, edits, opt, pos, setup, table }) {
  const M = require('../mocap');
  if (!pos[2] || pos[2] === true) throw new Error('from-mocap <clip> [--state S] [--view side|front|auto] [--drawn side|front] [--from s --to s | --cycle] [--facing right|left] [--map \'{"part":"Joint"}\'] [--no-face] [--no-body] [--no-reach] [--apply]; clip: a .bvh/.fbx file, a video of a person (tracked first, as morshed capture: --crop x,y,w,h), a take captured in the studio or by morshed capture (.pose.json: body and face), a Stick Nodes .nodemc/.stknds/.nodes, a library clip (morshed mocap list) or a CMU id (morshed mocap search <words>)');
  const { file, clip: libClip } = require('../mocaplib').resolve(pos[2], cfg.root, { say: (m) => console.error(m) });
  const rig = readRig(ch);
  const st = opt.state && opt.state !== true ? opt.state : null;
  const e = st ? table[st] : null;
  if (st && !e) throw new Error(`no state "${st}" (morshed anim ${ch.name} states; new-state makes one)`);
  // Views by what they show: a clip goes on a profile (side kind) or a
  // face-on view (front, three-quarter, back); --view takes a view or a kind.
  const VK = require('../viewkinds');
  const vnames = Object.keys(rig.views);
  const kindOf = (v) => VK.kindOf(v, setup.viewKinds || {});
  const ofKind = (...ks) => { for (const k of ks) { const v = vnames.find((x) => kindOf(x) === k); if (v) return v; } return null; };
  const played = (() => { if (!st) return null; try { const s = require('../states').resolve(rig, setup, ch.options || {}).states.find((x) => x.name === st); return s && s.view; } catch (err) { return null; } })();
  let view = opt.view && opt.view !== true ? opt.view : played || (st && (setup.states[st] || {}).view) || ofKind('side', 'quarter', 'front') || vnames[0];
  const auto = view === 'auto';
  if (!auto && !rig.views[view] && VK.KINDS.includes(view)) view = ofKind(view) || view;
  if (!auto && !rig.views[view]) throw new Error(`${ch.name} has no view "${view}" (${vnames.join(', ')}, or auto)`);
  let map = {};
  if (opt.map && opt.map !== true) { const src = fs.existsSync(opt.map) ? fs.readFileSync(opt.map, 'utf8') : opt.map; try { map = JSON.parse(src); } catch (err) { throw new Error('--map: JSON like {"sLegN":"LeftUpLeg"} (or a file with it); "" leaves a part alone'); } }
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'morshed-mocap-'));
  let bvh;
  // Stick Nodes: --drawn front for a figure drawn face on (default side); --clip, --figure pick one.
  const stickOpts = { drawn: opt.drawn === 'front' ? 'front' : 'side', clip: opt.clip !== undefined && opt.clip !== true ? +opt.clip : null, figure: opt.figure !== undefined && opt.figure !== true ? +opt.figure : null };
  try {
    // A video: tracked first (morshed capture), the take then read like any clip.
    if (require('../videotrack').VIDEO.test(file)) {
      const takeFile = path.join(tmp, 'video.pose.json');
      const cap = ['capture', file, '--out', takeFile, ...(opt.crop && opt.crop !== true ? ['--crop', String(opt.crop)] : []), ...(opt['no-face'] ? ['--no-face'] : [])];
      const rc = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js'), ...cap], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
      if (rc.status !== 0) throw new Error((rc.stderr || '').trim().split('\n').pop().replace(/^morshed: /, '') || 'capture failed');
      bvh = M.load(takeFile, tmp, stickOpts);
    } else bvh = M.load(file, tmp, stickOpts);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  // --view auto: side for motion forward and back, front for motion sideways.
  let detected = null;
  // A take with no body in it (a face close up): only the face is keyed, on the view played.
  const faceOnly = bvh.take && !bvh.take.body;
  if (faceOnly && auto) view = played || (st && (setup.states[st] || {}).view) || ofKind('front', 'quarter', 'side') || vnames[0];
  if (auto && !faceOnly) {
    detected = M.detectView(bvh, { from: opt.from !== undefined ? num(opt.from, 'from') : null, to: opt.to !== undefined ? num(opt.to, 'to') : null });
    view = (detected.view === 'front' ? ofKind('front', 'quarter', 'back', 'side') : ofKind('side', 'quarter', 'front')) || vnames[0];
  }
  const list = [];
  const walk = (n, parent) => { if (n.kind === 'part') { list.push({ name: n.name, parent, pivot: n.pivot }); for (const c of n.children || []) walk(c, n.name); } };
  walk(rig.views[view], null);
  // The limbs set for this view (morshed anim <char> limbs) come under --map.
  { const lf = path.join(path.dirname(ch.rig), 'edits', 'limbs.json'); if (fs.existsSync(lf)) { const saved = (JSON.parse(fs.readFileSync(lf, 'utf8')) || {})[view] || {}; map = { ...saved, ...map }; } }
  // A looping Stick Nodes clip plays its last frame into its first: close the loop.
  // Loops: the state's setting, else the library clip's (a kick plays once), else yes.
  // A captured take is a performance, played once (forcing it to loop bends every frame toward its first); --loop makes it loop.
  const loops = opt['no-loop'] ? false : opt.loop ? true : bvh.take ? false : e ? !!e.loop : libClip && libClip.loop !== undefined ? !!libClip.loop : true;
  if (bvh.stick && loops && !opt.cycle && bvh.frames > 2) { bvh.positions.push(bvh.positions[0]); bvh.frames++; }
  const r = faceOnly ? (() => {
    const secs = bvh.take.seconds;
    const f0 = opt.from !== undefined ? Math.max(0, num(opt.from, 'from')) : 0, f1 = opt.to !== undefined ? Math.min(secs, num(opt.to, 'to')) : secs;
    if (f1 <= f0) throw new Error('--from/--to: an empty span');
    return { map: {}, keys: {}, frames: Math.max(2, Math.round((f1 - f0) * 60)), seconds: +(f1 - f0).toFixed(3), span: [f0, f1], travel: null, scale: null, notes: [] };
  })() : M.retarget(bvh, list, {
    facing: opt.facing === 'left' ? 'left' : 'right', map,
    from: opt.from !== undefined ? num(opt.from, 'from') : null, to: opt.to !== undefined ? num(opt.to, 'to') : null,
    cycle: !!opt.cycle, frames: opt.frames !== undefined ? Math.round(num(opt.frames, 'frames')) : null,
    loop: loops,
    front: kindOf(view) !== 'side', // face-on and three-quarter views take the front projection
  });
  const res = { clip: { file: libClip ? `${libClip.id} (${libClip.source})` : path.basename(file), joints: bvh.joints.filter((j) => !j.end).length, frames: bvh.frames, fps: Math.round(1 / bvh.frameTime), seconds: +(bvh.frames * bvh.frameTime).toFixed(2) }, view, span: r.span, frames: r.frames, map: r.map, travel: r.travel, scale: r.scale, notes: r.notes };
  if (detected) { res.detected = detected; r.notes.unshift(`the ${view} view, picked because ${detected.why}`); }
  res.loop = loops;
  const facing = opt.facing === 'left' ? 'left' : 'right', sideView = kindOf(view) === 'side';
  // A captured take: a foot the person stood on stays put.
  if (bvh.take && bvh.take.body && !faceOnly && !opt['no-plant']) {
    const jr = M.bvhRoles(bvh), legs = {};
    for (const s of ['L', 'R']) { const a = jr['shin' + s] === undefined ? null : M.tipOf(bvh, jr, jr['shin' + s], 'shin', s); if (jr['thigh' + s] !== undefined && a != null) legs[s] = [jr['thigh' + s], jr['shin' + s], a]; }
    const pr = require('../plant').plant(r.keys, { positions: bvh.positions, fps: bvh.take.fps, legs, span: r.span, frames: r.frames, roles: M.mapParts(list, { facing, map }), root: rig.views[view], loop: loops, travel: r.travel || 0, dir: facing === 'left' ? -1 : 1 });
    r.notes.push(...pr.notes);
    if (Object.keys(pr.planted).length) res.planted = pr.planted;
  }
  // Where the person touched their head or body or brought their hands
  // together, the character's hands go there too.
  if (bvh.take && bvh.take.body && !faceOnly && !opt['no-reach']) {
    const rr = require('../reach').reach(r.keys, { take: bvh.take, span: r.span, frames: r.frames, roles: M.mapParts(list, { facing, map }), root: rig.views[view], side: sideView, facing });
    r.notes.push(...rr.notes);
    if (Object.keys(rr.contacts).length) res.touches = rr.contacts;
  }
  // A captured take's face: the character's expressions over the same span.
  if (bvh.take && !opt['no-face']) {
    const fk = require('../posetake').faceKeys(bvh.take, setup.switches || {}, r.span);
    if (Object.keys(fk.keys).length) res.switches = fk.keys;
    res.face = fk.used;
    // Dynamic layers whose key shapes a face can show (open, smile...): smoothly.
    const sk = require('../posetake').shapeKeys(bvh.take, require('../ops').keyList(cfg, ch).filter((k) => k.works).map((k) => ({ part: k.part, key: k.key })), r.span);
    for (const [part, chans] of Object.entries(sk.keys)) r.keys[part] = { ...(r.keys[part] || {}), ...chans };
    if (Object.keys(sk.used).length) res.shapes = sk.used;
    // A dynamic layer that is one option of an expression group (a mouth that
    // lip syncs among other mouths): the group shows it throughout, as the
    // key shapes do the moving.
    for (const part of Object.keys(sk.used)) {
      for (const [group, g] of Object.entries(setup.switches || {})) {
        const opt = Object.entries((g && g.options) || {}).find(([, ps]) => ps.includes(part));
        if (!opt) continue;
        res.switches = { ...(res.switches || {}), [group]: [{ t: 0, v: opt[0] }] };
        res.face = { ...(res.face || {}), [group]: { [opt[0]]: 'held: its key shapes move' } };
      }
    }
    // --no-body (lip sync): only the face: key shapes and expressions.
    if (opt['no-body']) {
      for (const [part, chans] of Object.entries(r.keys)) { for (const c of Object.keys(chans)) if (!c.startsWith('k:')) delete chans[c]; if (!Object.keys(chans).length) delete r.keys[part]; }
      delete r.travel;
      for (let i = r.notes.length - 1; i >= 0; i--) if (!/face|expression|key shape/.test(r.notes[i])) r.notes.splice(i, 1);
      r.notes.push('only the face is used (--no-body): the body keeps its own motion');
    }
    // What the camera didn't see is said once (not as joints the rig lacks).
    if (bvh.take.missing && bvh.take.missing.length) for (let i = r.notes.length - 1; i >= 0; i--) if (/^no joint for|^no thigh with/.test(r.notes[i])) r.notes.splice(i, 1);
    r.notes.push(...bvh.take.notes, ...fk.notes);
  }
  if (opt.keys) res.keys = r.keys; // the keys themselves (the studio previews them before saving)
  if (bvh.stick) { res.stick = bvh.stick; r.notes.unshift(...bvh.stick.notes, `${bvh.stick.format || 'Stick Nodes'} ${bvh.stick.drawn}-drawn figure facing ${bvh.stick.facing}; body nodes: spine ${bvh.stick.body.spine.join(',')}, head ${bvh.stick.body.head.join(',') || '(none)'}, legs ${bvh.stick.body.legL.join(',')} / ${bvh.stick.body.legR.join(',')}, arms ${bvh.stick.body.armL.join(',')} / ${bvh.stick.body.armR.join(',')}`); }
  if (opt.apply) {
    if (!st) throw new Error('--apply needs --state <state>');
    const poses = JSON.parse(JSON.stringify(edits));
    const pe = (poses[st] = poses[st] || {});
    pe.frames = r.frames;
    pe.parts = pe.parts || {};
    for (const [part, chans] of Object.entries(r.keys)) pe.parts[part] = { ...(pe.parts[part] || {}), ...chans };
    if (r.travel != null) pe.ground = r.travel;
    if (res.switches) pe.switches = { ...(pe.switches || {}), ...res.switches };
    // The parts keyed belong to this view: a state without one plays in it.
    if (!pe.view && !(setup.states[st] || {}).view) pe.view = view;
    E.write(ch, 'poses', poses);
    res.applied = { state: st, parts: Object.keys(r.keys), expressions: Object.keys(res.switches || {}) };
  }
  return out(res, opt.json, () => [
    `${res.clip.file}: ${res.clip.joints} joints, ${res.clip.frames} frames at ${res.clip.fps} fps (${res.clip.seconds}s); using ${r.span[0]}s-${r.span[1]}s as ${r.frames} frames at 60 fps, seen from the ${view} view`,
    ...Object.entries(r.map).map(([p, j]) => `  ${p.padEnd(12)} <- ${j}`),
    ...(r.travel != null ? [`the actor travels ${r.travel} rig units over the span (in place here): move the character that far per loop so the feet don't skate${res.applied ? '; saved as the state\'s ground for morshed gait' : ''}`] : []),
    ...Object.entries(res.shapes || {}).flatMap(([p, ks]) => Object.entries(ks).map(([k, a]) => `  ${p}'s key shape ${k} <- ${a}, every frame`)),
    ...r.notes.map((n) => `note: ${n}`),
    res.applied ? `keyed ${res.applied.parts.length} parts in ${st}; saved to ${rel(path.join(E.dirOf(ch), 'poses.json'))} (morshed gait ${ch.name} checks the feet; undo with morshed anim ${ch.name} reset ${st} <part>)` : '(--apply --state S writes these as keys)',
  ].join('\n'));
}

module.exports = { fromClip, limbMap, fromMocap };
