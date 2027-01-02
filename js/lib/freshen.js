// Pictures of a character come from its built art: built again first when its drawing,
// parts or animations changed since (render, verify, morshed_render_frame).
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const BIN = path.join(__dirname, '..', '..', 'bin', 'morshed.js');

// Builds these characters. -> what went wrong, or null.
function buildNow(config, names) {
  for (const n of names) {
    const r = spawnSync(process.execPath, [BIN, 'build', '--only', n, '--config', config], { cwd: path.dirname(config), encoding: 'utf8', env: { ...process.env, MORSHED_INSIDE: '1' } });
    if (r.status !== 0) return ((r.stderr || '') + (r.stdout || '')).trim().split('\n').filter(Boolean).pop() || 'the build stopped';
  }
  return null;
}
// The characters whose built art is missing or behind. names: only among these.
function behind(cfg, names) {
  const only = { ...cfg, characters: cfg.characters.filter((c) => !names.length || names.includes(c.name)) };
  const off = new Set(require('./stamp').check(only, () => false).filter((r) => r.problem && r.name !== 'runtime').map((r) => r.name));
  for (const c of only.characters) if (require('./redraw').stale(c)) off.add(c.name);
  return only.characters.map((c) => c.name).filter((n) => off.has(n));
}
// -> the names it built. Throws when one can't be built: an old picture would be wrong without saying so.
function freshen(cfg, config, names = []) {
  const late = behind(cfg, names), bad = late.length ? buildNow(config, late) : null;
  if (bad) throw new Error(`${late.join(', ')} changed since the last build, and building again failed: ${bad} (--no-build shows the last build)`);
  return late;
}
module.exports = { buildNow, behind, freshen };
