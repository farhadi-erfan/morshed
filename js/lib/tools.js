// The programs morshed runs that aren't Node, found the same way on macOS,
// Windows and Linux: Python (python3; on Windows python or py), npm (a script
// on Windows, which needs a shell), and whether a command is there at all.
'use strict';
const { spawnSync } = require('child_process');
const win = process.platform === 'win32';

const has = (bin) => { try { return spawnSync(win ? 'where' : 'which', [bin], { encoding: 'utf8', env: process.env }).status === 0; } catch (e) { return false; } };

// The Python 3 to run. On Windows `python3` can be a stub that only opens the
// store, so each name is asked for its version first.
let found = null;
function python() {
  if (process.env.MORSHED_PYTHON) return process.env.MORSHED_PYTHON;
  if (!win) return 'python3';
  if (found) return found;
  const works = (c) => { const r = spawnSync(c, ['--version'], { encoding: 'utf8', windowsHide: true }); return r.status === 0 && /Python 3/.test(`${r.stdout}${r.stderr}`); };
  const p = ['python', 'python3', 'py'].find(works);
  if (p) found = p;
  return p || 'python';
}

// npm with plain arguments (no text a person typed: on Windows it goes through a shell).
const npm = (args, opts = {}) => spawnSync('npm', args, { ...opts, ...(win ? { shell: true } : {}) });

// Starts a command an agent installed. On Windows one installed with npm is a .cmd
// script: it runs through cmd.exe, which reads the line twice, so every argument
// is quoted for that.
function start(bin, args, opts = {}) {
  const { spawn } = require('child_process');
  if (!win) return spawn(bin, args, opts);
  const found = String(spawnSync('where', [bin], { encoding: 'utf8', env: opts.env || process.env }).stdout || '').split(/\r?\n/).filter(Boolean);
  const file = found.find((f) => /\.exe$/i.test(f)) || found.find((f) => /\.(cmd|bat)$/i.test(f)) || bin;
  if (!/\.(cmd|bat)$/i.test(file)) return spawn(file, args, { windowsHide: true, ...opts });
  const meta = /([()\][%!^"`<>&|;, *?])/g;
  const quote = (a) => `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`.replace(meta, '^$1').replace(meta, '^$1');
  const line = [file.replace(meta, '^$1'), ...args.map(quote)].join(' ');
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsHide: true, ...opts, windowsVerbatimArguments: true });
}

// A path as it's written in code and shown to people: with / everywhere.
const posix = (p) => p.split(require('path').sep).join('/');

module.exports = { start, posix, win, has, python, npm };
