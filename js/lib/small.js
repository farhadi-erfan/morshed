// Small pieces several of morshed's modules use.
'use strict';
// An SVG tag's attributes, {name: value}.
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
// Two affine matrices [a, b, c, d, e, f], one after the other.
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
// The box around points: [left, top, right, bottom].
const boxOf = (pts) => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
// A layout scale as [sx, sy].
const scl = (s) => (Array.isArray(s) ? s : [s == null ? 1 : s, s == null ? 1 : s]);
module.exports = { attrs, mul, boxOf, scl };
