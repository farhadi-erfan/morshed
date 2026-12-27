// An app's rigkit content in a project file (codeproject.js): the app's own
// code stays out, scripts its settings use are linked from the app, and every
// built output (art, runtime, build folder) lands in the app's real places.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'rigkit.js');
const B = require(path.join(ROOT, 'js/lib/barare'));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rigkit-code-')));
const rk = (...a) => execFileSync(process.execPath, [BIN, ...a], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const at = (...p) => path.join(tmp, ...p);
fs.mkdirSync(at('node_modules')); fs.symlinkSync(ROOT, at('node_modules', 'rigkit'), 'dir');
rk('init', 'pip');
execFileSync('python3', [at('characters/pip/draw.py')], { cwd: at('characters/pip'), stdio: 'ignore' });
fs.mkdirSync(at('src', 'art'), { recursive: true });
fs.writeFileSync(at('package.json'), JSON.stringify({ name: 'an-app' }));
fs.writeFileSync(at('src', 'main.js'), 'console.log(1)\n');
fs.writeFileSync(at('src', 'speeds.js'), 'module.exports = { more: require("./more") };\n');
fs.writeFileSync(at('src', 'more.js'), 'module.exports = 2;\n');
let conf = fs.readFileSync(at('rigkit.config.js'), 'utf8');
conf = conf.replace('module.exports = {', "require('./src/speeds');\nmodule.exports = {\n  runtime: 'src/vendor/rigkit.js',").replace(/(rig:\s*'characters\/pip\/pip\.rig\.json')/, "$1, art: 'src/art/pip.rigkit.js'");
assert.ok(/art: 'src\/art/.test(conf), conf);
fs.writeFileSync(at('rigkit.config.js'), conf);

assert.match(rk('migrate', '--out', 'art.barare'), /only its rigkit content/);
const p = B.open(at('art.barare')); const inside = p.list().map((e) => e.path); p.close();
assert.ok(inside.includes('rigkit.config.js') && inside.includes('characters/pip/draw.py'), inside.join(' '));
assert.ok(!inside.some((r) => r.startsWith('src/') || r === 'package.json'), inside.join(' '));

// Without the folders: builds from the file, into the app.
fs.rmSync(at('characters'), { recursive: true }); fs.rmSync(at('rigkit.config.js'));
rk('build');
for (const f of ['src/art/pip.rigkit.js', 'src/vendor/rigkit.js', 'rigkit-build/pip.rigkit.js']) assert.ok(fs.statSync(at(f)).size > 1000 && !fs.lstatSync(at(f)).isSymbolicLink(), f);
assert.match(rk('check'), /every output matches/);
assert.strictEqual(fs.readFileSync(at('src/main.js'), 'utf8'), 'console.log(1)\n');
const q = B.open(at('art.barare')); assert.ok(!q.list().some((e) => e.path.startsWith('src/')), 'the app\u2019s code never gets in later either'); q.close();

// Drawing code with its own way of finding rigkit (from the project's folder, say) still draws.
const wpy = at('.rigkit/work/characters/pip/draw.py');
fs.writeFileSync(wpy, fs.readFileSync(wpy, 'utf8').replace(/^sys\.path\.insert.*$/m, "sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), 'node_modules', 'rigkit', 'python'))".replace('HERE', 'os.path.abspath(__file__)')));
rk('parts', 'pip', 'redraw');

// A game with no package.json and rigkit as a submodule is an app too: its code,
// media, rigkit itself and Python's caches stay out.
const g = at('a-game'); fs.mkdirSync(path.join(g, 'vendor'), { recursive: true }); fs.mkdirSync(path.join(g, 'game')); fs.mkdirSync(path.join(g, 'characters', '__pycache__'), { recursive: true });
fs.symlinkSync(ROOT, path.join(g, 'vendor', 'rigkit'), 'dir');
fs.writeFileSync(path.join(g, 'game', 'song.mp3'), 'x'); fs.writeFileSync(path.join(g, 'characters', '__pycache__', 'a.pyc'), 'x'); fs.writeFileSync(path.join(g, 'characters', 'poses.cjs'), 'module.exports = {};\n');
fs.writeFileSync(path.join(g, 'rigkit.config.js'), "const b = require('./vendor/rigkit/js/presets/biped'); require('./characters/poses.cjs');\nmodule.exports = { ...b, characters: [] };\n");
execFileSync(process.execPath, [BIN, 'migrate', '.', '--out', 'game.barare'], { cwd: g, stdio: 'pipe' });
// Its drawing code finds rigkit with pathlib: neutral in the file, this rigkit in the copy.
const W = require(path.join(ROOT, 'js/lib/workcopy')), py = "p = str(Path(__file__).resolve().parents[2] / 'vendor/rigkit/python')\nq = Path(__file__).resolve().parents[1] / 'views'\n", there = path.join(g, 'characters', 'x');
fs.mkdirSync(there);
const kept = W.neutral('characters/x/draw.py', py, there);
assert.strictEqual(kept, py.replace('vendor/rigkit/python', 'rigkit:python'));
assert.strictEqual(W.pointed('characters/x/draw.py', kept), py.replace('vendor/rigkit/python', path.join(W.KIT, 'python').split(path.sep).join('/')));
assert.strictEqual(W.neutral('characters/x/draw.py', W.pointed('characters/x/draw.py', kept), there), kept);
const gp = B.open(path.join(g, 'game.barare')); assert.deepStrictEqual(gp.list().map((e) => e.path).sort(), ['characters/poses.cjs', 'rigkit.config.js']); gp.close();

fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log('codeproject: ok');
