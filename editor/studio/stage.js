// The Animate tab's stage: the selected layer's handles, and its properties.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- The stage: the selected layer's handles, After Effects style ------------------
// Click the art to select its part and drag it: its joints turn to follow
// (pose.js; Alt slides the part itself, its Position); the round
// handle above the box turns it (Rotation, Shift: 15° steps); the corners scale
// it (Scale; with the chain on, or Shift, X and Y together); the crosshair is the
// Anchor Point (the joint: edits/pivots.json, every state). A drag shows live
// and saves once on release: a key at the playhead where the property is
// animated (or Auto-key is on), else a held value. Undo takes it back.
// A shape variant's wrapper (tail_drawn, tail_pounce) isn't a layer: its part is.
const isVariant = (n) => !!(D.labels && D.labels[n] && D.labels[n].variant);
const isLayer = (n) => !!(D.labels && D.labels[n]) && !isVariant(n);
function partEl(part) { return A.p && A.p.svg.querySelector(`.p-${CSS.escape(part)}`); }
function partAt(target) {
  for (let g = target; g && g !== A.p.svg; g = g.parentNode) {
    const c = g.getAttribute && [...(g.classList || [])].find((k) => k.startsWith('p-') && isLayer(k.slice(2)));
    if (c) return c.slice(2);
  }
  return null;
}
// The part under the pointer, among the art that shows: the other views (and
// parked or faded parts) are there at opacity 0 and would catch it otherwise.
function artShown(el) {
  for (let g = el; g && g !== A.p.svg; g = g.parentNode) {
    const cs = g.nodeType === 1 && getComputedStyle(g);
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0)) return false;
  }
  return true;
}
function partUnder(ev) {
  for (const el of document.elementsFromPoint(ev.clientX, ev.clientY)) {
    if (!A.p.svg.contains(el) || el === A.p.svg) continue;
    const part = partAt(el);
    if (part && artShown(el)) return part;
  }
  return null;
}
const mat = (M, x, y) => new DOMPoint(x, y).matrixTransform(M);
// A part's box, After Effects' way: around its own art (not its child parts'),
// in its own coordinates; a part with no art of its own (a group) gets all of it.
function ownBox(el, part) {
  const inv = el.getScreenCTM().inverse();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sh of el.querySelectorAll('path, rect, ellipse, circle, polygon, polyline, line')) {
    if (partAt(sh) !== part || sh.closest('clipPath, defs')) continue;
    const b = sh.getBBox(); if (!b.width && !b.height) continue;
    const M = inv.multiply(sh.getScreenCTM());
    for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]) {
      const q = mat(M, x, y); x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
    }
  }
  return x0 === Infinity ? el.getBBox() : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
function drawStage() {
  const o = $('aOver'); if (!o) return;
  const el = A.layer && tab === 'animate' ? partEl(A.layer) : null;
  let bb = null;
  try { bb = el && ownBox(el, A.layer); } catch (e) { bb = null; }
  const shown = el && bb && (bb.width || bb.height) && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length;
  if (!shown) { o.innerHTML = ''; return; }
  const M = el.getScreenCTM(), r = $('aStage').getBoundingClientRect();
  const sc = (x, y) => { const q = mat(M, x, y); return [q.x - r.left, q.y - r.top]; };
  const c = [sc(bb.x, bb.y), sc(bb.x + bb.width, bb.y), sc(bb.x + bb.width, bb.y + bb.height), sc(bb.x, bb.y + bb.height)];
  const pv = sc(...anchorOf(A.layer));
  const top = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], bot = [(c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2];
  let ux = top[0] - bot[0], uy = top[1] - bot[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
  const rh = [top[0] + ux * 24, top[1] + uy * 24];
  const lab = esc(labelOf(A.layer));
  o.innerHTML = `<polygon class="obox" points="${c.map((p) => p.join(',')).join(' ')}"/>` +
    `<line class="oline" x1="${top[0]}" y1="${top[1]}" x2="${rh[0]}" y2="${rh[1]}"/>` +
    `<circle class="oh rot" data-h="rot" cx="${rh[0]}" cy="${rh[1]}" r="5"><title>Rotate ${lab} (Shift: 15° steps)</title></circle>` +
    c.map((p, i) => `<rect class="oh scale" data-h="scale" data-i="${i}" x="${p[0] - 4}" y="${p[1] - 4}" width="8" height="8"><title>Scale ${lab} (Shift: X and Y together)</title></rect>`).join('') +
    `<circle class="oh anchor" data-h="anchor" cx="${pv[0]}" cy="${pv[1]}" r="7"><title>${lab}'s anchor point (its joint, in every state): drag to move it</title></circle>` +
    `<path class="oxhair" d="M${pv[0] - 11} ${pv[1]}h22M${pv[0]} ${pv[1] - 11}v22"/>`;
}
addEventListener('resize', () => { if (tab === 'animate') drawStage(); });
// Double-click a part on the stage: its shapes and points in the Parts tab's
// isolation mode, at rest (shapes are the same in every state).
$('aStage').addEventListener('dblclick', (ev) => {
  if (!A.p || D.preview) return;
  const part = partUnder(ev); if (!part) return;
  isolatePart(part);
});
// Editing a part's shape right on the Animate tab (editor/shape-editor.js).
// First: this animation only (a shape variant of the part, its own expression
// option, shown in this state) or every animation (the part as drawn). A state
// that already shows a variant of the part edits that variant.
const LOOK_RE = /^[a-zA-Z][a-zA-Z0-9-]*$/;
const baseRuns = (part) => runsOfPart(part).filter((f) => !D.paths[f][0].look);
const lookIn = (file, state) => { const g = (D.switches || []).find((x) => x.name === file); let o = g && g.byState[state]; if (Array.isArray(o)) o = grpAt(g, A.t); return o && o !== 'drawn' ? o : null; };
const lookName = (state) => (LOOK_RE.test(state) && state !== 'drawn' ? state : 'look');
async function askScope(what, label) {
  return UI.win({
    title: `Edit ${label}'s ${what}`,
    body: `Should this change ${label} only in "${A.state}", or in every animation?\n\nThis animation only adds a look of ${label} for ${A.state} (an expression option you can pick for other states too). All animations changes ${label} as drawn.${what === 'shape' ? `\n\nA key shape makes ${label} a dynamic layer: you move its points into another shape (a mouth wide open, say), and animations blend between the drawing and it smoothly, keyed like any property.` : ''}`,
    buttons: [...(what === 'shape' ? [{ label: 'A key shape', value: 'key' }] : []), { label: 'All animations', value: 'all' }, { label: 'This animation only', value: 'this', primary: true }],
  });
}
// The rest of the character for the shape editor, dimmed where it is now:
// a copy of the stage, without this run of the part, and the matrix from the
// stage's units to the part's SVG (found by matching its first path).
function stageContext(part, runs, svgText) {
  const root = A.p && A.p.svg; if (!root) return null;
  const el = runs.map((r) => root.querySelector(`.p-${CSS.escape(r)}`)).find(Boolean) || partEl(part); if (!el) return null;
  const own = [...el.querySelectorAll('path')].filter((p) => p.closest('g[class^="p-"], g[class*=" p-"]') === el || el.tagName === 'path');
  const src = [...new DOMParser().parseFromString(svgText, 'image/svg+xml').querySelectorAll('path')].filter((p) => !p.closest('defs, clipPath, mask'));
  if (!src.length) return null;
  let at = -1, P = null;
  for (let k = 0; k + src.length <= own.length && !P; k++) { P = ShapeEditor.matchMatrix(src[0].getAttribute('d'), own[k].getAttribute('d')); if (P) at = k; }
  if (!P) return null;
  const toRoot = DOMMatrix.fromMatrix(root.getScreenCTM()).inverse().multiply(DOMMatrix.fromMatrix(own[at].getScreenCTM()));
  own.slice(at, at + src.length).forEach((p) => p.setAttribute('data-se-hide', ''));
  const copy = root.cloneNode(true);
  own.forEach((p) => p.removeAttribute('data-se-hide'));
  copy.querySelectorAll('[data-se-hide]').forEach((p) => p.remove());
  const v = (root.getAttribute('viewBox') || '0 0 100 100').split(/[\s,]+/).map(Number);
  copy.removeAttribute('style'); copy.removeAttribute('width'); copy.removeAttribute('height');
  copy.setAttribute('x', v[0]); copy.setAttribute('y', v[1]); copy.setAttribute('width', v[2]); copy.setAttribute('height', v[3]);
  copy.setAttribute('overflow', 'visible');
  return { node: copy, matrix: toRoot.multiply(P).inverse() };
}
// A part that is a dynamic layer: edit one of its key shapes, make one, or the drawing.
async function keyScope(label, keys) {
  return UI.win({
    title: `Edit ${label}'s shape`,
    body: `${label} is a dynamic layer: animations blend its drawing toward its key shapes (${keys.join(', ')}). Edit a key shape, add one, or change the drawing itself in every animation.`,
    buttons: [...keys.map((k) => ({ label: `Key shape: ${k}`, value: `key:${k}` })), { label: 'New key shape…', value: 'key' }, { label: 'The drawing', value: 'all', primary: true }],
  });
}
// A key shape: a copy of the part whose points move (the same points: none added
// or removed, so it blends). New ones start as the drawing.
async function editKeyShape(part, file, label, key) {
  if (!key) {
    const v = await UI.form({
      title: `New key shape for ${label}`,
      intro: 'A name for the shape you will move the points into (open, wide, smile, puff). Its amount is a property in Animate, 0 to 100%.',
      fields: [{ k: 'key', label: 'Name', placeholder: 'open' }],
      ok: 'Make it',
      check: (x) => (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(x.key) ? null : 'Letters, digits and -, starting with a letter'),
    });
    if (!v) return;
    key = v.key;
  }
  const post = async (body) => { const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/shapekey`), { method: 'POST', body: JSON.stringify({ file, key, ...body }) }); if (!r.ok) throw new Error(await r.text()); return r.json(); };
  let made;
  try { made = await post({}); } catch (e) { return say(String(e.message || e), true); }
  const svg = await (await fetch(U(`/edit/${encodeURIComponent(cur.dir)}/${made.name}.svg?t=${Date.now()}`))).text();
  const ed = ShapeEditor.open({
    mount: $('aWork'), svg, title: `${label}: ${key}`,
    context: stageContext(part, [`${file}_drawn`], svg),
    crumbs: [cap1(D.name), label, `key shape ${key}`],
    scope: { value: 'key', options: [{ value: 'key', label: `Key shape: ${key}` }], text: () => `Editing: ${label}'s key shape "${key}": move points, don't add or remove them` },
    appearance: () => openAppearance(part),
    done: async (text) => {
      const r = await fetch(U(`/svg/${encodeURIComponent(cur.dir)}/${made.name}`), { method: 'POST', body: text });
      if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
      const c = await post({ check: true });
      await reloadAnim(); refreshStatus();
      if (c.problem) { say(`Saved, but ${label} can't blend into "${key}": ${c.problem}. Keep the same points as the drawing.`, true); return true; }
      say(`Saved: ${label}'s key shape "${key}". Key how much of it shows with the "Shape: ${key}" property. every tab follows.`);
      return true;
    },
  });
  ed.say(made.created ? `"${key}" starts as ${label}'s drawing: move its points into the new shape. Adding or removing points stops it blending.` : `${label}'s key shape "${key}": move its points.`);
}
async function isolatePart(part, file = null) {
  if (!cur.parts) return say(`${cur.name} has no parts to edit yet: press From drawing in the Parts tab.`, true);
  if (A.playing && A.p) pause();
  const runs = baseRuns(part);
  if (!runs.length) return say(`${labelOf(part)} has no art of its own to edit (its children do)`, true);
  if (!file && runs.length > 1) {
    file = await UI.win({ title: `Which piece of ${labelOf(part)}?`, body: `${labelOf(part)} is drawn in ${runs.length} pieces (its children are drawn between them).`, buttons: runs.map((f, i) => ({ label: `Piece ${i + 1}`, value: f, primary: i === 0 })) });
    if (!file) return;
  }
  file = file || runs[0];
  const label = labelOf(part);
  const keyed = keysOfPart(part);
  let look = lookIn(file, A.state), scope = look ? 'this' : keyed.length ? await keyScope(label, keyed) : await askScope('shape', label);
  if (!scope) return;
  if (scope === 'key' || scope.startsWith('key:')) return editKeyShape(part, file, label, scope.slice(4) || null);
  if (scope === 'this' && !look) look = lookName(A.state);
  const load = async (f) => (await fetch(U(`/edit/${encodeURIComponent(cur.dir)}/${f}.svg?t=${Date.now()}`))).text();
  const hasLook = (o) => !!D.paths[`${file}_${o}`];
  const svg = await load(scope === 'this' && hasLook(look) ? `${file}_${look}` : file);
  const state = A.state;
  const ed = ShapeEditor.open({
    mount: $('aWork'), svg, title: label,
    context: stageContext(part, [...(scope === 'this' && hasLook(look) ? [`${file}_${look}`] : []), `${file}_drawn`], svg),
    crumbs: [cap1(D.name), label + (runs.length > 1 ? ` (${file})` : '')],
    scope: {
      value: scope,
      options: [{ value: 'this', label: 'This animation only' }, { value: 'all', label: 'All animations' }],
      text: (v) => (v === 'this' ? `Editing: ${label} — this animation only (expression '${look || lookName(state)}')` : `Editing: ${label} — all animations`),
      onChange: (v) => { if (v === 'this' && !look) look = lookName(state); },
    },
    appearance: () => openAppearance(part),
    picture: ShapeEditor.askPicture(U('/studio/picture')),
    done: async (text, e) => {
      let target = file;
      if (e.scope === 'this') {
        const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/variant`), { method: 'POST', body: JSON.stringify({ file, option: look, state }) });
        if (!r.ok) throw new Error(await r.text());
        target = (await r.json()).name;
      }
      const r = await fetch(U(`/svg/${encodeURIComponent(cur.dir)}/${target}`), { method: 'POST', body: text });
      if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
      await reloadAnim(); refreshStatus();
      say(e.scope === 'this' ? `Saved: ${label} in ${state} only (expression: ${look}). every tab follows.` : `Saved: ${label} in every animation. every tab follows.`);
      return true;
    },
  });
  ed.say(scope === 'this' ? `${label} in ${state} only: the rest of the animations keep it as it is.` : `${label} everywhere: every animation shows this change.`);
}
// A drag on the stage: art (move, selecting it first), or a handle.
$('aStage').addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || !A.p || D.preview) return;
  const h = ev.target.closest && ev.target.closest('#aOver .oh');
  let part = A.layer, kind = h ? h.dataset.h : null;
  if (!h) {
    part = partUnder(ev);
    if (!part) { if (A.layer) { A.layer = null; A.sel.clear(); timeline(); } return; }
    kind = 'move';
    if (A.layer !== part) { A.layer = part; A.sel.clear(); timeline(); }
  }
  const el = partEl(part); if (!el) return;
  ev.preventDefault();
  if (A.playing) pause();
  const parent = el.parentNode.getScreenCTM(), pinv = parent.inverse();
  const v0 = Object.fromEntries(CHS.map((c) => [c, valueNow(part, c)]));
  const pvScreen = mat(el.getScreenCTM(), ...anchorOf(part));
  const elInv = el.getScreenCTM().inverse();
  const start = [ev.clientX, ev.clientY];
  const lin = (M, dx, dy) => [M.a * dx + M.c * dy, M.b * dx + M.d * dy];
  const flip = parent.a * parent.d - parent.b * parent.c < 0 ? -1 : 1;
  const rad = (v0.rot * Math.PI) / 180;
  const unrot = ([x, y]) => [x * Math.cos(-rad) - y * Math.sin(-rad), x * Math.sin(-rad) + y * Math.cos(-rad)];
  const pvParent = mat(pinv, pvScreen.x, pvScreen.y);
  const local = (x, y) => { const q = mat(pinv, x, y); return unrot([q.x - pvParent.x, q.y - pvParent.y]); };
  const l0 = local(...start);
  const a0 = Math.atan2(start[1] - pvScreen.y, start[0] - pvScreen.x);
  let next = null, moved = false;
  const r2 = (v, k = 100) => Math.round(v * k) / k;
  const pose = kind === 'move' && !ev.altKey ? poser(part, start) : null;
  const mv = (e) => {
    const dx = e.clientX - start[0], dy = e.clientY - start[1];
    if (!moved && Math.hypot(dx, dy) < 3) return;
    moved = true;
    if (pose) {
      next = { pose: pose(e.clientX, e.clientY) };
      for (const [p, v] of Object.entries(next.pose)) partEl(p).style.setProperty('rotate', `${v.rot}deg`, 'important');
    } else if (kind === 'move') {
      let [px, py] = lin(pinv, dx, dy);
      if (e.shiftKey) { if (Math.abs(px) > Math.abs(py)) py = 0; else px = 0; }
      next = { x: r2(v0.x + px), y: r2(v0.y + py) };
      el.style.setProperty('translate', `${next.x}px ${next.y}px`, 'important');
    } else if (kind === 'rot') {
      let d = ((Math.atan2(e.clientY - pvScreen.y, e.clientX - pvScreen.x) - a0) * 180) / Math.PI;
      d = ((d + 540) % 360) - 180;
      let rot = v0.rot + d * flip;
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      next = { rot: r2(rot, 10) };
      el.style.setProperty('rotate', `${next.rot}deg`, 'important');
    } else if (kind === 'scale') {
      const l1 = local(e.clientX, e.clientY);
      let rx = Math.abs(l0[0]) > 1 ? l1[0] / l0[0] : 1, ry = Math.abs(l0[1]) > 1 ? l1[1] / l0[1] : 1;
      if (linked(part) || e.shiftKey) { const k = (l1[0] * l0[0] + l1[1] * l0[1]) / (l0[0] ** 2 + l0[1] ** 2 || 1); rx = ry = k; }
      next = { sx: r2(v0.sx * rx, 1000), sy: r2(v0.sy * ry, 1000) };
      el.style.setProperty('scale', `${next.sx} ${next.sy}`, 'important');
    } else if (kind === 'anchor') {
      const q = mat(elInv, e.clientX, e.clientY);
      next = { anchor: [r2(q.x), r2(q.y)] };
      el.style.setProperty('transform-origin', `${next.anchor[0]}px ${next.anchor[1]}px`, 'important');
      D.pivots[part] = next.anchor;
    }
    drawStage();
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
    if (!moved || !next) return;
    if (next.pose) return setChansOf(next.pose, part);
    if (next.anchor) return setAnchorXY(part, next.anchor);
    setChans(part, next);
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
// Several channels at once (a stage drag), by the Properties rules: an animated
// property (or Auto-key) keys all its channels at the playhead; else held.
const setChans = (part, vals) => setChansOf({ [part]: vals }, part);
// The same for several parts, saved (and undone) as one change.
function setChansOf(all, select = A.layer) {
  const st = stateOf(), F = st.frames, touched = [];
  for (const [part, vals] of Object.entries(all)) {
    const now = Object.fromEntries(CHS.map((c) => [c, valueNow(part, c)]));
    st.parts[part] = st.parts[part] || {};
    for (const prop of PR.PROPS) {
      const mine = prop.chans.filter((c) => c in vals); if (!mine.length) continue;
      const on = prop.chans.some((c) => PR.keyed(chanOf(part, c)));
      for (const c of on || A.autokey ? prop.chans : mine) {
        st.parts[part][c] = PR.setValue(chanOf(part, c), { t: A.t, v: c in vals ? vals[c] : now[c], frames: F, autokey: A.autokey || on });
        touched.push(`${part}|${c}`);
      }
    }
  }
  A.layer = select;
  return commit(touched);
}
function setAnchorXY(part, pv) {
  const pivots = JSON.parse(JSON.stringify(D.edits.pivots || {}));
  const drawn = D.drawnPivots[part];
  if (drawn && Math.abs(drawn[0] - pv[0]) < 1e-6 && Math.abs(drawn[1] - pv[1]) < 1e-6) delete pivots[part]; else pivots[part] = pv;
  return saveEdits({ poses: D.edits.poses, inputs: D.edits.inputs, pivots });
}
