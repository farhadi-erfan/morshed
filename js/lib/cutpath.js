// A drawing cut off along a straight line: what's past the line goes, the curves kept stay
// the same curves. A filled outline is closed along the cut, with no line drawn there, so
// what's put over the cut (a hand, at a wrist) runs into it.
'use strict';
const { parse } = require('./pathdata');
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const f2 = (v) => +v.toFixed(2);

// far(p) > 0 past the line. One segment from a -> [{from, seg, out}] in order.
function pieces(a, g, far) {
  const at = (t) => { if (!g.c1) return mix(a, g.p, t); const u = mix(a, g.c1, t), v = mix(g.c1, g.c2, t), w = mix(g.c2, g.p, t); return mix(mix(u, v, t), mix(v, w, t), t); };
  const cuts = [], N = g.c1 ? 24 : 1;
  for (let i = 0; i < N; i++) {
    let lo = i / N, hi = (i + 1) / N; const s = far(at(lo)) > 0;
    if (s === far(at(hi)) > 0) continue;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (far(at(m)) > 0 === s) lo = m; else hi = m; }
    cuts.push((lo + hi) / 2);
  }
  const ts = [0, ...cuts, 1], out = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    const [t0, t1] = [ts[i], ts[i + 1]]; if (t1 - t0 < 1e-9) continue;
    const from = at(t0), p = at(t1);
    // The control points of the curve between t0 and t1.
    const seg = !g.c1 ? { p } : (() => {
      const d = (t) => { const k = [[a, g.c1], [g.c1, g.c2], [g.c2, g.p]].map(([x, y]) => [3 * (y[0] - x[0]), 3 * (y[1] - x[1])]); return mix(mix(k[0], k[1], t), mix(k[1], k[2], t), t); };
      const h = (t1 - t0) / 3, d0 = d(t0), d1 = d(t1);
      return { c1: [from[0] + d0[0] * h, from[1] + d0[1] * h], c2: [p[0] - d1[0] * h, p[1] - d1[1] * h], p };
    })();
    out.push({ from, seg, out: far(at((t0 + t1) / 2)) > 0 });
  }
  return out;
}
const text = (start, segs, closed) => `M ${start.map(f2).join(' ')} ${segs.map((g) => (g.c1 ? `C ${[...g.c1, ...g.c2, ...g.p].map(f2).join(' ')}` : `L ${g.p.map(f2).join(' ')}`)).join(' ')}${closed ? ' Z' : ''}`;

// -> {fill: path data, line: path data, cut: whether anything went}; both '' when nothing is left.
function cutPath(d, far) {
  const fill = [], line = []; let cut = false;
  for (const s of parse(d)) {
    const segs = s.segs.slice(), last = segs.length ? segs[segs.length - 1].p : s.start;
    if (s.closed && Math.hypot(last[0] - s.start[0], last[1] - s.start[1]) > 1e-6) segs.push({ p: s.start });
    let from = s.start; const all = [];
    for (const g of segs) { all.push(...pieces(from, g, far)); from = g.p; }
    if (!all.some((x) => x.out)) { const t = text(s.start, s.segs, s.closed); fill.push(t); line.push(t); continue; }
    cut = true;
    // The stretches kept; a closed outline's first and last are one.
    let runs = []; let open = null;
    for (const x of all) { if (x.out) { open = null; continue; } if (!open) { open = { start: x.from, segs: [] }; runs.push(open); } open.segs.push(x.seg); }
    if (!runs.length) continue;
    if (s.closed && runs.length > 1 && !all[0].out && !all[all.length - 1].out) { const z = runs.pop(); runs[0] = { start: z.start, segs: [...z.segs, ...runs[0].segs] }; }
    line.push(...runs.map((r) => text(r.start, r.segs, false)));
    fill.push(text(runs[0].start, runs.flatMap((r, i) => (i ? [{ p: r.start }, ...r.segs] : r.segs)), true));
  }
  return { fill: fill.join(' '), line: line.join(' '), cut };
}

// Every path of an SVG, cut. edge: the outline follows the cut too. -> the SVG, or null when nothing is past the line (or it's drawn with more than plain paths).
function cutSvg(svg, far, edge = false) {
  if (/\stransform=|<(?!\/?(svg|path)\b)[a-z]/i.test(svg)) return null;
  let any = false;
  const out = svg.replace(/<path\b[^>]*?\/?>(\s*<\/path>)?/g, (tag) => {
    const m = /\sd="([^"]*)"/.exec(tag); if (!m) return tag;
    const r = cutPath(m[1], far); if (!r.cut) return tag;
    any = true;
    const has = (k) => { const v = (new RegExp(`\\s${k}="([^"]*)"`).exec(tag) || [])[1]; return v && v !== 'none'; };
    const put = (d, drop) => (d ? tag.replace(m[0], ` d="${d}"`).replace(drop, '') : '');
    if (has('fill') && has('stroke') && !edge) return put(r.fill, /\sstroke(-[a-z]+)?="[^"]*"/g) + put(r.line, /\sfill="[^"]*"/g).replace('<path', '<path fill="none"');
    return put(has('fill') || !/\sfill=/.test(tag) ? r.fill : r.line, /$^/);
  });
  return any ? out : null;
}
module.exports = { cutPath, cutSvg };
