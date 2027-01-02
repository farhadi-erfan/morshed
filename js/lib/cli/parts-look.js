// morshed parts: how parts look (paint, colour slots, labels, expressions, variants).
'use strict';
const E = require('../edits');
const { load, readRig, setupFor } = require('../config');
const OPS = require('../ops');
const path = require('path');
const { out, rel, num, findPart } = require('./common');

// Appearance (edits/paint.json, paint.js): per-path paint and palette swaps.
// Colour slots: colours a game changes per copy (NPC variants).
//   (--far: the same on the far side; without it they're the near ones, darker)
//   slots | slot <name> --colors "#a,#b" | slot <name> option <opt> "#c,#d" | slot <name> --clear | slot <name> option <opt> --clear
function colorSlots({ ch, opt, pos, say, sub }) {
  const P = require('../paint');
  const saved = E.read(ch, 'paint'), slots = { ...(saved.slots || {}) };
  if (sub === 'slots' || !pos[2]) return out(slots, opt.json, () => Object.keys(slots).length ? Object.entries(slots).map(([k, v]) => `${k}: ${v.colors.join(', ')}\n${Object.entries(v.options).map(([o, l]) => `  ${o}: ${l.join(', ')}`).join('\n') || '  (no options yet)'}`).join('\n') : `${ch.name} has no colour slots (morshed parts ${ch.name} slot hair --colors "#4a3020,#2f1d12")`);
  const farList = (v) => String(v).split(',').map((s) => (s.trim() && s.trim() !== '-' ? P.color(s.trim()) : null));
  const name = pos[2], list = (v) => String(v).split(',').map((s) => P.color(s.trim()));
  let said;
  if (pos[3] === 'option') {
    const o = pos[4];
    if (!slots[name]) throw new Error(`no slot "${name}" yet: morshed parts ${ch.name} slot ${name} --colors "#a,#b"`);
    if (!o) throw new Error('slot <name> option <option> "#c,#d" (or --clear)');
    const sl = { ...slots[name], options: { ...slots[name].options } };
    if (opt.clear) { delete sl.options[o]; said = `${name}: removed ${o}`; } else { if (!pos[5]) throw new Error(`the option's colours, one per colour ${name} covers (${sl.colors.join(', ')})`); sl.options[o] = list(pos[5]); if (opt.far) sl.farOptions = { ...(sl.farOptions || {}), [o]: farList(opt.far) }; else if (sl.farOptions) delete sl.farOptions[o]; said = `${name}: ${o} = ${sl.options[o].join(', ')}`; }
    slots[name] = sl;
  } else if (opt.clear) { delete slots[name]; said = `removed the ${name} slot`; }
  else {
    if (!opt.colors) throw new Error('slot <name> --colors "#a,#b": the drawn colours it covers (morshed parts <char> paints --json lists them)');
    const colors = list(opt.colors);
    const drawn = new Set(Object.values(P.list(readRig(ch, { far: false }))).flat().flatMap((p) => [p.fill, p.stroke]).filter(Boolean).map((c) => { try { return P.color(c); } catch (e) { return null; } }));
    const absent = colors.filter((c) => !drawn.has(c));
    if (absent.length) throw new Error(`${ch.name} has no ${absent.join(', ')} (morshed parts ${ch.name} paints --json lists its colours)`);
    const SH = require('../shades'), rig = readRig(ch, { far: false }), tw = SH.twins(rig, require('../labels').all(rig, E.read(ch, 'labels')));
    const far = opt.far ? farList(opt.far) : colors.map((c) => tw[c] || null); // the far side's own, where the drawing has one
    slots[name] = { colors, ...(far.some(Boolean) ? { far } : {}), options: { ...(slots[name] ? slots[name].options : {}), ...(slots[name] ? {} : { drawn: colors }) } };
    said = `${name} covers ${colors.join(', ')}`;
  }
  const next = { ...saved, slots };
  if (!Object.keys(slots).length) delete next.slots;
  const f = E.write(ch, 'paint', next);
  return say(`${said}; saved to ${rel(f)}. morshed build puts it in the app, where setColors({${name}: '<option>'}) or randomColors() picks one per copy.`);
}

// The far side: which limbs are, and how their colours differ.
//   far | far <part>... | far <part>... --clear | far --shade 0.28 | far --color "#near=#far" (or "#near=" to drop it)
function farSide({ ch, opt, pos, say }) {
  const P = require('../paint'), saved = E.read(ch, 'paint');
  const far = { parts: [], shade: P.SHADE, colors: {}, ...(saved.far || {}) }, names = pos.slice(2);
  const rig = readRig(ch), home = require('./anim-views').homes(rig), shaded = (v) => P.shadesView(far, v, ch.rules);
  const rule = () => Object.keys(rig.views).map((v) => `${v}: ${shaded(v) ? 'shaded' : 'not shaded'}`).join(', ');
  if (!names.length && opt.shade === undefined && !opt.color && !opt.view) return out({ ...far, views: Object.fromEntries(Object.keys(rig.views).map((v) => [v, shaded(v)])) }, opt.json, () => (far.parts.length ? `far: ${far.parts.join(', ')}, ${Math.round(far.shade * 100)}% darker (${rule()})` : `no part of ${ch.name} is marked far (morshed parts ${ch.name} far <part>...)`));
  if (names.length) {
    const known = require('../states').partsOf(rig);
    for (const n of names) if (!known[n]) throw new Error(`${ch.name} has no part "${n}"`);
    far.parts = opt.clear ? far.parts.filter((n) => !names.includes(n)) : [...new Set([...far.parts, ...names])];
  }
  // --view: this view is shaded (--off, or --clear: it isn't), whatever is usual for it.
  if (opt.view) {
    if (!rig.views[opt.view]) throw new Error(`${ch.name} has no view "${opt.view}" (${Object.keys(rig.views).join(', ')})`);
    const on = !opt.off && !opt.clear; far.views = { ...far.views }; delete far.views[opt.view];
    if (shaded(opt.view) !== on) far.views[opt.view] = on;
  }
  if (opt.shade !== undefined) far.shade = +opt.shade;
  if (opt.color) { const [a, b] = String(opt.color).split('='); far.colors = { ...far.colors }; if (b) far.colors[P.color(a)] = P.color(b); else delete far.colors[P.color(a)]; }
  E.write(ch, 'paint', { ...saved, far });
  return say(far.parts.length ? `far: ${far.parts.join(', ')}, ${Math.round(far.shade * 100)}% darker (${rule()}). morshed build puts it in the app.${names.filter((n) => !opt.clear && !shaded(home[n])).map((n) => `\nnote: ${n} is in ${home[n]}, where neither side is farther, so it keeps its colour there (--view ${home[n]} shades it anyway)`).join('')}` : `no part of ${ch.name} is far now`);
}
// Appearance: what's in the Colours window, in one answer.
const coloursOf = ({ ch, opt }) => out(require('../shades').look(ch), opt.json, (d) => d.areas.map((a) => `${a.label}: ${a.colors.join(', ')}`).join('\n'));

// --gradient "#ffcf5a,#c9813f" (or "#a 0,#b 30,#c 100": places in %), --angle 90 | --round [--at 50,40] [--size 100]
function gradientFrom(opt) {
  const stops = String(opt.gradient).split(',').map((x) => x.trim().split(/\s+/)).map(([color, at]) => ({ color, ...(at === undefined ? {} : { at: parseFloat(at) / 100 }) }));
  const [x, y] = opt.at === undefined ? [] : String(opt.at).split(',').map((v) => parseFloat(v) / 100);
  return require('../../../editor/gradient').clean(opt.round ? { type: 'radial', x, y, size: opt.size === undefined ? undefined : opt.size / 100, stops } : { type: 'linear', angle: opt.angle, stops });
}
const look = (e) => ['fill', 'gradient', 'stroke', 'width'].filter((k) => e[k] !== undefined).map((k) => (k === 'gradient' ? require('../../../editor/gradient').words(e.gradient) : `${k} ${e[k]}`)).join(', ');
function paintParts({ ch, opt, pos, say, sub }) {
  const P = require('../paint');
  const drawn = P.list(readRig(ch, { paint: false }));
  const saved = E.read(ch, 'paint');
  if (sub === 'paints') {
    const now = P.list(readRig(ch));
    return out({ palette: saved.palette || {}, paths: saved.paths || {}, now }, opt.json, () => {
      const lines = Object.entries(saved.palette || {}).map(([f, t]) => `palette ${f} -> ${t}`);
      for (const [file, byI] of Object.entries(saved.paths || {})) for (const [i, e] of Object.entries(byI)) lines.push(`${file} path ${i}: ${look(e)}`);
      return lines.length ? lines.join('\n') : `${ch.name} has no paint edits (morshed parts ${ch.name} paths <part> lists a part's paths)`;
    });
  }
  let said;
  if (sub === 'palette') {
    const pal = { ...(saved.palette || {}) };
    if (opt.clear) {
      const from = P.color(pos[2] || '');
      if (!pal[from]) return say(`${from} isn't swapped`);
      delete pal[from]; said = `${from} is back to itself`;
    } else {
      if (!pos[2] || !pos[3]) throw new Error('palette <from> <to> (e.g. palette "#7c7993" "#c9813f"), or palette <from> --clear');
      const from = P.color(pos[2]), to = P.color(pos[3]);
      const uses = Object.values(drawn).flat().filter((p) => p.fill === from || p.stroke === from).length;
      if (!uses) throw new Error(`${ch.name} has no ${from} (morshed parts ${ch.name} paints --json lists the paths)`);
      pal[from] = to; said = `${from} -> ${to} on ${uses} path${uses > 1 ? 's' : ''}`;
    }
    saved.palette = pal;
  } else {
    const file = pos[2], i = pos[3];
    if (!file || !drawn[file]) throw new Error(`paint <part> <path number> --fill #hex --stroke #hex|none --width N (or --clear): "${file}" isn't a part run here (${Object.keys(drawn).slice(0, 8).join(', ')}, ...)`);
    const p = drawn[file][+i];
    if (i === undefined || !/^\d+$/.test(i) || !p) throw new Error(`${file} has paths 0 to ${drawn[file].length - 1} (morshed parts ${ch.name} paths ${file})`);
    const paths = { ...(saved.paths || {}) };
    const mine = { ...(paths[file] || {}) };
    if (opt.clear) { delete mine[i]; said = `${file} path ${i} is back as drawn`; } else {
      const e = { ...(mine[i] || {}) };
      if (opt.fill !== undefined) { e.fill = P.color(opt.fill); delete e.gradient; }
      if (opt.gradient !== undefined) { e.gradient = gradientFrom(opt); delete e.fill; }
      if (opt.stroke !== undefined) e.stroke = P.color(opt.stroke);
      if (opt.width !== undefined) e.width = num(opt.width, 'width');
      if (!['fill', 'gradient', 'stroke', 'width'].some((k) => e[k] !== undefined)) throw new Error('paint: --fill, --gradient, --stroke or --width (or --clear)');
      e.was = { fill: p.fill, stroke: p.stroke, width: p.stroke ? p.width : 0 };
      mine[i] = e;
      said = `${file} path ${i}: ${look(e)} (drawn: fill ${p.fill || 'none'}, outline ${p.stroke || 'none'}${p.stroke ? ' ' + p.width : ''})`;
    }
    if (Object.keys(mine).length) paths[file] = mine; else delete paths[file];
    saved.paths = paths;
  }
  if (saved.palette && !Object.keys(saved.palette).length) delete saved.palette;
  if (saved.paths && !Object.keys(saved.paths).length) delete saved.paths;
  const f = E.write(ch, 'paint', saved);
  return say(`${said}; ${f && Object.keys(saved).length ? `saved to ${rel(f)}` : 'no paint edits left'}. morshed build puts it in the app.`);
}

function labelParts({ ch, opt, pos, say, sub }) {
  const L = require('../labels');
  const rig = readRig(ch);
  const saved = E.read(ch, 'labels');
  const all = L.all(rig, saved);
  if (sub === 'labels') return out(all, opt.json, () => Object.entries(all).map(([k, v]) => `${k.padEnd(16)} ${v.label}${v.auto ? '' : '  (edited)'}  [${v.view}]`).join('\n'));
  const part = pos[2];
  if (!part || !all[part]) throw new Error(`${ch.name} has no part "${part}" (morshed parts ${ch.name} labels)`);
  const made = all[part].auto ? all[part].label : all[part].made;
  if (opt.clear) delete saved[part];
  else {
    const text = pos.slice(3).join(' ').trim();
    if (!text) throw new Error(`label <part> <text>, or label <part> --clear (back to "${made}")`);
    if (text === made) delete saved[part]; else saved[part] = text;
  }
  const f = E.write(ch, 'labels', saved);
  const now = L.all(rig, saved)[part];
  return say(`${part} is shown as "${now.label}"${now.auto ? ' (its own label)' : ''} in the studio; its id doesn't change${f ? `; saved to ${rel(f)}` : ''}`);
}

function variantPart({ cfg, ch, charDir, opt, pos, say }) {
  const p = findPart(cfg, ch, pos[2]);
  if (p.files.length !== 1) throw new Error(`${pos[2]} is drawn in ${p.files.length} runs (${p.files.join(', ')}): name one`);
  const file = p.files[0], name = pos[3];
  if (!name) throw new Error(`variant <part> <name> [--state <state>] [--drop]; <name> drawn with --state shows the drawing in that state`);
  if (opt.drop) { const n = OPS.dropVariant(cfg, ch, file, name); return say(`dropped ${n}; the states that showed it show ${file} as drawn`); }
  const state = opt.state && opt.state !== true ? String(opt.state) : null;
  if (name === 'drawn') { if (!state) throw new Error('variant <part> drawn --state <state>'); OPS.pickVariant(cfg, ch, file, 'drawn', state); return say(`${state} shows ${file} as drawn`); }
  const v = OPS.makeVariant(cfg, ch, file, name, { state });
  return say(`${v.group}: ${v.option}${v.created ? ` made (${rel(require('../partedits').svgOf(charDir, v.name))}, a copy of ${file} to edit)` : ' exists'}${state ? `; ${state} shows it` : ''}. Edit it: morshed parts ${ch.name} path ${pos[2]} <i> --d "M..." --expression ${v.option}, or in the studio.`);
}

function expressionParts({ cfg, ch, opt, pos, say }) {
  const op = pos[2] || 'list';
  const setup = setupFor(cfg, ch);
  if (op === 'list') {
    const sw = setup.switches || {};
    return out(sw, opt.json, () => Object.entries(sw).map(([g, d]) => `${g} (default ${d.default})\n` + Object.entries(d.options).map(([o, ps]) => `  ${o}${o === d.default ? ' *' : ''}: ${ps.join(', ') || '(nothing)'}`).join('\n')).join('\n') || 'no expression groups');
  }
  const ex = E.read(ch, 'expressions');
  if (op === 'add') {
    const [group, option, ...parts] = pos.slice(3);
    if (!group || !option) throw new Error('expressions add <group> <option> <part>... [--default]');
    const known = new Set(Object.keys(require('../states').partsOf(readRig(ch))));
    for (const p of parts) if (!known.has(p)) throw new Error(`${ch.name} has no part "${p}"`);
    const g = (ex[group] = ex[group] || { options: {} });
    g.options = { ...(g.options || {}), [option]: parts };
    if (opt.default || !(setup.switches || {})[group] && !g.default) g.default = option;
    E.write(ch, 'expressions', ex);
    return say(`${group}: ${option} = ${parts.join(', ') || '(nothing)'}; saved to ${rel(path.join(E.dirOf(ch), 'expressions.json'))}`);
  }
  // A new look, started from one it has: its shapes copied in every view, to be redrawn.
  if (op === 'new') {
    const r = OPS.newExpression(ch, setup, pos[3], pos.slice(4).join(' '), { from: opt.from, dflt: !!opt.default });
    require('../place').say({ tab: 'parts', character: ch.name, part: r.parts[0] });
    return out(r, opt.json, () => `${r.group}: ${r.option} starts as a copy of ${r.from} (${r.parts.join(', ')}); redraw ${r.parts.length > 1 ? 'each view' : 'it'} with parts ${ch.name} path <part> <i> --d "M..."`);
  }
  if (op === 'set-default') {
    const [group, asked] = pos.slice(3);
    const sw = (setup.switches || {})[group];
    if (!sw || !sw.options[asked]) throw new Error(`no expression ${group}: ${asked}`);
    // A hand's drawing (a fist's palm) stands for its shape: the side still follows the arm.
    const option = (Object.entries(sw.sides || {}).find(([, x]) => x.back === asked || x.palm === asked) || [asked])[0];
    ex[group] = { ...(ex[group] || {}), options: (ex[group] && ex[group].options) || {}, default: option };
    E.write(ch, 'expressions', ex);
    return say(`${group} defaults to ${option}`);
  }
  // A look keeps its own place, or goes along when its expression (the mouth) is moved in Parts.
  if (op === 'detach' || op === 'link') {
    const [group, option] = pos.slice(3), sw = (setup.switches || {})[group];
    if (!sw || !sw.options[option]) throw new Error(`no expression ${group}: ${option}`);
    const PE = require('../partedits'), N = require('../names'), dir = path.dirname(ch.rig), pe = PE.read(dir), un = N.inverse(N.read(dir));
    const mine = sw.options[option].map((n) => un[n] || n), loose = (pe.loose || []).filter((n) => !mine.includes(n));
    pe.loose = op === 'detach' ? [...loose, ...mine] : loose;
    PE.write(dir, pe);
    return say(op === 'detach' ? `${group}: ${option} keeps its own place when the ${group} moves` : `${group}: ${option} moves with the ${group}`);
  }
  throw new Error('expressions: list, new, add, set-default, detach or link');
}

module.exports = { farSide, coloursOf, colorSlots, paintParts, gradientFrom, labelParts, expressionParts, variantPart };
