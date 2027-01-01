// morshed scenario player: a sequence of several built characters on one stage,
// played on a clock. Load morshed.js and each character's art module first.
//
//   const sc = morshed.scenario(stageEl, spec, { assets: 'scenarios/joke/' });
//   sc.play(); sc.pause(); sc.seek(2.5); sc.time; sc.duration; sc.destroy();
//   sc.onTime = (t) => …           // called on every frame while it plays
//
// spec (a scenario file, scenarios/<name>.json):
//   { width, height, fps, duration, background, backdrop,
//   { …, backdropBox: { x, y, width, height }?   // where the backdrop goes (default: it fills the frame)
//     actors: [{ id, character, x, y, width, scale, rot, opacity, z, flip,
//                clips: [{ t, state, from?, speed? }],    // the state from t until the next clip, starting `from` seconds into it, at `speed`
//                blur, bright, glow, glowColor,           // soft (px), lit (1: as drawn), a halo behind it (0..1) and its colour
//                colors: { slot: option or colour },      // the character's colour slots, for this actor
//                span: [from, until],                     // on the stage only then (either can be null)
//                keys: { x|y|scale|rot|opacity|z|blur|bright|glow|flip|color:<slot>: [[t, v, ease?], …] },   // flip steps (true/false); colours blend
//                inputs: { name: [[t, v, ease?], …] },      // numbers ease, others switch
//                holds: [{ t, to?, by, part: [names], at: 'end'|'middle', dx?, dy?, rot?, hang? }] }],   // in another actor's hand: it follows that part (hang: it stays upright however the hand turns)
//     overlays: [{ id, x, y, width, height, scale, rot, opacity, z, screen,     // effects: pictures, text, boxes
//                  file | text, size, color, fill, line, lineWidth, radius,
//                  keys: { any of those but id, file and screen: [[t, v, ease?], …] } }],
//     crowds: [{ id, character, rows, near, far, gap, speed, … }],   // many at once: see crowd() below
//     camera: { keys: { x|y|zoom|rot|shake: [[t, v, ease?], …] } },
//     captions: [{ t, dur, text }], audio: [{ t, file, gain }], markers: [{ t, name }],
//     nests: [{ id, scenario, t, in?, out?, x?, y?, scale?, z? }],   // other scenarios placed in this one
//     nested: { name: spec, … } }                                 // their specs (morshed fills this in)
//
// A nest plays another scenario from its time `in` to `out` (default: all of
// it), starting at t, its frame centred on (x, y) (default: the middle) and
// scaled. Its actors, effects, captions and sounds join this one for that
// stretch (its own camera and backdrop don't); nests can hold nests.
//
// An overlay is a picture (file), text, or a box (fill, line, radius), centred on
// (x, y). One in the world shares the actors' z and moves with the camera; one on
// the screen (screen: true) stays put above them (a flash, a fade to black).
//
// (x, y) is where an actor's feet stand (its anchor), in stage pixels. A key's
// ease shapes the stretch that starts at that key: linear, in, out, inout
// (the default), back (overshoots), fall (as things drop), hold (keeps the value
// until the next key).
//
// seek(t) gives the same picture for the same t every time, forwards or back:
// each actor's animations are paused and set to their own age on the scenario's
// clock. An actor is only drawn while its span lasts, so a crowd costs what's
// on the stage, not everyone who ever crosses it.
(function (g) {
  'use strict';
  const rk = (g.morshed = g.rigkit = g.morshed || g.rigkit || {});

  const EASE = {
    linear: (u) => u,
    in: (u) => u * u * u,
    out: (u) => 1 - (1 - u) ** 3,
    inout: (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
    back: (u) => { const c = 1.9; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; },
    fall: (u) => u * u,
    hold: () => 0,
  };

  // keys: [[t, v, ease?], …] -> the value at t (numbers ease; anything else steps).
  function sample(keys, t, d) {
    if (!Array.isArray(keys) || !keys.length) return d;
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, v0, e] = keys[i];
      const [t1, v1] = keys[i + 1];
      if (t < t1) {
        if (typeof v0 !== 'number' || typeof v1 !== 'number') return v0;
        const u = (EASE[e || 'inout'] || EASE.inout)((t - t0) / (t1 - t0 || 1));
        return v0 + (v1 - v0) * u;
      }
    }
    return keys[keys.length - 1][1];
  }

  // A colour slot at t: its keys blended (options and colours alike), else the one given, as a list of colours.
  function colorsAt(slot, keys, t, own) {
    const of = (v) => { const l = v == null || v === '' ? [] : Array.isArray(v) ? v : slot.options[v] || (/^#/.test(v) ? [v] : []); return slot.colors.map((c, i) => l[i] || (l.length && !slot.options[v] && i > 0 ? shade(l[0], slot.colors[0], c) : c)); };
    if (!Array.isArray(keys) || !keys.length) return of(own);
    let i = keys.findIndex((k) => k[0] > t);
    if (i === 0) return of(keys[0][1]);
    if (i < 0) return of(keys[keys.length - 1][1]);
    const [t0, a, e] = keys[i - 1], [t1, b] = keys[i], u = (EASE[e || 'inout'] || EASE.inout)((t - t0) / (t1 - t0 || 1));
    const A = of(a), B = of(b);
    return A.map((c, j) => mix(c, B[j], u));
  }
  const rgb = (h) => { const s = h.length === 4 ? h.slice(1).replace(/./g, (x) => x + x) : h.slice(1, 7); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
  const hex = (l) => '#' + l.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, u) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * u)); };
  // One colour given for a slot of several: the others keep how much darker or lighter they were drawn.
  const shade = (c, base, other) => { const C = rgb(c), B = rgb(base), O = rgb(other); return hex(C.map((v, i) => v * (O[i] + 1) / (B[i] + 1))); };

  // How long a scenario runs: its duration, else its last key, clip, caption or marker.
  function lengthOf(spec) {
    if (spec.duration > 0) return spec.duration;
    let end = 0;
    const keys = (o) => { for (const k of Object.values(o || {})) for (const x of k || []) end = Math.max(end, x[0]); };
    for (const a of spec.actors || []) { keys(a.keys); keys(a.inputs); for (const c of a.clips || []) end = Math.max(end, c.t); }
    for (const o of spec.overlays || []) keys(o.keys);
    keys((spec.camera || {}).keys);
    for (const c of spec.captions || []) end = Math.max(end, c.t + (c.dur || 0));
    for (const m of spec.markers || []) end = Math.max(end, m.t);
    return end + 1;
  }

  // A crowd: rows of one character crossing the stage, the far rows smaller
  // (and fainter, softer), each walker a little out of step.
  //   { id, character, width, rows, near: ROW, far: ROW,       // the first (nearest) row and the last; those between recede evenly
  //     gap, speed,          // px between walkers, and px a second, for one drawn at scale 1
  //     jitter: 0..1, seed,  // how uneven their places and steps are; another seed, another crowd
  //     slant,               // px down for each px across (a floor seen at an angle)
  //     state, pace,         // what they do, and how fast they do it
  //     inputs, colors,      // the same for everyone
  //     exit: { state, for, out, drop, spin, blur, fade },   // at the end of the row: what they do, for how long, how far on and down (at scale 1)
  //     z }
  //   ROW: { y, scale, from, to, opacity, blur, bright }     // from and to: where the row starts and ends; walkers go from from to to
  // -> plain actors, each on the stage only while it crosses it.
  const CROWD = { rows: 5, gap: 140, speed: 100, jitter: 0.5, seed: 1, slant: 0, pace: 1, z: 0 };
  function rand(...n) { // 0..1, the same for the same numbers
    let h = 2166136261;
    for (const x of n) { h = Math.imul(h ^ (x | 0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15; }
    return (h >>> 0) / 4294967296;
  }
  // The rows of a crowd: [{y, scale, from, to, opacity, blur, bright}], nearest first.
  function rowsOf(c, W, H) {
    const n = Math.max(1, Math.round(c.rows != null ? c.rows : CROWD.rows));
    const a = Object.assign({ y: H * 0.85, scale: 1, from: -0.1 * W, to: 1.1 * W, opacity: 1, blur: 0, bright: 1 }, c.near);
    const b = Object.assign({}, a, { y: a.y - H * 0.4, scale: a.scale * 0.45 }, c.far);
    const out = [];
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 0;
      // Even steps away from the eye: one over the size grows evenly, and the floor follows the size.
      const s = 1 / (1 / a.scale + (1 / b.scale - 1 / a.scale) * u);
      const k = Math.abs(a.scale - b.scale) > 1e-6 ? (a.scale - s) / (a.scale - b.scale) : u;
      const row = { scale: s };
      for (const p of ['y', 'from', 'to', 'opacity', 'blur', 'bright']) row[p] = a[p] + (b[p] - a[p]) * k;
      out.push(row);
    }
    return out;
  }
  function crowd(c, spec) {
    const W = spec.width || 1920, H = spec.height || 1080, end = lengthOf(Object.assign({}, spec, { crowds: [] }));
    const o = Object.assign({}, CROWD, c), out = [], ex = c.exit && c.exit.state ? Object.assign({ for: 1.5, out: 0, drop: 0, spin: 0, blur: 0, fade: true }, c.exit) : null;
    const rows = rowsOf(c, W, H), r3 = (v) => Math.round(v * 1000) / 1000;
    rows.forEach((R, i) => {
      const dir = R.to >= R.from ? 1 : -1, len = Math.abs(R.to - R.from), s = R.scale;
      const gap = Math.max(4, o.gap * s), v = Math.max(0, o.speed * s), jit = Math.max(0, Math.min(1, o.jitter));
      const Y = (x) => R.y + o.slant * x;
      const shift = rand(o.seed, i, 7) * gap * jit; // the rows don't line up
      const many = Math.min(2000, Math.ceil((len + v * end) / gap) + 1);
      for (let m = 0; m < many; m++) {
        const rn = (q) => rand(o.seed, i, m, q);
        const at0 = len - shift - gap * (m + 0.5) + (rn(1) - 0.5) * gap * 0.7 * jit; // how far along its row at 0 s
        const enter = at0 >= 0 ? 0 : v ? -at0 / v : Infinity;
        if (enter >= end) continue;
        const leave = v ? (len - at0) / v : Infinity;
        const x = (t) => R.from + dir * (at0 + v * t), dy = (rn(2) - 0.5) * 8 * s * jit;
        const last = Math.min(leave, end), t0 = r3(enter), t1 = r3(last), pace = o.pace * (1 + (rn(3) - 0.5) * 0.12 * jit);
        const A = {
          id: `${c.id}/${i + 1}-${m + 1}`, crowd: c.id, character: c.character, width: c.width || 300,
          x: r3(x(enter)), y: r3(Y(x(enter)) + dy), scale: r3(s), opacity: r3(R.opacity), blur: r3(R.blur), bright: r3(R.bright), z: Math.round(o.z) + rows.length - 1 - i, flip: dir < 0 !== !!c.flip,
          clips: [{ t: t0, state: c.state || 'idle', from: r3(rn(4) * 10 * jit), speed: r3(pace) }], keys: {}, inputs: {}, span: [t0, null],
        };
        for (const [k, val] of Object.entries(c.inputs || {})) A.inputs[k] = [[0, val]];
        if (c.colors) A.colors = c.colors;
        if (v && t1 > t0) { A.keys.x = [[t0, A.x, 'linear'], [t1, r3(x(last))]]; if (o.slant) A.keys.y = [[t0, A.y, 'linear'], [t1, r3(Y(x(last)) + dy)]]; }
        if (leave < end) {
          if (!ex) A.span = [t0, t1];
          else {
            const t2 = r3(leave + ex.for * (1 + (rn(5) - 0.5) * 0.2 * jit)), y1 = Y(x(leave)) + dy, x1 = r3(x(leave));
            A.span = [t0, t2];
            A.clips.push({ t: t1, state: ex.state });
            A.keys.x[1] = [t1, x1, 'out']; A.keys.x.push([t2, r3(x1 + dir * ex.out * s * (1 + (rn(6) - 0.5) * 0.3 * jit))]);
            A.keys.y = [[t0, A.y, 'linear'], [t1, r3(y1), 'fall'], [t2, r3(y1 + ex.drop * s)]];
            if (ex.spin) A.keys.rot = [[t1, 0, 'linear'], [t2, r3(dir * ex.spin * (1 + (rn(8) - 0.5) * 0.4 * jit))]];
            if (ex.blur) A.keys.blur = [[t1, A.blur, 'in'], [t2, r3(A.blur + ex.blur)]];
            if (ex.fade !== false) A.keys.opacity = [[t1, A.opacity, 'in'], [t2, 0]];
          }
        }
        out.push(A);
      }
    });
    return out;
  }

  // A spec with its crowds as actors and its nests played out: their actors, effects, captions and sounds
  // shifted, moved and scaled into this one, shown only while the nest plays.
  function expand(spec, depth) {
    depth = depth || 0;
    if (spec && (spec.crowds || []).length) spec = Object.assign({}, spec, { actors: [...spec.crowds.flatMap((c) => crowd(c, spec)), ...(spec.actors || [])], crowds: [] });
    if (!spec || !(spec.nests || []).length || !spec.nested || depth > 8) return spec;
    const out = Object.assign({}, spec, { actors: (spec.actors || []).slice(), overlays: (spec.overlays || []).slice(), captions: (spec.captions || []).slice(), audio: (spec.audio || []).slice(), nests: [] });
    const W = spec.width || 1920, H = spec.height || 1080;
    for (const n of spec.nests) {
      const src = spec.nested[n.scenario];
      if (!src) continue;
      const inner = expand(Object.assign({}, src, { nested: spec.nested }), depth + 1);
      const iW = inner.width || 1920, iH = inner.height || 1080, len = lengthOf(inner);
      const a0 = +n.in || 0, a1 = n.out != null ? +n.out : len, t0 = +n.t || 0, sh = t0 - a0;
      if (!(a1 > a0)) continue;
      const span = [t0, t0 + (a1 - a0)];
      const s = n.scale != null ? +n.scale : 1, cx = n.x != null ? +n.x : W / 2, cy = n.y != null ? +n.y : H / 2, dz = +n.z || 0;
      const X = (v) => cx + s * (v - iW / 2), Y = (v) => cy + s * (v - iH / 2);
      const shift = (keys, f) => { const o = {}; for (const [k, l] of Object.entries(keys || {})) o[k] = (l || []).map((x) => [x[0] + sh, f && f[k] && typeof x[1] === 'number' ? f[k](x[1]) : x[1], x[2]].filter((v, i) => i < 2 || v !== undefined)); return o; };
      const pos = { x: X, y: Y, scale: (v) => v * s, z: (v) => v + dz };
      const within = (sp) => (sp ? [Math.max(span[0], (sp[0] || 0) + sh), sp[1] == null ? span[1] : Math.min(span[1], sp[1] + sh)] : span);
      for (const a of inner.actors || []) {
        const clips = (a.clips || []).map((c) => Object.assign({}, c, { t: c.t + sh }));
        const before = clips.filter((c) => c.t <= t0).pop();   // what it's doing when the nest starts
        const kept = clips.filter((c) => c.t > t0);
        if (before) kept.unshift(Object.assign({}, before, { t: t0 }));
        out.actors.push(Object.assign({}, a, {
          id: n.id + '/' + a.id, ...(a.crowd ? { crowd: null } : {}), x: X(a.x != null ? a.x : iW / 2), y: Y(a.y != null ? a.y : iH * 0.85), scale: (a.scale != null ? a.scale : 1) * s, z: (a.z || 0) + dz,
          clips: kept, keys: shift(a.keys, pos), inputs: shift(a.inputs), span: within(a.span),
          ...(a.holds ? { holds: a.holds.map((h) => Object.assign({}, h, { by: n.id + '/' + h.by, t: h.t + sh }, h.to != null ? { to: h.to + sh } : {}, h.dx ? { dx: h.dx * s } : {}, h.dy ? { dy: h.dy * s } : {})) } : {}),
        }));
      }
      for (const o of inner.overlays || []) {
        const screen = !!o.screen;
        out.overlays.push(Object.assign({}, o, screen ? { id: n.id + '/' + o.id, keys: shift(o.keys), span: within(o.span) } : {
          id: n.id + '/' + o.id, x: X(o.x != null ? o.x : iW / 2), y: Y(o.y != null ? o.y : iH / 2), scale: (o.scale != null ? o.scale : 1) * s, z: (o.z || 0) + dz,
          keys: shift(o.keys, pos), span: within(o.span),
        }));
      }
      for (const c of inner.captions || []) { const t = c.t + sh, e = t + (c.dur || 2); if (e > span[0] && t < span[1]) out.captions.push(Object.assign({}, c, { t: Math.max(t, span[0]), dur: Math.min(e, span[1]) - Math.max(t, span[0]) })); }
      for (const x of inner.audio || []) { const t = x.t + sh; if (t >= span[0] - 1e-6 && t < span[1]) out.audio.push(Object.assign({}, x, { t })); }
    }
    delete out.nested;
    return out;
  }

  function el(tag, cls, parent, css) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (css) e.style.cssText = css;
    parent.appendChild(e);
    return e;
  }

  class Scenario {
    constructor(root, spec, opts = {}) {
      this.root = root;
      spec = expand(spec);
      this.spec = spec;
      this.opts = opts;
      this.W = spec.width || 1920;
      this.H = spec.height || 1080;
      this.duration = lengthOf(spec);
      this.time = 0;
      this.playing = false;
      this.onTime = null;
      this.sounds = [];
      this.build();
      this.seek(0);
    }

    url(file) { return /^(data:|https?:|\/)/.test(file) ? file : (this.opts.assets || '') + file; }

    build() {
      const S = this.spec;
      this.root.innerHTML = '';
      this.root.style.position = this.root.style.position || 'relative';
      this.root.style.overflow = 'hidden';
      this.root.style.width = this.W + 'px';
      this.root.style.height = this.H + 'px';
      this.root.style.background = S.background || '#ffffff';
      this.world = el('div', 'rk-world', this.root, `position:absolute;left:0;top:0;width:${this.W}px;height:${this.H}px;transform-origin:0 0`);
      const bb = S.backdropBox || { x: 0, y: 0, width: this.W, height: this.H };
      if (S.backdrop) el('img', 'rk-backdrop', this.world, `position:absolute;left:${bb.x}px;top:${bb.y}px;width:${bb.width}px;height:${bb.height}px;object-fit:cover`).src = this.url(S.backdrop);
      this.actors = [];
      this.byId = new Map();
      for (const a of S.actors || []) {
        const box = el('div', 'rk-actor', this.world, `position:absolute;left:0;top:0;z-index:${a.z || 0};display:none`);
        box.dataset.actor = a.crowd || a.id;
        const sp = a.span || [];
        const A = { spec: a, box, inner: null, puppet: null, h: 0, on: false, from: sp[0] || 0, until: sp[1] != null ? sp[1] : Infinity, anims: [], clip: null, birth: 0 };
        // Each clip's own start: the same animation again carries on, unless the clip says where in it to start.
        A.clips = (a.clips || []).filter((c) => c.state).slice().sort((x, y) => x.t - y.t);
        A.births = [];
        A.clips.forEach((c, i) => { const p = A.clips[i - 1]; A.births.push(p && p.state === c.state && c.from == null && c.speed == null ? A.births[i - 1] : { t: c.t, from: +c.from || 0, speed: c.speed != null ? +c.speed : 1 }); });
        this.actors.push(A);
        if (!this.byId.has(a.id)) this.byId.set(a.id, A);
      }
      // Effects: in the world (with the camera) or on the screen (above everything, still).
      this.screen = el('div', 'rk-screen', this.root, `position:absolute;left:0;top:0;width:${this.W}px;height:${this.H}px;pointer-events:none`);
      this.overlays = [];
      for (const o of S.overlays || []) {
        const box = el('div', 'rk-overlay', o.screen ? this.screen : this.world, 'position:absolute;left:0;top:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;white-space:pre-wrap;overflow:visible');
        box.dataset.overlay = o.id;
        let img = null;
        if (o.file) { img = el('img', '', box, 'display:block;width:100%;height:100%;object-fit:contain;pointer-events:none'); img.src = this.url(o.file); img.draggable = false; }
        else box.dir = 'auto';
        this.overlays.push({ spec: o, box, img, last: {} });
      }
      this.captionEl = el('div', 'rk-caption', this.root, 'position:absolute;left:5%;right:5%;bottom:5%;text-align:center;font:600 44px/1.3 system-ui,sans-serif;color:#fff;text-shadow:0 2px 6px #000;pointer-events:none');
      this.captionEl.dir = 'auto'; // right-to-left text reads right
      if (this.opts.captions === false) this.captionEl.hidden = true;
      this.shown = -1;
    }

    // Draws an actor (when it comes on the stage) and takes it off again.
    mount(A) {
      const a = A.spec, art = (rk.art || {})[a.character];
      A.on = true;
      A.box.style.display = '';
      A.box.innerHTML = '';
      A.glow = null; A.last = {}; A.looks = {}; A.clip = null; A.anims = [];
      const inner = (A.inner = el('div', 'rk-inner', A.box, `position:relative;width:${a.width || 300}px`));
      if (!art) { inner.textContent = `${a.character}: not built`; inner.style.cssText += ';font:14px sans-serif;color:#b00;border:1px dashed #b00;padding:8px'; A.h = 40; return; }
      A.puppet = rk.puppet(inner, art, { blendMs: a.blendMs != null ? a.blendMs : undefined });
      A.ease = a.blendMs != null ? a.blendMs : art.meta.blendMs != null ? art.meta.blendMs : 110;
      A.anchor = (art.meta && art.meta.anchor) || 'bottom';
      const k = a.character + '|' + (a.width || 300);   // layout size: a scaled stage (a monitor) doesn't change it
      this.sizes = this.sizes || new Map();
      if (!this.sizes.has(k)) this.sizes.set(k, inner.offsetHeight || a.width || 300);
      A.h = this.sizes.get(k);
    }
    unmount(A) {
      A.on = false;
      if (A.puppet && A.puppet.destroy) A.puppet.destroy();
      A.puppet = null; A.anims = [];
      A.box.innerHTML = '';
      A.box.style.display = 'none';
    }

    // The clip an actor is in at t, its animations at that moment. The change into
    // it eases from the clip before, as it does in play, wherever t came from.
    pose(A, t, back) {
      const p = A.puppet;
      if (!p) return;
      let i = A.clips.length - 1;
      while (i >= 0 && A.clips[i].t > t + 1e-9) i--;
      if (A.clip !== i || back) {
        const snap = (n) => { const was = p.blendMs; p.blendMs = 0; try { p.setState(n); } catch (e) { /* no such animation: check() says so */ } p.blendMs = was; };
        const first = p.art.meta.states[0], c = A.clips[i], prev = A.clips[i - 1];
        const starts = !c || c.t <= A.from + 1e-9;   // how it comes on: no change to ease
        const birth = (n) => (n >= 0 ? A.births[n] : { t: 0, from: 0, speed: 1 });
        if (starts || (t - c.t) * 1000 >= A.ease || (prev && prev.state === c.state)) {
          if (p._easing) { for (const e of p._easing) e.cancel(); p._easing = []; }
          snap(c ? c.state : first);
          A.birth = birth(i); A.stale = true;
        } else {
          if (A.clip !== i - 1 || back) { snap(prev ? prev.state : first); A.birth = birth(i - 1); A.stale = true; }
          this.changing.push([A, c, birth(i)]);
        }
        A.clip = i;
      }
    }
    // Everyone changing animation now, together: each is shown at the moment of
    // its change, noted, changed, and eased from what was noted.
    change() {
      const list = this.changing;
      this.changing = [];
      if (!list.length) return;
      this.refresh(list.map(([A]) => A));
      for (const [A, c] of list) this.age(A, c.t);
      const noted = list.map(([A]) => (A.puppet._note ? A.puppet._note() : null));
      list.forEach(([A, c, birth], n) => {
        const p = A.puppet;
        if (!noted[n]) { try { p.setState(c.state); } catch (e) { /* no such animation */ } } else if (p.art.meta.states.includes(c.state)) { p._drop(noted[n]); p.state = c.state; p.svg.dataset.state = c.state; } else noted[n] = null;
        A.birth = birth; A.eased = c.t; A.stale = true;
      });
      const aims = list.map(([A], n) => noted[n] && A.puppet._aims(noted[n]));
      list.forEach(([A], n) => { if (noted[n]) A.puppet._start(aims[n], noted[n]); });
    }
    // The animations an actor has now (after a change to what it does), held still.
    refresh(actors) {
      const due = actors.filter((A) => A.on && A.stale);
      if (!due.length) return;
      // One question for all of them: the browser works out the whole page's styles for each.
      const whole = due.length > 1, by = new Map(due.map((A) => [A.inner, A]));
      for (const A of due) { A.stale = false; A.anims = []; }
      const el = whole ? this.world : due[0].inner;
      for (const a of el.getAnimations ? el.getAnimations({ subtree: true }) : []) {
        const A = whole ? a.effect && a.effect.target && by.get(a.effect.target.closest('.rk-inner')) : due[0];
        if (A) A.anims.push(a);
      }
      for (const A of due) for (const a of A.anims) if (a.playState !== 'paused') a.pause();
    }
    // An actor's animations at their age: its clip's own from its start (and speed), an ease from the change.
    age(A, t) {
      const B = A.birth || { t: 0, from: 0, speed: 1 }, own = Math.max(0, (t - B.t) * B.speed + B.from) * 1000;
      for (const a of A.anims) a.currentTime = a.animationName ? own : a.transitionProperty ? 1e6 : Math.max(0, (t - (A.eased || 0)) * 1000);
    }

    seek(t) {
      t = Math.max(0, Math.min(this.duration, +t || 0));
      const back = t < this.shown;
      this.changing = [];
      for (const A of this.actors) {
        const on = t >= A.from - 1e-9 && t < A.until;
        if (on && !A.on) this.mount(A); else if (!on && A.on) this.unmount(A);
        if (!on) continue;
        this.inputs(A, t);
        this.pose(A, t, back);
      }
      // Asking for animations makes the browser work out styles: once for
      // everyone who changed, before anyone's moment is set.
      this.change();
      this.refresh(this.actors);
      for (const A of this.actors) if (A.on) this.age(A, t);
      if (rk.reshapeAll) rk.reshapeAll(); // dynamic layers drawn for this moment
      this.shown = t;
      this.time = t;
      this.place(t);
      return t;
    }

    // An actor's variables and colours at t.
    inputs(A, t) {
      const a = A.spec;
      if (!A.puppet) return;
      let hit = false;
      for (const [name, keys] of Object.entries(a.inputs || {})) {
        const val = sample(keys, t);
        if (val === undefined || A.last[name] === val) continue;
        A.last[name] = val; hit = true;
        try { A.puppet.set(name, val, { blendMs: 0 }); } catch (e) { /* not an input of this character */ }
      }
      if (hit) A.stale = true;
      const slots = (A.puppet.art.meta || {}).colors || {}, k = a.keys || {};
      for (const slot of Object.keys(slots)) {
        const own = (a.colors || {})[slot], list = k['color:' + slot];
        if (own == null && !(list || []).length) continue;
        const now = colorsAt(slots[slot], list, t, own), sig = now.join();
        if (A.looks[slot] === sig) continue;
        A.looks[slot] = sig;
        A.puppet.setColors({ [slot]: now });
      }
    }

    place(t) {
      for (const A of this.actors) {
        if (!A.on) continue;
        const a = A.spec, k = a.keys || {};
        const v = (n, d) => sample(k[n], t, a[n] != null ? a[n] : d);
        const x = v('x', this.W / 2), y = v('y', this.H * 0.85), s = v('scale', 1), r = v('rot', 0), o = v('opacity', 1);
        const fk = k.flip, f = fk && fk.length ? fk.filter((x) => x[0] <= t).pop() : null;   // flip steps: the last key at or before t
        const flip = f ? f[1] === true || f[1] === 1 || f[1] === -1 : fk && fk.length ? fk[0][1] === true || fk[0][1] === 1 || fk[0][1] === -1 : a.flip;
        const w = a.width || 300;
        const top = A.anchor === 'center' ? A.h / 2 : A.h;
        A.box.style.transformOrigin = `${w / 2}px ${top}px`;
        A.box.style.transform = `translate(${x - w / 2}px, ${y - top}px) rotate(${r}deg) scale(${s * (flip ? -1 : 1)}, ${s})`;
        A.box.style.opacity = o;
        A.box.style.zIndex = Math.round(v('z', a.z || 0));
        const blur = v('blur', 0), bright = v('bright', 1);
        const fx = (blur > 0.01 ? `blur(${Math.round(blur * 100) / 100}px)` : '') + (Math.abs(bright - 1) > 1e-3 ? ` brightness(${Math.round(Math.max(0, bright) * 1000) / 1000})` : '');
        if (A.fx !== fx) A.box.style.filter = A.fx = fx;
        this.halo(A, v('glow', 0));
      }
      // What's in someone's hand follows it (after everyone is placed; a thing held by a held thing last).
      const held = this.actors.filter((A) => A.on && (A.spec.holds || []).length), done = new Set();
      const follow = (A) => { if (done.has(A)) return; done.add(A); const h = A.spec.holds.filter((x) => x.t <= t + 1e-6 && (x.to == null || t < x.to)).pop(); if (!h) return; const B = this.byId.get(h.by); if (!B || !B.on) return; if (held.includes(B)) follow(B); this.hold(A, B, h); };
      held.forEach(follow);
      for (const O of this.overlays) this.placeOverlay(O, t);
      const ck = (this.spec.camera || {}).keys || {};
      const c = (n, d) => sample(ck[n], t, d);
      const zoom = c('zoom', 1), cx = c('x', this.W / 2), cy = c('y', this.H / 2), rot = c('rot', 0), shake = c('shake', 0);
      const sx = shake ? Math.sin(t * 97) * shake + Math.sin(t * 61) * shake * 0.6 : 0;
      const sy = shake ? Math.cos(t * 83) * shake + Math.sin(t * 47) * shake * 0.5 : 0;
      this.world.style.transform = `translate(${this.W / 2 + sx}px, ${this.H / 2 + sy}px) rotate(${rot}deg) scale(${zoom}) translate(${-cx}px, ${-cy}px)`;
      const cap = (this.spec.captions || []).find((x) => t >= x.t && t < x.t + (x.dur || 2));
      const text = cap ? cap.text : '';
      if (this.captionEl.textContent !== text) this.captionEl.textContent = text;
    }

    // A soft light behind an actor (glow 0..1), centred on it and as tall as it is.
    halo(A, glow) {
      if (!(glow > 0.001)) { if (A.glow) A.glow.style.opacity = 0; return; }
      if (!A.glow) {
        const w = A.spec.width || 300, r = Math.max(w, A.h) * 0.75, c = A.spec.glowColor || '#ffc873';
        A.glow = document.createElement('div');
        A.glow.className = 'rk-glow';
        A.glow.style.cssText = `position:absolute;pointer-events:none;left:${w / 2 - r}px;top:${A.h / 2 - r}px;width:${2 * r}px;height:${2 * r}px;background:radial-gradient(closest-side, ${c}, color-mix(in srgb, ${c} 45%, transparent) 35%, color-mix(in srgb, ${c} 12%, transparent) 70%, transparent)`;
        A.box.insertBefore(A.glow, A.inner);
      }
      A.glow.style.opacity = Math.min(1, glow);
    }

    // A held actor: its own standing point goes to the holder's part, turned with it.
    hold(A, B, h) {
      if (!B.puppet || B.puppet.kind !== 'svg' || typeof DOMMatrix === 'undefined') return;
      const svg = B.puppet.svg, parts = [].concat(h.part || []);
      let el = null;
      for (const name of parts) { // the view that shows
        const g = svg.querySelector(`g.p-${name}`);
        if (!g) continue;
        let on = true;
        for (let x = g; x && x !== svg && on; x = x.parentNode) if (+getComputedStyle(x).opacity === 0) on = false;
        if (on) { el = g; break; }
        if (!el) el = g;
      }
      if (!el) return;
      const m = el.getCTM(), bb = el.getBBox(), at = (getComputedStyle(el).transformOrigin || '').split(' ').map(parseFloat);
      if (!m) return;
      const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2, px = Number.isFinite(at[0]) ? at[0] : cx, py = Number.isFinite(at[1]) ? at[1] : bb.y;
      const gx = h.at === 'middle' ? cx : px + (cx - px) * 1.8, gy = h.at === 'middle' ? cy : py + (cy - py) * 1.8;
      const M = this.matrixOf(B).multiply(new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]));
      const p = M.transformPoint(new DOMPoint(gx, gy));
      // Turned as the part is: a part hanging straight down holds it upright.
      const turn = h.hang ? 0 : Math.atan2(-M.c, M.d) * 180 / Math.PI, flip = M.a * M.d - M.b * M.c < 0;
      const a = A.spec, k = a.keys || {}, v = (n, d) => sample(k[n], this.time, a[n] != null ? a[n] : d);
      const s = v('scale', 1), own = v('flip', false), w = a.width || 300, top = A.anchor === 'center' ? A.h / 2 : A.h;
      const r = turn + (flip ? -1 : 1) * (v('rot', 0) + (h.rot || 0)), c = Math.cos(turn * Math.PI / 180), q = Math.sin(turn * Math.PI / 180);
      const dx = (flip ? -1 : 1) * (h.dx || 0), dy = h.dy || 0;
      A.box.style.transform = `translate(${p.x + dx * c - dy * q - w / 2}px, ${p.y + dx * q + dy * c - top}px) rotate(${r}deg) scale(${s * (flip !== !!own ? -1 : 1)}, ${s})`;
      if (k.z == null) A.box.style.zIndex = Math.max(Math.round(a.z || 0), (parseInt(B.box.style.zIndex, 10) || 0) + 1);
      A.held = true;
    }
    // An actor's box on the stage, as a matrix (its transform about its standing point).
    matrixOf(A) {
      const w = A.spec.width || 300, top = A.anchor === 'center' ? A.h / 2 : A.h;
      return new DOMMatrix(`translate(${w / 2}px, ${top}px) ${A.box.style.transform} translate(${-w / 2}px, ${-top}px)`);
    }

    placeOverlay(O, t) {
      const o = O.spec, k = o.keys || {};
      const v = (n, d) => sample(k[n], t, o[n] != null ? o[n] : d);
      const w = v('width', o.file ? 200 : 0), h = v('height', 0), x = v('x', this.W / 2), y = v('y', this.H / 2);
      const b = O.box, st = b.style;
      if (o.span) { st.display = t < o.span[0] || t >= o.span[1] ? 'none' : 'flex'; if (st.display === 'none') return; }
      // Size: a picture keeps its shape when only its width is given; text sizes to fit.
      st.width = w ? w + 'px' : 'auto';
      st.height = h ? h + 'px' : 'auto';
      if (O.img) O.img.style.height = h ? '100%' : 'auto';
      if (!O.img) {
        const text = v('text', '');
        if (O.last.text !== text) { b.textContent = text == null ? '' : String(text); O.last.text = text; }
        st.font = `800 ${v('size', 48)}px/1.15 system-ui,sans-serif`;
        st.color = v('color', '#000');
        st.padding = text ? `${Math.round(v('size', 48) * 0.25)}px ${Math.round(v('size', 48) * 0.45)}px` : '0';
      }
      const lw = v('lineWidth', o.line ? 4 : 0);
      st.background = v('fill', 'transparent');
      st.border = lw ? `${lw}px solid ${v('line', '#000')}` : 'none';
      const r = v('radius', 0);
      st.borderRadius = typeof r === 'number' ? r + 'px' : r;
      // Centred on (x, y): measure after the size is set.
      const bw = w || b.offsetWidth, bh = h || b.offsetHeight;
      st.transformOrigin = '50% 50%';
      st.transform = `translate(${x - bw / 2}px, ${y - bh / 2}px) rotate(${v('rot', 0)}deg) scale(${v('scale', 1)})`;
      st.opacity = v('opacity', 1);
      st.zIndex = Math.round(v('z', o.screen ? 0 : 100));
      st.display = v('opacity', 1) <= 0 ? 'none' : 'flex';
    }

    // Sound plays in the page while it plays (exports mix it into the video instead).
    sound(on) {
      if (!on) { for (const s of this.sounds) s.el.pause(); return; }
      if (!this.sounds.length) this.sounds = (this.spec.audio || []).filter((a) => a.file).map((a) => { const e = new Audio(this.url(a.file)); e.volume = Math.max(0, Math.min(1, a.gain != null ? a.gain : 1)); return { a, el: e }; });
      for (const s of this.sounds) {
        const into = this.time - (s.a.t || 0);
        clearTimeout(s.wait);
        if (into >= 0) { try { s.el.currentTime = into; } catch (e) { /* not loaded yet */ } s.el.play().catch(() => {}); } else { s.el.pause(); s.wait = setTimeout(() => { if (this.playing) { s.el.currentTime = 0; s.el.play().catch(() => {}); } }, -into * 1000); }
      }
    }

    play() {
      if (this.playing) return;
      if (this.time >= this.duration) this.seek(0);
      this.playing = true;
      const from = this.time, start = performance.now();
      this.sound(true);
      const step = () => {
        if (!this.playing) return;
        const t = from + (performance.now() - start) / 1000;
        if (t >= this.duration) { this.seek(this.duration); this.pause(); if (this.onEnd) this.onEnd(); if (this.onTime) this.onTime(this.time); return; }
        this.seek(t);
        if (this.onTime) this.onTime(t);
        this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }

    pause() { this.playing = false; cancelAnimationFrame(this.raf); this.sound(false); for (const s of this.sounds) clearTimeout(s.wait); }

    teardown() {
      for (const A of this.actors || []) if (A.puppet && A.puppet.destroy) A.puppet.destroy();
      this.root.innerHTML = '';
    }

    destroy() { this.pause(); this.teardown(); }
  }

  rk.scenario = (root, spec, opts) => new Scenario(root, spec, opts);
  rk.scenario.sample = sample;
  rk.scenario.lengthOf = lengthOf;
  rk.scenario.expand = expand;
  rk.scenario.crowd = crowd;
  rk.scenario.rowsOf = rowsOf;
  rk.scenario.colorsAt = colorsAt;
  rk.scenario.EASES = Object.keys(EASE);
})(typeof window !== 'undefined' ? window : globalThis);
