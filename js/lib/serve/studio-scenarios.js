// The studio's Scenarios requests.
'use strict';
const path = require('path');
const fs = require('fs');
const OPS = require('../ops');
const { KIT, PASS } = require('./common');

// Scenarios (scenario.js): the Scenarios tab reads, edits and exports them.
async function scenarioRoutes({ cfg, configFile, json, p, rel, req, res }) {
  const SC = require('../scenario');
  const q = new URL(req.url, 'http://x').searchParams;
  const body = async () => (req.method === 'POST' ? JSON.parse((await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); })) || '{}') : {});
  const out = path.join(path.dirname(configFile), 'exports');
  // The scenarios it places ride along, for the player (never saved: normalize drops them).
  const withNested = (x) => ({ ...x, nested: SC.nestedOf(configFile, x) });
  if (p === '/studio/scenarios') {
    // The scenarios, and what they can use: each character's animations and inputs, and its built art.
    const have = require('../assets').list(configFile, cfg);
    const chars = cfg.characters.map((ch) => {
      let states = [], inputs = {};
      try { const st = require('../config').setupFor(cfg, ch); states = Object.keys(st.states); const d = typeof st.inputs === 'function' ? st.inputs(ch.options || {}) : st.inputs || {}; inputs = Object.fromEntries(Object.entries(d).filter(([, x]) => x && !x.views).map(([k, x]) => [k, { type: x.type || (typeof x.default === 'boolean' ? 'boolean' : 'number'), default: x.default, min: x.min, max: x.max }])); } catch (e) { /* not drawn yet */ }
      const art = path.join(cfg.out, ch.name + '.rigkit.js');
      const it = have.find((x) => x.id === `char:${ch.name}`) || {};
      return { name: ch.name, label: it.label || ch.name, kind: it.kind || 'character', tags: it.tags || [], of: it.of || null, states, inputs, art: fs.existsSync(art) ? '/' + rel(art) + '?v=' + Math.round(fs.statSync(art).mtimeMs) : null };
    });
    return json({ scenarios: SC.list(configFile), characters: chars, eases: SC.EASES });
  }
  if (p === '/studio/scenario' && req.method === 'GET') {
    const s = SC.read(configFile, q.get('name'));
    const vid = path.join(out, s.name + '.mp4');
    return json({ scenario: withNested(s), warnings: SC.check(configFile, s), assets: '/' + rel(SC.assetsOf(configFile, s.name)) + '/', video: fs.existsSync(vid) ? { at: fs.statSync(vid).mtimeMs } : null });
  }
  if (p === '/studio/scenario' && req.method === 'POST') {
    // {name, op} one change, {name, scenario} the whole thing (undo), {name, create: {…settings}}, {name, remove: true}.
    const a = await body();
    if (a.create) {
      if (!SC.NAME.test(a.name || '')) throw new Error('name it with lowercase letters, digits and -, starting with a letter');
      if (fs.existsSync(SC.fileOf(configFile, a.name))) throw new Error(`there's a scenario called ${a.name} already`);
      const n = SC.write(configFile, SC.blank(a.name, a.create));
      return json({ scenario: withNested(n), warnings: SC.check(configFile, n) });
    }
    if (a.replace) {
      // {name, replace: {id, character, keep}}: another character plays an actor's part, with its motion.
      const { id, character, keep } = a.replace;
      const s0 = SC.read(configFile, a.name);
      const was = (s0.actors.find((x) => x.id === id) || {}).character;
      const carried = SC.carryTo(configFile, s0, id, character);
      const s = keep ? SC.apply(s0, { do: 'actor-dup', id, character, as: `${id}-${character}`.slice(0, 40).replace(/-+$/, ''), dx: Math.round(s0.width / 6) }) : SC.apply(s0, { do: 'actor-set', id, values: { character } });
      const n = SC.write(configFile, s);
      return json({ scenario: withNested(n), warnings: SC.check(configFile, n), carried, spare: !keep && was !== character ? SC.spareStandIn(configFile, was) : null });
    }
    if (a.remove) { require('child_process').execFileSync(process.execPath, [path.join(KIT, 'bin', 'rigkit.js'), 'scenario', 'rm', a.name, '--config', configFile]); return json({ ok: true }); }
    const s0 = a.scenario ? null : SC.read(configFile, a.name);
    if (a.op && a.op.do === 'hold' && !a.op.part) { const by = s0.actors.find((x) => x.id === a.op.by); if (by) Object.assign(a.op, SC.handOf(configFile, by.character, a.op.hand)); }
    const s = a.scenario ? SC.normalize(a.scenario, a.name) : SC.apply(s0, a.op || {});
    s.name = a.name;
    const n = SC.write(configFile, s);
    return json({ scenario: withNested(n), warnings: SC.check(configFile, n) });
  }
  // The library: pictures and sounds every scenario can use (medialib.js).
  if (p === '/studio/scenario-library') {
    const L = require('../medialib');
    if (req.method === 'POST') {
      const raw = async () => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
      const act = q.get('do'), f = q.get('file');
      if (act === 'add') { const file = L.put(configFile, f, await raw()); return json({ file, ref: L.refOf(file) }); }
      if (act === 'replace') return json(L.replace(configFile, f, await raw(), q.get('from')));
      if (act === 'rm') return json({ file: L.remove(configFile, f) });
      if (act === 'share') { const file = L.share(configFile, q.get('name'), f); return json({ file, ref: L.refOf(file) }); }
      throw new Error('add, replace, share or rm');
    }
    return json({ ...L.list(configFile), at: '/' + rel(SC.dirOf(configFile)) + '/' });
  }
  if (p === '/studio/scenario-asset' && req.method === 'POST') {
    // A picture or sound for a scenario (raw body, ?name=&file=), into scenarios/<name>/.
    const name = q.get('name'), f = path.basename(String(q.get('file') || ''));
    SC.read(configFile, name);
    if (!/^[\w .()-]+\.(png|jpe?g|webp|svg|gif|mp3|wav|ogg|m4a)$/i.test(f)) throw new Error('a picture (png, jpg, webp, svg, gif) or a sound (mp3, wav, ogg, m4a)');
    const buf = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
    fs.mkdirSync(SC.assetsOf(configFile, name), { recursive: true });
    fs.writeFileSync(path.join(SC.assetsOf(configFile, name), f), buf);
    return json({ file: f });
  }
  if (p === '/studio/scenario-assist' && req.method === 'POST') {
    // {name, message, history, expect}: the assistant's proposal for the scenario (not saved).
    const a = await body();
    const r = await OPS.askScenario(cfg, configFile, a.name, a.message, { history: a.history || [], expect: a.expect });
    if (r.scenario) r.scenario = withNested(r.scenario);
    return json(r);
  }
  if (p === '/studio/scenario-hatami') {
    // GET ?name= downloads the scenario as a .hatami (with what's inside and its characters; &characters=0 without);
    // POST the file to bring one in.
    if (req.method === 'POST') {
      const buf = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
      const r = SC.importHatami(configFile, buf);
      return json({ ...r, warnings: SC.check(configFile, SC.read(configFile, r.main)) });
    }
    const r = SC.exportHatami(configFile, q.get('name'), { characters: q.get('characters') !== '0' });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${r.file}"`, 'Cache-Control': 'no-store' });
    return res.end(r.data);
  }
  if (p === '/studio/scenario-html') {
    const s = SC.read(configFile, q.get('name'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...(q.get('download') ? { 'Content-Disposition': `attachment; filename="${s.name}.html"` } : {}) });
    return res.end(SC.html(configFile, s));
  }
  if (p === '/studio/scenario-video') {
    const s = SC.read(configFile, q.get('name'));
    const f = path.join(out, s.name + '.mp4');
    if (!fs.existsSync(f)) throw new Error('no video yet: make one with Export video');
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store', 'Content-Length': fs.statSync(f).size, ...(q.get('download') ? { 'Content-Disposition': `attachment; filename="${s.name}.mp4"` } : {}) });
    return fs.createReadStream(f).pipe(res);
  }
  return PASS;
}

module.exports = { scenarioRoutes };
