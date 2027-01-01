// An app's morshed content in a project file (codeproject.js): the app's own
// code stays out, scripts its settings use are linked from the app, and every
// built output (art, runtime, build folder) lands in the app's real places.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'morshed.js');
const B = require(path.join(ROOT, 'js/lib/barare'));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-code-')));
const rk = (...a) => execFileSync(process.execPath, [BIN, ...a], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const at = (...p) => path.join(tmp, ...p);
fs.mkdirSync(at('node_modules')); fs.symlinkSync(ROOT, at('node_modules', 'morshed'), 'dir');
rk('init', 'pip');
execFileSync('python3', [at('characters/pip/draw.py')], { cwd: at('characters/pip'), stdio: 'ignore' });
fs.mkdirSync(at('src', 'art'), { recursive: true });
fs.writeFileSync(at('package.json'), JSON.stringify({ name: 'an-app' }));
fs.writeFileSync(at('src', 'main.js'), 'console.log(1)\n');
fs.writeFileSync(at('src', 'speeds.js'), 'module.exports = { more: require("./more") };\n');
fs.writeFileSync(at('src', 'more.js'), 'module.exports = 2;\n');
let conf = fs.readFileSync(at('morshed.config.js'), 'utf8');
conf = conf.replace('module.exports = {', "require('./src/speeds');\nmodule.exports = {\n  runtime: 'src/vendor/morshed.js',").replace(/(rig:\s*'characters\/pip\/pip\.rig\.json')/, "$1, art: 'src/art/pip.morshed.js'");
assert.ok(/art: 'src\/art/.test(conf), conf);
fs.writeFileSync(at('morshed.config.js'), conf);

assert.match(rk('migrate', '--out', 'art.barare'), /only its morshed content/);
const p = B.open(at('art.barare')); const inside = p.list().map((e) => e.path); p.close();
assert.ok(inside.includes('morshed.config.js') && inside.includes('characters/pip/draw.py'), inside.join(' '));
assert.ok(!inside.some((r) => r.startsWith('src/') || r === 'package.json'), inside.join(' '));

// Without the folders: builds from the file, into the app.
fs.rmSync(at('characters'), { recursive: true }); fs.rmSync(at('morshed.config.js'));
rk('build');
for (const f of ['src/art/pip.morshed.js', 'src/vendor/morshed.js', 'morshed-build/pip.morshed.js']) assert.ok(fs.statSync(at(f)).size > 1000 && !fs.lstatSync(at(f)).isSymbolicLink(), f);
assert.match(rk('check'), /every output matches/);
assert.strictEqual(fs.readFileSync(at('src/main.js'), 'utf8'), 'console.log(1)\n');
const q = B.open(at('art.barare')); assert.ok(!q.list().some((e) => e.path.startsWith('src/')), 'the app\u2019s code never gets in later either'); q.close();

// Drawing code with its own way of finding morshed (from the project's folder, say) still draws.
const wpy = at('.morshed/work/characters/pip/draw.py');
fs.writeFileSync(wpy, fs.readFileSync(wpy, 'utf8').replace(/^sys\.path\.insert.*$/m, "sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), 'node_modules', 'morshed', 'python'))".replace('HERE', 'os.path.abspath(__file__)')));
rk('parts', 'pip', 'redraw');

// A game with no package.json and morshed as a submodule is an app too: its code,
// media, morshed itself and Python's caches stay out.
const g = at('a-game'); fs.mkdirSync(path.join(g, 'vendor'), { recursive: true }); fs.mkdirSync(path.join(g, 'game')); fs.mkdirSync(path.join(g, 'characters', '__pycache__'), { recursive: true });
fs.symlinkSync(ROOT, path.join(g, 'vendor', 'morshed'), 'dir');
fs.writeFileSync(path.join(g, 'game', 'song.mp3'), 'x'); fs.writeFileSync(path.join(g, 'characters', '__pycache__', 'a.pyc'), 'x'); fs.writeFileSync(path.join(g, 'characters', 'poses.cjs'), 'module.exports = {};\n');
fs.writeFileSync(path.join(g, 'morshed.config.js'), "const b = require('./vendor/morshed/js/presets/biped'); require('./characters/poses.cjs');\nmodule.exports = { ...b, characters: [] };\n");
execFileSync(process.execPath, [BIN, 'migrate', '.', '--out', 'game.barare'], { cwd: g, stdio: 'pipe' });
// Its drawing code finds morshed with pathlib: neutral in the file, this morshed in the copy.
const W = require(path.join(ROOT, 'js/lib/workcopy')), py = "p = str(Path(__file__).resolve().parents[2] / 'vendor/morshed/python')\nq = Path(__file__).resolve().parents[1] / 'views'\n", there = path.join(g, 'characters', 'x');
fs.mkdirSync(there);
const kept = W.neutral('characters/x/draw.py', py, there);
assert.strictEqual(kept, py.replace('vendor/morshed/python', 'morshed:python'));
assert.strictEqual(W.pointed('characters/x/draw.py', kept), py.replace('vendor/morshed/python', path.join(W.KIT, 'python').split(path.sep).join('/')));
assert.strictEqual(W.neutral('characters/x/draw.py', W.pointed('characters/x/draw.py', kept), there), kept);
const gp = B.open(path.join(g, 'game.barare')); assert.deepStrictEqual(gp.list().map((e) => e.path).sort(), ['characters/poses.cjs', 'morshed.config.js']); gp.close();

fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log('codeproject: ok');
