// The packaged app, really opened (not part of npm test: it needs the built app):
// its own morshed makes, draws and builds a project, then the app opens that
// project in a window, and the window's picture is kept.
//   node test/app-smoke.js <the app's program> <its resources folder> [picture.png] [extra switches…]
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const [exe, resources, shot = 'app.png', ...extra] = process.argv.slice(2);
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-app-'))), proj = path.join(tmp, 'My first project');
fs.mkdirSync(proj);
const env = { ...process.env, MORSHED_CONFIG_DIR: path.join(tmp, 'settings') };
const kit = path.join(resources, 'morshed', 'bin', 'morshed.js');
const run = (args, e = {}) => { const r = spawnSync(path.resolve(exe), args, { cwd: proj, env: { ...env, ...e }, encoding: 'utf8', timeout: 120000 }); console.log(`$ ${args.map((a) => path.basename(a)).join(' ')}\n${r.stdout}${r.stderr}`); assert.strictEqual(r.status, 0, `exit ${r.status} ${r.error || ''}`); return r.stdout + r.stderr; };
const rk = (...a) => run([path.resolve(kit), ...a], { ELECTRON_RUN_AS_NODE: '1' });
rk('init', 'pip');
const py = require('../js/lib/tools').python();
const d = spawnSync(py, [path.join(proj, 'characters', 'pip', 'draw.py'), '--parts'], { cwd: proj, encoding: 'utf8', env }); assert.strictEqual(d.status, 0, d.stderr);
rk('migrate', '--out', path.join(tmp, 'one', 'pip.barare'));
const one = path.join(tmp, 'one');
run([path.resolve(kit), 'build', '--config', path.join(proj, 'morshed.config.js')], { ELECTRON_RUN_AS_NODE: '1' });
const at = path.resolve(shot);
const said = run([...extra, '--smoke', at, path.join(one, 'pip.barare')]);
assert.match(said, /smoke: .*\/p\/[0-9a-f]{10}\//, 'the project opened in the app');
assert.ok(fs.statSync(at).size > 20000, 'the window drew something');
console.log('app smoke: ok');
