// --help on a command or subcommand prints its usage and changes nothing
// (it used to run the command: `morshed init --help` created a project,
// `morshed editor --help` started the studio and `morshed check --help` checked).
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'morshed.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-help-'));
const cmds = [
  [], ['help'], ['--help'], ['build'], ['check'], ['gait'], ['capture', 'video.mp4'], ['mocap', 'list'],
  ['project'], ['project', 'check'], ['rules'], ['export'], ['import'], ['versions', 'x'],
  ['scenario', 'list'], ['scenario', 'new'], ['scenarios', 'list'], ['assets', 'list'], ['moodboard', 'list'], ['asset', 'add'],
  ['history', 'list'], ['git', 'setup'], ['files', 'open', 'x'], ['migrate'], ['barare', 'x', 'info'],
  ['label', 'state'], ['labels'], ['rekey', 'state'], ['init'], ['skill'], ['source', 'status'],
  ['render', 'x'], ['verify', 'x'], ['agent', 'watch'], ['parts', 'x', 'list'], ['anim', 'x', 'states'],
  ['rig', 'x', 'show'], ['behavior', 'x', 'show'], ['ask', 'parts', 'x', 'hi'], ['draw'], ['previews'],
  ['editor'], ['mcp'], ['demo'], ['home'], ['app'], ['projects', 'list'],
];
for (const args of cmds) {
  const r = spawnSync(process.execPath, [CLI, ...args, '--help'], { cwd: tmp, encoding: 'utf8', timeout: 30000 });
  const label = `${args.join(' ') || '(none)'} --help`;
  assert.strictEqual(r.status, 0, `${label} exits 0 (stderr: ${r.stderr.trim()})`);
  assert.match(r.stdout, /morshed/i, `${label} prints help`);
  assert.deepStrictEqual(fs.readdirSync(tmp), [], `${label} creates no file`);
}
assert.match(spawnSync(process.execPath, [CLI, 'help'], { encoding: 'utf8' }).stdout.trimEnd().split('\n').pop(), /\S/);
assert.ok(spawnSync(process.execPath, [CLI, 'help'], { encoding: 'utf8' }).stdout.length > 20000, 'all of it, into a pipe');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('help: ok');
