// What every command shares: reading arguments, unknown flags, the project and its characters.
'use strict';
const { load, readRig, setupFor } = require('../config');
const path = require('path');
const OPS = require('../ops');

// ---- arguments -------------------------------------------------------------------
// argv -> {pos: [...], opt: {name: value | true}}. --x=1 and --x 1 both work; a
// flag in BOOL takes no value.
const BOOL = new Set(['drop', 'json', 'apply', 'no-face', 'no-body', 'no-reach', 'no-plant', 'yes', 'front', 'back', 'loop', 'no-loop', 'mermaid', 'exit', 'no-wait', 'default', 'parts', 'preview', 'turn', 'quiet', 'mirror', 'clear', 'autokey', 'all', 'keys', 'cycle', 'wrist']);
function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) opt[k] = v;
      // --exit is a flag for behaviors and a setting for a crowd (--exit "state=fall,for=1.5").
      else if (k === 'exit' && /^\w+=[^,]*(,\w+=|$)/.test(argv[i + 1] || '') && argv.includes('crowd')) opt[k] = argv[++i];
      else if (BOOL.has(k) || i + 1 >= argv.length || (argv[i + 1].startsWith('--') && !/^--?\d/.test(argv[i + 1]))) opt[k] = true;
      else opt[k] = argv[++i];
    } else pos.push(a);
  }
  return { pos, opt };
}
// Flags a command reads: every opt.name / opt['name'] in its code (and in the helpers
// it hands opt to), so the list can't fall behind the code. An unknown flag is an
// error, not silently ignored: `--like walk` used to do nothing at all.
const ALIASES = { like: 'from', base: 'from', copy: 'from', start: 'from', end: 'to', duration: 'frames', length: 'frames', fps: 'frames', name: 'state', anim: 'state', character: '(the character is the first word)' };
const GLOBAL = ['config', 'json', 'env', 'chat-provider', 'chat-model', 'help'];
function knownFlags(...fns) {
  const k = new Set(GLOBAL);
  for (const f of fns) for (const m of String(f).matchAll(/\bopt\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*['"]([^'"]+)['"]\s*\])/g)) k.add(m[1] || m[2]);
  return k;
}
function lev(a, b) { // edit distance; swapping two neighbouring letters is one edit
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function checkFlags(opt, known, cmd) {
  const bad = Object.keys(opt).filter((k) => !known.has(k));
  if (!bad.length) return;
  const hint = (k) => {
    if (ALIASES[k]) return ALIASES[k].startsWith('(') ? ` ${ALIASES[k]}` : known.has(ALIASES[k]) ? ` (did you mean --${ALIASES[k]}?)` : '';
    const near = [...known].filter((x) => !GLOBAL.includes(x)).map((x) => [x, lev(k, x)]).filter(([x, d]) => d <= Math.max(1, Math.floor(x.length / 3))).sort((a, b) => a[1] - b[1]);
    const best = near.filter(([, d]) => d === (near[0] || [])[1]).map(([x]) => '--' + x);
    return best.length ? ` (did you mean ${best.join(' or ')}?)` : '';
  };
  throw new Error(`${cmd}: unknown flag${bad.length > 1 ? 's' : ''} ${bad.map((k) => `--${k}${hint(k)}`).join(', ')}. Nothing was changed. Known: ${[...known].filter((x) => !GLOBAL.includes(x)).sort().map((x) => '--' + x).join(' ')}`);
}

const num = (v, name) => { const n = Number(v); if (v === undefined || v === true || !Number.isFinite(n)) throw new Error(`--${name} needs a number`); return n; };
const out = (o, json, text) => { if (json) console.log(JSON.stringify(o, null, 2)); else console.log(typeof text === 'function' ? text(o) : text); };

function project(opt) {
  const cfg = load(opt.config);
  return cfg;
}
function charOf(cfg, name) {
  if (!name) throw new Error(`which character? (${cfg.characters.map((c) => c.name).join(', ')})`);
  const ch = cfg.characters.find((c) => c.name === name);
  if (!ch) throw new Error(`no character "${name}" in morshed.config.js (${cfg.characters.map((c) => c.name).join(', ')})`);
  return ch;
}
const rel = (f) => path.relative(process.cwd(), f) || '.';

// ---- parts ---------------------------------------------------------------------------
// A part by its name (after renames) or by one of its files (head-2): {node, files, view}
function findPart(cfg, ch, name, how) {
  const L = OPS.layers(cfg, ch, how);
  let hit = null;
  for (const [view, root] of Object.entries(L.views)) {
    const walk = (n, parent) => { if (!hit && (n.name === name || n.files.includes(name))) hit = { node: n, parent, view, byFile: n.name !== name }; n.children.forEach((c) => walk(c, n)); };
    walk(root, null);
  }
  if (!hit) throw new Error(`${ch.name} has no part "${name}" (morshed parts ${ch.name} list)`);
  return { ...hit, files: hit.byFile ? [name] : hit.node.files, L };
}
const fileName = (e) => e[0].split('|').pop();
const say0 = (opt, m) => { if (!opt.quiet) console.log(m); };

module.exports = { parseArgs, checkFlags, knownFlags, project, charOf, fileName, out, findPart, num, rel, say0 };
