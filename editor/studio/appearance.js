// The Animate tab's Appearance, keys, undo and saving.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- Appearance: the selected layer's paths, fill, outline and outline width
// (edits/paint.json, js/lib/paint.js; morshed parts <char> paint | palette). The
// same in every state; the build puts it in the SVG and the Rive file.
const paintEd = () => D.edits.paint || {};
const GR = window.morshedGradient;
function pathPaint(file, i) {
  const d = D.paths[file][i], e = ((paintEd().paths || {})[file] || {})[i] || {}, pal = paintEd().palette || {};
  const swap = (c) => (c && pal[c] ? (pal[c] === 'none' ? null : pal[c]) : c);
  const gradient = e.gradient || null;
  const fill = gradient ? gradient.stops[0].color : e.fill ? (e.fill === 'none' ? null : e.fill) : swap(d.fill);
  const stroke = e.stroke ? (e.stroke === 'none' ? null : e.stroke) : swap(d.stroke);
  const width = stroke ? (e.width !== undefined ? e.width : d.width || 1) : 0;
  return { fill, gradient, stroke, width, edited: Object.keys(e).some((k) => k !== 'was'), drawn: d };
}
const runsOfPart = (p) => Object.keys(D.paths || {}).filter((f) => D.paths[f].length && D.paths[f][0].part === p);
// The Properties row: a button with the part's colours as chips (the rows are in a window).
function appearanceButton(p) {
  const files = baseRuns(p);
  if (!files.length) return '';
  const cols = [...new Set(files.flatMap((f) => D.paths[f].map((_, i) => pathPaint(f, i))).flatMap((x) => [x.gradient ? GR.css(x.gradient) : x.fill, x.stroke]).filter(Boolean))].slice(0, 8);
  const edited = runsOfPart(p).some((f) => D.paths[f].some((_, i) => pathPaint(f, i).edited));
  return `<div class="group">Look</div><div class="prow"><button class="b" data-editshape="1" title="Edit ${esc(labelOf(p))}'s shape here, alone (or double-click it on the stage)">Edit shape…</button><button class="b" data-appearance="1" title="Fill, outline and width of each path of ${esc(labelOf(p))}, and colour swaps">Appearance…</button><span class="chips" aria-hidden="true">${cols.map((c) => `<i style="background:${esc(c)}"></i>`).join('')}</span>${edited ? '<span class="hint" style="margin-left:auto">edited</span>' : ''}</div>`;
}
function appearanceHtml(p, files = runsOfPart(p)) {
  if (!files.length) return '';
  const lab = esc(labelOf(p));
  let rows = '';
  rows += '<div class="arow ahead" aria-hidden="true"><span>Path</span><span>Fill</span><span>Outline</span><span>Width</span><span></span></div>';
  for (const f of files) {
    const names = ShapeEditor.nameAll(D.paths[f].map((x) => ({ fill: x.fill, stroke: x.stroke, area: x.area, subs: x.subs, name: x.name })));
    D.paths[f].forEach((_, i) => {
      const now = pathPaint(f, i), nm = (files.length > 1 ? f + ' · ' : '') + names[i];
      const sw = (k, c, what) => `<button class="csw${c ? '' : ' none'}"${c ? ` style="background:${esc(c)}"` : ''} data-file="${esc(f)}" data-i="${i}" data-pk="${k}" data-c="${c || ''}" aria-label="${esc(names[i])} ${what}: ${c || 'none'}" title="${what}: ${c || 'none'} (click to change)"></button>`;
      rows += `<div class="arow${now.edited ? ' ed' : ''}"><span class="pn" title="${esc(nm)}: shape ${i + 1}">${esc(nm)}</span>${now.gradient ? `<button class="csw" style="background:${GR.css(now.gradient)}" data-file="${esc(f)}" data-i="${i}" data-pk="fill" data-c="${now.fill}" aria-label="${esc(names[i])} Fill: gradient" title="Fill: a gradient (click to change)"></button>` : sw('fill', now.fill, 'Fill')}${sw('stroke', now.stroke, 'Outline')}<span class="w">${now.stroke ? `<span class="hot" tabindex="0" role="spinbutton" data-file="${esc(f)}" data-pwidth="${i}" aria-label="${esc(names[i])} outline width" title="Outline width (drawing pixels): drag to change, click to type">${fmt(now.width)}</span>` : '—'}</span><span>${now.edited ? `<button class="nb" data-file="${esc(f)}" data-i="${i}" data-preset="1" title="Back to the colours it was drawn with">↺</button>` : ''}</span></div>`;
    });
  }
  const pal = Object.entries(paintEd().palette || {});
  const palRows = pal.map(([a, b]) => `<div class="palrow"><i style="background:${a}"></i>${a} → <i style="background:${b === 'none' ? 'transparent' : b}"></i>${b}<button class="nb" data-unswap="${a}" title="Undo this swap">✕</button></div>`).join('');
  return `${rows}<div class="row" style="margin-top:6px"><button class="b" data-swap="1" title="Swap one colour for another everywhere in ${esc(D.name)}">Swap colour…</button></div>${palRows}`;
}
function setPaint(file, i, change) {
  const paint = JSON.parse(JSON.stringify(paintEd()));
  paint.paths = paint.paths || {};
  const mine = paint.paths[file] = paint.paths[file] || {};
  const d = D.paths[file][i];
  const e = mine[i] = { ...(mine[i] || {}), ...change };
  if (change && change.gradient) delete e.fill; else if (change && change.fill) delete e.gradient;
  if (change === null) delete mine[i];
  else {
    e.was = { fill: d.fill, stroke: d.stroke, width: d.stroke ? d.width : 0 };
    // A value back to the drawn one isn't an edit.
    if (e.fill && (e.fill === (d.fill || 'none'))) delete e.fill;
    if (e.stroke && (e.stroke === (d.stroke || 'none'))) delete e.stroke;
    if (e.width !== undefined && d.stroke && Math.abs(e.width - d.width) < 1e-3 && !e.stroke) delete e.width;
    if (!['fill', 'gradient', 'stroke', 'width'].some((k) => e[k] !== undefined)) delete mine[i];
  }
  if (!Object.keys(mine).length) delete paint.paths[file];
  if (!Object.keys(paint.paths).length) delete paint.paths;
  return saveEdits({ poses: D.edits.poses, inputs: D.edits.inputs, paint });
}
function setSwap(from, to) {
  const paint = JSON.parse(JSON.stringify(paintEd()));
  paint.palette = { ...(paint.palette || {}) };
  if (to) paint.palette[from] = to; else delete paint.palette[from];
  if (!Object.keys(paint.palette).length) delete paint.palette;
  return saveEdits({ poses: D.edits.poses, inputs: D.edits.inputs, paint });
}
const usedColors = () => [...new Set(Object.values(D.paths || {}).flat().flatMap((p) => [p.fill, p.stroke]).filter(Boolean))].sort();
// Animate's "?" list: editing on the stage and in the panel, and the keys.
const ANIM_KEYS = [
  'Stage',
  ['Click art', 'select its layer (or its row in the timeline)'], ['Drag art', 'move it'], ['Round handle', 'turn it'], ['Corner', 'scale it'], ['Crosshair', 'move its anchor point'], ['Double-click art', 'edit its shape'],
  'Properties',
  ['Drag a value', 'scrub it'], ['Click a value', 'type it'], ['⏱', 'animate the property: each change is then a keyframe at the playhead'],
  'Keys',
  ['P S R T A', 'show Position, Scale, Rotation, Opacity, Anchor Point (Shift adds)'], ['U', 'the animated properties'], ['J / K', 'previous / next keyframe'], ['Space', 'play / pause'], ['Home / End', 'first / last frame'], ['PageUp / PageDown', 'a frame back / forward'],
  ['F9', 'Easy Ease (Shift: in; ' + (MAC ? '⌘' : 'Ctrl') + '+Shift: out)'], ['Esc', 'deselect'],
  'View',
  ['+ / − / 0', 'zoom the stage in / out / fit'], [(MAC ? '⌘' : 'Ctrl') + ' + scroll, or pinch', 'zoom at the pointer'], ['Scroll or middle-drag', 'pan once zoomed in'],
];
$('aProps').addEventListener('click', (ev) => { if (ev.target.closest('[data-animkeys]')) return UI.shortcuts('Animate: editing and keys', ANIM_KEYS); if (!A.layer) return; if (ev.target.closest('[data-appearance]')) openAppearance(A.layer); if (ev.target.closest('[data-editshape]')) isolatePart(A.layer); });
// The Appearance window: every path of the part (fill, outline, width) and the
// colour swaps. From Animate it asks what a change is for: this animation only
// (a look of the part for this state, partedits.js variants) or every animation.
let APP = null;
// From Parts: one part as drawn, for every animation.
async function partColours(file) {
  if (!D) await loadChar(); if (!D) return;
  const f = (D.paths[file] || []).length ? file : null;
  if (!f) return toast('Save the layout first: this part isn\u2019t in the character yet.');
  return openAppearance(D.paths[f][0].part, f);
}
async function openAppearance(part, only = null) {
  const body = document.createElement('div'); body.className = 'props appwin';
  const look0 = baseRuns(part).map((f) => lookIn(f, A.state)).find(Boolean);
  APP = { part, body, state: A.state, look: look0 || lookName(A.state), scope: only ? 'all' : 'this', only };
  renderAppearance();
  body.addEventListener('change', async (ev) => {
    if (ev.target.id === 'appScope') { APP.scope = ev.target.value; return renderAppearance(); }
  });
  body.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.pk) {
      return colourPop(b, d.c, async (c) => {
        const f = await appTarget(d.file); if (!f) return;
        await setPaint(f, +d.i, typeof c === 'object' ? { gradient: c } : { [d.pk]: c }); renderAppearance();
      }, d.pk === 'fill' ? { gradient: pathPaint(d.file, +d.i).gradient } : null);
    }
    if (d.preset) { await setPaint(d.file, +d.i, null); return renderAppearance(); }
    if (d.unswap) { await setSwap(d.unswap, null); return renderAppearance(); }
    if (d.swap) appearanceAct(b);
  });
  UI.wireHot(body, { value: hotValue, step: stepOf, fmt: (v) => fmt(v), set: async (h, v) => { const f = await appTarget(h.dataset.file); if (f) await setPaint(f, +h.dataset.pwidth, { width: Math.max(0, +(+v).toFixed(3)) }); renderAppearance(); }, cancel: () => renderAppearance() });
  await UI.win({ title: `Appearance: ${labelOf(part)}`, body, wide: true, buttons: [{ label: 'Close', value: true, primary: true, plain: true }] });
  APP = null;
}
// The files the window shows: as drawn (every animation), or this state's look.
function appFiles() {
  if (APP.only) return [APP.only];
  return baseRuns(APP.part).map((f) => (APP.scope === 'this' && D.paths[`${f}_${APP.look}`] ? `${f}_${APP.look}` : f));
}
// Where a change goes: this state's look (made now, a copy, if new) or the part as drawn.
async function appTarget(file) {
  if (APP.scope !== 'this' || file.endsWith(`_${APP.look}`)) return file;
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/variant`), { method: 'POST', body: JSON.stringify({ file, option: APP.look, state: APP.state }) });
  if (!r.ok) { say(await r.text(), true); return null; }
  await reloadAnim();
  return (await r.json()).name;
}
// A colour popover by a swatch: the character's colours, a picker, hex, None.
// grad: {gradient} where the shape can have one: pick then also gets a gradient.
function colourPop(anchor, current, pick, grad = null) {
  document.querySelectorAll('.cpop').forEach((x) => x.remove());
  const pop = document.createElement('div'); pop.className = 'cpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Colour');
  const cur0 = /^#[0-9a-f]{6}$/i.test(current || '') ? current.toLowerCase() : '';
  pop.innerHTML = `<div class="cchips">${usedColors().map((c) => `<button type="button" class="cchip${c === cur0 ? ' on' : ''}" data-cc="${esc(c)}" style="background:${esc(c)}" title="${esc(c)}" aria-label="${esc(c)}"></button>`).join('')}</div>
    <div class="crow"><input type="color" value="${cur0 || '#000000'}" aria-label="Pick any colour"><input type="text" class="hex" value="${cur0}" placeholder="#rrggbb" maxlength="7" aria-label="Hex colour" spellcheck="false"><span class="grow" style="flex:1"></span><button type="button" class="b mini" data-cnone title="No colour">None</button></div>`;
  const holder = anchor.closest('dialog') || document.body; holder.append(pop);
  if (grad) gradientPane(pop, cur0, grad.gradient, pick);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - 230) + 'px';
  pop.style.top = (r.bottom + 220 > innerHeight ? r.top - pop.offsetHeight - 4 : r.bottom + 4) + 'px';
  const close = () => { pop.remove(); removeEventListener('pointerdown', away, true); anchor.focus(); };
  const go = (c) => { close(); pick(c); };
  const away = (e) => { if (!pop.contains(e.target) && e.target !== anchor) { pop.remove(); removeEventListener('pointerdown', away, true); } };
  addEventListener('pointerdown', away, true);
  const hex = pop.querySelector('.hex'), col = pop.querySelector('input[type=color]');
  const norm = (v) => { let t = v.trim().toLowerCase(); if (t && t[0] !== '#') t = '#' + t; if (/^#[0-9a-f]{3}$/.test(t)) t = '#' + [...t.slice(1)].map((x) => x + x).join(''); return /^#[0-9a-f]{6}$/.test(t) ? t : null; };
  pop.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.cc && !b.closest('.gpane')) go(b.dataset.cc); if ('cnone' in b.dataset) go('none'); });
  col.addEventListener('input', () => { hex.value = col.value; hex.classList.remove('bad'); });
  col.addEventListener('change', () => go(col.value.toLowerCase()));
  hex.addEventListener('input', () => { const t = norm(hex.value); hex.classList.toggle('bad', !t && hex.value.trim() !== ''); if (t) col.value = t; });
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Enter' && e.target === hex) { e.preventDefault(); e.stopPropagation(); const t = norm(hex.value); if (t) go(t); else hex.classList.add('bad'); }
  });
  (pop.querySelector('.cchip.on') || hex).focus();
}
// The gradient side of the colour popover: Solid, Line or Round; its colours and where
// they sit, and which way it goes. Apply keeps it open, to look and change again.
function gradientPane(pop, colour, has, pick) {
  const solid = document.createElement('div'), pane = document.createElement('div'), kinds = document.createElement('div');
  pop.tabIndex = -1;
  solid.append(...pop.childNodes); pane.className = 'gpane'; kinds.className = 'gkinds'; kinds.setAttribute('role', 'group'); kinds.setAttribute('aria-label', 'Kind of fill');
  kinds.innerHTML = [['solid', 'Solid'], ['linear', 'Line'], ['radial', 'Round']].map(([k, l]) => `<button type="button" class="b mini" data-gk="${k}">${l}</button>`).join('');
  pop.append(kinds, solid, pane);
  const c0 = colour || '#c9813f', lighter = '#' + [1, 3, 5].map((k) => Math.round(parseInt(c0.slice(k, k + 2), 16) * 0.5 + 127.5).toString(16).padStart(2, '0')).join('');
  let g = has ? JSON.parse(JSON.stringify(has)) : { type: 'linear', angle: 180, stops: [{ at: 0, color: lighter }, { at: 1, color: c0 }] }, on = 0, kind = has ? has.type : 'solid';
  // The part's own colours first, the biggest shapes' before the rest.
  const own = APP ? runsOfPart(APP.part).flatMap((f) => D.paths[f]).sort((a, b) => (b.area || 0) - (a.area || 0)).map((x) => x.fill) : [];
  const near = [...new Set([...own, ...usedColors()].filter((c) => /^#[0-9a-f]{6}$/.test(c || '')))].slice(0, 16);
  const pct = (v) => Math.round(v * 100);
  const line = (k, label, min, max, v, unit) => `<label class="gline"><span>${label}</span><input type="range" data-gv="${k}" min="${min}" max="${max}" value="${v}"><output>${v}${unit}</output></label>`;
  const swatch = () => { const s = pane.querySelector('.gshow'); if (s) s.style.background = GR.css({ ...g, stops: [...g.stops].sort((a, b) => a.at - b.at) }); };
  const paint = () => {
    for (const b of kinds.children) b.setAttribute('aria-pressed', String(b.dataset.gk === kind));
    solid.hidden = kind !== 'solid'; pane.hidden = kind === 'solid'; if (kind === 'solid') return;
    pane.innerHTML = `<div class="gshow" aria-hidden="true"></div>
      ${g.stops.map((s, i) => `<div class="gstop${i === on ? ' on' : ''}" data-gs="${i}"><input type="color" value="${s.color}" aria-label="Colour ${i + 1}"><input type="range" min="0" max="100" value="${pct(s.at)}" aria-label="Where colour ${i + 1} sits" title="Where it sits along the gradient"><output>${pct(s.at)}%</output><button type="button" class="nb" data-gx="${i}"${g.stops.length < 3 ? ' disabled' : ''} title="Take this colour out" aria-label="Take colour ${i + 1} out">✕</button></div>`).join('')}
      <div class="crow"><button type="button" class="b mini" data-gadd${g.stops.length >= GR.MAX ? ' disabled' : ''}>+ Colour</button><button type="button" class="b mini" data-gswap title="The other way round">Swap</button></div>
      <div class="cchips" title="Use one of its colours for the picked row">${near.map((c) => `<button type="button" class="cchip" data-cc="${esc(c)}" style="background:${esc(c)}" title="${esc(c)}" aria-label="${esc(c)}"></button>`).join('')}</div>
      ${g.type === 'linear' ? line('angle', 'Direction', 0, 360, Math.round(g.angle), '°') : line('x', 'Across', 0, 100, pct(g.x), '%') + line('y', 'Down', 0, 100, pct(g.y), '%') + line('size', 'Size', 10, 200, pct(g.size), '%')}
      <div class="crow"><span class="grow" style="flex:1"></span><button type="button" class="b mini primary" data-gapply>Apply</button></div>`;
    swatch();
    if (pop.isConnected && !pop.contains(document.activeElement)) pop.focus({ preventScroll: true }); // the button pressed was drawn again: Esc still closes only this
  };
  kinds.onclick = (e) => {
    const k = e.target.dataset.gk; if (!k) return; kind = k;
    if (k !== 'solid' && g.type !== k) g = k === 'linear' ? { type: k, angle: 180, stops: g.stops } : { type: k, x: 0.5, y: 0.5, size: 1, stops: g.stops };
    paint(); fit();
  };
  pane.addEventListener('input', (e) => {
    const row = e.target.closest('.gstop'), v = e.target.value;
    if (row) { on = +row.dataset.gs; const s = g.stops[on]; if (e.target.type === 'color') s.color = v.toLowerCase(); else { s.at = v / 100; row.querySelector('output').textContent = `${v}%`; } pane.querySelectorAll('.gstop').forEach((r, i) => r.classList.toggle('on', i === on)); }
    else if (e.target.dataset.gv) { const k = e.target.dataset.gv; g[k] = k === 'angle' ? +v : v / 100; e.target.nextElementSibling.textContent = v + (k === 'angle' ? '°' : '%'); }
    swatch();
  });
  pane.addEventListener('click', (e) => {
    const row = e.target.closest('.gstop'), b = e.target.closest('button');
    if (row && !b) { on = +row.dataset.gs; pane.querySelectorAll('.gstop').forEach((r, i) => r.classList.toggle('on', i === on)); return; }
    if (!b) return; const d = b.dataset;
    if (d.cc) g.stops[on].color = d.cc;
    else if (d.gx) { g.stops.splice(+d.gx, 1); on = 0; }
    else if ('gadd' in d) { const s = [...g.stops].sort((x, y) => x.at - y.at); let w = 0; for (let i = 1; i < s.length - 1; i++) if (s[i + 1].at - s[i].at > s[w + 1].at - s[w].at) w = i; s.splice(w + 1, 0, { at: Math.round((s[w].at + s[w + 1].at) * 50) / 100, color: s[w].color }); g.stops = s; on = w + 1; }
    else if ('gswap' in d) g.stops = g.stops.map((s) => ({ ...s, at: Math.round((1 - s.at) * 100) / 100 })).reverse();
    else if ('gapply' in d) { b.disabled = true; Promise.resolve(pick(GR.clean(g))).finally(() => { b.disabled = false; }); return; }
    paint(); fit();
  });
  const fit = () => requestAnimationFrame(() => { const r = pop.getBoundingClientRect(); if (r.bottom > innerHeight - 8) pop.style.top = Math.max(8, innerHeight - r.height - 8) + 'px'; });
  paint(); fit();
}
function renderAppearance() {
  if (!APP || !D) return;
  const lab = esc(labelOf(APP.part));
  APP.body.innerHTML = `${APP.only ? '<p class="hint">In every animation.</p>' : ''}<label class="ascope"${APP.only ? ' hidden' : ''} title="This animation only: a look of ${lab} for ${esc(APP.state)} (an expression option). All animations: ${lab} as drawn.">Changes <select id="appScope"><option value="this"${APP.scope === 'this' ? ' selected' : ''}>This animation only (${esc(APP.state)})</option><option value="all"${APP.scope === 'all' ? ' selected' : ''}>All animations</option></select></label>${appearanceHtml(APP.part, appFiles())}`;
}
function appearanceAct(b) {
  const d = b.dataset;
  if (d.swap) {
    const cols = usedColors();
    const sel = A.layer && runsOfPart(A.layer).length ? pathPaint(runsOfPart(A.layer)[0], 0).drawn.fill : cols[0];
    form(`Swap a colour in ${D.name}`, [{ k: 'from', label: 'colour', options: cols, value: sel }, { k: 'to', label: 'becomes', value: '#', w: 90 }], ({ from, to }) => {
      if (!/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(to) && to !== 'none') { say('A colour like #c9813f, or none', true); return false; }
      let t = to.toLowerCase(); if (t !== 'none' && t[0] !== '#') t = '#' + t; if (t.length === 4) t = '#' + [...t.slice(1)].map((x) => x + x).join('');
      return setSwap(from, t).then((ok) => { renderAppearance(); return ok; });
    });
  }
}

// The Properties panel: the selected layer's Transform, and the selected keys.
function propsPanel() {
  const box = $('aProps');
  if (!A.layer) {
    box.innerHTML = '<div style="display:flex;align-items:center;gap:8px"><span class="hint" style="flex:1">Select a layer to see its properties.</span><button class="b help" data-animkeys="1" title="How to edit, and the keys (?)" aria-label="How to edit, and the keys">?</button></div>';
  } else {
    const p = A.layer, lab = D.labels[p] || {};
    box.innerHTML = `<div class="phead"><span class="lname" title="Double-click to rename (the id stays ${esc(p)})">${esc(labelOf(p))}</span>${badge(p)}<button class="b" data-rename="${esc(p)}" title="Rename this layer (a label: the part's id stays ${esc(p)})">Rename</button></div>
      <div class="pid">id ${esc(p)}${lab.auto === false ? ` · was “${esc(lab.made)}”` : ''}</div>
      <div class="group">Transform · ${esc(A.state)}</div>
      <div class="prow">${anchorCtl(p)}</div>` +
      propsOf(p).map((prop) => `<div class="prow">${propCtl(p, prop)}</div>`).join('') + exprRows(p) + appearanceButton(p);
  }
  keyPanel();
}
// The expressions inside a layer (a head's mouth and eyes, a hand's shapes):
// changed and keyed from the parent's Properties too, like its transform.
function groupsUnder(p) {
  const inside = new Set([p]);
  for (const v of viewsShown()) {
    const list = D.tree[v] || [], i = list.findIndex((n) => n.name === p);
    if (i < 0) continue;
    for (let j = i + 1; j < list.length && list[j].depth > list[i].depth; j++) inside.add(list[j].name);
  }
  return (D.switches || []).filter((g) => (g.variant ? inside.has(g.name) : Object.values(g.parts || {}).some((ps) => ps.some((x) => inside.has(x)))));
}
function exprRows(p) {
  const gs = groupsUnder(p);
  if (!gs.length) return '';
  const F = stateOf().frames;
  return `<div class="group">Expressions · ${esc(A.state)}</div>` + gs.map((g) => {
    const ks = grpKeys(g), name = g.variant ? `${labelOf(g.name)} shape` : exprLabel(g.name);
    const onKey = (ks || []).some((k) => nearT(k.t, A.t));
    return `<div class="prow"><span class="pctl${((D.edits.poses[A.state] || {}).switches || {})[g.name] ? ' ed' : ''}"><button class="sw${ks ? ' on' : ''}" data-gsw="${esc(g.name)}" aria-pressed="${!!ks}" title="${ks ? 'Animated: each shape you pick keys it at the playhead. Click to hold one shape instead' : 'One shape through this animation. Click to animate it'}">⏱</button><span class="pname">${esc(name)}</span><select data-gshape="${esc(g.name)}" aria-label="${esc(name)} at the playhead"${D.preview ? ' disabled' : ''}>${grpOpts(g)}</select>${ks ? ` <button class="b kdia${onKey ? ' on' : ''}" data-gtog="${esc(g.name)}" title="Add or remove a key at frame ${Math.round(A.t * F)}">◆</button>` : ''}</span></div>`;
  }).join('');
}
$('aProps').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-gsw],[data-gtog]'); if (!b) return;
  if (b.dataset.gsw) grpStopwatch(grpOf(b.dataset.gsw)); else grpToggleKey(grpOf(b.dataset.gtog));
});
$('aProps').addEventListener('change', (ev) => {
  const s = ev.target.closest('select[data-gshape]'); if (s) grpSet(grpOf(s.dataset.gshape), s.value);
});
// The selected keys: frame, value and easing (in the Properties panel).
function keyPanel() {
  const box = $('aKey');
  const sel = [...A.sel].map((s) => { const [p, c, i] = s.split('|'); return { p, c, i: +i }; }).filter((o) => { const v = chanOf(o.p, o.c); return Array.isArray(v) && v[o.i]; });
  if (!sel.length) { box.innerHTML = ''; return; }
  const k0 = chanOf(sel[0].p, sel[0].c)[sel[0].i], F = stateOf().frames, prop = propOf(sel[0].c);
  const one = sel.length === 1 || sel.every((o) => o.p === sel[0].p && nearT(chanOf(o.p, o.c)[o.i].t, k0.t));
  box.innerHTML = `<div class="group">Keyframe${sel.length > 1 && !one ? 's' : ''}</div><p><b>${one ? `${esc(labelOf(sel[0].p))} · ${prop.label}` : `${sel.length} keys`}</b>${one ? ` at frame ${Math.round(k0.t * F)}` : ''}</p>
    ${one ? `<label class="inp">frame <input id="kFrame" type="number" min="0" max="${F}" value="${Math.round(k0.t * F)}" style="width:90px" aria-label="Keyframe's frame"></label>` : ''}
    <label class="inp">easing to the next key <select id="kEase" aria-label="Easing">${EASES.map((e) => `<option value="${e}" ${e === (k0.ease || 'inout') ? 'selected' : ''}>${easeWord(e)}</option>`).join('')}</select></label>
    <div class="row"><button class="b" id="kDel" title="Delete (or Backspace)">Delete ${sel.length > 1 ? 'keys' : 'key'}</button></div>`;
  $('kEase').onchange = () => setEase($('kEase').value);
  $('kDel').onclick = deleteKeys;
  if (one) $('kFrame').onchange = () => { for (const o of sel) chanOf(o.p, o.c)[o.i].t = Math.max(0, Math.min(1, Math.round(+$('kFrame').value) / F)); commit([...new Set(sel.map((o) => `${o.p}|${o.c}`))]); };
}
$('aAutokey').onclick = () => {
  A.autokey = !A.autokey;
  try { localStorage.setItem('morshed-autokey', A.autokey ? '1' : '0'); } catch (e) { /* this page only */ }
  autokeyButton(); timeline();
  toast(A.autokey ? 'Auto-key is on: what you move is remembered at this moment of the animation.' : 'Auto-key is off: a part that isn\'t animated yet is set for the whole animation.');
};
function autokeyButton() { $('aAutokey').classList.toggle('on', A.autokey); $('aAutokey').setAttribute('aria-pressed', String(A.autokey)); }
autokeyButton();
// After Effects' keyframe assistants (editor/props.js easeKeys; morshed anim ease).
const ASSISTS = [['easy', 'Easy Ease', 'F9'], ['easeIn', 'Easy Ease In', MAC ? '⇧F9' : 'Shift+F9'], ['easeOut', 'Easy Ease Out', MAC ? '⌘⇧F9' : 'Ctrl+Shift+F9'], ['linear', 'Linear', ''], ['hold', 'Toggle Hold Keyframe', MAC ? '⌘⌥H' : 'Ctrl+Alt+H']];
function easeMenu(x, y) {
  const n = A.sel.size;
  const why = { easy: 'Slow into these keys and out of them', easeIn: 'Slow arriving at these keys', easeOut: 'Slow leaving these keys', linear: 'Constant speed on both sides of these keys', hold: 'Hold the value until the next key (again: back to linear)' };
  UI.menu(x, y, [...ASSISTS.map(([mode, label, kb]) => ({ label, kb, title: why[mode], run: () => assist(mode) })), '-', { note: `${n} key${n > 1 ? 's' : ''} selected` }]);
}
function assist(mode) {
  if (!A.sel.size) return say('Select keyframes first (click a diamond; Shift-click adds).', true);
  const by = {};
  for (const s of A.sel) { const [p, c, i] = s.split('|'); (by[`${p}|${c}`] = by[`${p}|${c}`] || []).push(+i); }
  for (const [pc, idx] of Object.entries(by)) {
    const [p, c] = pc.split('|'), ks = chanOf(p, c);
    if (Array.isArray(ks)) stateOf().parts[p][c] = PR.easeKeys(ks, idx, mode);
  }
  return commit(Object.keys(by));
}
function setEase(e) {
  const touched = new Set();
  for (const s of A.sel) { const [p, c, i] = s.split('|'); const k = chanOf(p, c)[+i]; if (k) { k.ease = e; touched.add(`${p}|${c}`); } }
  commit([...touched]);
}
function deleteKeys() {
  const by = {};
  for (const s of A.sel) { const [p, c, i] = s.split('|'); (by[`${p}|${c}`] = by[`${p}|${c}`] || []).push(+i); }
  for (const [pc, idx] of Object.entries(by)) {
    const [p, c] = pc.split('|'), ks = chanOf(p, c);
    const left = ks.filter((_, i) => !idx.includes(i));
    stateOf().parts[p][c] = left.length > 1 ? left : left.length === 1 ? left[0].v : valueAt(ks, 0); // one key left: held
  }
  A.sel.clear();
  commit(Object.keys(by));
}
$('tl').addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); pause(); seek(A.t + (e.key === 'ArrowLeft' ? -1 : 1) / stateOf().frames); }
});
// The Animate tab's shortcuts, After Effects' where it has one:
//   P S R T A  reveal Position, Scale, Rotation, Opacity, Anchor Point (Shift adds)
//   U          reveal the animated properties          J / K   previous / next keyframe
//   Space      play / pause      Home / End  first / last frame    PageUp / PageDown  a frame
//   F9, Shift+F9, Ctrl/Cmd+Shift+F9, Ctrl/Cmd+Alt+H  easing of the selected keys
//   Esc        deselect          Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z  undo, redo
const REVEAL = { KeyP: 'position', KeyS: 'scale', KeyR: 'rotation', KeyT: 'opacity', KeyA: 'anchor', KeyU: 'keyed' };
function reveal(id, add) {
  const layer = A.layer || null;
  const same = A.reveal && A.reveal.layer === layer;
  let props = new Set(add && same ? A.reveal.props : []);
  if (id === 'keyed') props = new Set(same && A.reveal.props.has('keyed') && !add ? [] : ['keyed']);
  else { props.delete('keyed'); if (add && props.has(id)) props.delete(id); else if (!add && same && A.reveal.props.size === 1 && A.reveal.props.has(id)) props.clear(); else props.add(id); }
  A.reveal = props.size ? { props, layer } : null;
  if (!A.reveal && layer) A.open.delete(layer);
  timeline();
}
function visibleKeyTimes() {
  const F = stateOf().frames, ts = [];
  for (const l of A.layer ? [{ name: A.layer }] : layers()) {
    const chs = stateOf().parts[l.name] || {};
    for (const t of PR.keyTimes(chs, F)) if (!ts.some((x) => nearT(x, t))) ts.push(t);
  }
  return ts.sort((a, b) => a - b);
}
addEventListener('keydown', (e) => {
  const tg = e.target instanceof Element ? e.target : document.body;
  if (tab !== 'animate' || ['INPUT', 'SELECT', 'TEXTAREA'].includes(tg.tagName) || tg.isContentEditable) return;
  if (tg.closest('#asst, .menu')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.code === 'KeyZ') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (e.key === 'F9') { e.preventDefault(); return assist(mod && e.shiftKey ? 'easeOut' : e.shiftKey ? 'easeIn' : 'easy'); }
  if (mod && e.altKey && e.code === 'KeyH') { e.preventDefault(); return assist('hold'); }
  if (mod || e.altKey) return;
  const hot = tg.closest('.hot');
  if (REVEAL[e.code] && !hot) { e.preventDefault(); return reveal(REVEAL[e.code], e.shiftKey); }
  if (e.code === 'KeyJ' || e.code === 'KeyK') {
    e.preventDefault(); const ts = visibleKeyTimes(), F = stateOf().frames;
    const t = e.code === 'KeyJ' ? PR.prevKey(ts, A.t, F) : PR.nextKey(ts, A.t, F);
    if (t !== undefined) { pause(); seek(t); }
    return;
  }
  if (e.key === ' ' && !tg.closest('button')) { e.preventDefault(); return A.playing ? pause() : play(); }
  if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pause(); return seek(e.key === 'Home' ? 0 : 1); }
  if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); pause(); return seek(A.t + (e.key === 'PageUp' ? -1 : 1) / stateOf().frames); }
  if (e.key === 'Escape') { if (A.sel.size) A.sel.clear(); else A.layer = null; A.reveal = null; return timeline(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && A.sel.size && !hot) { e.preventDefault(); return deleteKeys(); }
});

// Saving: the touched channels go into edits/poses.json (whole key lists), with undo.
const KINDS = ['poses', 'inputs', 'pivots', 'labels', 'paint'];
function snapshot() { return JSON.stringify(Object.fromEntries(KINDS.map((k) => [k, D.edits[k] || {}]))); }
const hist = () => (HIST[cur.name] = HIST[cur.name] || { past: [], future: [] });
async function saveEdits(next, { record = true } = {}) {
  if (record) { hist().past.push(snapshot()); hist().future = []; }
  for (const kind of KINDS) {
    const data = next[kind];
    if (data === undefined || JSON.stringify(data || {}) === JSON.stringify(D.edits[kind] || {})) continue;
    const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/edits/${kind}`), { method: 'POST', body: JSON.stringify(data || {}) });
    if (!r.ok) { say(await r.text(), true); if (record) hist().past.pop(); await reloadAnim(); return false; }
  }
  if (next.paint !== undefined) try { const f = $('partsFrame').contentWindow; if (f.repaint) f.repaint(); } catch (e) { /* Parts isn't open */ }
  await reloadAnim();
  say('Saved.'); refreshStatus();
  return true;
}
async function reloadAnim() { const t = A.t, playing = A.playing; await loadChar(); A.t = t; A.playing = playing; animate(); }
function commit(pcs) {
  const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
  const e = (poses[A.state] = poses[A.state] || {});
  e.parts = e.parts || {};
  for (const pc of pcs) {
    const [p, c] = pc.split('|');
    let v = chanOf(p, c);
    if (Array.isArray(v)) v = v.map((k) => ({ t: k.t, v: k.v, ...(k.ease && k.ease !== 'inout' ? { ease: k.ease } : {}) })).sort((a, b) => a.t - b.t);
    (e.parts[keyOf(p)] = e.parts[keyOf(p)] || {})[c] = v;
  }
  return saveEdits({ poses, inputs: D.edits.inputs });
}
async function undo() { const h = hist(); if (!h.past.length) return say('Nothing to undo.'); h.future.push(snapshot()); const s = JSON.parse(h.past.pop()); A.sel.clear(); await saveEdits(s, { record: false }); say('Undone.'); }
async function redo() { const h = hist(); if (!h.future.length) return say('Nothing to redo.'); h.past.push(snapshot()); const s = JSON.parse(h.future.pop()); A.sel.clear(); await saveEdits(s, { record: false }); say('Redone.'); }

// Forms in the side panel.
$('aRevertState').onclick = async () => {
  const isNew = (D.newStates || []).includes(A.state);
  if (!(await UI.confirm(`Revert "${A.state}"?`, `Every edit to "${A.state}" goes${isNew ? ', and so does the state: it is a new one' : ''}. Undo brings it back.`, { ok: 'Revert', danger: true }))) return;
  const poses = JSON.parse(JSON.stringify(D.edits.poses)); delete poses[A.state];
  if (isNew) A.state = null;
  await saveEdits({ poses, inputs: D.edits.inputs });
};
$('aNew').onclick = async () => {
  const from = stateOf();
  const v = await UI.form({
    title: 'New animation', ok: 'Make it',
    intro: 'A copy of another animation to start from.',
    fields: [{ k: 'name', label: 'Name', placeholder: 'hop' }, { k: 'from', label: 'Start from', value: from.name, options: D.states.map((x) => x.name) }],
    check: ({ name }) => (!/^[\w-]+$/.test(name) ? 'Name it with letters, digits and -.' : D.art.meta.states.includes(name) ? `"${name}" exists already.` : null),
  });
  if (!v) return;
  { const { name, from: fromName } = v;
    const src = D.states.find((x) => x.name === fromName);
    const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
    poses[name] = { frames: src.frames, loop: src.loop, ...(src.view ? { view: src.view } : {}), parts: JSON.parse(JSON.stringify(src.parts)) };
    A.state = name;
    return saveEdits({ poses, inputs: D.edits.inputs });
  }
};
