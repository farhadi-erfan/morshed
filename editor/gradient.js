// A colour that changes across a shape: along a line, or out from a point.
//   {type: 'linear', angle: 90, stops: [{at: 0, color: '#ffcf5a'}, {at: 1, color: '#c9813f'}]}
//   {type: 'radial', x: 0.5, y: 0.5, size: 1, stops}
// angle: the way it goes, in degrees (0 up, 90 to the right, 180 down, as in CSS).
// x, y: the middle, within the shape's box (0 to 1); size: how far it reaches (1: to
// the farthest corner). Placed by the shape's own box, so it moves and turns with its part.
// Shared by the studio (window.morshedGradient) and the build (js/lib/paint.js, svg.js, rml.js).
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.morshedGradient = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX = 6, r3 = (v) => Math.round(v * 1000) / 1000;
  const hex = (c) => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(String(c == null ? '' : c).trim().toLowerCase());
    if (!m) throw new Error(`"${c}": a gradient's colours are like #c9813f`);
    return '#' + (m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1]);
  };
  const within = (v, a, b, d, what) => { if (v === undefined || v === null || v === '') return d; if (!(+v >= a && +v <= b)) throw new Error(`a gradient's ${what} is ${a} to ${b}`); return r3(+v); };
  // A gradient as it's kept: checked, its stops in order.
  function clean(g) {
    if (!g || typeof g !== 'object' || !['linear', 'radial'].includes(g.type)) throw new Error('a gradient is linear or radial');
    const list = Array.isArray(g.stops) ? g.stops : [];
    if (list.length < 2 || list.length > MAX) throw new Error(`a gradient has 2 to ${MAX} colours`);
    const stops = list.map((s, i) => ({ at: within(s.at, 0, 1, r3(i / (list.length - 1)), 'places'), color: hex(s.color) })).sort((a, b) => a.at - b.at);
    if (g.type === 'linear') { const a = g.angle === undefined ? 180 : +g.angle; if (!Number.isFinite(a)) throw new Error('a gradient\u2019s direction is in degrees'); return { type: 'linear', angle: r3(((a % 360) + 360) % 360), stops }; }
    return { type: 'radial', x: within(g.x, 0, 1, 0.5, 'middle'), y: within(g.y, 0, 1, 0.5, 'middle'), size: within(g.size, 0.1, 2, 1, 'size'), stops };
  }
  const same = (a, b) => JSON.stringify(a ? clean(a) : null) === JSON.stringify(b ? clean(b) : null);
  const map = (g, f) => ({ ...g, stops: g.stops.map((s) => ({ ...s, color: f(s.color) })) });
  // Where it runs in a shape's box [x, y, w, h].
  function place(g, [x, y, w, h]) {
    if (g.type === 'radial') {
      const cx = x + w * g.x, cy = y + h * g.y;
      return { cx, cy, r: Math.max(1e-3, Math.hypot(Math.max(g.x, 1 - g.x) * w, Math.max(g.y, 1 - g.y) * h) * g.size) };
    }
    const a = (g.angle * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), l = (Math.abs(w * dx) + Math.abs(h * dy)) / 2, cx = x + w / 2, cy = y + h / 2;
    return { x1: cx - dx * l, y1: cy - dy * l, x2: cx + dx * l, y2: cy + dy * l };
  }
  // Its SVG definition. fit: for a shape of this box's shape at any size and place.
  function def(g, id, box, fit = false) {
    const p = place(g, box), at = Object.entries(p).map(([k, v]) => ` ${k}="${r3(v)}"`).join('');
    return `<${g.type}Gradient id="${id}" ${fit ? `gradientUnits="objectBoundingBox" gradientTransform="scale(${1 / box[2]} ${1 / box[3]})"` : 'gradientUnits="userSpaceOnUse"'}${at}>${g.stops.map((s) => `<stop offset="${s.at}" stop-color="${s.color}"/>`).join('')}</${g.type}Gradient>`;
  }
  // As a CSS background, for swatches (radial: as in a square).
  const css = (g) => { const s = g.stops.map((x) => `${x.color} ${r3(x.at * 100)}%`).join(', '); return g.type === 'linear' ? `linear-gradient(${g.angle}deg, ${s})` : `radial-gradient(circle ${r3(Math.hypot(Math.max(g.x, 1 - g.x), Math.max(g.y, 1 - g.y)) * g.size * 22)}px at ${g.x * 100}% ${g.y * 100}%, ${s})`; };
  const words = (g) => `${g.type === 'linear' ? 'gradient' : 'round gradient'} ${g.stops.map((s) => s.color).join(' to ')}`;
  return { MAX, clean, same, map, place, def, css, words, hex };
});
