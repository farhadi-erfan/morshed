// The project's rules in one list (the studio's Project tab, morshed rules, MCP):
// what morshed works out by itself, in plain sentences, each one to turn on or off.
//
//   morshed.project.json  "rules": { "shade": { "front": true }, "hands": false }   for every character
//                         "characters": { "pip": { "rules": { "hands": true } } }   one character's exception
//
// shade: whether a view's far limbs get a darker shade (paint.js; one character's
// exception is kept with its colours). hands: two-sided hands show their back or
// palm by themselves, from the way the arm points (hands.js).
// Rules set on one character as it was edited are listed too, each to take away:
// what draws in front of what, what hangs from what, findings marked as intended.
'use strict';
const path = require('path');

const PE = () => require('./partedits');
const P = () => require('./project');

function validate(r, where) {
  if (r == null) return;
  if (typeof r !== 'object' || Array.isArray(r)) throw new Error(`${where}: an object`);
  for (const k of Object.keys(r)) if (!['shade', 'hands'].includes(k)) throw new Error(`${where}.${k}: a rule is shade or hands`);
  if (r.hands != null && typeof r.hands !== 'boolean') throw new Error(`${where}.hands: true or false`);
  if (r.shade != null && (typeof r.shade !== 'object' || Object.entries(r.shade).some(([v, on]) => !/^[\w-]+$/.test(v) || typeof on !== 'boolean'))) throw new Error(`${where}.shade: {view: true or false}`);
}

// What holds for one character: the project's rules, then its own exceptions.
function rulesFor(settings, name) {
  const all = (settings && settings.rules) || {}, own = (((settings && settings.characters) || {})[name] || {}).rules || {};
  return { shade: { ...(all.shade || {}) }, hands: own.hands !== undefined ? own.hands : all.hands !== false };
}
const ofChar = (root, name) => { try { return rulesFor(P().readRoot(root), name); } catch (e) { return rulesFor(null, name); } };

const cap = (s) => s[0].toUpperCase() + s.slice(1);

// Every rule: [{id, character, about, words, note, on?, set (not as it comes), can: ['switch', 'remove'], except: [names]}]
function list(cfg, cfgFile) {
  const settings = P().read(cfgFile) || {}, all = settings.rules || {}, E = require('./edits'), paint = require('./paint');
  const views = [], chars = [], out = [];
  for (const ch of cfg.characters) {
    let rig; try { rig = require('./config').readRig(ch, { far: false, warn: () => {} }); } catch (e) { continue; } // not drawn yet
    for (const v of Object.keys(rig.views)) if (!views.includes(v)) views.push(v);
    const labels = require('./labels').all(rig, E.read(ch, 'labels'));
    chars.push({ ch, rig, pe: PE().read(path.dirname(ch.rig)), far: E.read(ch, 'paint').far, say: (n) => (labels[n] || {}).label || n, hands: Object.values(E.read(ch, 'expressions')).some((g) => g && g.turn) });
  }
  const own = (c) => ((settings.characters || {})[c.ch.name] || {}).rules || {};
  for (const v of views) {
    const on = paint.shadesView(null, v, all), usual = paint.shadesView(null, v);
    out.push({ id: `shade:${v}`, character: null, about: 'Colours', words: `In the ${v} view, the far arm and leg are darker`, note: `${usual ? 'One' : 'Neither'} side is farther away in this view. This shades the arms and legs marked as far in Colours, and leaves shading that was drawn.`, on, set: on !== usual, can: ['switch'], except: chars.filter((c) => c.far && c.far.views && c.far.views[v] !== undefined).map((c) => c.ch.name), fits: chars.filter((c) => c.rig.views[v]).map((c) => c.ch.name) });
    for (const c of chars) if (c.far && c.far.views && c.far.views[v] !== undefined) out.push({ id: `shade:${v}@${c.ch.name}`, character: c.ch.name, about: 'Colours', words: `In the ${v} view, the far arm and leg are darker`, on: !!c.far.views[v], set: true, can: ['switch', 'remove'], of: `shade:${v}` });
  }
  const two = chars.filter((c) => c.hands);
  out.push({ id: 'hands', character: null, about: 'Hands', words: 'Hands turn to their back or palm by themselves', note: two.length ? 'The palm shows when the arm is raised. Off: the back always shows, unless an animation picks the palm.' : 'For characters with two-sided hands; none has them yet.', on: all.hands !== false, set: all.hands === false, can: ['switch'], except: chars.filter((c) => own(c).hands !== undefined).map((c) => c.ch.name), fits: two.map((c) => c.ch.name) });
  for (const c of chars) {
    const name = c.ch.name, add = (r) => out.push({ character: name, set: true, can: ['remove'], ...r });
    if (own(c).hands !== undefined) add({ id: `hands@${name}`, about: 'Hands', words: 'Hands turn to their back or palm by themselves', on: own(c).hands, can: ['switch', 'remove'], of: 'hands' });
    for (const [n, r] of Object.entries(c.pe.drawRules || {})) if (r && (r.above || r.below)) add({ id: `order:${n}@${name}`, about: 'Parts', words: `${cap(c.say(n))} is drawn ${r.above ? 'in front of' : 'behind'} ${c.say(r.above || r.below)}`, note: 'Set by moving it in Layers.' });
    for (const [n, to] of Object.entries(c.pe.parents || {})) add({ id: `parent:${n}@${name}`, about: 'Parts', words: `${cap(c.say(n))} moves with ${c.say(typeof to === 'string' ? to : (to || {}).to || (to || {}).parent || '')}`, note: 'Moved there from where it was drawn.' });
  }
  const CHECKS = { eyes: 'The eyes', gait: 'The walk', views: 'The missing view' };
  (settings.accepted || []).forEach((x) => out.push({ id: `accept:${x.check}:${x.view || ''}:${x.kind || ''}@${x.character}`, character: x.character, about: 'Checks', words: `${CHECKS[x.check]}${x.view ? ` (${x.view} view)` : ''} ${x.check === 'eyes' ? 'are' : 'is'} as intended, so checks don't report ${x.check === 'eyes' ? 'them' : 'it'}`, note: x.note || undefined, set: true, can: ['remove'] }));
  return out;
}

// Turn a rule on or off, for everyone or ("hands@pip") for one character: {on: true|false};
// {remove: true} takes a character's rule away. -> the rule's sentence
function change(cfg, cfgFile, id, { on, remove } = {}) {
  const m = /^([^@]+?)(?:@(.+))?$/.exec(String(id || '')), rules = list(cfg, cfgFile);
  const [what, name] = m ? [m[1], m[2] || null] : [];
  const ch = name && cfg.characters.find((c) => c.name === name);
  if (name && !ch) throw new Error(`no character "${name}" in this project`);
  const was = rules.find((r) => r.id === id), base = rules.find((r) => r.id === what), E = require('./edits');
  if (!was && !(name && base)) throw new Error(`no rule "${id}" (morshed rules lists them)`);
  if (remove && !(was && was.can.includes('remove'))) throw new Error(name ? `"${id}" isn't set` : `"${id}" is for the whole project: turn it on or off`);
  if (!remove && (typeof on !== 'boolean' || (was && !was.can.includes('switch')))) throw new Error(was && !was.can.includes('switch') ? `"${id}" can only be removed` : 'say on or off');
  const settings = P().read(cfgFile) || {}, [kind, ...rest] = what.split(':'), arg = rest.join(':');
  if (kind === 'shade' && name) {
    const paint = E.read(ch, 'paint'), far = { parts: [], ...(paint.far || {}) }; far.views = { ...(far.views || {}) };
    if (remove) delete far.views[arg]; else far.views[arg] = on;
    E.write(ch, 'paint', { ...paint, far });
  } else if (kind === 'shade') {
    const shade = { ...((settings.rules || {}).shade || {}) };
    if (on === require('./paint').shadesView(null, arg)) delete shade[arg]; else shade[arg] = on;
    P().write(cfgFile, tidy({ ...settings, rules: { ...(settings.rules || {}), shade } }));
  } else if (kind === 'hands' && name) {
    const chars = { ...(settings.characters || {}) }, c = { ...(chars[name] || {}) }, r = { ...(c.rules || {}) };
    if (remove) delete r.hands; else r.hands = on;
    if (Object.keys(r).length) c.rules = r; else delete c.rules;
    if (Object.keys(c).length) chars[name] = c; else delete chars[name];
    P().write(cfgFile, { ...settings, characters: chars });
  } else if (kind === 'hands') {
    const r = { ...(settings.rules || {}) }; if (on) delete r.hands; else r.hands = false;
    P().write(cfgFile, tidy({ ...settings, rules: r }));
  } else if (kind === 'order') {
    const dir = path.dirname(ch.rig), pe = PE().read(dir); pe.drawRules = { ...pe.drawRules }; delete pe.drawRules[arg];
    if ((pe.parents || {})[arg]) pe.drawRules[arg] = { inside: true };
    restack(ch, dir, pe, arg);
  } else if (kind === 'parent') {
    const dir = path.dirname(ch.rig), pe = PE().read(dir); pe.parents = { ...pe.parents }; delete pe.parents[arg];
    if (((pe.drawRules || {})[arg] || {}).inside) { pe.drawRules = { ...pe.drawRules }; delete pe.drawRules[arg]; }
    PE().write(dir, pe);
  } else if (kind === 'accept') {
    const [check, view, k] = rest.length > 2 ? rest : [rest[0], rest[1], rest[2]];
    P().accept(cfgFile, { check, character: name, view: view || undefined, kind: k || undefined }, { remove: true });
  }
  return (was || base).words;
}
// A part whose draw rule went: in the saved stacking too, it goes back (with what hangs
// from it) to the place its drawing gives it; whatever else was restacked stays.
function restack(ch, dir, pe, name) {
  const order = pe.order; delete pe.order;
  PE().write(dir, pe);
  if (!order) return;
  const key = (e) => String(e).split('|').pop(), mine = new Set();
  const take = (n) => { if (n.kind === 'part') { mine.add(n.name); n.children.forEach(take); } };
  const find = (n) => { if (n.kind !== 'part') return; if (n.name === name && !n.follows) take(n); else n.children.forEach(find); };
  Object.values(require('./config').readRig(ch).views).forEach(find);
  const own = (e) => mine.has(key(e)) || mine.has(key(e).replace(/-\d+$/, ''));
  const natural = require('./ops').layoutOf(dir).layout.map((e) => e[0]), next = order.filter((e) => !own(e));
  natural.forEach((e, i) => {
    if (!own(e)) return;
    let at = 0; for (let k = i - 1; k >= 0; k--) { const j = next.indexOf(natural[k]); if (j >= 0) { at = j + 1; break; } }
    next.splice(at, 0, e);
  });
  if (next.join() !== natural.join()) { const now = PE().read(dir); now.order = next; PE().write(dir, now); }
}
function tidy(s) {
  const r = { ...s.rules }; if (r.shade && !Object.keys(r.shade).length) delete r.shade;
  const out = { ...s, rules: r }; if (!Object.keys(r).length) delete out.rules;
  return out;
}

const text = (rules) => rules.map((r) => `${(r.on === undefined ? 'set' : r.on ? 'on' : 'off').padEnd(4)}${(r.character || 'everyone').padEnd(14)} ${r.words}${r.except && r.except.length ? ` (except ${r.except.join(', ')})` : ''}   [${r.id}]`).join('\n');
// morshed rules [--json] | rules <id> on|off|remove
function run(cfg, cfgFile, pos, { json = false } = {}) {
  if (!pos.length || pos[0] === 'list') { const l = list(cfg, cfgFile); return json ? JSON.stringify(l, null, 2) : text(l); }
  const [id, how] = pos;
  if (!['on', 'off', 'remove'].includes(how)) throw new Error('morshed rules | rules <id> on|off|remove   (hands off: everyone; hands@pip on: one character)');
  const words = change(cfg, cfgFile, id, how === 'remove' ? { remove: true } : { on: how === 'on' });
  return `${how === 'remove' ? 'removed' : how}: ${words}. morshed build puts it in the app.`;
}

module.exports = { validate, rulesFor, ofChar, list, change, run, text };
