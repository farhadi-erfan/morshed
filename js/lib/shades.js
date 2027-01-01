// What the Colours window shows about a character: its colours by area (the hat's
// red and the shades drawn with it), its limbs in pairs (left and right, near and
// far), and which far colour goes with which near one where the drawing has both.
'use strict';
const P = require('./paint');

const rgb = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255);
function hsl(c) {
  const [r, g, b] = rgb(c), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const parts = (root, f) => { const walk = (n, up) => { if (n.kind !== 'part') return; f(n, up); n.children.forEach((c) => walk(c, n)); }; walk(root, null); };
const boxOf = (s) => { const xs = [], ys = []; for (const p of s.paths || []) for (const q of [p.start, ...p.segs.map((g) => g.p)]) if (q) { xs.push(q[0]); ys.push(q[1]); } return xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null; };

// How much paint a shape is: its real area, so a hundred thin strokes of grain aren't a board.
const areaOf = (s) => (s.paths ? s.paths.reduce((k, p) => { const q = [p.start, ...p.segs.map((g) => g.p)].filter(Boolean); let a = 0; q.forEach((v, i) => { const w = q[(i + 1) % q.length]; a += v[0] * w[1] - w[0] * v[1]; }); return k + Math.abs(a / 2); }, 0)
  : s.kind === 'ellipse' ? Math.PI * s.rx * s.ry : s.kind === 'rect' ? s.w * s.h : 0);

// Parts that run out of the picture (a puppet's strings): not what a colour is
// about, and a preview leaves them out.
function outside(rig) {
  const out = [], [w, h] = rig.box || [0, 0];
  if (!w || !h) return out;
  for (const root of Object.values(rig.views)) parts(root, (n) => {
    const bs = n.children.filter((c) => c.kind !== 'part' && !c.maskName).map(boxOf).filter(Boolean);
    if (!bs.length) return;
    const y0 = Math.min(...bs.map((b) => b[1])), y1 = Math.max(...bs.map((b) => b[3])), x0 = Math.min(...bs.map((b) => b[0])), x1 = Math.max(...bs.map((b) => b[2]));
    if (y1 - y0 > h * 0.9 && x1 - x0 < w * 0.25) out.push(n.name); // taller than the figure and thin
    else if (x1 - x0 > w * 1.5 && y1 - y0 < h * 0.25) out.push(n.name);
  });
  return out;
}

// Limbs in pairs: [{view, a, b, kind: 'sides' | 'depth', label, limb}]. sides: Left and
// Right (which is far is the person's to say); depth: Near and Far, as named.
function pairs(rig, labels) {
  const out = [], word = { Left: 'Right', Near: 'Far' };
  for (const [view, root] of Object.entries(rig.views)) {
    const byLabel = new Map();
    parts(root, (n) => byLabel.set((labels[n.name] || {}).label || n.name, n));
    for (const [l, n] of byLabel) {
      const m = /^(Left|Near) (.+)$/i.exec(l); if (!m) continue;
      const first = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), other = byLabel.get(`${word[first]} ${m[2]}`);
      if (!other || !n.children.some((c) => c.kind === 'part') || out.some((p) => p.view === view && (p.held.has(n.name) || p.held.has(other.name)))) continue;
      const held = new Set(); for (const r of [n, other]) parts(r, (x) => held.add(x.name));
      out.push({ view, a: n.name, b: other.name, kind: first === 'Left' ? 'sides' : 'depth', label: m[2][0].toUpperCase() + m[2].slice(1), held });
    }
  }
  return out.map(({ held, ...p }) => p);
}

// Near colour -> the far one drawn beside it, where a view draws near and far limbs in different colours.
function twins(rig, labels) {
  const votes = {};
  for (const root of Object.values(rig.views)) {
    const byLabel = new Map();
    parts(root, (n) => byLabel.set((labels[n.name] || {}).label || n.name, n));
    for (const [l, n] of byLabel) {
      const m = /^Near (.+)$/i.exec(l), far = m && byLabel.get(`Far ${m[1]}`); if (!far) continue;
      const own = (x) => x.children.filter((c) => c.kind !== 'part' && !c.maskName), a = own(n), b = own(far);
      for (let i = 0; i < Math.min(a.length, b.length); i++) for (const k of ['fill', 'stroke']) {
        const c = (a[i].paint || {})[k], d = (b[i].paint || {})[k];
        if (!/^#[0-9a-f]{6}$/i.test(c || '') || !/^#[0-9a-f]{6}$/i.test(d || '')) continue;
        const C = c.toLowerCase(), D = d.toLowerCase(), v = (votes[C] = votes[C] || {}); v[D] = (v[D] || 0) + 1;
      }
    }
  }
  const out = {};
  for (const [c, v] of Object.entries(votes)) { const [d] = Object.entries(v).sort((x, y) => y[1] - x[1])[0]; if (d !== c && hsl(d)[2] <= hsl(c)[2] + 0.02) out[c] = d; }
  // A colour that is itself some near colour isn't a far one.
  for (const [c, d] of Object.entries(out)) if (votes[d] && votes[d][d]) delete out[c];
  return out;
}

// The colours by area: [{main, colors, parts, label}], the biggest first. main: the
// colour a part shows most of on top; colors: it and the shades of it drawn with it.
function areas(rig, labels) {
  const skip = new Set(outside(rig)), far = new Set(Object.values(twins(rig, labels)));
  const mains = new Map(), used = {};
  for (const root of Object.values(rig.views)) parts(root, (n) => {
    if (skip.has(n.name)) return;
    const own = n.children.filter((c) => c.kind !== 'part' && !c.maskName && c.paint).map((c) => ({ c, fill: /^#[0-9a-f]{6}$/i.test(c.paint.fill || '') ? c.paint.fill.toLowerCase() : null, stroke: /^#[0-9a-f]{6}$/i.test(c.paint.stroke || '') ? c.paint.stroke.toLowerCase() : null, size: areaOf(c) }));
    const big = Math.max(0, ...own.filter((x) => x.fill).map((x) => x.size));
    const top = [...own].reverse().find((x) => x.fill && x.size >= big * 0.6) || own.find((x) => x.stroke);
    const main = top && (top.fill || top.stroke);
    for (const x of own) for (const c of [x.fill, x.stroke]) if (c) { const u = (used[c] = used[c] || {}); u[main] = (u[main] || 0) + 1; }
    if (!main || far.has(main)) return;
    const a = mains.get(main) || { main, parts: [], size: 0 };
    a.parts.push({ name: n.name, size: top.size }); a.size += top.size; mains.set(main, a);
  });
  // One colour, a hair apart in two parts, is one area.
  const list = [...mains.values()].sort((a, b) => b.size - a.size), out = [];
  for (const a of list) { const near = out.find((o) => rgb(o.main).every((v, i) => Math.abs(v - rgb(a.main)[i]) < 0.03)); if (near) { near.parts.push(...a.parts); (near.also = near.also || []).push(a.main); } else out.push(a); }
  const ofMain = new Map(out.flatMap((a) => [a.main, ...(a.also || [])].map((m) => [m, a])));
  for (const a of out) a.colors = [a.main, ...(a.also || [])];
  for (const [c, u] of Object.entries(used)) {
    if (ofMain.has(c) || far.has(c)) continue;
    const [m] = Object.entries(u).sort((x, y) => y[1] - x[1])[0], a = ofMain.get(m); if (!a) continue;
    const [h, s] = hsl(c), [H, S] = hsl(a.main);
    if ((S < 0.12 && s < 0.2) || (s > 0.05 && hueGap(h, H) < 28)) a.colors.push(c);
  }
  const name = (n) => ((labels[n] || {}).label || n).replace(/^(Left|Right|Near|Far) /i, '').replace(/^([^:]+): .+$/, '$1').replace(/^./, (x) => x.toUpperCase());
  return out.map((a) => { const list = a.parts.sort((x, y) => y.size - x.size).map((x) => x.name), names = [...new Set(list.map(name))]; return { main: a.main, colors: a.colors, parts: list, label: names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '') }; });
}

// All the window needs, and what's saved.
function look(ch) {
  const { readRig } = require('./config'), E = require('./edits');
  const rig = readRig(ch, { far: false }), saved = E.read(ch, 'paint'), labels = require('./labels').all(rig, E.read(ch, 'labels'));
  // The far side by each view's rule: the parts shaded, and which views shade.
  const home = require('./cli/anim-views').homes(rig), shaded = (v) => P.shadesView(saved.far, v, ch.rules), far = { shade: P.SHADE, colors: {}, ...(saved.far || {}) };
  far.parts = (far.parts || []).filter((n) => home[n] && shaded(home[n])); far.views = Object.fromEntries(Object.keys(rig.views).map((v) => [v, shaded(v)]));
  return { slots: saved.slots || {}, far, areas: areas(rig, labels), pairs: pairs(rig, labels), twins: twins(rig, labels), outside: outside(rig), views: Object.keys(rig.views) };
}

module.exports = { areaOf, look, areas, pairs, twins, outside, hsl };
