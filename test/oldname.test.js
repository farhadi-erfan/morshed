// Projects, settings and commands from when Morshed was called rigkit keep
// working, and what already has the old name keeps it.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const KIT = path.join(__dirname, '..');
const BIN = path.join(KIT, 'bin', 'morshed.js'), OLD = path.join(KIT, 'bin', 'rigkit.js');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mo-old-')));
if (!process.env.KEEP) process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const env = { ...process.env, MORSHED_CONFIG_DIR: path.join(tmp, 'settings'), PYTHONDONTWRITEBYTECODE: '1' };
const run = (cwd, bin, ...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd, encoding: 'utf8', env }); return { code: r.status, out: r.stdout + r.stderr }; };
const ok = (r) => { assert.strictEqual(r.code, 0, r.out); return r.out; };
const ON = require('../js/lib/oldname');

// Names.
{
  const d = path.join(tmp, 'names'); fs.mkdirSync(d);
  assert.strictEqual(path.basename(ON.config(d)), 'morshed.config.js', 'nothing there yet: the new name');
  fs.writeFileSync(path.join(d, 'rigkit.config.js'), ''); fs.mkdirSync(path.join(d, '.rigkit'));
  assert.strictEqual(path.basename(ON.config(d)), 'rigkit.config.js'); assert.strictEqual(path.basename(ON.state(d)), '.rigkit');
  fs.writeFileSync(path.join(d, 'morshed.config.js'), '');
  assert.strictEqual(path.basename(ON.config(d)), 'morshed.config.js', 'the new one wins');
  const e = ON.adopt({ RIGKIT_HOST: 'a', RIGKIT_BASE: 'old', MORSHED_BASE: 'new' });
  assert.deepStrictEqual(e, { MORSHED_HOST: 'a', MORSHED_BASE: 'new' }, 'moved, and a new name that is set stays');
  assert.strictEqual(ON.both({ MORSHED_PROMPT: 'x' }).RIGKIT_PROMPT, 'x');
  assert.strictEqual(ON.tool('rigkit_build'), 'morshed_build');
  assert.strictEqual(ON.mark({ 'rigkit-behavior': 1 }, 'behavior'), 1);
}

// A project from before, as it was written then.
const proj = path.join(tmp, 'before'); fs.mkdirSync(proj);
ok(run(proj, BIN, 'init', 'pip'));
const mv = (a, b) => fs.renameSync(path.join(proj, a), path.join(proj, b));
mv('morshed.config.js', 'rigkit.config.js');
const old = (f) => { const p = path.join(proj, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split(KIT).map((t) => t.replace(/morshed/g, 'rigkit')).join(KIT)); }; // not in this checkout's own path
old('rigkit.config.js'); old('characters/pip/draw.py');
fs.mkdirSync(path.join(proj, 'node_modules')); fs.symlinkSync(KIT, path.join(proj, 'node_modules', 'rigkit'), 'junction');
fs.mkdirSync(path.join(proj, '.rigkit')); // it has been opened before
const drawn = spawnSync('python3', ['characters/pip/draw.py', '--parts'], { cwd: proj, encoding: 'utf8', env });
assert.strictEqual(drawn.status, 0, drawn.stderr);
const rigF = path.join(proj, 'characters/pip/pip.rig.json');
const rig = JSON.parse(fs.readFileSync(rigF, 'utf8')); delete rig.morshed; fs.writeFileSync(rigF, JSON.stringify({ rigkit: 1, ...rig }));
ok(run(proj, OLD, 'build'));
const art = path.join(proj, 'rigkit-build', 'pip.rigkit.js');
assert(fs.existsSync(art), 'its art keeps the name its app loads');
ok(run(proj, OLD, 'check'));
ok(run(proj, BIN, 'parts', 'pip', 'list'));
assert(!fs.existsSync(path.join(proj, '.morshed')), 'no second state folder');
assert.strictEqual(require('../js/lib/home').kindOf(proj), 'folder');
assert.strictEqual(require('../js/lib/home').morshedFor(proj), path.join(proj, 'node_modules', 'rigkit', 'bin', 'morshed.js'));

// Art and runtimes of either age find each other.
{
  const g = {}; g.globalThis = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(art, 'utf8'), g);
  assert(g.rigkit.art.pip && g.morshed === g.rigkit, 'the page reaches it by both names');
  const was = { rigkit: { art: {}, puppet: 1 } }; was.globalThis = was; vm.createContext(was);
  vm.runInContext(fs.readFileSync(art, 'utf8'), was);
  assert(was.rigkit.art.pip && was.rigkit.puppet === 1, 'an older runtime loaded first is kept');
}

// Drawing code.
{
  const r = spawnSync('python3', ['-c', 'from rigkit import Character, vec\nfrom rigkit.biped import *\nimport rigkit.topdown, rigkit, morshed\nassert rigkit.vec is morshed.vec\nassert Character is morshed.Character\nprint("fine")'], { encoding: 'utf8', env: { ...env, PYTHONPATH: path.join(KIT, 'python') } });
  assert.strictEqual(r.stdout.trim(), 'fine', r.stderr);
}

// Kept as one file, whose code points at "rigkit:...".
{
  const one = path.join(tmp, 'one'); fs.mkdirSync(path.join(one, '.rigkit'), { recursive: true });
  ok(run(proj, BIN, 'migrate', '.', '--out', path.join(one, 'one.barare')));
  ok(run(one, OLD, 'build'));
  assert(fs.existsSync(path.join(one, '.rigkit', 'work', 'rigkit.config.js')) && !fs.existsSync(path.join(one, '.morshed')));
  ok(run(one, BIN, 'check'));
  const W = require('../js/lib/workcopy');
  assert.strictEqual(W.pointed('a.js', "require('rigkit:js/index.js')"), W.pointed('a.js', "require('morshed:js/index.js')"));
  assert(W.pointed('a.js', "require('rigkit:js/index.js')").includes('/js/index.js'));
}

// A new project has only the new name.
{
  const d = path.join(tmp, 'now'); fs.mkdirSync(d);
  ok(run(d, BIN, 'init', 'pip')); spawnSync('python3', ['characters/pip/draw.py', '--parts'], { cwd: d, env }); ok(run(d, BIN, 'build'));
  assert(fs.existsSync(path.join(d, 'morshed-build', 'pip.morshed.js')));
  const walk = (x) => fs.readdirSync(x, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(x, e.name)) : [path.join(x, e.name)]));
  const rel = path.relative(path.join(d, 'characters', 'pip'), KIT).split(path.sep).join('/');
  const all = walk(d).filter((f) => /rigkit/i.test(fs.readFileSync(f, 'utf8').split(KIT).join('').split(rel).join(''))).map((f) => `./${path.relative(d, f).split(path.sep).join('/')}`); // (this checkout's own folder may be called anything)
  assert.deepStrictEqual(all, ['./morshed-build/pip.morshed.js'], 'only the art, for pages that load it by the old name');
}
console.log('oldname: ok');
