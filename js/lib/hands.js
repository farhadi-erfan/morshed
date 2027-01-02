// Hands: for each arm, a hand part with its own wrist joint (handL, handR; sHandF,
// sHandN from the side), and the shapes it can take (open, fist, point, hold), each
// with a back and a palm, drawn at the end of the forearm as added parts (edits/parts.json), so they can be redrawn,
// moved and recoloured like any other, in one expression group per hand
// (handL, handR). A shape is picked; the side that shows follows the forearm by
// itself (the group's "turn", worked out in states.js): a hand hanging down
// shows its back, a raised one its palm, like a person facing us. An
// animation that picks a side keeps its pick.
'use strict';
const fs = require('fs');
const path = require('path');
const PE = require('./partedits');
const R = require('./reach');

// One hand, pointing down from the wrist at (0, 0), as long as 1, its thumb at
// +x. The line is open at the wrist, so the hand runs into the arm.
const LINE = 'M -0.22 0 C -0.30 0.12 -0.44 0.20 -0.44 0.42 L -0.46 0.78 C -0.46 0.98 -0.20 0.98 -0.19 0.78 L -0.17 0.60 L -0.17 0.86 C -0.16 1.06 0.12 1.06 0.12 0.86 L 0.12 0.60 L 0.14 0.80 C 0.15 0.98 0.42 0.97 0.41 0.76 L 0.40 0.50 C 0.50 0.56 0.60 0.62 0.68 0.68 C 0.80 0.76 0.94 0.62 0.84 0.50 L 0.50 0.16 C 0.40 0.06 0.28 0.05 0.22 0';
const MARKS = {
  back: ['M -0.36 0.48 Q -0.31 0.43 -0.26 0.47', 'M -0.08 0.46 Q -0.03 0.41 0.02 0.45', 'M 0.20 0.45 Q 0.25 0.40 0.30 0.44'], // knuckles
  palm: ['M 0.30 0.14 C 0.10 0.20 0.06 0.36 0.16 0.50', 'M -0.30 0.40 Q -0.10 0.30 0.02 0.42'], // the thumb's pad, the palm's line
};
// The shapes a hand can take, each with its lines on the back and on the palm side.
const SHAPES = {
  open: { label: 'Open', line: LINE, ...MARKS },
  fist: { label: 'Fist', line: 'M -0.22 0 C -0.30 0.10 -0.42 0.18 -0.43 0.36 C -0.47 0.50 -0.46 0.67 -0.33 0.70 C -0.27 0.77 -0.14 0.78 -0.08 0.72 C -0.02 0.78 0.12 0.78 0.17 0.71 C 0.29 0.75 0.41 0.69 0.41 0.55 C 0.52 0.46 0.50 0.28 0.41 0.18 C 0.35 0.08 0.28 0.05 0.22 0',
    back: ['M -0.25 0.53 L -0.23 0.68', 'M -0.03 0.53 L -0.02 0.70', 'M 0.18 0.52 L 0.18 0.68'],
    palm: ['M 0.44 0.26 C 0.26 0.26 0.06 0.32 -0.08 0.42 C -0.16 0.50 -0.04 0.58 0.06 0.53 C 0.20 0.46 0.32 0.46 0.44 0.46', 'M -0.25 0.50 L -0.24 0.68', 'M -0.03 0.58 L -0.02 0.70'] },
  point: { label: 'Pointing', line: 'M -0.22 0 C -0.30 0.10 -0.42 0.18 -0.43 0.36 C -0.47 0.50 -0.46 0.67 -0.33 0.70 C -0.27 0.77 -0.14 0.78 -0.08 0.72 C -0.02 0.77 0.07 0.77 0.12 0.72 L 0.13 1.02 C 0.14 1.21 0.41 1.20 0.41 1.01 L 0.41 0.55 C 0.52 0.46 0.50 0.28 0.41 0.18 C 0.35 0.08 0.28 0.05 0.22 0',
    back: ['M -0.25 0.53 L -0.23 0.68', 'M -0.03 0.53 L -0.02 0.70', 'M 0.13 0.50 L 0.12 0.72'],
    palm: ['M 0.44 0.26 C 0.26 0.26 0.04 0.34 -0.10 0.44 C -0.18 0.52 -0.06 0.60 0.04 0.55 C 0.16 0.48 0.28 0.48 0.40 0.48', 'M -0.25 0.52 L -0.24 0.68', 'M 0.12 0.56 L 0.12 0.72'] },
  hold: { label: 'Holding', line: 'M -0.22 0 C -0.34 0.12 -0.47 0.26 -0.45 0.52 C -0.43 0.80 -0.20 0.98 0.10 0.96 C 0.36 0.95 0.55 0.86 0.54 0.72 C 0.53 0.58 0.38 0.56 0.26 0.63 C 0.10 0.70 -0.08 0.66 -0.10 0.52 C -0.11 0.40 0.04 0.37 0.18 0.42 C 0.32 0.47 0.50 0.48 0.55 0.37 C 0.60 0.24 0.42 0.10 0.22 0',
    back: ['M -0.31 0.66 C -0.20 0.79 0.02 0.83 0.20 0.80', 'M -0.38 0.46 Q -0.33 0.42 -0.28 0.46'],
    palm: ['M 0.32 0.15 C 0.16 0.18 0.06 0.26 0.02 0.38', 'M -0.20 0.60 C -0.14 0.74 0.02 0.80 0.20 0.78'] },
};
// The same without fingers: a mitten with a thumb. Its back is plain; its palm has a crease,
// or the thumb across it. It can't point.
const MITTS = {
  open: { label: 'Open', line: 'M -0.22 0 C -0.32 0.12 -0.45 0.24 -0.45 0.48 C -0.46 0.80 -0.30 0.99 -0.03 0.99 C 0.25 0.99 0.41 0.82 0.41 0.60 C 0.42 0.54 0.47 0.54 0.51 0.58 C 0.59 0.67 0.71 0.74 0.81 0.67 C 0.92 0.59 0.88 0.47 0.80 0.40 L 0.50 0.14 C 0.40 0.05 0.28 0.04 0.22 0',
    back: [], palm: ['M 0.30 0.15 C 0.10 0.22 0.06 0.40 0.18 0.55'] },
  fist: { label: 'Fist', line: 'M -0.22 0 C -0.34 0.08 -0.47 0.22 -0.46 0.42 C -0.45 0.64 -0.26 0.77 0.00 0.77 C 0.27 0.77 0.46 0.64 0.46 0.41 C 0.46 0.22 0.34 0.08 0.22 0',
    back: [], palm: ['M 0.44 0.27 C 0.24 0.23 0.00 0.29 -0.12 0.39 C -0.20 0.49 -0.06 0.57 0.06 0.53 C 0.20 0.49 0.34 0.49 0.45 0.49'] },
  hold: { label: 'Holding', line: SHAPES.hold.line, back: [], palm: ['M 0.32 0.15 C 0.16 0.18 0.06 0.26 0.02 0.38'] },
};
// Simpler still, a round paddle with no thumb: a puppet's or a doll's hand.
const ROUNDS = {
  open: { label: 'Open', line: 'M -0.24 0 C -0.32 0.14 -0.42 0.34 -0.42 0.60 C -0.42 0.88 -0.25 1.05 0.00 1.05 C 0.25 1.05 0.42 0.88 0.42 0.60 C 0.42 0.34 0.32 0.14 0.24 0',
    back: [], palm: ['M 0.27 0.34 C 0.06 0.37 -0.02 0.53 0.07 0.72'] },
  fist: { label: 'Fist', line: MITTS.fist.line, back: [], palm: ['M -0.26 0.44 C -0.10 0.55 0.12 0.55 0.28 0.44'] },
  hold: { ...MITTS.hold },
};
const STYLES = { fingers: SHAPES, fingerless: MITTS, round: ROUNDS };
const SIDED = ['back', 'palm'];
// An open hand's sides keep their plain names (a project may pick them already).
const artOf = (shape, side) => (shape === 'open' ? side : `${shape}-${side}`);
// The wrist: the round end the hand turns on, so a bent hand stays joined to its arm.
const WRIST = 'M -0.22 0 C -0.22 -0.16 0.22 -0.16 0.22 0 C 0.24 0.16 -0.24 0.16 -0.22 0';
const NAMES = { handL: 'Left hand', handR: 'Right hand' };
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const place = (d, map) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => map(+x, +y).map(f1).join(' '));

// The creases' colour: the arm's line, or a lighter shade of the hand where that line wouldn't show (a dark hand).
function creaseOf(fill, ink) {
  const rgb = (c) => { const h = String(c).replace('#', ''), x = h.length < 6 ? h.replace(/./g, '$&$&') : h; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
  const a = rgb(fill), b = rgb(ink), lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  if ([...a, ...b].some(Number.isNaN) || Math.abs(lum(a) - lum(b)) > 40) return ink;
  return `#${a.map((v, i) => Math.round(v + ([255, 225, 195][i] - v) * 0.34).toString(16).padStart(2, '0')).join('')}`;
}

// The arms of each view: [{view, hand: 'L'|'R', fore, arm, kind}] by the parts' names (mocap.js roles).
function armsOf(rig, kindOf) {
  const M = require('./mocap'), out = [];
  for (const [view, root] of Object.entries(rig.views)) {
    const list = [];
    const walk = (n, parent) => { if (n.kind !== 'part') return; list.push({ name: n.name, parent, pivot: n.pivot }); n.children.forEach((c) => walk(c, n.name)); };
    walk(root, null);
    const roles = M.mapParts(list, {}), geo = R.geometry(root);
    for (const s of ['L', 'R']) {
      const find = (r) => Object.keys(roles).find((p) => roles[p].role === r && roles[p].side === s);
      const arm = find('arm'), fore = find('forearm');
      const g = arm && fore ? R.armOf(geo, arm, fore) : null;
      // From the side it's the near and the far arm: the near one is the right, as in every animation (viewkinds.js F2S).
      const nf = /([NF])$/.exec(arm || '');
      if (g) out.push({ view, hand: nf ? (nf[1] === 'N' ? 'R' : 'L') : s, near: nf ? nf[1] === 'N' : s === 'L', fore, arm, g, kind: kindOf(view), own: Object.keys(roles).find((p) => roles[p].role === 'hand' && list.some((x) => x.name === p && x.parent === fore) && !/string/i.test(p)) || null });
    }
  }
  return out;
}

// Which side shows with the arm down and up, and which way each side's thumb
// points with the arm down (1: screen right). A side view faces right: the
// near hand is seen from its back, the far one from its palm, thumbs forward.
function looks({ kind, hand, near = hand === 'L' }) {
  const inward = hand === 'L' ? 1 : -1;
  if (['side', 'downQuarter', 'upQuarter'].includes(kind)) { return near ? { down: 'back', up: 'back', thumb: { back: 1, palm: -1 } } : { down: 'palm', up: 'palm', thumb: { palm: 1, back: -1 } }; }
  if (kind === 'back' || kind === 'up') return { down: 'palm', up: 'back', thumb: { palm: inward, back: -inward } };
  return { down: 'back', up: 'palm', thumb: { back: inward, palm: -inward } };
}

// The hand already drawn at the end of an arm, cut off at the wrist: the new one replaces it.
// What was there is kept with the hand, and comes back when the hands are taken out.
function cutDrawn(charDir, pe, file, wrist, dir, half) {
  const e = pe.parts[file], drawn = path.join(charDir, 'parts', `${file}.svg`);
  if (e && (e.add || e.split || e.variant || e.keyOf)) return null;
  const mine = !!(e && e.shapes), src = mine ? PE.svgOf(charDir, file) : drawn;
  if (!fs.existsSync(src)) return null;
  const svg = fs.readFileSync(src, 'utf8'), box = ((/viewBox="([^"]+)"/.exec(svg) || [])[1] || '').split(/\s+/).map(Number);
  if (box.length !== 4 || box.some(Number.isNaN)) return null;
  // Stage pixels to the drawing's own, for a part that was moved by hand.
  const m = e && e.layout ? PE.moveOf(e) : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, det = m.a * m.d - m.b * m.c;
  const back = ([x, y]) => [(m.d * (x - m.e) - m.c * (y - m.f)) / det, (m.a * (y - m.f) - m.b * (x - m.e)) / det];
  const W = back(wrist), T = back([wrist[0] + dir[0], wrist[1] + dir[1]]), D = [T[0] - W[0], T[1] - W[1]];
  const { cutSvg } = require('./cutpath'), along = (p) => ((p[0] - W[0]) * D[0] + (p[1] - W[1]) * D[1]) / (D[0] ** 2 + D[1] ** 2), across = (p) => ((p[1] - W[1]) * D[0] - (p[0] - W[0]) * D[1]) / (D[0] ** 2 + D[1] ** 2);
  const past = cutSvg(svg, along); if (!past) return null;
  // A wide arm narrows to the wrist first, in two steps a side, so nothing sticks out beside the hand.
  let out = svg;
  for (const side of [1, -1]) for (const [w, slope] of [[half, 0.45], [half * 0.72, 1.3]]) out = cutSvg(out, (p) => side * across(p) - w + slope * along(p), true) || out;
  out = cutSvg(out, along) || out;
  fs.mkdirSync(path.dirname(PE.svgOf(charDir, file)), { recursive: true }); fs.writeFileSync(PE.svgOf(charDir, file), out);
  const h = PE.drawnHash(charDir, file);
  pe.parts[file] = { ...(e || {}), base: (e && e.base) || box, shapes: true, ...(h ? { drawn: (mine && e.drawn) || h } : {}) };
  return { part: file, now: PE.hashOf(out), ...(mine ? { was: svg } : {}) };
}
function uncut(charDir, pe, c) {
  const f = PE.svgOf(charDir, c.part), e = pe.parts[c.part];
  if (!e || !e.shapes || !fs.existsSync(f) || PE.hashOf(fs.readFileSync(f, 'utf8')) !== c.now) return; // drawn on since: it stays as it is
  if (c.was) return void fs.writeFileSync(f, c.was);
  fs.rmSync(f, { force: true }); delete e.shapes; delete e.drawn; if (!e.layout) delete pe.parts[c.part];
}

// Draw them. style: fingers, fingerless (a mitten) or round (no thumb). wrist: the arm ends at its wrist (no drawn hand to cover), so the hand starts there. size: times the usual (an arm's own proportions). color: the fill,
// else the arm's end's. -> {added: [part names], groups: {handL: ...}}
function add(cfg, ch, { size = 1, color = null, wrist: atEnd = false, style = 'fingers' } = {}) {
  const SHAPES = STYLES[style]; if (!SHAPES) throw new Error(`hands come ${Object.keys(STYLES).join(', ')}`);
  const C = require('./config'), E = require('./edits'), VK = require('./viewkinds');
  const charDir = path.dirname(ch.rig);
  const rig = C.readRig(ch, { far: false }), setup = C.setupFor(cfg, ch);
  if (!rig.views_meta) throw new Error('this character was drawn by an old morshed: run its drawing code again first');
  const arms = armsOf(rig, (v) => VK.kindOf(v, setup.viewKinds || {}));
  if (!arms.length) throw new Error(`${ch.name} has no arm with a forearm to put a hand on (parts named like armL and foreL, or sArmN and sForeN)`);
  const pe = PE.read(charDir), ex = E.read(ch, 'expressions'), taken = require('./states').partsOf(rig);
  const added = [], groups = {}, svgs = {}, named = {};
  for (const a of arms) {
    const { view, hand, fore, g } = a, group = `hand${hand}`, look = looks(a);
    const m = rig.views_meta[view], k = m.scale;
    const stage = (p) => [(p[0] - m.at[0]) / k + m.feet[0], (p[1] - m.at[1]) / k + m.feet[1]];
    const S0 = stage(g.S), E0 = stage(g.E), H = stage(g.H), up = Math.hypot(E0[0] - S0[0], E0[1] - S0[1]);
    let b = Math.hypot(H[0] - E0[0], H[1] - E0[1]), dir = [(H[0] - E0[0]) / b, (H[1] - E0[1]) / b]; // down the forearm
    // An arm of one piece that ends in a short stub: the stub already turns at the wrist, so it's the hand.
    const stub = b < up * 0.45; if (stub) { dir = [(E0[0] - S0[0]) / up, (E0[1] - S0[1]) / up]; b = up * 0.75; }
    const L = b * 0.78 * size, back = stub ? -0.12 : atEnd ? 0.14 : 0.72, end = stub ? E0 : H, wrist = [end[0] - dir[0] * L * back, end[1] - dir[1] * L * back];
    const paint = endPaint(rig.views[view], fore, g.H, k, m.stroke_scale || 1);
    const fill = color || paint.fill, w = paint.width;
    // The hand itself: a part of its own at the wrist (the character's, if it draws one), and its shapes hang from it.
    let wristPart = stub ? fore : a.own;
    if (stub) named[fore] = `${{ L: 'Left', R: 'Right', N: 'Near', F: 'Far' }[(/([LRNF])$/.exec(fore) || [0, hand])[1]]} hand`;
    if (!wristPart) {
      wristPart = /fore/i.test(fore) ? fore.replace(/fore/i, (x) => (x[0] === 'F' ? 'Hand' : 'hand')) : `${fore}_hand`;
      if (taken[wristPart] || pe.parts[wristPart]) throw new Error(`${ch.name} has a part called "${wristPart}" already`);
      const at = (x, y) => [wrist[0] + (dir[1] * x + dir[0] * y) * L, wrist[1] + (-dir[0] * x + dir[1] * y) * L], r = L * 0.24 + 1;
      pe.parts[wristPart] = { add: { parent: fore, pivot: wrist.map((v) => +v.toFixed(1)) }, view, base: [wrist[0] - r, wrist[1] - r, 2 * r, 2 * r].map((v) => +v.toFixed(1)), shapes: true };
      svgs[wristPart] = `<svg xmlns="http://www.w3.org/2000/svg" width="${f1(2 * r)}" height="${f1(2 * r)}" viewBox="${[wrist[0] - r, wrist[1] - r, 2 * r, 2 * r].map(f1).join(' ')}"><path d="${place(WRIST, at)} Z" fill="${fill}"/></svg>`;
      added.push(wristPart);
    }
    // A little past the wrist, under the new hand. (--wrist: the arm has no hand to cut.)
    const cut = atEnd ? [] : [fore, ...(a.own && !stub ? [a.own] : [])].flatMap((n) => filesOf(charDir, n)).map((n) => cutDrawn(charDir, pe, n, [wrist[0] + dir[0] * L * 0.1, wrist[1] + dir[1] * L * 0.1], dir, L * 0.24)).filter(Boolean);
    for (const shape of Object.keys(SHAPES)) for (const side of SIDED) {
      const S = SHAPES[shape], opt = artOf(shape, side), name = `${fore}_${opt.replace('-', '_')}`;
      if (taken[name] || pe.parts[name]) throw new Error(`${ch.name} has "${name}" already: its hands are there (morshed parts ${ch.name} hands remove takes them out)`);
      const t = look.thumb[side];
      const map = (x, y) => [wrist[0] + (dir[1] * x * t + dir[0] * y) * L, wrist[1] + (-dir[0] * x * t + dir[1] * y) * L];
      const d = place(S.line, map);
      const pts = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((q) => [+q[1], +q[2]]);
      const x0 = Math.min(...pts.map((p) => p[0])) - w, y0 = Math.min(...pts.map((p) => p[1])) - w, x1 = Math.max(...pts.map((p) => p[0])) + w, y1 = Math.max(...pts.map((p) => p[1])) + w;
      const box = [x0, y0, x1 - x0, y1 - y0].map((v) => +v.toFixed(1));
      const line = (q, n, c = paint.ink) => `<path d="${q}" fill="none" stroke="${c}" stroke-width="${+n.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      svgs[name] = `<svg xmlns="http://www.w3.org/2000/svg" width="${box[2]}" height="${box[3]}" viewBox="${box.join(' ')}"><path d="${d} Z" fill="${fill}"/>${line(d, w)}${S[side].map((q) => line(place(q, map), w * 0.6, creaseOf(fill, paint.ink))).join('')}</svg>`;
      pe.parts[name] = { add: { parent: wristPart, pivot: wrist.map((v) => +v.toFixed(1)), ...(opt === 'back' ? {} : { opacity: 0 }) }, group, option: opt, view, base: box, shapes: true };
      added.push(name);
      const G = (groups[group] = groups[group] || { default: 'open', options: Object.fromEntries([...Object.keys(SHAPES), ...Object.keys(SHAPES).flatMap((x) => SIDED.map((y) => artOf(x, y)))].map((o) => [o, []])), sides: Object.fromEntries(Object.keys(SHAPES).map((x) => [x, { back: artOf(x, 'back'), palm: artOf(x, 'palm') }])), turn: [], made: { style, size, ...(color ? { color } : {}), ...(atEnd ? { wrist: true } : {}) } });
      G.options[opt].push(name);
      if (side === 'back') G.options[shape].push(name); // how it's drawn until the arm says which side
    }
    groups[group].turn.push({ part: fore, hand: wristPart, tip: `${fore}_back`, down: look.down, up: look.up, ...(cut.length ? { cut } : {}) });
  }
  for (const g of Object.keys(groups)) if (ex[g] || (setup.switches || {})[g]) throw new Error(`${ch.name} has an expression called ${g} already`);
  for (const [n, svg] of Object.entries(svgs)) { fs.mkdirSync(path.dirname(PE.svgOf(charDir, n)), { recursive: true }); fs.writeFileSync(PE.svgOf(charDir, n), svg); }
  PE.write(charDir, pe);
  E.write(ch, 'expressions', { ...ex, ...groups });
  // Their names in the studio, unless the character has its own.
  const labels = E.read(ch, 'labels'), own = (labels._ || {}).expressions || {}, ownO = (labels._ || {}).options || {};
  const words = Object.fromEntries(Object.entries(SHAPES).flatMap(([k, v]) => [[k, v.label], ...SIDED.map((x) => [artOf(k, x), `${v.label}, ${x}`])]));
  E.write(ch, 'labels', { ...named, ...labels, _: { ...labels._, expressions: { ...Object.fromEntries(Object.keys(groups).map((g) => [g, NAMES[g]])), ...own }, options: { ...Object.fromEntries(Object.keys(groups).map((g) => [g, words])), ...ownO } } });
  return { added, groups };
}

// How a character's hands were made ({style, size, color?, wrist?}), or null without any.
function madeOf(ch) {
  const d = Object.values(require('./edits').read(ch, 'expressions')).find((g) => Array.isArray(g.turn));
  return d ? { style: 'fingers', size: 1, ...d.made } : null;
}

// Draw them again another way (fingerless, bigger), the animations as they are: the shapes
// they pick and the wrists they turn. Changes made to the hands' drawings go with them.
// -> {added, groups, missing: {animation: [shapes it picks that these hands don't have]}}
function restyle(cfg, ch, how) {
  const E = require('./edits'), charDir = path.dirname(ch.rig), was = madeOf(ch);
  if (!was) throw new Error(`${ch.name} has no hands made here`);
  const want = { ...was, ...Object.fromEntries(Object.entries(how).filter(([, v]) => v !== undefined && v !== null)) };
  if (!STYLES[want.style]) throw new Error(`hands come ${Object.keys(STYLES).join(', ')}`);
  const poses = JSON.parse(JSON.stringify(E.read(ch, 'poses'))), order = PE.read(charDir).order, usual = Object.fromEntries(Object.entries(E.read(ch, 'expressions')).filter(([, g]) => Array.isArray(g.turn)).map(([n, g]) => [n, g.default]));
  const { removed } = remove(cfg, ch), r = add(cfg, ch, want);
  E.write(ch, 'poses', poses);
  if (order) { const pe = PE.read(charDir), lost = removed.filter((n) => !r.added.includes(n)); pe.order = order.filter((n) => !lost.includes(String(n).split('|').pop())); PE.write(charDir, pe); }
  const ex = E.read(ch, 'expressions'); for (const [g, o] of Object.entries(usual)) if (ex[g] && ex[g].options[o]) ex[g].default = o; E.write(ch, 'expressions', ex);
  const missing = {};
  for (const [n, e] of Object.entries(poses)) for (const g of Object.keys(r.groups)) for (const o of [].concat((e.switches || {})[g] || []).map((k) => k.v || k)) if (!r.groups[g].options[o]) (missing[n] = [...new Set([...(missing[n] || []), o.split('-')[0]])]);
  return { ...r, missing };
}

// A part's drawings, as the drawing code wrote them: foreL, foreL-2…
function filesOf(charDir, part) {
  try { return fs.readdirSync(path.join(charDir, 'parts')).map((f) => /^(.+)\.svg$/.exec(f)).filter((m) => m && (m[1] === part || new RegExp(`^${part}-\\d+$`).test(m[1]))).map((m) => m[1]); } catch (e) { return []; }
}

// Take them out again: the parts, their groups and any picks of them.
function remove(cfg, ch) {
  const E = require('./edits'), charDir = path.dirname(ch.rig);
  const ex = E.read(ch, 'expressions'), pe = PE.read(charDir), gone = [];
  for (const [g, d] of Object.entries(ex)) {
    if (!Array.isArray(d.turn)) continue;
    for (const p of Object.values(d.options).flat()) if (pe.parts[p] && pe.parts[p].add) { delete pe.parts[p]; fs.rmSync(PE.svgOf(charDir, p), { force: true }); gone.push(p); }
    for (const t of d.turn) if (t.hand && pe.parts[t.hand] && pe.parts[t.hand].add) { delete pe.parts[t.hand]; fs.rmSync(PE.svgOf(charDir, t.hand), { force: true }); gone.push(t.hand); }
    for (const c of d.turn.flatMap((t) => t.cut || [])) uncut(charDir, pe, c);
    delete ex[g];
    const labels = E.read(ch, 'labels'), names = (labels._ || {}).expressions;
    const opts = (labels._ || {}).options;
    if ((names && names[g]) || (opts && opts[g])) {
      if (names) delete names[g];
      if (opts) { delete opts[g]; if (!Object.keys(opts).length) delete labels._.options; }
      if (names && !Object.keys(names).length) delete labels._.expressions;
      if (!Object.keys(labels._).length) delete labels._;
      E.write(ch, 'labels', labels);
    }
    const lb = E.read(ch, 'labels'); let un = false; // a stub named a hand
    for (const t of d.turn) if (t.hand === t.part && / hand$/.test(lb[t.part] || '')) { delete lb[t.part]; un = true; }
    if (un) E.write(ch, 'labels', lb);
    const poses = E.read(ch, 'poses'); let hit = false;
    for (const [n, e] of Object.entries(poses)) {
      if (e.switches && e.switches[g] !== undefined) { delete e.switches[g]; if (!Object.keys(e.switches).length) delete e.switches; hit = true; }
      for (const p of gone) if (e.parts && e.parts[p]) { delete e.parts[p]; hit = true; }
      if (!Object.keys(e).length) delete poses[n];
    }
    if (hit) E.write(ch, 'poses', poses);
  }
  if (!gone.length) throw new Error(`${ch.name} has no hands made here`);
  if (pe.order) pe.order = pe.order.filter((n) => !gone.includes(String(n).split('|').pop()));
  PE.write(charDir, pe); E.write(ch, 'expressions', ex);
  return { removed: gone };
}

// The colours at the arm's end: the filled shape that reaches the tip, and the
// arm's line, in stage pixels.
function endPaint(root, fore, tip, k, ss) {
  let node = null; const walk = (n) => { if (n.kind !== 'part') return; if (n.name === fore) node = n; n.children.forEach(walk); }; walk(root);
  const out = { fill: '#F6F1E6', ink: '#28323C', width: 5 };
  // Of the shapes that are more than a detail (a line of grain, a worn spot) and
  // reach about as far as any, the one on top is what the hand looks like.
  const { areaOf } = require('./shades'), all = [], lines = [];
  const reachOf = (s) => { const q = (s.paths || []).flatMap((x) => [x.start, ...x.segs.map((y) => y.p)]); return q.length ? Math.hypot(Math.max(...q.map((x) => x[0])) - Math.min(...q.map((x) => x[0])), Math.max(...q.map((x) => x[1])) - Math.min(...q.map((x) => x[1]))) : 0; };
  for (const s of node.children) {
    const p = s.paint; if (!p || (p.alpha != null && p.alpha < 0.5)) continue; // a glaze isn't its colour
    if (!p.fill || p.fill === 'none') { if (p.stroke && p.width && !all.length) { out.ink = p.stroke; out.width = p.width / k / ss; } if (p.stroke && p.stroke !== 'none' && p.width) lines.push({ p, long: reachOf(s) }); continue; }
    const pts = (s.paths || []).flatMap((q) => [q.start, ...q.segs.map((x) => x.p)]).filter(Boolean);
    all.push({ p, size: areaOf(s), d: Math.min(Infinity, ...pts.map((q) => Math.hypot(q[0] - tip[0], q[1] - tip[1]))), span: reachOf(s), long: Math.max(0, ...pts.map((q) => Math.hypot(q[0] - tip[0], q[1] - tip[1]))) });
  }
  const big = Math.max(0, ...all.map((x) => x.size)), main = all.filter((x) => x.size >= big * 0.25), best = Math.min(...main.map((x) => x.d)), reach = Math.max(0, ...main.map((x) => x.long)) * 0.35;
  const top = main.filter((x) => x.d <= best + reach).pop();
  if (top) out.fill = top.p.fill;
  // The outline is the lowest shape's, or a line of its own drawn along most of the arm.
  const line = main.find((x) => x.p.stroke && x.p.stroke !== 'none' && x.p.width) || lines.filter((x) => x.long >= 0.6 * Math.max(0, ...main.map((y) => y.span))).sort((a, b) => b.p.width - a.p.width)[0];
  if (line) { out.ink = line.p.stroke; out.width = line.p.width / k / ss; }
  return out;
}

// Which side shows over a state, from the forearm's way: keys [{t, v}].
// turn: [{part, tip, down, up}]; world: (part, t) -> the part's turn in degrees.
// It changes past 20 degrees over or under level, so it doesn't flicker there.
function turnKeys(turn, { parts, inView, world }) {
  const x = turn.find((q) => parts[q.part] && parts[q.tip] && inView(q.part));
  if (!x) return null;
  if (x.up === x.down) return [{ t: 0, v: x.down }];
  const a = parts[x.part].pivot, b = parts[x.tip].pivot, rest = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const N = 60, keys = [];
  const LIM = Math.sin((20 * Math.PI) / 180);
  let up = null;
  for (let i = 0; i <= N; i++) {
    const y = Math.sin(((rest + world(x.part, i / N)) * Math.PI) / 180); // down: 1
    const was = up;
    up = y < -LIM ? true : y > LIM ? false : up === null ? y < 0 : up;
    if (up !== was) keys.push({ t: +(i / N).toFixed(4), v: up ? x.up : x.down });
  }
  return keys;
}

// A hand's picks (shapes, as keys) with the side each shows: the picks' times and the
// turn's, together. A side picked by name ("fist-palm") stays that side.
function sided(def, picks, turned) {
  const at = (ks, t, or) => { let v = or; for (const k of ks || []) if (k.t <= t + 1e-9) v = k.v; return v; };
  const out = [];
  for (const t of [...new Set([0, ...picks.map((k) => k.t), ...(turned || []).map((k) => k.t)])].sort((a, b) => a - b)) {
    const shape = at(picks, t, picks[0].v), s = def.sides[shape], v = s ? s[at(turned, t, 'back')] : shape;
    if (!out.length || out[out.length - 1].v !== v || t === 1) out.push({ t, v });
  }
  return out.every((k) => k.v === out[0].v) ? [out[0]] : out;
}

module.exports = { creaseOf, SHAPES, STYLES, madeOf, restyle, sided, add, remove, armsOf, looks, turnKeys };
