// The Rig tab (joints), and zooming the stage in Rig and Animate.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- Rig: joints ----------------------------------------------------------------
let J = null; // {puppet, pivots (working copy), sel, bend}
// Fit a character's box (w x h rig units, plus room for raised arms) in a stage.
function fit(el, room = 1.25) {
  const [w, h] = D.art.meta.box, st = el.closest('.stage').getBoundingClientRect();
  const k = Math.min((st.width * 0.9) / w, (st.height * 0.9) / (h * room));
  el.dataset.fit = Math.max(80, w * k); el.dataset.room = room;
  zoomTo(el.closest('.stage'));
}
// ---- Stage zoom (Rig and Animate) -------------------------------------------------
// The art is sized to fit, times the zoom, and moved by the pan: sizing (not a CSS
// scale) keeps every handle, drag and overlay working in the same coordinates.
const Z = { k: 1, x: 0, y: 0 };
const ZMIN = 0.25, ZMAX = 8;
const zoomArt = (stage) => (stage.id === 'aStage' ? $('aHold').firstChild : stage.querySelector('.holder'));
function zoomTo(stage, k = Z.k, at) {
  const art = stage && zoomArt(stage);
  if (!art || !art.dataset.fit) return;
  k = Math.min(ZMAX, Math.max(ZMIN, k));
  if (at) { // keep the point under the cursor where it is
    const r = stage.getBoundingClientRect(), cx = at.clientX - (r.left + r.width / 2), cy = at.clientY - (r.top + r.height / 2);
    Z.x = cx - (cx - Z.x) * (k / Z.k); Z.y = cy - (cy - Z.y) * (k / Z.k);
  }
  if (k === 1 && !at) { Z.x = 0; Z.y = 0; }
  Z.k = k;
  art.style.width = +art.dataset.fit * k + 'px';
  art.style.transform = Z.x || Z.y ? `translate(${Z.x}px, ${Z.y}px)` : '';
  let bar = stage.querySelector('.zoombar');
  if (!bar) {
    stage.insertAdjacentHTML('beforeend', '<div class="zoombar" role="group" aria-label="Stage zoom"><button type="button" data-z="out" title="Zoom out (−)" aria-label="Zoom out">' + UI.icon('minus') + '</button><button type="button" class="zpct" data-z="fit" title="Fit the stage (0)"></button><button type="button" data-z="in" title="Zoom in (+)" aria-label="Zoom in">' + UI.icon('plus') + '</button></div>');
    bar = stage.querySelector('.zoombar');
    bar.onclick = (e) => { const b = e.target.closest('[data-z]'); if (b) zoomStep(stage, b.dataset.z); };
  }
  bar.querySelector('.zpct').textContent = Math.round(k * 100) + '%';
  if (stage.id === 'aStage' && typeof drawStage === 'function') drawStage();
}
function zoomStep(stage, how) {
  if (how === 'fit') { Z.x = 0; Z.y = 0; return zoomTo(stage, 1); }
  zoomTo(stage, Z.k * (how === 'in' ? 1.25 : 0.8));
}
function panBy(stage, dx, dy) { Z.x += dx; Z.y += dy; zoomTo(stage, Z.k); }
for (const stage of document.querySelectorAll('#tab-rig .stage, #aStage')) {
  // The stage changed size (the timeline filled in, a panel was dragged): fit again.
  new ResizeObserver(() => { const art = zoomArt(stage); if (D && art && art.dataset.fit && stage.clientWidth) fit(art, +art.dataset.room || undefined); }).observe(stage);
  // Ctrl/⌘ + wheel, or a trackpad pinch: zoom at the cursor. A plain wheel pans once zoomed in.
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); const d = e.deltaMode ? e.deltaY * 16 : e.deltaY; zoomTo(stage, Z.k * Math.exp(-Math.max(-25, Math.min(25, d)) * 0.01), e); }
    else if (Z.k !== 1 || Z.x || Z.y) { e.preventDefault(); panBy(stage, -e.deltaX, -e.deltaY); }
  }, { passive: false });
  // The middle button drags the view.
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 1) return;
    e.preventDefault(); e.stopPropagation();
    let lx = e.clientX, ly = e.clientY;
    stage.classList.add('zpan'); stage.setPointerCapture(e.pointerId);
    const mv = (m) => { panBy(stage, m.clientX - lx, m.clientY - ly); lx = m.clientX; ly = m.clientY; };
    const up = () => { stage.classList.remove('zpan'); stage.removeEventListener('pointermove', mv); stage.removeEventListener('pointerup', up); stage.removeEventListener('pointercancel', up); };
    stage.addEventListener('pointermove', mv); stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  }, true);
}
const zoomStage = () => (tab === 'rig' ? document.querySelector('#tab-rig .stage') : tab === 'animate' ? $('aStage') : null);
addEventListener('keydown', (e) => {
  const tg = e.target instanceof Element ? e.target : document.body;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tg.tagName) || tg.isContentEditable || document.querySelector('dialog[open]') || tg.closest('#asst, .menu')) return;
  const stage = zoomStage(); if (!stage) return;
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  const how = e.key === '+' || e.key === '=' ? 'in' : e.key === '-' || e.key === '_' ? 'out' : e.key === '0' ? 'fit' : null;
  if (how) { e.preventDefault(); zoomStep(stage, how); }
}, true);

function joints() {
  const hold = $('jHold');
  fit(hold);
  const p = puppet(hold);
  p.svg.dataset.state = '__rest'; // no state's rules: every part at rest
  J = { p, pivots: JSON.parse(JSON.stringify(D.pivots)), sel: null, dirty: false, view: J && D.views.includes(J.view) ? J.view : A.look && D.views.includes(A.look.view) ? A.look.view : D.views[0] };
  $('jMore').hidden = !!D.preview;
  $('jSave').title = 'Save the joints you moved (Ctrl/⌘ S). They sit on top of the drawing, which stays as it is; Build puts them in the app.';
  const ov = document.createElementNS(NS, 'svg');
  ov.setAttribute('class', 'overlay');
  ov.setAttribute('viewBox', p.svg.getAttribute('viewBox'));
  hold.append(ov);
  J.ov = ov;
  showView();
}
// Its views, as over Animate's stage, and a menu to copy one or remove a copy.
function rigView(v) { if (!J || !D.views.includes(v)) return; if (J.sel) bend(J.sel, 0); J.view = v; J.sel = null; J.bend = 0; showView(); }
function rigViews() {
  const copies = D.copies || {};
  $('jView').hidden = D.views.length < 2;
  viewButtons($('jView'), J.view, rigView, { words: (v) => (copies[v] ? `${viewLabel(v)}, a copy of ${viewLabel(copies[v].from)}` : viewLabel(v)) });
}
$('jMore').onclick = () => {
  const v = J.view, from = ((D.copies || {})[v] || {}).from, r = $('jMore').getBoundingClientRect();
  UI.menu(r.left, r.bottom + 4, [
    { note: from ? `${viewLabel(v)}, a copy of ${viewLabel(from)}` : viewLabel(v) },
    { label: 'Copy a view\u2026', run: copyView },
    ...(from ? [{ label: 'Remove this copy\u2026', run: () => removeView(v, from) }] : []),
  ]);
};
async function removeView(v, from) {
  if (!(await UI.confirm(`Remove the ${viewLabel(v)} view?`, `It is a copy of ${viewLabel(from)}; its own keys go with it (a saved version keeps them).`, { ok: 'Remove', danger: true }))) return;
  try { await editCmd({ tool: 'rig', character: cur.name, args: ['view', 'rm', v] }); say(`Removed the ${viewLabel(v)} view.`); J.view = null; await reloadChar(); } catch (e) { say(e.message, true); }
}
// A new view copied from a drawn one: picked by the character's view input
// (facing) when it has one, so the game can show it.
async function copyView() {
  const vi = viewInput();
  const v = await UI.form({
    title: 'Copy a view', ok: 'Add it',
    intro: 'A new view that starts as a copy of one this character has. Draw it on its own later; until then it shows the copied parts.',
    fields: [
      { k: 'name', label: 'Name', placeholder: 'downRight' },
      { k: 'from', label: 'Copy of', value: J.view, options: D.views.filter((x) => !(D.copies || {})[x]).map((x) => [x, viewLabel(x)]) },
      { k: 'tracks', label: 'Animations', value: 'reuse', options: [['reuse', 'move with the copied view'], ['copy', 'their own keys to edit']] },
    ],
    check: ({ name }) => (!/^[A-Za-z][\w-]*$/.test(name) ? 'Name it with letters, digits and -, starting with a letter.' : D.views.includes(name) ? `There's a ${name} view already.` : null),
  });
  if (!v) return;
  try {
    await editCmd({ tool: 'rig', character: cur.name, args: ['view', 'add', v.name, '--from', v.from, '--tracks', v.tracks, ...(vi ? ['--input', vi[0]] : [])] });
    say(`Added the ${v.name} view, a copy of ${v.from}. Give it a reference in Generate to draw it on its own.`);
    J.view = v.name; await reloadChar();
  } catch (e) { say(e.message, true); }
}
function showView() {
  const vi = viewInput();
  if (vi) J.p.set(vi[0], vi[1].views.findIndex((v) => v.view === J.view && !v.mirror));
  else for (const v of D.views) { const g = J.p.svg.querySelector('.p-' + CSS.escape(v)); if (g) g.style.opacity = v === J.view ? 1 : 0; }
  for (const el of J.p.svg.querySelectorAll('g[class^="p-"]')) { el.style.rotate = ''; el.style.filter = ''; }
  for (const [name, pv] of Object.entries(J.pivots)) origin(name, pv);
  rigViews(); drawHandles(); list(); selPanel();
}
const partsInView = () => (D.tree[J.view] || []).filter((n) => n.depth > 0 && !isVariant(n.name));
const edited = (name) => { const a = J.pivots[name], b = D.drawnPivots[name]; return a && b && (Math.abs(a[0] - b[0]) > 1e-6 || Math.abs(a[1] - b[1]) > 1e-6); };
function origin(name, pv) {
  for (const el of J.p.svg.querySelectorAll(`.p-${CSS.escape(name)}, .b-${CSS.escape(name)}`)) el.style.transformOrigin = `${pv[0]}px ${pv[1]}px`;
}
function drawHandles() {
  const ov = J.ov; ov.innerHTML = '';
  const r = D.art.meta.box[0] / 70;
  for (const n of partsInView()) {
    const pv = J.pivots[n.name]; if (!pv) continue;
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', pv[0]); c.setAttribute('cy', pv[1]); c.setAttribute('r', n.name === J.sel ? r * 1.4 : r);
    c.setAttribute('stroke-width', r / 2.5);
    c.setAttribute('class', 'pv' + (edited(n.name) ? ' ed' : '') + (n.name === J.sel ? ' on' : ''));
    c.dataset.part = n.name;
    const t = document.createElementNS(NS, 'title'); t.textContent = `${labelOf(n.name)} (${n.name})`; c.append(t);
    ov.append(c);
    if (n.name === J.sel) {
      const l = document.createElementNS(NS, 'text'); l.setAttribute('x', pv[0] + r * 2); l.setAttribute('y', pv[1] - r * 1.5); l.setAttribute('class', 'pvl');
      l.style.fontSize = r * 2.2 + 'px'; l.textContent = labelOf(n.name); ov.append(l);
    }
  }
}
function list() {
  const box = $('jList'), keep = box.scrollTop;
  box.innerHTML = '';
  for (const n of partsInView()) {
    const d = document.createElement('div');
    d.className = 'lrow' + (n.name === J.sel ? ' on' : '');
    d.style.paddingLeft = 6 + (n.depth - 1) * 12 + 'px';
    d.title = `id: ${n.name}`;
    d.innerHTML = `<span class="nm">${esc(labelOf(n.name))}</span>${edited(n.name) ? '<span class="ed" title="Joint moved">●</span>' : ''}`;
    d.onclick = () => select(n.name);
    d.setAttribute('role', 'option'); d.setAttribute('aria-selected', n.name === J.sel); d.tabIndex = 0;
    d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.name); } };
    box.append(d);
  }
  box.scrollTop = keep;
  $('jSave').disabled = !J.dirty; $('jRevert').disabled = !J.dirty;
}
function select(name) {
  if (J.sel && J.sel !== name) bend(J.sel, 0);
  J.sel = name; J.bend = 0;
  for (const el of J.p.svg.querySelectorAll('g[class^="p-"]')) el.style.filter = '';
  const g = J.p.svg.querySelector('.p-' + CSS.escape(name));
  if (g) g.style.filter = 'drop-shadow(0 0 1.2px var(--blue-ink)) drop-shadow(0 0 .6px var(--blue-ink))';
  drawHandles(); list(); selPanel();
  const row = $('jList').querySelector('.lrow.on'); if (row) row.scrollIntoView({ block: 'nearest' });
}
function bend(name, deg) { const g = J.p.svg.querySelector('.p-' + CSS.escape(name)); if (g) g.style.rotate = deg ? `${deg}deg` : ''; }
// Properties: the joint's Anchor Point (hot text: drag to scrub, click to type)
// and a Bend to try it (a preview only: Bend isn't saved).
function selPanel() {
  const n = J.sel;
  if (!n) return ($('jSel').innerHTML = '<div class="empty">Pick a joint: click its handle or its name.</div>');
  const pv = J.pivots[n], dv = D.drawnPivots[n], ed = edited(n);
  $('jSel').innerHTML = `<div class="phead"><span class="lname" title="${esc(labelOf(n))}">${esc(labelOf(n))}</span>${badge(n)}</div>
    <div class="pid" title="The part's id: the build, poses and edits use it">${esc(n)}</div>
    <div class="group">Joint</div>
    <div class="prow"><div class="pctl${ed ? ' ed' : ''}" title="The point the part turns about, in drawing pixels (drag the handle on the stage, or scrub here)"><span class="pname">Anchor Point</span><span class="vals">${UI.hot(pv[0], { j: 0 }, 'Anchor point X')}<span class="sep">,</span>${UI.hot(pv[1], { j: 1 }, 'Anchor point Y')}</span></div></div>
    ${ed ? `<div class="prow"><span class="lab">Drawn at</span><span class="val">${dv.map((v) => fmt(v)).join(', ')}</span></div>` : ''}
    <div class="group" title="Turn the part to check its joint looks clean when it moves. Only a preview: not saved.">Try it</div>
    <div class="prow"><div class="pctl" title="Turn the part about its joint (a preview, not saved)"><span class="pname">Bend</span><span class="vals">${UI.hot(J.bend || 0, { bend: 1 }, 'Bend')}<span class="unit">°</span></span><input type="range" id="jBend" min="-120" max="120" value="${J.bend || 0}" aria-label="Bend ${esc(labelOf(n))}"></div></div>
    <div class="acts"><button class="b" id="jWiggle" title="Swing the part back and forth once">Wiggle</button><button class="b" id="jReset" ${ed ? '' : 'disabled'} title="Put the joint back where the drawing has it">Back to drawn pivot</button></div>`;
  $('jBend').oninput = () => { J.bend = +$('jBend').value; bend(n, J.bend); const h = $('jSel').querySelector('[data-bend]'); if (h) h.textContent = fmt(J.bend); };
  $('jWiggle').onclick = () => {
    const g = J.p.svg.querySelector('.p-' + CSS.escape(n));
    g.animate([{ rotate: '0deg' }, { rotate: '-35deg' }, { rotate: '35deg' }, { rotate: '0deg' }], { duration: 1200, easing: 'ease-in-out' });
  };
  $('jReset').onclick = () => { J.pivots[n] = dv.slice(); origin(n, dv); J.dirty = true; drawHandles(); list(); selPanel(); };
}
const JHOT = {
  value: (h) => (h.dataset.bend ? J.bend || 0 : J.pivots[J.sel][+h.dataset.j]),
  step: (h) => (h.dataset.bend ? 1 : 0.1),
  clamp: (h, v) => (h.dataset.bend ? Math.max(-180, Math.min(180, v)) : v),
  live: (h, v) => { if (h.dataset.bend) bend(J.sel, v); },
  set: (h, v) => {
    const n = J.sel;
    if (h.dataset.bend) { J.bend = v; bend(n, v); return selPanel(); }
    const pv = J.pivots[n].slice(); pv[+h.dataset.j] = +(+v).toFixed(2);
    J.pivots[n] = pv; origin(n, pv); J.dirty = true; drawHandles(); list(); selPanel();
  },
  cancel: () => selPanel(),
};
UI.wireHot($('jSel'), JHOT);
const RIG_KEYS = [
  'Stage', ['Drag a handle', 'move the joint'],
  'Properties', ['Drag a value', 'scrub it (Shift ×10, Alt ×0.1)'], ['Click a value', 'type a number (Enter keeps it, Esc drops it)'],
  'View', ['+ / − / 0', 'zoom in / out / fit'], ['Ctrl/⌘ + scroll, or pinch', 'zoom at the pointer'], ['Scroll or middle-drag', 'pan once zoomed in'],
  'Joints', ['Ctrl/⌘ S', 'save joints'], ['?', 'this list'],
];
$('jHelp').onclick = () => UI.shortcuts('Rig: keyboard shortcuts', RIG_KEYS);
addEventListener('keydown', (e) => {
  if (tab !== 'rig' || !J || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) || document.querySelector('dialog[open]')) return;
  if (e.key === '?') { e.preventDefault(); UI.shortcuts('Rig: keyboard shortcuts', RIG_KEYS); }
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && !$('jSave').disabled) { e.preventDefault(); $('jSave').click(); }
});
// Dragging a handle moves the pivot (in rig units: the SVG's own coordinates).
let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const c = ev.target.closest && ev.target.closest('.pv');
  if (!c || !J) return;
  select(c.dataset.part);
  drag = { name: c.dataset.part, m: J.ov.getScreenCTM().inverse() };
  ev.preventDefault();
});
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(drag.m);
  const pv = [+pt.x.toFixed(2), +pt.y.toFixed(2)];
  J.pivots[drag.name] = pv; origin(drag.name, pv); J.dirty = true;
  drawHandles();
  const hs = $('jSel').querySelectorAll('[data-j]'); if (hs.length === 2) { hs[0].textContent = fmt(pv[0]); hs[1].textContent = fmt(pv[1]); }
});
document.addEventListener('pointerup', () => { if (drag) { drag = null; list(); selPanel(); } });
$('jSave').onclick = async () => {
  const out = {};
  for (const n of Object.keys(J.pivots)) if (edited(n)) out[n] = J.pivots[n];
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/edits/pivots`), { method: 'POST', body: JSON.stringify(out) });
  if (!r.ok) return say(await r.text(), true);
  const sel = J.sel;
  await loadChar(); joints(); if (sel) select(sel);
  say(`Saved ${Object.keys(out).length} joint edit(s). every tab follows.`); refreshStatus();
};
$('jRevert').onclick = () => { joints(); say('Discarded unsaved joint changes.'); };
