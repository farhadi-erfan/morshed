// Morshed was called rigkit until 0.34. Projects, settings and commands from
// then keep working: this is the one place that knows the old names. New
// things get the new name; what already has the old one is used as it is.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const PKG = ['morshed', 'rigkit']; // the package's name, newest first
const CONFIGS = PKG.map((n) => `${n}.config.js`);
const STATES = PKG.map((n) => `.${n}`);
// The first of these that's in the folder, else the new name.
const pick = (dir, names) => path.join(dir, names.find((n) => fs.existsSync(path.join(dir, n))) || names[0]);

const config = (dir) => pick(dir, CONFIGS); // the project's settings code
const settings = (dir) => pick(dir, PKG.map((n) => `${n}.project.json`));
const state = (dir) => pick(dir, STATES); // .morshed/: the working copy, trash, this computer's state
const baseline = (dir) => pick(dir, PKG.map((n) => `${n}-baseline`));
const isState = (p) => STATES.includes(path.basename(p));
// The person's own folder in ~/.config or ~/.cache.
const home = (under) => pick(path.join(os.homedir(), under), PKG);

// Built art: <name>.morshed.js; a project with the old settings file keeps
// <name>.rigkit.js, which its app loads by that name.
const artExt = (cfgFile) => (path.basename(cfgFile || '') === CONFIGS[1] ? '.rigkit.js' : '.morshed.js');
const art = (cfg, name) => path.join(cfg.out, name + (cfg.artExt || '.morshed.js'));
const ART = /\.(?:morshed|rigkit)\.js$/;
// The behavior runner goes beside the runtime, named like it.
const behaviorBeside = (runtime) => path.join(path.dirname(runtime), /rigkit/.test(path.basename(runtime)) ? 'rigkit-behavior.js' : 'morshed-behavior.js');

// A document's format mark: {"morshed-behavior": 1}, or the old key.
const mark = (doc, kind) => (doc ? doc[`morshed-${kind}`] ?? doc[`rigkit-${kind}`] : undefined);
// The package of a folder is this program.
const isPkg = (name) => PKG.includes(name);
// The program installed in a project: {dir, bin} or null.
function installed(dir) {
  for (const n of PKG) {
    const own = path.join(dir, 'node_modules', n);
    if (!fs.existsSync(path.join(own, 'package.json'))) continue;
    const bin = PKG.map((b) => path.join(own, 'bin', `${b}.js`)).find((f) => fs.existsSync(f));
    if (bin) return { dir: own, bin };
  }
  return null;
}
// An MCP tool asked for by its old name.
const tool = (name) => String(name || '').replace(/^rigkit_/, 'morshed_');

// RIGKIT_X in the environment counts as MORSHED_X. Moved, not copied, so a
// secret is never left behind under a second name.
function adopt(env = process.env) {
  for (const k of Object.keys(env)) {
    if (!k.startsWith('RIGKIT_')) continue;
    const now = `MORSHED_${k.slice(7)}`;
    if (env[now] == null) env[now] = env[k];
    delete env[k];
  }
  return env;
}
// For a program that may still read the old names (a project's own commands, its older version).
const both = (env) => ({ ...env, ...Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('MORSHED_')).map(([k, v]) => [`RIGKIT_${k.slice(8)}`, v])) });
// A variable the person named themselves.
const named = (name) => process.env[name] ?? process.env[String(name).replace(/^RIGKIT_/, 'MORSHED_')];
adopt();

module.exports = { PKG, CONFIGS, STATES, ART, config, settings, state, baseline, isState, home, artExt, art, behaviorBeside, mark, isPkg, installed, tool, adopt, both, named };
