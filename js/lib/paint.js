// Appearance edits: colours and outline widths, from the studio's Appearance
// panel or `morshed parts <char> paint | palette`, merged into the rig by the
// build (after the parts edits and renames), so the SVG and the Rive file both
// get them. draw.py stays the source of the shapes.
//
//   <character folder>/edits/paint.json
//   {
//     "palette": { "#7c7993": "#c9813f" },          one colour for another, everywhere
//     "paths": {                                   one path's paint (wins over the palette)
//       "sTorso": { "3": { "fill": "#c9813f", "stroke": "none", "width": 2.5,
//                          "was": { "fill": "#7c7993", "stroke": "#3b2a20", "width": 2 } } }
//     }
//     "slots": {                                   colours a game can change per copy (NPC variants)
//       "hair": { "colors": ["#4a3020", "#2f1d12"],          the drawn colours it covers
//                 "options": { "brown": ["#4a3020", "#2f1d12"], "red": ["#b8432f", "#7a2a1d"] } }
//     }
//     "far": { "parts": ["armL", "legL"],          limbs on the far side, with all that hangs from them
//              "views": { "front": true },         the rule for each view, where it isn't the usual one:
//                                                  a view from the side or at an angle has a far side and
//                                                  is shaded; one that faces us (or its back) isn't
//              "shade": 0.28,                      how much darker they're drawn (0 to 0.8)
//              "colors": { "#d9170f": "#a4130c" } }   a far colour picked by hand, for one near colour
//   }
//
// A slot can also cover the far side's own colours, one per colour it covers
// ("far": ["#a4130c"]), and a look can say its far colours ("farOptions");
// the ones it doesn't say are its near colours, darkened by the same shade.
//
// Slots don't change the drawing: the build adds a CSS custom property per
// colour (--rk-c-<slot>-<i>), and the runtime's setColors({hair: 'red'}) or
// randomColors() picks an option for one copy on screen.
//
// Paths are numbered per part run as `morshed parts <char> paths <part>` lists
// them (a part whose art is split by its children has runs <part>, <part>-2, ...).
// Instead of a fill, "gradient": a colour that changes across the shape
// (editor/gradient.js); its first colour is then the fill, for what shows flat colours.
// width is in rig units (the Properties panel's); "none" removes a fill or an
// outline. was: the path's paint as drawn when it was edited. If draw.py has
// changed that path since (or the numbering moved), the edit is reported and
// skipped rather than painting another path.
'use strict';

const G = require('../../editor/gradient');
const HEX = /^#[0-9a-f]{6}$/;
// '#ABC' / '#aabbcc' / 'none' -> '#aabbcc' | 'none'; anything else throws.
function color(c) {
  const s = String(c).trim().toLowerCase();
  if (s === 'none') return 'none';
  const m = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) throw new Error(`"${c}": a colour like #c9813f (or none)`);
  const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
  return '#' + h;
}
// For comparing: null for no paint, '#rrggbb' when it is hex, else as given.
// A near colour on the far side: darkened toward a warm black.
const SHADE = 0.28, TINT = [0x1a, 0x08, 0x06];
const farther = (c, t = SHADE) => '#' + [1, 3, 5].map((k, i) => Math.round(parseInt(c.slice(k, k + 2), 16) * (1 - t) + TINT[i] * t).toString(16).padStart(2, '0')).join('');
const norm = (c) => { if (c == null || c === 'none') return null; try { return color(c); } catch (e) { return String(c).toLowerCase(); } };
const same = (a, b) => norm(a) === norm(b);
const sameWidth = (a, b) => Math.abs((+a || 0) - (+b || 0)) < 1e-3;

function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('paint.json: an object');
  const out = {};
  if (data.palette) {
    out.palette = {};
    for (const [from, to] of Object.entries(data.palette)) {
      const f = color(from);
      if (f === 'none') throw new Error('palette: a colour to replace, not none');
      out.palette[f] = color(to);
    }
  }
  if (data.paths) {
    out.paths = {};
    for (const [file, byI] of Object.entries(data.paths)) {
      for (const [i, e] of Object.entries(byI || {})) {
        if (!/^\d+$/.test(i)) throw new Error(`paths.${file}: path numbers, not "${i}"`);
        const one = {};
        if (e.fill !== undefined) one.fill = color(e.fill);
        if (e.gradient) { one.gradient = G.clean(e.gradient); delete one.fill; }
        if (e.stroke !== undefined) one.stroke = color(e.stroke);
        if (e.width !== undefined) { if (!(+e.width >= 0 && +e.width <= 200)) throw new Error(`paths.${file}.${i}: width 0 to 200`); one.width = +(+e.width).toFixed(3); }
        if (!Object.keys(one).length) continue;
        if (e.was) one.was = { fill: norm(e.was.fill), stroke: norm(e.was.stroke), width: +e.was.width || 0 };
        (out.paths[file] = out.paths[file] || {})[i] = one;
      }
    }
  }
  if (data.slots) {
    out.slots = {};
    for (const [name, sl] of Object.entries(data.slots)) {
      if (!/^[a-z][\w-]{0,30}$/i.test(name)) throw new Error(`slots: "${name}": a short name (letters, digits, - and _)`);
      const colors = (sl && sl.colors || []).map(color);
      if (!colors.length || colors.includes('none')) throw new Error(`slots.${name}: list the drawn colours it covers (colors)`);
      const options = {};
      for (const [o, v] of Object.entries((sl && sl.options) || {})) {
        if (!/^[\w-]{1,30}$/.test(o)) throw new Error(`slots.${name}.options: "${o}": a short name`);
        const list = (Array.isArray(v) ? v : [v]).map(color);
        if (list.length > colors.length) throw new Error(`slots.${name}.options.${o}: at most ${colors.length} colours (one per colour the slot covers)`);
        options[o] = list;
      }
      out.slots[name] = { colors, options };
      if (sl.far) { const far = colors.map((c, i) => (sl.far[i] ? color(sl.far[i]) : null)); if (far.some(Boolean)) out.slots[name].far = far; }
      const fo = Object.fromEntries(Object.entries(sl.farOptions || {}).filter(([o]) => options[o]).map(([o, v]) => [o, colors.map((c, i) => (v && v[i] ? color(v[i]) : null))]).filter(([, v]) => v.some(Boolean)));
      if (Object.keys(fo).length) out.slots[name].farOptions = fo;
    }
  }
  if (data.far) {
    const f = data.far, parts = [...new Set((f.parts || []).map(String))], shade = f.shade === undefined ? SHADE : +f.shade;
    if (!(shade >= 0 && shade <= 0.8)) throw new Error('far: the shade is 0 to 0.8');
    const colors = Object.fromEntries(Object.entries(f.colors || {}).map(([a, b]) => [color(a), color(b)]).filter(([a, b]) => a !== 'none' && b !== 'none'));
    const views = Object.fromEntries(Object.entries(f.views || {}).map(([v, on]) => [v, !!on]));
    if (parts.length || Object.keys(colors).length || Object.keys(views).length || shade !== SHADE) out.far = { parts, shade, ...(Object.keys(views).length ? { views } : {}), ...(Object.keys(colors).length ? { colors } : {}) };
  }
  return out;
}
// Whether a view shades its far side: its own rule, else whether it has one. Seen
// from the front, the back or straight above, neither side is farther.
const FACING = new Set(['front', 'back', 'down', 'up']);
// rules: the project's (rules.js).
const shadesView = (far, v, rules) => (far && far.views && far.views[v] !== undefined ? !!far.views[v] : rules && rules.shade && rules.shade[v] !== undefined ? rules.shade[v] : !FACING.has(require('./viewkinds').kindOf(v)));
// A character's colour slots (edits/paint.json), {} when none.
function slotsOf(ch) {
  try {
    return validate(require('./partdoc').get(require('path').dirname(ch.rig), 'paint')).slots || {};
  } catch (e) { return {}; }
}
const farOf = (ch) => { try { return validate(require('./partdoc').get(require('path').dirname(ch.rig), 'paint')).far || null; } catch (e) { return null; } };
// CSS for the slots: each covered colour, wherever it's a fill or an outline,
// takes its slot's property (falling back to itself).
// far: the far side's setting; its colours take the slot's far property.
function slotCss(prefix, slots, far = null) {
  const out = [];
  for (const [name, sl] of Object.entries(slots)) sl.colors.forEach((c, i) => {
    const v = `var(--rk-c-${name}-${i}, ${c})`;
    const stop = (d, to) => `.${prefix} [stop-color="${d}" i]{stop-color:${to}}`;
    out.push(stop(c, v), `.${prefix} [fill="${c}" i]{fill:${v}}`, `.${prefix} [stroke="${c}" i]{stroke:${v}}`);
    for (const f of farColors(sl, i, far)) out.push(stop(f, `var(--rk-c-${name}-${i}-far, ${f})`), `.${prefix} [fill="${f}" i]{fill:var(--rk-c-${name}-${i}-far, ${f})}`, `.${prefix} [stroke="${f}" i]{stroke:var(--rk-c-${name}-${i}-far, ${f})}`);
  });
  return out.join('\n');
}
// What a slot's colour is on the far side: as drawn there, and as the build shades it.
const shadeIn = (far, c) => ((far && far.colors) || {})[c] || farther(c, far ? far.shade : SHADE);
const farColors = (sl, i, far) => [...new Set([(sl.far || [])[i], far && far.parts.length ? shadeIn(far, sl.colors[i]) : null].filter((f) => f && !sl.colors.includes(f)))];
// Each look's far colours: the ones it names, else its near ones darkened.
function farLooks(sl, far) {
  if (!sl.colors.some((c, i) => farColors(sl, i, far).length)) return null;
  return Object.fromEntries(Object.entries(sl.options).map(([o, l]) => [o, sl.colors.map((c, i) => ((sl.farOptions || {})[o] || [])[i] || (!l[i] || l[i] === c ? null : farther(l[i], far ? far.shade : SHADE)))]));
}
const none = (p) => !p || (!(p.far && p.far.parts.length && (p.far.shade || p.far.colors)) && (!p.palette || !Object.keys(p.palette).length) && (!p.paths || !Object.keys(p.paths).length));

// A rig's paintable paths: {runFile: [{i, fill, stroke, width, alpha, part, look?}]}
// (look: a shape variant's option, partedits.js; part is then the part it varies).
// For naming a path (the shape editor's guess): its pieces, its box's area, its name.
function shapeInfo(s) {
  const xs = [], ys = [];
  for (const p of s.paths || []) for (const q of [p.start, ...p.segs.map((g) => g.p)]) if (q) { xs.push(q[0]); ys.push(q[1]); }
  const area = xs.length ? +((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))).toFixed(2) : 0;
  return { subs: (s.paths || []).length, area, ...(s.name ? { name: s.name } : {}) };
}
function list(rig) {
  const out = {};
  for (const [file, run] of require('./partedits').runsOf(rig)) {
    out[file] = run.node.children.slice(run.from, run.to).filter((s) => !s.maskName).map((s, i) => ({ i, part: run.node.variant && run.parent ? run.parent.name : run.node.name, ...(run.node.variant && run.node.variant.option !== 'drawn' ? { look: run.node.variant.option } : {}), fill: norm(s.paint && s.paint.fill), ...(s.paint && s.paint.gradient ? { gradient: s.paint.gradient } : {}), stroke: norm(s.paint && s.paint.stroke), width: (s.paint && s.paint.width) || 0, ...(s.paint && s.paint.alpha != null ? { alpha: s.paint.alpha } : {}), ...shapeInfo(s) }));
  }
  return out;
}

// Whether a path is still drawn as it was when it was painted.
const stands = (e, p) => !e.was || (same(e.was.fill, p.fill) && same(e.was.stroke, p.stroke) && sameWidth(e.was.width, p.stroke ? p.width : 0));
// A path's width and height (rig units): a gradient runs across them.
const sizeOf = (run, i) => require('./svg').boxOf(run.node.children.slice(run.from, run.to).filter((s) => !s.maskName)[i]).slice(2);
// The path edits that show, for the Parts stage: {run: {i: {fill, stroke, width (stage px)}}}.
function shown(rig, paint) {
  const out = {}, drawn = Object.keys(paint.paths || {}).length ? list(rig) : {}, runs = drawn && require('./partedits').runsOf(rig);
  for (const [file, byI] of Object.entries(paint.paths || {})) for (const [i, e] of Object.entries(byI)) {
    const p = (drawn[file] || [])[+i]; if (!p || !stands(e, p)) continue;
    const k = ((rig.views_meta || {})[runs.get(file).view] || {}).scale || 1, { fill, stroke, width, gradient } = e;
    (out[file] = out[file] || {})[i] = { ...(gradient ? { gradient, box: sizeOf(runs.get(file), +i) } : fill ? { fill } : {}), ...(stroke ? { stroke } : {}), ...(width !== undefined ? { width: +(width / k).toFixed(3) } : stroke && stroke !== 'none' && !p.stroke ? { width: +(1 / k).toFixed(3) } : {}) };
  }
  return out;
}

// The rig with the paint edits applied (a copy). warn(message) for skipped ones.
function apply(rig, paint, warn = () => {}, rules = null) {
  if (none(paint)) return rig;
  const out = JSON.parse(JSON.stringify(rig));
  const runs = require('./partedits').runsOf(out);
  // The path edits, checked against the paint as drawn (before the palette).
  const targets = [];
  for (const [file, byI] of Object.entries(paint.paths || {})) {
    const run = runs.get(file);
    if (!run) { warn(`edits/paint.json: "${file}" isn't a part of this rig any more; its paint is skipped`); continue; }
    const shapes = run.node.children.slice(run.from, run.to).filter((s) => !s.maskName);
    for (const [i, e] of Object.entries(byI)) {
      const s = shapes[+i];
      if (!s) { warn(`edits/paint.json: ${file} has no path ${i} now (it has ${shapes.length}); skipped`); continue; }
      const p = s.paint || {};
      if (!stands(e, p)) {
        warn(`edits/paint.json: ${file} path ${i} was drawn differently when it was painted (draw.py changed?); skipped. morshed parts <char> paint ${file} ${i} --clear drops it`);
        continue;
      }
      targets.push([s, e]);
    }
  }
  // The palette, on every painted shape.
  const pal = paint.palette || {};
  if (Object.keys(pal).length) {
    const walk = (n) => {
      if (n.kind !== 'part') { if (!n.maskName && n.paint) for (const k of ['fill', 'stroke']) { const c = norm(n.paint[k]); if (c && pal[c]) n.paint[k] = pal[c] === 'none' ? null : pal[c]; } return; }
      n.children.forEach(walk);
    };
    Object.values(out.views).forEach(walk);
  }
  for (const [s, e] of targets) {
    s.paint = { ...(s.paint || {}) };
    if (e.fill) { s.paint.fill = e.fill === 'none' ? null : e.fill; delete s.paint.gradient; }
    if (e.gradient) { s.paint.fill = e.gradient.stops[0].color; s.paint.gradient = e.gradient; }
    if (e.stroke) s.paint.stroke = e.stroke === 'none' ? null : e.stroke;
    if (e.width !== undefined) s.paint.width = e.width;
    if (s.paint.stroke && !s.paint.width) s.paint.width = 1; // a new outline needs a width
    if (!s.paint.stroke) s.paint.width = 0;
  }
  // The far side last: the colours it has by now, darker, on each far part and all that hangs from it.
  if (paint.far && paint.far.parts.length) {
    const want = new Set(paint.far.parts), seen = new Set();
    const walk = (n, inFar, on) => {
      if (n.kind !== 'part') { if (inFar && on && !n.maskName && n.paint) { if (n.paint.gradient) n.paint = { ...n.paint, gradient: G.map(n.paint.gradient, (c) => shadeIn(paint.far, c)) }; for (const k of ['fill', 'stroke']) { const c = norm(n.paint[k]); if (c && HEX.test(c)) { n.paint = { ...n.paint, [k]: shadeIn(paint.far, c) }; } } } return; }
      if (want.has(n.name)) seen.add(n.name);
      n.children.forEach((c) => walk(c, inFar || want.has(n.name) || want.has(n.follows), on));
    };
    Object.entries(out.views).forEach(([v, r]) => walk(r, false, shadesView(paint.far, v, rules)));
    for (const p of want) if (!seen.has(p)) warn(`edits/paint.json: far: "${p}" isn't a part of this rig any more; skipped`);
  }
  return out;
}

module.exports = { shown, shadesView, SHADE, farther, farOf, farLooks, slotsOf, slotCss, color, validate, apply, list, none };
