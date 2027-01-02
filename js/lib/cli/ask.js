// morshed ask: the studio's assistants from the command line; and its From drawing and Previews.
'use strict';
const fs = require('fs');
const OPS = require('../ops');
const path = require('path');
const E = require('../edits');
const PE = require('../partedits');
const { parseArgs, checkFlags, knownFlags, project, out, rel, charOf } = require('./common');
const { behaviorEntry } = require('./behavior');

// ---- ask: the studio's assistants, headless -----------------------------------------------------
// A line diff of two texts (for showing what an apply would change).
function diff(a, b, name) {
  const x = a ? a.split('\n') : [], y = b ? b.split('\n') : [];
  const n = x.length, m = y.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  // Walk the common subsequence: removals before additions, with 2 lines of context round each change.
  const ops = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) { ops.push([' ', x[i], i + 1, j + 1]); i++; j++; }
    else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) { ops.push(['-', x[i], i + 1, j + 1]); i++; }
    else { ops.push(['+', y[j], i + 1, j + 1]); j++; }
  }
  const keep = new Set();
  ops.forEach((o, k) => { if (o[0] !== ' ') for (let d = -2; d <= 2; d++) keep.add(k + d); });
  if (!keep.size) return '';
  const lines = [`--- ${name}${a == null ? ' (new)' : ''}`, `+++ ${name}`];
  let last = -2;
  ops.forEach((o, k) => {
    if (!keep.has(k)) return;
    if (k !== last + 1) lines.push(`@@ line ${o[3]} @@`);
    lines.push(o[0] + o[1]); last = k;
  });
  return lines.join('\n');
}
const fileText = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
async function askCmd(argv, envOpts) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, knownFlags(askCmd), 'ask');
  const [kind, target, ...words] = pos;
  const message = words.join(' ');
  if (!['parts', 'animate', 'behavior'].includes(kind) || !target || !message) throw new Error('ask parts|animate|behavior <char | behavior file> "<request>" [--apply] [--yes]');
  require('../serve').projectEnv({ ...envOpts, root: process.cwd() });
  const cfg = project(opt);
  const A = require('../assistant');
  const set = A.settings(cfg.chat);
  if (set.kind === 'provider' && !set.ready) throw new Error(`${set.needs} isn't set: give morshed your project's key (a .env beside morshed.config.js, env: in the config, or --env <file>)`);
  if (set.kind === 'provider' && !opt.yes) {
    console.error(`This sends one paid request to ${set.label} on your ${set.provider === 'openai' ? 'OpenAI' : 'Gemini'} account. Run it again with --yes to go ahead (nothing is written without --apply).`);
    process.exitCode = 2;
    return;
  }
  console.error(`Asking ${set.label}…`);
  if (kind === 'behavior') {
    const entry = behaviorEntry(cfg, target);
    const r = await OPS.askBehavior(cfg, entry, null, message);
    if (opt.json && !opt.apply) return out(r, true);
    console.log(r.reply);
    if (!r.doc) return;
    for (const l of r.summary) console.log(`  ${l}`);
    for (const m of r.notes) console.log(`  note: ${m}`);
    for (const m of r.problems.errors) console.log(`  problem: ${m}`);
    const before = fileText(entry.file);
    const after = JSON.stringify(r.doc, null, 1) + '\n';
    const d = diff(before, after, rel(entry.file));
    if (d) console.log('\n' + d);
    if (opt.apply) { OPS.saveBehavior(entry, r.doc); console.log(`\napplied: ${rel(entry.file)}`); } else console.log('\n(nothing written: --apply writes it)');
    return;
  }
  const ch = charOf(cfg, target);
  if (kind === 'animate') {
    const r = await OPS.askAnim(cfg, ch, message, { state: opt.state });
    if (opt.json && !opt.apply) return out(r, true);
    console.log(r.reply);
    for (const m of r.notes || []) console.log(`  note: ${m}`);
    const files = ['poses', 'inputs'].map((k) => [k, path.join(E.dirOf(ch), `${k}.json`)]);
    const before = files.map(([, f]) => fileText(f));
    const m = OPS.mergeAnim({ poses: E.read(ch, 'poses'), inputs: E.read(ch, 'inputs') }, r);
    files.forEach(([k, f], i) => { const after = Object.keys(m[k]).length ? JSON.stringify(m[k], null, 2) + '\n' : null; const d = diff(before[i], after, rel(f)); if (d) console.log('\n' + d); });
    if (opt.apply) { OPS.applyAnim(ch, r); console.log('\napplied to edits/poses.json and edits/inputs.json'); } else console.log('\n(nothing written: --apply writes it)');
    return;
  }
  // parts
  const r = await OPS.askParts(cfg, ch, message, { view: opt.view });
  if (opt.json && !opt.apply) return out({ ...r, preview: undefined }, true);
  console.log(r.reply);
  for (const l of r.summary) console.log(`  ${l}`);
  for (const m of r.notes) console.log(`  note: ${m}`);
  const charDir = path.dirname(ch.rig);
  const PA = require('../partassist');
  const now = PA.snapshot(charDir);
  const show = (name, a, b) => { const d = diff(a, b, name); if (d) console.log('\n' + d); };
  show(rel(PE.fileOf(charDir)), Object.keys(now.parts.parts || {}).length ? JSON.stringify(now.parts, null, 2) : null, JSON.stringify({ 'morshed-parts': 1, ...r.set.parts }, null, 2));
  for (const [f, svg] of Object.entries(r.set.svgs || {})) show(rel(PE.svgOf(charDir, f)), now.svgs[f] || null, svg);
  show(rel(path.join(charDir, 'edits', 'expressions.json')), Object.keys(now.expressions).length ? JSON.stringify(now.expressions, null, 2) : null, Object.keys(r.set.expressions || {}).length ? JSON.stringify(r.set.expressions, null, 2) : null);
  if (opt.apply) { PA.writeSet(charDir, r.set); console.log('\napplied to the parts edits'); } else console.log('\n(nothing written: --apply writes it)');
}

// ---- draw, previews: the studio's From drawing and Previews ------------------------------------
function drawCmd(argv, which) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, knownFlags(drawCmd), which);
  const cfg = project(opt);
  const chars = pos[0] ? [charOf(cfg, pos[0])] : cfg.characters;
  const { spawnSync } = require('child_process');
  let bad = 0;
  for (const ch of chars) {
    const py = path.join(path.dirname(ch.rig), 'draw.py');
    if (!fs.existsSync(py)) { console.log(`${ch.name}: no draw.py next to its rig.json; skipped`); continue; }
    const flags = which === 'previews' ? ['--preview', '--turn'] : ['--parts'];
    console.log(`$ python3 ${rel(py)} ${flags.join(' ')}`);
    const r = spawnSync(require('../tools').python(), [py, ...flags], { cwd: cfg.root, stdio: 'inherit' });
    if (r.status !== 0) { bad++; continue; }
    if (which === 'previews') for (const p of OPS.previewsOf(ch)) console.log(`  ${rel(p.file)}`);
  }
  if (bad) process.exitCode = 1;
}

module.exports = { askCmd, drawCmd, diff };
