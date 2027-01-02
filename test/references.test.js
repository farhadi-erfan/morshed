// References: imported images are listed (older imports found on disk), a
// style reference imported from a link keeps where it came from and doesn't
// change the chosen image, a generation can take several references in order,
// and the coordinator can import and use them (its schema stays strict).
//   node test/references.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-refs-'));
fs.cpSync(ROOT, tmp, { recursive: true, filter: (f) => !/[/\\](\.git|\.env[^/\\]*|dist|node_modules|\.morshed|mocap|morshed-verify|morshed-render|characters)([/\\]|$)/.test(f) });
fs.rmSync(path.join(tmp, '.env'), { force: true });
const S = require(path.join(tmp, 'js/lib/source'));
const ACT = require(path.join(tmp, 'js/lib/actions'));
const OPS = require(path.join(tmp, 'js/lib/ops'));
const PNG = fs.readFileSync(path.join(ROOT, 'docs/examples.png'));
const ctx = { config: path.join(tmp, 'morshed.config.js'), root: tmp, by: 'test' };
const dir = path.join(tmp, 'examples/cat');

(async () => {
  const site = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(PNG); });
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  try {
    // An older record: the latest import is media, an earlier one is only on disk.
    fs.mkdirSync(path.join(dir, 'source', 'media'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'source', 'media', 'old-photo.png'), PNG);
    let s = S.importMedia(dir, path.join(ROOT, 'docs/examples.png'), 'costume.png');
    assert.strictEqual(s.base.file, 'source/media/costume.png', 'a dropped image is still the chosen one');
    s = S.read(dir);
    assert.deepStrictEqual(s.refs.map((r) => r.file).sort(), ['source/media/costume.png', 'source/media/old-photo.png'], 'older imports are found');

    // A style reference from a link: kept with its source and licence; the chosen image stays.
    const r = await ACT.importRef(ctx, { character: 'cat', url: `http://127.0.0.1:${site.address().port}/poster.png`, note: 'the show’s poster', licence: 'fair use' });
    assert.ok(r.ref.file === 'poster.png' && fs.existsSync(path.join(tmp, 'references/poster.png')) && r.ref.licence === 'fair use' && r.ref.bytes === PNG.length && /127\.0\.0\.1/.test(r.ref.url));
    s = S.read(dir);
    assert.strictEqual(s.base.file, 'source/media/costume.png', 'importing a reference keeps the chosen image');
    assert.strictEqual(s.media.file, 'source/media/costume.png');
    const changes = JSON.stringify(require(path.join(__dirname, '..', 'js/lib/state')).logSince(tmp, 0).changes);
    assert.ok(/"type":"moodboard"/.test(changes), 'the studio hears about it');

    // Several references, in order, by name; the run records them.
    assert.deepStrictEqual(['chosen', 'poster.png', 'ref:old-photo.png'].map((x) => S.refFile(dir, s, x)), ['source/media/costume.png', '../../references/poster.png', 'source/media/old-photo.png']);
    assert.throws(() => S.refFile(dir, s, 'nope.png'), /no reference/);
    assert.throws(() => S.refFile(dir, s, '../../../etc/passwd'), /no reference/);
    const g = await ACT.generate(ctx, { character: 'cat', prompt: 'the costume in the poster’s style', count: 1, provider: 'placeholder', reference: ['chosen', 'poster.png'] });
    assert.deepStrictEqual(g.references, ['source/media/costume.png', '../../references/poster.png']);
    assert.strictEqual(g.reference, 'source/media/costume.png');
    const G = require(path.join(tmp, 'js/lib/generate'));
    assert.match(G.turnaround('a lion', 'biped'), /Flat colours/, 'the plain sheet asks for flat colours');
    assert.doesNotMatch(G.turnaround('a lion', 'biped', { styled: true }), /Flat colours/, 'a styled one keeps the user\u2019s style');
    const g2 = await ACT.generate(ctx, { character: 'cat', prompt: 'a lion', count: 1, provider: 'placeholder', turnaround: 'biped', reference: ['chosen', 'poster.png'] });
    assert.doesNotMatch(g2.prompt, /Flat colours/, 'style references override the flat style');
    assert.throws(() => S.refFile(dir, S.read(dir), 'g99:1'), /no image g99:1/);
    assert.strictEqual(S.refFile(dir, S.read(dir), `${g.id}:1`), g.files[0], 'a gallery image works as a reference');

    // The coordinator: an import step and references, its schema still strict.
    const sch = OPS.coordinatorSchema ? OPS.coordinatorSchema() : null;
    if (sch) {
      const it = sch.properties.actions.items;
      assert.ok(it.properties.do.enum.includes('import'));
      assert.deepStrictEqual(Object.keys(it.properties).sort(), [...it.required].sort(), 'every field is required (strict schemas)');
    }

    // Through the studio and MCP.
    const { serve } = require(path.join(tmp, 'js/lib/serve'));
    const TOKEN = 'refs-test-token-0123456789';
    const srv = serve({ root: tmp, out: '', port: 0, page: 'editor/studio.html', config: ctx.config, mcp: { token: TOKEN } });
    await new Promise((ok) => srv.on('listening', ok));
    const U = `http://127.0.0.1:${srv.address().port}`;
    const call = async (name, args) => { const x = await fetch(`${U}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }); const t = await x.text(); return JSON.parse(t.startsWith('{') ? t : t.split('\n').find((l) => l.startsWith('data: ')).slice(6)).result; };
    try {
      const st = await fetch(`${U}/studio/import-ref`, { method: 'POST', body: JSON.stringify({ character: 'mouse', url: `http://127.0.0.1:${site.address().port}/style.png`, licence: 'CC BY 4.0' }) });
      assert.ok(st.ok, await st.clone().text());
      assert.strictEqual((await st.json()).ref.licence, 'CC BY 4.0');
      const im = await call('morshed_source', { character: 'mouse', args: ['import', 'docs/topdown.png', '--note', 'a layout idea'] });
      assert.ok(!im.isError && /kept topdown\.png as a reference for the project/.test(im.content[0].text), im.content[0].text);
      const gen = await call('morshed_generate', { character: 'mouse', prompt: 'mouse in that style', provider: 'placeholder', references: ['style.png', 'topdown.png'] });
      assert.ok(!gen.isError, gen.content[0].text);
      const last = S.read(path.join(tmp, 'examples/mouse')).generations.slice(-1)[0];
      assert.deepStrictEqual(last.references, ['../../references/style.png', '../../references/topdown.png']);

      // The project's: no character needed, every character lists them, and none's own record holds them.
      const free = await call('morshed_source', { step: 'import', file: 'docs/topdown.png' });
      assert.ok(!free.isError, free.content[0].text);
      const names = (who) => S.read(path.join(tmp, 'examples', who)).refs.map((x) => path.basename(x.file));
      assert.deepStrictEqual(names('cat').sort(), names('mouse').sort());
      assert.ok(names('mouse').includes('costume.png') && names('mouse').filter((n) => n === 'topdown.png').length === 1, 'another character\u2019s import is listed; the same image is kept once');
      assert.ok(!/references\//.test(JSON.stringify(JSON.parse(fs.readFileSync(path.join(tmp, 'examples/mouse/source/source.json'), 'utf8')).refs)));
      // Added and taken out in the page; another image with a taken name doesn't replace it.
      const post = (step, b) => fetch(`${U}/source/${encodeURIComponent('examples/mouse')}/${step}`, { method: 'POST', body: b });
      const other = Buffer.concat([PNG, Buffer.from('x')]);
      let pg = await post('ref-add?name=style.png', other); assert.ok(pg.ok, await pg.clone().text());
      assert.ok((await pg.json()).refs.some((x) => x.shared && x.file === '../../references/style-2.png'));
      assert.ok((await fetch(`${U}/references/style-2.png`)).ok, 'the page can show it');
      pg = await post('ref-remove', JSON.stringify({ file: '../../references/style-2.png' })); assert.ok(pg.ok);
      assert.ok(!fs.existsSync(path.join(tmp, 'references/style-2.png')) && fs.existsSync(path.join(tmp, 'references/style.png')));
      assert.strictEqual((await post('ref-remove', JSON.stringify({ file: '../../morshed.config.js' }))).status, 400); assert.ok(fs.existsSync(ctx.config));
      assert.strictEqual((await post('ref-add?name=a.html', 'x')).status, 400);
      // An agent's own pictures: kept from wherever it saved them, never anything that isn't a picture.
      const mineAt = path.join(os.tmpdir(), `own-${process.pid}.png`); fs.writeFileSync(mineAt, PNG);
      const own = await call('morshed_generate', { character: 'mouse', prompt: 'a mouse in a hat', files: [mineAt], references: ['style.png'] });
      assert.ok(!own.isError, own.content[0].text);
      const og = S.read(path.join(tmp, 'examples/mouse')).generations.slice(-1)[0]; assert.strictEqual(og.provider, 'agent'); assert.strictEqual(og.reference, '../../references/style.png');
      assert.ok((await call('morshed_generate', { character: 'mouse', prompt: 'x', files: [ctx.config] })).isError);
      const AG = require(path.join(tmp, 'js/lib/agent')); AG.enable(tmp);
      const out = fs.mkdtempSync(path.join(tmp, 'out-')), made = AG.images(tmp, { prompt: 'x', count: 1, out }); await new Promise((r) => setTimeout(r, 50));
      const task = AG.list(tmp).find((x) => x.kind === 'images'); AG.claim(tmp, task.id, 'codex');
      assert.throws(() => AG.complete(tmp, task.id, { images: [{ file: ctx.config }] }), /isn't a PNG/);
      AG.complete(tmp, task.id, { images: [{ file: mineAt }] }); await made; assert.ok(fs.readFileSync(path.join(out, 'agent-1.png')).equals(PNG)); fs.rmSync(mineAt);
      // One that can paint is told to, before the project's key is spent.
      const M = require(path.join(tmp, 'js/lib/mcp')), core = M.core({ root: tmp, config: ctx.config });
      await M.handle(core, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '1' } } });
      const told = (await M.handle(core, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'morshed_generate', arguments: { character: 'mouse', prompt: 'x' } } })).result;
      assert.ok(told.isError && /your own image generation first/.test(told.content[0].text), told.content[0].text);
    } finally { srv.close(); }
    console.log('references: ok');
  } finally { site.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
