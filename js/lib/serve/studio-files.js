// The studio's file requests: shared files in and out, motion, pictures and assets.
'use strict';
const path = require('path');
const fs = require('fs');
const OPS = require('../ops');
const { KIT } = require('./common');

// The coordinator (ops.js coordinate) and the characters it, or the user, makes.
// .golzar packages and the assistant chats.
async function shareRoute({ configFile, json, p, req, res }) {
  const ctx = { config: configFile, root: path.dirname(configFile), by: 'studio' }, url = new URL(req.url, 'http://x');
  const raw = () => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
  if (p === '/studio/export') {
    const e = require('../actions').exportChar(ctx, { character: url.searchParams.get('character'), history: url.searchParams.get('history') !== '0' });
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${e.file}"`, 'Cache-Control': 'no-store' });
    return res.end(e.data);
  }
  if (req.method !== 'POST' && p === '/studio/import') throw new Error('POST it');
  if (p === '/studio/import') return json(require('../actions').importChar(ctx, await raw(), { name: url.searchParams.get('name') || undefined }));
  const G = require('../golzar');
  const dirFor = (name) => { if (!name) return null; try { return require('../actions').charOf(ctx, name).dir; } catch (e) { return null; } };
  if (req.method === 'POST') {
    const a = JSON.parse((await raw()).toString('utf8') || '{}');
    if (a.act) { const r = G.moveChat(ctx.root, dirFor(a.character), a); require('../actions').record(ctx.root, { type: 'chat', by: 'studio' }); return json(r); }
    const said = () => JSON.stringify(G.conversation(ctx.root, 200).messages), was = a.coordinator ? said() : null;
    G.saveChats(ctx.root, dirFor(a.character), { areas: a.areas, coordinator: a.coordinator, chat: a.chat });
    if (was !== null && said() !== was) require('../actions').record(ctx.root, { type: 'chat', by: 'studio' }); // the other windows show it too
    return json({ ok: true });
  }
  const who = url.searchParams.get('character'), area = url.searchParams.get('area');
  // What was said in the tabs' own chats, before there was one conversation, is in the list too.
  if (area === 'any') try {
    const path = require('path'), cfg = require('../config').load(ctx.config);
    require('../chats').gather(ctx.root, cfg.characters.flatMap((c) => Object.entries(G.loadChats(ctx.root, path.dirname(c.rig)).areas).map(([k, messages]) => ({ character: c.name, area: k, messages }))));
  } catch (e) { /* the list as it is */ }
  return json({ ...G.loadChats(ctx.root, dirFor(who)), chat: require('../chats').currentId(ctx.root), ...(area ? require('../chats').list(ctx.root, { area, character: who }) : {}) });
}

// Copying a state to other characters, and colour slots: the CLI's own
// commands (morshed anim <c> copy, morshed parts <c> slot|slots), answered as JSON.
// A behavior as a shared file (.modiri): download one (GET), or bring one in (POST the file).
async function behaviorFileRoute({ cfg, configFile, json, req, res }) {
  const u = new URL(req.url, 'http://x'), target = String(u.searchParams.get('target') || '');
  if (!/^(project:)?[\w-]+$/.test(target)) throw new Error('a behavior in the project');
  const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-modiri-')), kit = path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js');
  const cli = (args) => { const r = require('child_process').spawnSync(process.execPath, [kit, 'behavior', target, ...args, '--config', configFile], { cwd: path.dirname(configFile), encoding: 'utf8' }); if (r.status !== 0) throw new Error(((r.stderr || r.stdout || '').trim().replace(/^morshed: /, '')) || 'failed'); return r.stdout; };
  try {
    if (req.method === 'POST') {
      const f = path.join(dir, 'in.modiri');
      fs.writeFileSync(f, await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); }));
      const r = JSON.parse(cli(['import', f, '--json', ...(u.searchParams.get('replace') ? ['--replace'] : [])]));
      const ch0 = cfg.characters.find((c) => c.name === target);
      if (ch0) require('../actions').record(path.dirname(configFile), { type: 'edited', character: target, tab: 'behavior', by: 'studio' });
      return json(r);
    }
    const out = path.join(dir, `${target.replace(/^project:/, '')}.modiri`);
    cli(['export', '--out', out]);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(out)}"`, 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(out));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// A character's limb choices as a shared file (.ayish), to download.
function limbsFileRoute({ cfg, configFile, req, res }) {
  const who = String(new URL(req.url, 'http://x').searchParams.get('character') || '');
  if (!cfg.characters.some((c) => c.name === who)) throw new Error('a character in the project');
  const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-ayish-')), out = path.join(dir, `${who}-limbs.ayish`);
  try {
    const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js'), 'anim', who, 'limbs', 'export', '--out', out, '--config', configFile], { cwd: path.dirname(configFile), encoding: 'utf8' });
    if (r.status !== 0) throw new Error(((r.stderr || r.stdout || '').trim().replace(/^morshed: /, '')) || 'failed');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(out)}"`, 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(out));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// A character's animations as a shared file (.ezati), to download.
function animationsFileRoute({ cfg, configFile, req, res }) {
  const u = new URL(req.url, 'http://x'), who = String(u.searchParams.get('character') || ''), states = String(u.searchParams.get('states') || '');
  if (!cfg.characters.some((c) => c.name === who) || !/^[\w,-]+$/.test(states)) throw new Error('a character in the project, and its states');
  if (u.searchParams.get('for') === 'bvh') { // one animation for 3D tools (bvhout.js)
    const r = require('../bvhout').exportBvh(require('../config').load(configFile), cfg.characters.find((c) => c.name === who), states);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${who}-${states}.bvh"`, 'Cache-Control': 'no-store' });
    return res.end(r.text);
  }
  const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-ezati-')), out = path.join(dir, `${who}-${states.includes(',') ? 'animations' : states}.ezati`);
  try {
    const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js'), 'anim', who, 'export', states, '--out', out, '--config', configFile], { cwd: path.dirname(configFile), encoding: 'utf8' });
    if (r.status !== 0) throw new Error(((r.stderr || r.stdout || '').trim().replace(/^morshed: /, '')) || 'failed');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(out)}"`, 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(out));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function motionUploadRoute({ json, motionDir, req }) {
  if (req.method !== 'POST') throw new Error('POST the file');
  const name = String(new URL(req.url, 'http://x').searchParams.get('name') || '');
  const ext = (name.match(/\.(bvh|fbx|glb|gltf|dae|nodemc|stknds|nodes|pose\.json|ezati|ayish)$/i) || [])[0];
  if (!ext) throw new Error('a .bvh, .fbx, .glb, .gltf, .dae, Stick Nodes .nodemc/.stknds/.nodes or a captured take');
  const buf = await new Promise((ok, no) => { const c = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 64 << 20) { no(new Error('over 64 MB')); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); });
  fs.mkdirSync(motionDir, { recursive: true });
  const token = `${Date.now().toString(36)}-${name.slice(0, -ext.length).replace(/[^\w-]+/g, '_').slice(0, 60)}${ext.toLowerCase()}`;
  fs.writeFileSync(path.join(motionDir, token), buf);
  return json({ token });
}

function mocapListRoute({ json }) {
  // Every clip in one list (shipped + CMU's catalog), with its category and view.
  const ML = require('../mocaplib');
  return json({ categories: ML.CATEGORY_NAMES, clips: ML.all() });
}

// CMU's catalogue (2,435 clips), searched by words; a clip downloads the first time it's used.
function mocapSearchRoute({ configFile, json, req }) {
  const q = String(new URL(req.url, 'http://x').searchParams.get('q') || '').slice(0, 80);
  if (!q.trim()) return json([]);
  const kit = path.join(__dirname, '..', '..', '..', 'bin', 'morshed.js');
  const r = require('child_process').spawnSync(process.execPath, [kit, 'mocap', 'search', ...q.split(/\s+/).filter(Boolean), '--json', '--limit', '80', '--config', configFile], { cwd: path.dirname(configFile), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error((r.stderr || '').trim() || 'mocap search failed');
  return json(JSON.parse(r.stdout).clips.map((c) => ({ id: c.id, title: c.title, loop: !!c.loop, seconds: c.seconds, tags: c.tags, source: c.source, where: c.where })));
}

function previewsRoute({ cfg, json, p, rel }) {
  const char = cfg.characters.find((c) => c.name === p.split('/').pop());
  if (!char) throw new Error('no such character');
  return json(OPS.previewsOf(char).map((x) => ({ name: x.name, url: '/' + rel(x.file), at: x.at })));
}

// The project's assets (assets.js): GET the list; POST {set, ...} {prop, name, from} {rm}, or raw bytes (?add=<file> | ?prop=<name>&file=).
// The moodboard (moodboard.js): the list, and each change, answered with the list after it.
async function moodboardRoute({ configFile, json, req, root }) {
  const M = require('../moodboard'), q = new URL(req.url, 'http://x').searchParams;
  const all = () => json({ items: M.list(configFile).map(({ abs, ...r }) => r) });
  if (req.method !== 'POST') return all();
  const raw = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
  const told = (act, ids, more) => { require('../actions').record(root, { type: 'moodboard', act, ids, ...more, by: 'studio' }); return all(); };
  if (q.get('add')) {
    const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'morshed-mood-')), f = path.join(d, 'picture');
    try { fs.writeFileSync(f, raw); return told('add', [(await M.add(configFile, f, { name: path.basename(q.get('add')) })).id]); } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
  const a = JSON.parse(raw.toString('utf8') || '{}');
  if (a.act === 'add') { if (!/^https?:/i.test(a.link || '')) throw new Error('that isn\'t a link to a picture'); return told('add', [(await M.add(configFile, a.link)).id]); }
  if (a.act === 'note') return told('note', [M.note(configFile, a.id, a.text).id]);
  if (a.act === 'remove') return told('remove', [M.remove(configFile, a.id).id]);
  if (a.act === 'order') { M.arrange(configFile, (a.ids || []).map(String), a.before || null); return told('order', a.ids); }
  if (a.act === 'use') { const u = M.use(configFile, a.id, a.character); require('../actions').record(root, { type: 'imported', character: u.character, dir: u.dir, by: 'studio' }); return all(); }
  throw new Error('act is add, note, order, use or remove');
}
async function assetsRoute({ cfg, configFile, json, rel, req }) {
  const A = require('../assets'), L = require('../medialib'), q = new URL(req.url, 'http://x').searchParams;
  if (req.method !== 'POST') {
    const items = A.list(configFile, cfg), at = '/' + rel(L.dirOf(configFile)) + '/';
    return json({ items: items.map((x) => ({ ...x, thumb: x.file ? (x.kind === 'sound' ? null : `${at}${encodeURIComponent(x.file)}?s=${x.size}`) : x.drawn ? `/studio/asset-picture?key=${encodeURIComponent(x.key)}&v=${Math.round(fs.statSync(cfg.characters.find((c) => c.name === x.key).rig).mtimeMs)}` : null, sound: x.kind === 'sound' ? at + encodeURIComponent(x.file) : null })), own: L.list(configFile).own, kinds: A.PLURAL, at: '/' + rel(path.dirname(L.dirOf(configFile))) + '/' });
  }
  const raw = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
  const made = (r) => { try { require('child_process').execFileSync(process.execPath, [path.join(KIT, 'bin', 'morshed.js'), 'build', '--only', r.name, '--config', configFile], { cwd: path.dirname(configFile), stdio: 'pipe' }); } catch (e) { r.notes = [...(r.notes || []), `It isn't built yet: ${String(e.stderr || e.message).slice(-300)}`]; } return json(r); };
  if (q.get('add')) return json(A.set(configFile, `file:${L.put(configFile, q.get('add'), raw)}`, { kind: q.get('kind') || undefined }));
  if (q.get('prop')) return made(A.makeProp(configFile, { name: q.get('prop'), file: q.get('file'), data: raw, as: q.get('as') || undefined, colors: q.get('colors') || undefined }));
  const a = JSON.parse(raw.toString('utf8') || '{}');
  if (a.set) return json(A.set(configFile, a.set, a));
  if (a.prop) return made(A.makeProp(configFile, { name: a.prop, from: a.from || null, as: a.as || undefined, colors: a.colors || undefined }));
  if (a.rm) { const x = A.find(configFile, a.rm); if (!x.file) throw new Error('take a character or a prop out in the Project tab'); return json({ removed: L.remove(configFile, x.file) }); }
  throw new Error('set, prop, add or rm');
}

// A part's drawing with a picture put in it, or one of its pictures as shapes (the shape editor; nothing is saved):
// POST {svg, data (base64), ext, as, colors} or {svg, path, colors} -> {svg, shapes, pictures, notes, paths}.
async function pictureRoute({ configFile, json, req }) {
  if (req.method !== 'POST') throw new Error('POST it');
  const raw = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
  const a = JSON.parse(raw.toString('utf8')), PX = require('../pictures'), o = { as: a.as || 'auto', colors: +a.colors || 8 };
  if (a.path != null) return json(PX.toShapes(PX.follow(a.svg), +a.path, o));
  const f = a.from ? PX.read(configFile, a.from) : { data: Buffer.from(String(a.data || ''), 'base64'), ext: String(a.ext || '').toLowerCase() };
  return json(PX.put(a.svg, f.data, f.ext, o));
}

// A character or prop standing still, as a picture for lists.
function assetPictureRoute({ cfg, req, res }) {
  const ch = cfg.characters.find((c) => c.name === new URL(req.url, 'http://x').searchParams.get('key'));
  if (!ch) throw new Error('no such character');
  res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' });
  return res.end(require('../assets').stillOf(cfg, ch));
}

module.exports = {
  shareRoute, behaviorFileRoute, limbsFileRoute, animationsFileRoute, motionUploadRoute,
  mocapListRoute, mocapSearchRoute, previewsRoute, moodboardRoute, assetsRoute, pictureRoute, assetPictureRoute,
};
