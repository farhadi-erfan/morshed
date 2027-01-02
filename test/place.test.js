// Following edits made outside the studio (js/lib/place.js): where a command or
// changed files show, and that an open studio is told, also after being away.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const KIT = path.resolve(__dirname, '..');
const P = require('../js/lib/place');

const full = (line) => { const [cmd, ...a] = line.split(' '); return P.ofCommand(cmd, a); };
const of = (line) => { const r = full(line); if (r) delete r.args; return r; }; // where
assert.deepStrictEqual(full('parts pip move head --dx 4').args, ['move', 'head', '--dx', '4']); // and what, for playing it
assert.deepStrictEqual(of('anim pip key walk armL 10 --rot 5'), { tab: 'animate', character: 'pip', view: null, state: 'walk', part: 'armL' });
assert.deepStrictEqual(of('parts pip move head --dx 4'), { tab: 'parts', character: 'pip', view: null, part: 'head' });
assert.strictEqual(of('rig pip pivot head 1 2').tab, 'rig');
assert.strictEqual(of('behavior pip add node').tab, 'behavior');
assert.deepStrictEqual(of('scenario actor intro add pip') && of('scenario actor intro add pip').tab, 'scenarios');
assert.deepStrictEqual(of('draw pip'), { tab: 'parts', character: 'pip' });
for (const read of ['anim pip states', 'anim pip show walk', 'parts pip list', 'rig pip show', 'scenario show intro', 'scenario list', 'build', 'anim --help', 'assets lamp']) assert.strictEqual(of(read), null, read);

// Pictures, settings, imports, undo: every edit goes somewhere.
assert.deepStrictEqual(of('source generate characters/pip --prompt x'), { tab: 'generate', character: 'pip', run: 'last' });
assert.deepStrictEqual(of('source choose characters/pip g1:1'), { tab: 'generate', character: 'pip' });
assert.deepStrictEqual(of('source mark characters/pip g2 --note hi'), { tab: 'generate', character: 'pip', run: 'g2' });
assert.deepStrictEqual(of('source use characters/pip --view side'), { tab: 'parts', character: 'pip', view: 'side' });
assert.deepStrictEqual(of('project set {}'), { tab: 'project' });
assert.strictEqual(of('project start pip').tab, 'parts');
assert.strictEqual(of('ask animate pip wave --apply').tab, 'animate');
for (const read of ['source status characters/pip', 'source providers', 'project show', 'project check', 'ask animate pip wave']) assert.strictEqual(of(read), null, read);
assert.deepStrictEqual(P.ofLabel('state', 'walk', { character: 'pip' }), { tab: 'animate', character: 'pip', state: 'walk' });
assert.deepStrictEqual(P.ofLabel('scenario', 'intro'), { tab: 'scenarios', scenario: 'intro' });

const root = '/p', cfg = { characters: ['pip', 'bob'].map((n) => ({ name: n, rig: `/p/characters/${n}/${n}.rig.json` })) };
const files = (...l) => P.ofFiles(cfg, root, l.map((f) => path.join(root, f)));
assert.deepStrictEqual(files('characters/pip/anim.js'), { tab: 'animate', character: 'pip' });
assert.strictEqual(files('characters/pip/edits/poses.json').tab, 'animate');
assert.strictEqual(files('characters/pip/edits/pivots.json').tab, 'rig');
assert.deepStrictEqual(files('characters/pip/edits/parts/head.svg', 'characters/pip/edits/parts.json').character, 'pip');
assert.strictEqual(files('characters/pip/draw.py', 'characters/pip/pip.rig.json', 'characters/pip/parts/head.svg').tab, 'parts');
assert.deepStrictEqual(files('scenarios/intro.json'), { tab: 'scenarios', scenario: 'intro' });
assert.strictEqual(files('characters/pip/source/source.json').tab, 'generate');
assert.strictEqual(files('morshed.project.json').tab, 'project');
assert.strictEqual(files('characters/pip/parts/head.svg'), null, 'only what the drawing wrote');
assert.strictEqual(files('characters/pip/anim.js', 'characters/bob/anim.js'), null, 'several characters: nowhere');

(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-place-')));
  const cf = path.join(tmp, 'morshed.config.js');
  fs.writeFileSync(cf, `module.exports = { ...require(${JSON.stringify(path.join(KIT, 'js/presets/biped/basic.js'))}),\n  characters: [\n  ],\n  out: 'morshed-build' };\n`);
  require('../js/lib/newchar').create(cf, { name: 'pip' });
  const server = require('../js/lib/serve').serve({ root: tmp, config: cf, port: 0 });
  await new Promise((ok) => server.on('listening', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  const shows = [], listen = async (q = '') => {
    const stop = new AbortController(), r = await fetch(`${url}/studio/events${q}`, { signal: stop.signal });
    (async () => { let buf = ''; const d = new TextDecoder(); try { for await (const x of r.body) { buf += d.decode(x, { stream: true }); const l = buf.split('\n\n'); buf = l.pop(); for (const m of l) { if (m.startsWith('data: ')) { const c = JSON.parse(m.slice(6)).change; if (c && c.type === 'show') shows.push(c); } } } } catch (e) { /* stopped */ } })();
    return () => stop.abort();
  };
  const until = async (n) => { for (let i = 0; i < 100 && shows.length < n; i++) await new Promise((ok) => setTimeout(ok, 100)); return shows[n - 1]; };
  const env = { ...process.env }; delete env.MORSHED_INSIDE;
  const rk = (...a) => { const r = spawnSync(process.execPath, [path.join(KIT, 'bin/morshed.js'), ...a], { cwd: tmp, encoding: 'utf8', env }); assert.strictEqual(r.status, 0, r.stderr); };
  try {
    let stop = await listen();
    // Drawing code, or motion, saved by any program.
    fs.writeFileSync(path.join(tmp, 'characters/pip/anim-extra.js'), 'module.exports = {};\n');
    const a = await until(1);
    assert.deepStrictEqual([a && a.tab, a && a.character, a && a.by], ['animate', 'pip', 'files']);
    stop();
    // Away (the window hidden): told where the last edit was when it's back.
    const away = Date.now() - 1;
    rk('parts', 'pip', 'label', 'head', 'Noggin'); rk('parts', 'pip', 'list');
    stop = await listen(`?since=${away}`);
    const b = await until(2);
    assert.deepStrictEqual([b && b.tab, b && b.part, b && b.by], ['parts', 'head', 'cli']);
    stop();
    console.log('place: ok');
  } finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
