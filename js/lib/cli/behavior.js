// morshed behavior: a behavior read, checked, run and edited.
'use strict';
const BH = require('../behavior');
const path = require('path');
const B = require('../../runtime/behavior');
const fs = require('fs');
const OPS = require('../ops');
const { num, out, parseArgs, checkFlags, knownFlags, project, rel, say0 } = require('./common');

// The shared behavior's format (.modiri).
const MODIRI_FORMAT = 1;

// ---- behavior ------------------------------------------------------------------------------
function behaviorEntry(cfg, target) {
  const all = BH.files(cfg);
  const e = all.find((x) => x.id === target || x.name === target || x.id === `project:${target}`) ||
    (target && all.find((x) => path.resolve(x.file) === path.resolve(target)));
  if (!e) throw new Error(`no behavior "${target}" (${all.map((x) => (x.project ? x.name : `${x.name} (its own)`)).join(', ')})`);
  return e;
}
const trig = (e) => {
  const ms = (v) => (Array.isArray(v) ? `${v[0]}-${v[1]}ms` : `${v}ms`);
  let t = e.on === 'event' ? `event ${e.event}` : e.on === 'timer' ? `timer ${ms(e.ms)}` : e.on === 'idle' ? `idle ${ms(e.ms)}` : 'done';
  if (e.when && e.when.length) t += ` if ${e.when.map((c) => `${c.var}${c.op || '=='}${JSON.stringify(c.value)}`).join(' & ')}`;
  if (e.chance != null && e.chance < 1) t += ` ${Math.round(e.chance * 100)}%`;
  if (e.weight != null && e.weight !== 1) t += ` x${e.weight}`;
  return t;
};
const stepText = (s) => s.do === 'state' ? `state ${s.actor} ${s.state}` : s.do === 'wait' ? `wait ${Array.isArray(s.ms) ? s.ms.join('-') : s.ms}ms` : s.do === 'action' ? `action ${s.actor ? s.actor + '.' : ''}${s.action}${s.args ? ' ' + Object.entries(s.args).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' ') : ''}${s.wait === false ? ' (runs on)' : ''}${s.as ? ` -> ${s.as}` : ''}` : s.do === 'set' ? `set ${s.var} ${s.add != null ? '+= ' + s.add : '= ' + JSON.stringify(s.value)}` : s.do === 'together' ? `together:\n${(s.branches || []).map((b, i) => `      branch ${i + 1}: ${b.map(stepText).join('; ')}`).join('\n')}` : s.do;
function showText(doc, file) {
  const lines = [`${file}: actors ${(doc.actors || []).join(', ')}; start ${doc.start || Object.keys(doc.nodes)[0]}${Object.keys(doc.vars || {}).length ? `; vars ${JSON.stringify(doc.vars)}` : ''}`];
  for (const [n, nd] of Object.entries(doc.nodes || {})) {
    lines.push(`\n${n}${nd.priority ? `  (priority ${nd.priority})` : ''}${nd.group ? `  [${nd.group}]` : ''}`);
    (nd.steps || []).forEach((s, i) => lines.push(`  ${i + 1}. ${stepText(s)}`));
    if (!(nd.steps || []).length) lines.push('  (waits)');
    (nd.exit || []).forEach((s, i) => lines.push(`  exit ${i + 1}. ${stepText(s)}`));
    doc.edges.forEach((e, i) => { if (e.from === n) lines.push(`  -> ${e.to === '<back>' ? '<back> (to what was interrupted)' : e.to}  on ${trig(e)}  (edge ${i + 1})`); });
  }
  const any = doc.edges.map((e, i) => [e, i]).filter(([e]) => e.from === '*');
  if (any.length) { lines.push('\nfrom any node (only into a higher priority):'); for (const [e, i] of any) lines.push(`  -> ${e.to}  on ${trig(e)}  (edge ${i + 1})`); }
  return lines.join('\n');
}
function mermaid(doc) {
  const id = (n) => (n === '*' ? 'ANY' : 'n_' + n.replace(/[^\w]/g, '_'));
  const esc = (s) => String(s).replace(/"/g, "'");
  const lines = ['flowchart LR'];
  const start = doc.start || Object.keys(doc.nodes)[0];
  const groups = {};
  for (const [n, nd] of Object.entries(doc.nodes)) {
    const label = `${n}${nd.priority ? ` p${nd.priority}` : ''}<br/><small>${(nd.steps || []).length} step${(nd.steps || []).length === 1 ? '' : 's'}</small>`;
    const line = `  ${id(n)}${n === start ? `(["${esc(label)}"])` : `["${esc(label)}"]`}`;
    if (nd.group) (groups[nd.group] = groups[nd.group] || []).push(line); else lines.push(line);
  }
  for (const [g, ls] of Object.entries(groups)) lines.push(`  subgraph ${id('g_' + g)}["${esc(g)}"]`, ...ls.map((l) => '  ' + l), '  end');
  if (doc.edges.some((e) => e.from === '*')) lines.push('  ANY(("any"))');
  for (const e of doc.edges) {
    // An edge back: to a small "back" marker of its own beside the source node.
    const to = e.to === '<back>' ? `BACK_${id(e.from)}` : id(e.to);
    if (e.to === '<back>') lines.push(`  ${to}{{"↩ back"}}`);
    lines.push(`  ${id(e.from)} ${e.from === '*' ? '-.->' : '-->'}|"${esc(trig(e))}"| ${to}`);
  }
  return lines.join('\n');
}
// Seeded random numbers (mulberry32), for repeatable runs.
const seeded = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// A simulated clock: timers run in time order, instantly.
function simClock() {
  let now = 0, id = 0;
  const q = new Map();
  return {
    setTimeout: (f, ms) => { const k = ++id; q.set(k, { at: now + Math.max(0, ms || 0), f, k }); return k; },
    clearTimeout: (k) => q.delete(k),
    now: () => now,
    // Run timers until `until` (ms); await between them so promises settle.
    async run(until) {
      const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
      await settle();
      for (;;) {
        let next = null;
        for (const t of q.values()) if (!next || t.at < next.at || (t.at === next.at && t.k < next.k)) next = t;
        if (!next || next.at > until) break;
        q.delete(next.k); now = next.at; next.f();
        await settle();
      }
      now = Math.max(now, until);
    },
  };
}
async function runBehavior(cfg, entry, doc, opt) {
  const events = String(opt.events || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const [n, at] = s.split(/[@＠]/); return { name: n, at: +at || 0 }; });
  const vars = {};
  for (const kv of String(opt.vars || '').split(',').map((s) => s.trim()).filter(Boolean)) { const [k, v] = kv.split('='); try { vars[k] = JSON.parse(v); } catch (e) { vars[k] = v; } }
  const stubMs = opt['stub-ms'] !== undefined ? num(opt['stub-ms'], 'stub-ms') : 200;
  const ret = opt['stub-return'] === undefined ? true : (() => { try { return JSON.parse(opt['stub-return']); } catch (e) { return opt['stub-return']; } })();
  const until = opt.for !== undefined ? num(opt.for, 'for') : Math.max(0, ...events.map((e) => e.at)) + 10000;
  const clock = simClock();
  const trace = [];
  const log = (kind, text, extra = {}) => trace.push({ at: Math.round(clock.now()), kind, text, ...extra });
  const actors = Object.fromEntries((doc.actors || []).map((a) => [a, { setState: (s) => log('state', `${a} ▸ ${s}`, { actor: a, state: s }) }]));
  const used = new Set();
  const walk = (l) => (l || []).forEach((s) => { if (s.do === 'action') used.add(s.action); if (s.do === 'together') (s.branches || []).forEach(walk); });
  for (const n of Object.values(doc.nodes || {})) { walk(n.steps); walk(n.exit); }
  const actions = {};
  for (const name of new Set([...Object.keys(BH.spec(cfg).actions), ...used])) {
    actions[name] = (args, ctx) => new Promise((ok) => {
      log('action', `${ctx.actorName ? ctx.actorName + '.' : ''}${name}(${Object.keys(args).length ? JSON.stringify(args) : ''})`, { action: name, actor: ctx.actorName || null, args });
      const t = clock.setTimeout(() => ok(ret), stubMs);
      if (ctx.signal && ctx.signal.addEventListener) ctx.signal.addEventListener('abort', () => { clock.clearTimeout(t); ok(false); });
    });
  }
  const b = B(JSON.parse(JSON.stringify(doc)), { actors, actions, vars, clock, random: seeded(opt.seed !== undefined ? num(opt.seed, 'seed') : 1) });
  b.on('node', (n, from, via) => log('node', `-> ${n}${via ? `  (${trig(via)}${via.to === '<back>' ? ', back to what was interrupted' : ''})` : ''}`, { node: n, from, back: !!(via && via.to === '<back>') }));
  b.on('error', (e) => log('error', String(e.message || e)));
  for (const ev of events) clock.setTimeout(() => { const took = b.event(ev.name); log('event', `event ${ev.name}${took ? '' : ' (nothing takes it here)'}`, { event: ev.name, took }); }, ev.at);
  b.start();
  await clock.run(until);
  const end = b.node;
  b.stop();
  return { trace, end, until };
}
function parseStep(tokens, opt) {
  if (opt.json) return JSON.parse(opt.json);
  const [kind, ...rest] = tokens;
  if (kind === 'state') return { do: 'state', actor: rest[0], state: rest[1] };
  if (kind === 'wait') { const [a, b] = String(rest[0]).split('-').map(Number); return { do: 'wait', ms: b != null && !isNaN(b) ? [a, b] : a }; }
  if (kind === 'join') return { do: 'join' };
  if (kind === 'set') { const v = rest[1]; return /^[+]/.test(v || '') ? { do: 'set', var: rest[0], add: Number(v.slice(1)) } : { do: 'set', var: rest[0], value: (() => { try { return JSON.parse(v); } catch (e) { return v; } })() }; }
  if (kind === 'action') {
    const [who, ...kvs] = rest;
    const [actor, action] = who.includes('.') ? who.split('.') : [null, who];
    const args = {};
    for (const kv of kvs) { const [k, v] = kv.split(/=(.*)/s); try { args[k] = JSON.parse(v); } catch (e) { args[k] = v; } }
    return { do: 'action', action, ...(actor ? { actor } : {}), ...(Object.keys(args).length ? { args } : {}), ...(opt['no-wait'] ? { wait: false } : {}), ...(opt.as ? { as: opt.as } : {}) };
  }
  throw new Error('a step: state <actor> <state> | wait <ms | min-max> | action [actor.]<action> k=v... [--no-wait] [--as var] | set <var> <value | +n> | join | --json \'{...}\'');
}
function importBehavior({ cfg, ctx, doc, entry, opt, pos, where }) {
  const f = pos[2];
  if (!f || f === true || !fs.existsSync(f)) throw new Error('import <file.modiri> [--map old=new,...] [--replace]');
  const pk = require('../golzar').entries(fs.readFileSync(f));
  if (pk.kind !== 'modiri') throw new Error(`this is a ${pk.kind === 'project' ? 'whole project (.barare)' : `.${pk.kind}`} file, not a behavior (.modiri)`);
  const e0 = pk.files.find((x) => x.name === 'modiri.json'), body = e0 ? JSON.parse(e0.data.toString('utf8')) : {};
  if (!body.modiri || body.modiri > MODIRI_FORMAT) throw new Error(`a behavior from a newer morshed (format ${body.modiri}): update morshed`);
  if (entry.exists && Object.keys(doc.nodes || {}).length && !opt.replace) throw new Error(`${entry.name} has a behavior already: --replace to put this one in its place (the old one is kept as a version)`);
  const next = JSON.parse(JSON.stringify(body.doc || {}));
  // Actors: a behavior made for one character plays this one; --map renames others.
  const map = {};
  for (const pair of opt.map && opt.map !== true ? String(opt.map).split(',') : []) { const [x, y] = pair.split('=').map((t) => t.trim()); if (!x || !y) throw new Error('--map old=new,old2=new2'); map[x] = y; }
  if (!entry.project && (next.actors || []).length === 1 && !map[next.actors[0]]) map[next.actors[0]] = entry.name;
  const ren = (n) => (n && map[n] ? map[n] : n);
  next.actors = (next.actors || entry.actors).map(ren);
  for (const n of Object.values(next.nodes || {})) for (const st of n.steps || []) if (st.actor) st.actor = ren(st.actor);
  try { const ch0 = cfg.characters.find((c) => c.name === entry.name); if (ch0 && entry.exists) require('../versions').save(cfg.root, ch0, { note: `before using ${body.from || 'a shared'} behavior`, by: 'morshed', auto: true }); } catch (e) { /* versions are a convenience */ }
  OPS.saveBehavior(entry, next);
  const r = BH.validate(next, ctx);
  const res = { from: body.from, renamed: map, errors: r.errors, warnings: r.warnings };
  return out(res, opt.json, () => [`${body.from || 'The file'}'s behavior is ${entry.name}'s now${Object.keys(map).length ? ` (${Object.entries(map).map(([x, y]) => `${x} plays as ${y}`).join(', ')})` : ''}; saved to ${where}`, ...r.errors.map((m) => `  error: ${m}`), ...r.warnings.map((m) => `  warning: ${m}`)].join('\n'));
}

function nodeEdit({ doc, need, opt, pos, save }) {
  const [op, a, b] = pos.slice(2);
  if (op === 'add') {
    if (!/^[\w-]{1,40}$/.test(a || '')) throw new Error('node add <name> [--priority p] [--group g]');
    if (doc.nodes[a]) throw new Error(`there is a node "${a}" already`);
    doc.nodes[a] = { priority: opt.priority !== undefined ? num(opt.priority, 'priority') : 0, steps: [], ...(opt.group ? { group: opt.group } : {}) };
    if (!doc.start) doc.start = a;
    return save(`added node ${a}`);
  }
  if (op === 'rm') { need(a); delete doc.nodes[a]; doc.edges = doc.edges.filter((e) => e.from !== a && e.to !== a); if (doc.start === a) doc.start = Object.keys(doc.nodes)[0] || ''; return save(`removed node ${a} and its edges`); }
  if (op === 'rename') {
    need(a);
    if (!/^[\w-]{1,40}$/.test(b || '') || doc.nodes[b]) throw new Error(`"${b}" is taken or not a valid name`);
    doc.nodes = Object.fromEntries(Object.entries(doc.nodes).map(([k, v]) => [k === a ? b : k, v]));
    for (const e of doc.edges) { if (e.from === a) e.from = b; if (e.to === a) e.to = b; }
    if (doc.start === a) doc.start = b;
    return save(`renamed node ${a} to ${b}`);
  }
  if (op === 'set') { const n = need(a); if (opt.priority !== undefined) n.priority = num(opt.priority, 'priority'); if (opt.group !== undefined) { if (opt.group === true || opt.group === '') delete n.group; else n.group = opt.group; } return save(`updated node ${a}`); }
  if (op === 'start') { need(a); doc.start = a; return save(`the behavior starts at ${a}`); }
  throw new Error('node: add, rm, rename, set or start');
}

function edgeEdit({ doc, need, opt, pos, save }) {
  const [op, a, b] = pos.slice(2);
  if (op === 'add') {
    if (a !== '*') need(a); if (b !== '<back>') need(b); // <back>: to what an interruption interrupted
    const on = opt.on || 'done';
    const e = { from: a, to: b, on };
    if (on === 'event') { if (!opt.event) throw new Error('--event <name>'); e.event = opt.event; }
    if (on === 'timer' || on === 'idle') { if (!opt.ms) throw new Error('--ms 500 or --ms 2000-5000'); const [x, y] = String(opt.ms).split('-').map(Number); e.ms = y != null && !isNaN(y) ? [x, y] : x; }
    if (opt.when) e.when = String(opt.when).split(/\s*(?:&|,)\s*/).map((c) => { const m = /^(\w+)\s*(==|!=|<=|>=|<|>)\s*(.+)$/.exec(c); if (!m) throw new Error(`--when "${c}": var op value`); let v; try { v = JSON.parse(m[3]); } catch (er) { v = m[3]; } return { var: m[1], op: m[2], value: v }; });
    if (opt.weight !== undefined) e.weight = num(opt.weight, 'weight');
    if (opt.chance !== undefined) e.chance = num(opt.chance, 'chance');
    doc.edges.push(e);
    return save(`added edge ${doc.edges.length}: ${a} -> ${b} on ${trig(e)}`);
  }
  if (op === 'rm') {
    let i = /^\d+$/.test(a || '') ? +a - 1 : doc.edges.findIndex((e) => e.from === a && e.to === b);
    if (!doc.edges[i]) throw new Error('edge rm <index> | edge rm <from> <to> (morshed behavior ... show lists the edges)');
    const [e] = doc.edges.splice(i, 1);
    return save(`removed edge ${e.from} -> ${e.to} (${trig(e)})`);
  }
  throw new Error('edge: add or rm');
}

function stepEdit({ need, opt, pos, save }) {
  const [op, n, ...rest] = pos.slice(2);
  const nd = need(n);
  const key = opt.exit ? 'exit' : 'steps';
  const list = (nd[key] = nd[key] || []);
  // Steps are numbered from 1, as show and the validator count them.
  if (op === 'add') { const s = parseStep(rest, opt); const at = opt.at !== undefined ? Math.min(list.length, Math.max(0, num(opt.at, 'at') - 1)) : list.length; list.splice(at, 0, s); return save(`added step ${at + 1} to ${n}${opt.exit ? ' (exit)' : ''}: ${stepText(s)}`); }
  if (op === 'rm') { const i = num(rest[0], 'step') - 1; if (!list[i]) throw new Error(`${n} has no step ${i + 1}`); const [s] = list.splice(i, 1); if (!list.length && key === 'exit') delete nd.exit; return save(`removed step ${i + 1} of ${n}: ${stepText(s)}`); }
  if (op === 'move') { const i = num(rest[0], 'from') - 1, j = num(rest[1], 'to') - 1; if (!list[i] || j < 0 || j >= list.length) throw new Error('step move <node> <from> <to> (numbered from 1)'); const [s] = list.splice(i, 1); list.splice(j, 0, s); return save(`moved step ${i + 1} of ${n} to ${j + 1}`); }
  throw new Error('step: add, rm or move');
}

async function behaviorCmd(argv) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, knownFlags(behaviorCmd, runBehavior, parseStep, importBehavior, nodeEdit, edgeEdit, stepEdit), 'behavior');
  const cfg = project(opt);
  const entry = behaviorEntry(cfg, pos[0]);
  const sub = pos[1] || 'show';
  const ctx = BH.context(cfg);
  const doc = entry.exists ? BH.read(entry) : BH.blank(entry);
  const where = rel(entry.file);
  if (sub === 'show') return out(doc, opt.json, () => (entry.exists ? '' : `(${where} doesn't exist yet: an empty behavior)\n`) + showText(doc, where));
  if (sub === 'graph') return console.log(opt.json ? JSON.stringify({ mermaid: mermaid(doc) }) : mermaid(doc));
  if (sub === 'validate') {
    const r = BH.validate(doc, ctx);
    out(r, opt.json, () => [...r.errors.map((m) => `error: ${m}`), ...r.warnings.map((m) => `warning: ${m}`)].join('\n') || `${where}: no problems`);
    if (r.errors.length) process.exitCode = 1;
    return;
  }
  if (sub === 'run') {
    const r = await runBehavior(cfg, entry, doc, opt);
    return out(r, opt.json, () => r.trace.map((x) => `${String(x.at).padStart(7)}ms  ${x.kind === 'node' ? x.text : '  ' + x.text}`).join('\n') + `\n(ran ${r.until}ms of simulated time, actions stubbed; ended in ${r.end})`);
  }
  // A behavior as a shared file (.modiri): its nodes, edges, vars and steps.
  if (sub === 'export') {
    if (!entry.exists) throw new Error(`${entry.name} has no behavior yet: nothing to share`);
    const outFile = path.resolve(String(opt.out || `${entry.name}.modiri`));
    fs.writeFileSync(outFile, require('../golzar').pack([{ name: 'modiri.json', data: JSON.stringify({ modiri: MODIRI_FORMAT, from: entry.name, project: !!entry.project, doc }, null, 1) + '\n' }], { kind: 'modiri', name: `${entry.name} behavior` }));
    return say0(opt, `${entry.name}'s behavior saved to ${rel(outFile)}; morshed behavior <character> import ${path.basename(outFile)} gives it to another`);
  }
  if (sub === 'import') return importBehavior({ cfg, ctx, doc, entry, opt, pos, where });
  // Edits: change the doc, then save it the way the Behavior tab's Save does.
  const save = (what) => {
    OPS.saveBehavior(entry, doc);
    const r = BH.validate(doc, ctx);
    console.log(`${what}; saved to ${where}`);
    for (const m of r.errors) console.log(`  error: ${m}`);
  };
  const need = (n) => { if (!doc.nodes[n]) throw new Error(`no node "${n}" (${Object.keys(doc.nodes).join(', ')})`); return doc.nodes[n]; };
  if (sub === 'node') return nodeEdit({ doc, need, opt, pos, save });
  if (sub === 'edge') return edgeEdit({ doc, need, opt, pos, save });
  if (sub === 'step') return stepEdit({ need, opt, pos, save });
  throw new Error(`behavior: unknown command "${sub}" (show, graph, validate, run, node, edge, step)`);
}

module.exports = { behaviorCmd, runBehavior, mermaid, behaviorEntry };
