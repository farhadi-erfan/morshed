// The Animate tab's timeline.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- The timeline: every layer of the state's view (its parts, indented by
// their nesting), and under an open layer its Transform properties, the way
// After Effects shows them. The rules for editing (stopwatch, auto-key, keys at
// the playhead) are editor/props.js's, shared with `morshed anim set|stopwatch`.
const PR = window.morshedProps;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
A.layer = null;
try { A.autokey = localStorage.getItem('morshed-autokey') === '1'; } catch (e) { A.autokey = false; }
A.unlinked = new Set(); // parts whose scale chain is off (on by default)
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// A view by name, with what it shows when the name doesn't say it (quarter: three-quarter).
const KIND_WORDS = { front: 'facing us', quarter: 'three-quarter', side: 'profile', back: 'from behind', down: 'top-down, facing us', up: 'top-down, from behind', downQuarter: 'diagonal, facing us', upQuarter: 'diagonal, from behind' };
const viewLabel = (v) => { const k = (D && D.viewKinds || {})[v]; return cap1(v) + (k && k !== v ? ` (${KIND_WORDS[k] || k})` : ''); };
const labelOf = (p) => (D.labels && D.labels[p] ? D.labels[p].label : p);
const badge = (p) => (D.views.length > 1 && D.labels && D.labels[p] ? `<span class="vbadge" title="In the ${esc(D.labels[p].view)} view">${esc(cap1(D.labels[p].view))}</span>` : '');
const viewsShown = () => (viewInput() ? D.views : [stateOf().view || D.views[0]]);
function layers() {
  const out = [], seen = new Set(), done = new Set();
  const inGroup = {}; // part -> its expression group (each group is one layer: its options are its shapes)
  for (const g of D.switches || []) if (!g.variant) for (const ps of Object.values(g.parts || {})) for (const p of ps) inGroup[p] = g;
  for (const v of viewsShown()) for (const n of D.tree[v] || []) {
    if (isVariant(n.name)) continue;
    const g = inGroup[n.name];
    if (g) {
      if (!done.has(g.name)) { done.add(g.name); out.push({ name: '@' + g.name, group: g, depth: n.depth }); }
      if (A.open.has('@' + g.name)) out.push({ name: n.name, depth: n.depth + 1, shapeOf: g });
      seen.add(n.name); continue;
    }
    out.push({ name: n.name, depth: n.depth }); seen.add(n.name);
    const vg = (D.switches || []).find((x) => x.variant && x.name === n.name);
    if (vg) out.push({ name: '@' + vg.name, group: vg, depth: n.depth + 1 });
  }
  // A part of another view that this state animates anyway.
  for (const p of Object.keys(stateOf().parts)) if (!seen.has(p) && D.labels && D.labels[p]) out.push({ name: p, depth: 0 });
  return out;
}
const propChans = (part, prop) => Object.fromEntries(prop.chans.map((c) => [c, chanOf(part, c)]));
const editedChan = (part, c) => { const e = (D.edits.poses[A.state] || {}).parts || {}; const k = keyOf(part); return !!(e[k] && e[k][c] !== undefined); };
const linked = (part) => !A.unlinked.has(part);
const nearT = (a, b) => Math.abs(a - b) < 0.5 / stateOf().frames;

// The Anchor Point row (the joint: not animated, the same in every state).
function anchorCtl(p) {
  const vals = anchorOf(p).map((v, i) => `<span class="hot" tabindex="0" role="spinbutton" data-part="${esc(p)}" data-anchor="${i}" aria-label="${esc(labelOf(p))} anchor point ${'XY'[i]}" title="Anchor point ${'XY'[i]} (drawing pixels): the joint it turns and scales about, in every state. Drag to change, click to type, or drag the crosshair on the stage">${fmt(v)}</span>`).join('<span class="sep">,</span>');
  return `<span class="pctl${(D.edits.pivots || {})[p] ? ' ed' : ''}"><button disabled title="The anchor point isn't animated: it's the joint, the same in every state">⏱</button><span class="pname" title="The joint this part turns and scales about (drawing pixels); the Rig tab's joints (A)">Anchor Point</span><span class="vals">${vals}</span></span>`;
}
// One property's controls: stopwatch, name, values (hot text), the scale
// chain, the key arrows (when animated) and reset (when edited here).
function propCtl(part, prop) {
  const chs = propChans(part, prop), on = prop.chans.some((c) => PR.keyed(chs[c])), F = stateOf().frames;
  const ts = PR.keyTimes(chs, F);
  const ed = prop.chans.some((c) => editedChan(part, c));
  const vals = prop.chans.map((c, i) => `<span class="hot" tabindex="0" role="spinbutton" data-part="${esc(part)}" data-chan="${c}" aria-label="${esc(labelOf(part))} ${prop.label}${prop.chans.length > 1 ? ' ' + 'XY'[i] : ''}" title="${prop.label}${prop.chans.length > 1 ? ' ' + 'XY'[i] : ''}: drag to change (Shift ×10, Alt ×0.1), click to type">${fmt(PR.show(prop, valueNow(part, c)))}</span>`).join('<span class="sep">,</span>');
  const sw = `<button class="sw${on ? ' on' : ''}" data-sw="${esc(part)}|${prop.id}" aria-pressed="${on}" title="${on ? `Animated: each change keys ${prop.label} at the playhead. Click to remove its keys (it keeps the value at the playhead)` : `Not animated: a change holds in this state${A.autokey ? ' (Auto-key is on: it keys)' : ''}. Click to key ${prop.label} at the playhead`}">⏱</button>`;
  const chain = prop.id === 'scale' ? `<button class="chain${linked(part) ? ' on' : ''}" data-chain="${esc(part)}" aria-pressed="${linked(part)}" title="${linked(part) ? 'X and Y change together: click to unlink' : 'X and Y change apart: click to link'}">⛓</button>` : '';
  const nav = on ? `<span class="knav"><button data-kgo="${esc(part)}|${prop.id}|-1" title="Previous keyframe (J)"${PR.prevKey(ts, A.t, F) === undefined ? ' disabled' : ''}>◀</button><button class="kdia${ts.some((t) => nearT(t, A.t)) ? ' on' : ''}" data-ktog="${esc(part)}|${prop.id}" title="Add or remove a keyframe at the playhead">◆</button><button data-kgo="${esc(part)}|${prop.id}|1" title="Next keyframe (K)"${PR.nextKey(ts, A.t, F) === undefined ? ' disabled' : ''}>▶</button></span>` : '<span class="knav"></span>';
  const reset = ed ? `<button data-reset="${esc(part)}|${prop.id}" title="Reset ${prop.label} to the project's in this state (drops this state's edit; Undo brings it back)">↺</button>` : '';
  return `<span class="pctl${ed ? ' ed' : ''}" data-part="${esc(part)}" data-prop="${prop.id}">${sw}<span class="pname" title="${esc(prop.title)}">${prop.label}</span><span class="vals">${vals}${prop.unit ? `<span class="unit">${prop.unit}</span>` : ''}</span>${chain}${nav}${reset}</span>`;
}
// A property's track: its channels' curves and one diamond per key time.
function propTrack(part, prop, W) {
  const H = 26, chs = propChans(part, prop), F = stateOf().frames;
  let svg = '';
  for (const c of prop.chans) {
    const v = chs[c];
    if (!PR.keyed(v) || v.length < 2) continue;
    let lo = Math.min(...v.map((k) => k.v)), hi = Math.max(...v.map((k) => k.v));
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const y = (val) => H - 4 - ((val - lo) / (hi - lo)) * (H - 8);
    let d = '';
    for (let x = 0; x <= W; x += 2) d += `${x ? 'L' : 'M'}${x} ${y(PR.valueAt(v, x / W, c)).toFixed(1)}`;
    svg += `<path class="curve" d="${d}"${c === 'y' || c === 'sy' ? ' style="stroke-dasharray:3 2"' : ''}/>`;
  }
  for (const t of PR.keyTimes(chs, F)) {
    const ids = [], vals = [];
    let ease;
    for (const c of prop.chans) if (PR.keyed(chs[c])) chs[c].forEach((k, i) => { if (nearT(k.t, t)) { ids.push(kid(part, c, i)); vals.push(fmt(PR.show(prop, k.v))); ease = ease || k.ease; } });
    const sel = ids.every((id) => A.sel.has(id));
    svg += `<rect class="dia${sel ? ' sel' : ''}" data-k="${esc(ids.join(','))}" x="${t * W - 5}" y="${H / 2 - 5}" width="10" height="10" transform="rotate(45 ${t * W} ${H / 2})"><title>frame ${Math.round(t * F)}: ${prop.label} ${vals.join(', ')}${prop.unit} (${ease || 'inout'})</title></rect>`;
  }
  return `<svg width="${W}" height="${H}">${svg}</svg>`;
}
// Which property rows a layer shows: 'all' (opened with its triangle), a list
// (P/S/R/T/A reveal one property, U the animated ones, for the selected layer or
// every layer, as After Effects does), or none.
A.reveal = null; // {props: Set(ids, or 'keyed'), layer: name | null}
function rowsOf(p, chs, open) {
  const rv = A.reveal && (!A.reveal.layer || A.reveal.layer === p);
  if (rv) {
    if (A.reveal.props.has('keyed')) { const ids = propsOf(p).filter((x) => x.chans.some((c) => PR.keyed(chs[c]))).map((x) => x.id); return ids.length ? ids : null; }
    return ['anchor', ...propsOf(p).map((x) => x.id)].filter((id) => A.reveal.props.has(id));
  }
  return open ? 'all' : null;
}
function timeline() {
  $('tlGrid').hidden = A.table; $('tlTable').hidden = !A.table;
  if (A.table) { propsPanel(); return timingTable(); }
  const st = stateOf(), F = st.frames, W = F * A.zoom, grid = $('tlGrid');
  const keepX = grid.scrollLeft, keepY = grid.scrollTop;
  const ed = (D.edits.poses[A.state] || {}).parts || {};
  const L = layers();
  if (A.layer && !L.some((l) => l.name === A.layer)) A.layer = null;
  let html = `<div class="tlrow ruler" id="ruler"><div class="tllab">${esc(A.state)} · ${F} fr</div><div class="tltrack" style="width:${W}px"><svg width="${W}" height="22">`;
  const step = [1, 2, 5, 10, 15, 30, 60, 120].find((n) => n * A.zoom >= 34) || 120;
  for (let f = 0; f <= F; f += step) html += `<line x1="${f * A.zoom}" x2="${f * A.zoom}" y1="14" y2="22" style="stroke:var(--tick)"/><text x="${f * A.zoom + 2}" y="11" font-size="9" style="fill:var(--muted)">${f}${f % 60 === 0 ? ` · ${f / 60}s` : ''}</text>`;
  html += '</svg></div></div>';
  for (const l of L) {
    if (l.group) { html += groupRows(l, W); continue; }
    const p = l.name, chs = st.parts[p] || {}, open = A.open.has(p) || !!(rowsOf(p, chs, false) || []).length;
    let dias = '';
    for (const v of Object.values(chs)) if (PR.keyed(v)) for (const k of v) dias += `<rect class="dia sum" x="${k.t * W - 3}" y="8" width="6" height="6" transform="rotate(45 ${k.t * W} 11)"/>`;
    const animated = Object.values(chs).some(PR.keyed);
    html += `<div class="tlrow sum layer${A.layer === p ? ' on' : ''}${ed[keyOf(p)] ? ' ed' : ''}" data-layer="${esc(p)}"><div class="tllab" style="padding-left:${4 + l.depth * 12}px"><button class="tw" data-toggle="${esc(p)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} the properties of ${esc(labelOf(p))}">${open ? '▾' : '▸'}</button><span class="lname" title="${esc(labelOf(p))} (id ${esc(p)}): click to select, double-click to rename">${esc(labelOf(p))}</span>${l.depth === 0 || viewsShown().length > 1 ? badge(p) : ''}${animated ? '<span class="anim" title="Animated in this state">◆</span>' : ''}</div><div class="tltrack" style="width:${W}px"><svg width="${W}" height="22">${dias}</svg></div></div>`;
    const rows = rowsOf(p, chs, open);
    if (!rows) continue;
    const pad = `padding-left:${22 + l.depth * 12}px`;
    if (rows === 'all') html += `<div class="tlrow grp"><div class="tllab" style="${pad}">Transform</div><div class="tltrack" style="width:${W}px"></div></div>`;
    for (const id of rows === 'all' ? ['anchor', ...propsOf(p).map((x) => x.id)] : rows) {
      html += id === 'anchor'
        ? `<div class="tlrow ch prop"><div class="tllab" style="${pad}">${anchorCtl(p)}</div><div class="tltrack" style="width:${W}px"></div></div>`
        : `<div class="tlrow ch prop"><div class="tllab" style="${pad}">${propCtl(p, propOf(id))}</div><div class="tltrack" style="width:${W}px">${propTrack(p, propOf(id), W)}</div></div>`;
    }
  }
  if (!L.length) html += '<div class="empty">This state shows no parts.</div>';
  html += `<div id="playhead" style="left:${LABW + A.t * W}px"></div>`;
  grid.innerHTML = html;
  grid.scrollLeft = keepX; grid.scrollTop = keepY;
  wireTimeline();
  propsPanel();
  tick();
}
function wireTimeline() {
  const grid = $('tlGrid'), st = stateOf(), W = st.frames * A.zoom;
  const tAt = (ev) => { const r = grid.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left + grid.scrollLeft - LABW) / W)); };
  const ruler = $('ruler').querySelector('.tltrack');
  ruler.onpointerdown = (ev) => {
    pause(); seek(tAt(ev)); ruler.setPointerCapture(ev.pointerId);
    ruler.onpointermove = (e) => seek(tAt(e));
    ruler.onpointerup = () => { ruler.onpointermove = null; };
  };
  grid.querySelectorAll('.dia[data-k]').forEach((el) => {
    el.onpointerdown = (ev) => {
      if (ev.button === 2) return;
      ev.preventDefault(); $('tl').focus();
      const ks = el.dataset.k.split(',');
      A.layer = ks[0].split('|')[0];
      if (ev.shiftKey) { const all = ks.every((k) => A.sel.has(k)); ks.forEach((k) => (all ? A.sel.delete(k) : A.sel.add(k))); timeline(); return; }
      if (!ks.every((k) => A.sel.has(k))) { A.sel.clear(); ks.forEach((k) => A.sel.add(k)); }
      // Drag: every selected key moves by the same number of frames.
      const F = st.frames, x0 = ev.clientX;
      const orig = [...A.sel].map((s) => { const [p, c, i] = s.split('|'); return { p, c, i: +i, t: chanOf(p, c)[+i].t }; });
      let moved = false;
      const mv = (e) => {
        const df = Math.round((e.clientX - x0) / A.zoom);
        if (!df && !moved) return;
        moved = true;
        for (const o of orig) chanOf(o.p, o.c)[o.i].t = Math.max(0, Math.min(1, Math.round(o.t * F + df) / F));
        timeline();
      };
      const up = () => {
        removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
        if (moved) commit([...new Set(orig.map((o) => `${o.p}|${o.c}`))]);
        else timeline();
      };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    };
    el.oncontextmenu = (ev) => { ev.preventDefault(); const ks = el.dataset.k.split(','); if (!ks.every((k) => A.sel.has(k))) { A.sel.clear(); ks.forEach((k) => A.sel.add(k)); } easeMenu(ev.clientX, ev.clientY); };
  });
}
// The controls work the same in the timeline and the Properties panel: one
// set of listeners on each.
function wireProps(box) {
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b || !box.contains(b)) return;
    const d = b.dataset;
    if (d.gsw) return grpStopwatch(grpOf(d.gsw));
    if (d.gtog) return grpToggleKey(grpOf(d.gtog));
    if (d.ggo) { const [g, dir] = d.ggo.split('|'); return grpGo(grpOf(g), +dir); }
    if (d.toggle) { const was = d.toggle && b.getAttribute('aria-expanded') === 'true'; A.reveal = null; was ? A.open.delete(d.toggle) : A.open.add(d.toggle); return timeline(); }
    if (d.sw) { const [p, id] = d.sw.split('|'); return toggleStopwatch(p, propOf(id)); }
    if (d.chain) { linked(d.chain) ? A.unlinked.add(d.chain) : A.unlinked.delete(d.chain); return timeline(); }
    if (d.ktog) { const [p, id] = d.ktog.split('|'); return toggleKey(p, propOf(id)); }
    if (d.kgo) { const [p, id, dir] = d.kgo.split('|'); return goKey(p, propOf(id), +dir); }
    if (d.reset) { const [p, id] = d.reset.split('|'); return resetChannels(propOf(id).chans.map((c) => `${p}|${c}`)); }
    if (d.rename) return renameLayer(d.rename, box.querySelector('.phead .lname'));
  });
  box.addEventListener('change', (ev) => {
    const s = ev.target.closest('select[data-gshape]'); if (s && box.contains(s)) grpSet(grpOf(s.dataset.gshape), s.value);
  });
  box.addEventListener('pointerdown', (ev) => {
    const gk = ev.target.closest('[data-gt]'); if (gk && box.contains(gk)) { ev.preventDefault(); pause(); seek(+gk.dataset.gt); return timeline(); }
    const h = ev.target.closest('.hot'); if (h && box.contains(h) && ev.button === 0) { ev.preventDefault(); return hotDown(ev, h); }
  });
  box.addEventListener('keydown', (ev) => {
    const h = ev.target.closest('.hot'); if (!h) return;
    if (ev.key === 'Enter') { ev.preventDefault(); typeIn(h); }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); const s = stepOf(h) * (ev.shiftKey ? 10 : 1) * (ev.key === 'ArrowUp' ? 1 : -1); hotSet(h, hotValue(h) + s); }
  });
  box.addEventListener('dblclick', (ev) => {
    const n = ev.target.closest('.lname'); if (!n || !box.contains(n)) return;
    const row = n.closest('[data-layer]'); renameLayer(row ? row.dataset.layer : A.layer, n);
  });
}
// Selecting a layer: a click on its row (not on its controls).
$('tlGrid').addEventListener('click', (ev) => {
  if (ev.target.closest('button, .hot, input, .dia')) return;
  const row = ev.target.closest('.tlrow.layer'); if (!row) return;
  A.layer = row.dataset.layer; timeline();
});
wireProps($('tlGrid'));
wireProps($('aProps'));

// Hot text: drag to scrub, click to type. Anchor points edit the joint.
const stepOf = (h) => (h.dataset.anchor != null || h.dataset.pwidth != null ? 0.1 : propOf(h.dataset.chan).step);
const hotValue = (h) => (h.dataset.pwidth != null ? pathPaint(h.dataset.file, +h.dataset.pwidth).width : h.dataset.anchor != null ? anchorOf(h.dataset.part)[+h.dataset.anchor] : PR.show(propOf(h.dataset.chan), valueNow(h.dataset.part, h.dataset.chan)));
// The shared hot text (editor/ui.js) with Animate's values.
const HOT = { value: hotValue, step: stepOf, set: (h, v) => hotSet(h, v), fmt: (v) => fmt(v), cancel: () => timeline(), clamp: (h, v) => (h.dataset.chan === 'opacity' ? Math.max(0, Math.min(100, v)) : v) };
const hotDown = (ev, h) => UI.scrub(ev, h, HOT);
const typeIn = (h) => UI.typeIn(h, HOT);
function hotSet(h, v) { if (h.dataset.pwidth != null) return setPaint(h.dataset.file, +h.dataset.pwidth, { width: Math.max(0, +(+v).toFixed(3)) }); return h.dataset.anchor != null ? setAnchor(h.dataset.part, +h.dataset.anchor, v) : setProp(h.dataset.part, h.dataset.chan, v); }

// A new value at the playhead (editor/props.js decides: key or hold).
function setProp(part, chan, shown) {
  const prop = propOf(chan), st = stateOf(), F = st.frames;
  const next = { [chan]: PR.unshow(prop, shown) };
  if (/^k:/.test(chan)) next[chan] = Math.max(0, Math.min(1, next[chan])); // a key shape shows 0 to 100%
  if (prop.id === 'scale' && linked(part)) { const o = chan === 'sx' ? 'sy' : 'sx'; next[o] = PR.linkedScale(valueNow(part, chan), valueNow(part, o), next[chan]); }
  // An animated property keys all its channels together, as After Effects does.
  const on = prop.chans.some((c) => PR.keyed(chanOf(part, c)));
  st.parts[part] = st.parts[part] || {};
  const touched = on || A.autokey ? prop.chans : Object.keys(next);
  for (const c of touched) st.parts[part][c] = PR.setValue(chanOf(part, c), { t: A.t, v: c in next ? next[c] : valueNow(part, c), frames: F, autokey: A.autokey || on });
  A.layer = part;
  return commit(touched.map((c) => `${part}|${c}`));
}
async function toggleStopwatch(part, prop) {
  const st = stateOf(), F = st.frames, chs = propChans(part, prop);
  const on = prop.chans.some((c) => PR.keyed(chs[c]));
  if (on) {
    const n = prop.chans.reduce((s, c) => s + (PR.keyed(chs[c]) ? chs[c].length : 0), 0);
    const now = prop.chans.map((c) => fmt(PR.show(prop, valueNow(part, c)))).join(', ') + prop.unit;
    if (n > 1 && !(await UI.confirm(`Remove ${n} keyframes?`, `The keyframes of ${labelOf(part)}'s ${prop.label} in "${A.state}" go; it keeps the value at the playhead (${now}). Undo brings them back.`, { ok: 'Remove', danger: true }))) return;
  }
  st.parts[part] = st.parts[part] || {};
  for (const c of prop.chans) st.parts[part][c] = PR.stopwatch(chs[c], !on, { t: A.t, frames: F, chan: c }).value;
  A.layer = part;
  return commit(prop.chans.map((c) => `${part}|${c}`));
}
function toggleKey(part, prop) {
  const st = stateOf();
  const next = PR.toggleKey(propChans(part, prop), A.t, st.frames);
  st.parts[part] = st.parts[part] || {};
  Object.assign(st.parts[part], next);
  return commit(prop.chans.map((c) => `${part}|${c}`));
}
function goKey(part, prop, dir) {
  const F = stateOf().frames, ts = PR.keyTimes(propChans(part, prop), F);
  const t = dir < 0 ? PR.prevKey(ts, A.t, F) : PR.nextKey(ts, A.t, F);
  if (t !== undefined) { pause(); seek(t); }
}
// Back to the project's pose: the state's edits for these channels go.
function resetChannels(pcs) {
  const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
  const e = poses[A.state]; if (!e || !e.parts) return;
  for (const pc of pcs) { const [p0, c] = pc.split('|'); const p = keyOf(p0); if (e.parts[p]) { delete e.parts[p][c]; if (!Object.keys(e.parts[p]).length) delete e.parts[p]; } }
  if (!Object.keys(e.parts).length) delete e.parts;
  if (!Object.keys(e).length) delete poses[A.state];
  A.sel.clear();
  return saveEdits({ poses, inputs: D.edits.inputs });
}
// Anchor Point: the part's pivot (the Rig tab's joint, edits/pivots.json; morshed rig pivot).
const anchorOf = (part) => (D.pivots[part] || [0, 0]).map((v) => +(+v).toFixed(2));
function setAnchor(part, i, v) {
  const pv = anchorOf(part); pv[i] = +(+v).toFixed(3);
  const pivots = JSON.parse(JSON.stringify(D.edits.pivots || {}));
  const drawn = D.drawnPivots[part];
  if (drawn && Math.abs(drawn[0] - pv[0]) < 1e-6 && Math.abs(drawn[1] - pv[1]) < 1e-6) delete pivots[part]; else pivots[part] = pv;
  return saveEdits({ poses: D.edits.poses, inputs: D.edits.inputs, pivots });
}
// A layer's name (a label: the id stays; morshed parts <char> label).
// Labels (what people see) for things whose keys files use: renaming sets the label only.
const charLabel = (n) => ((chars || []).find((c) => c.name === n) || {}).label || n;
const exprLabel = (g) => ((D && D.names && D.names.expressions && D.names.expressions[g]) || cap1(g));
const optLabel = (g, o) => ((D && D.names && D.names.options && D.names.options[g] && D.names.options[g][o]) || o);
const stateLabel = (s) => ((D && D.names && D.names.states && D.names.states[s]) || s);
function renameLabel(kind, key, el, where = {}) {
  if (!el || !cur) return;
  const was = el.textContent;
  const inp = document.createElement('input');
  inp.value = was; inp.className = 'hotin'; inp.style.width = '140px'; inp.setAttribute('aria-label', `Name of ${was}`);
  el.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const fin = async (ok) => {
    if (done) return; done = true;
    const text = inp.value.trim().slice(0, 40);
    inp.replaceWith(el);
    if (!ok || text === was) return;
    try {
      const r = await fetch(U('/studio/labels'), { method: 'POST', body: JSON.stringify({ kind, key, label: text, character: cur.name, ...where }) });
      if (!r.ok) throw new Error(await r.text());
      const got = await r.json();
      if (kind === 'state') {
        D.names = D.names || { states: {} }; D.names.states[key] = got.label; el.textContent = got.label;
        const btn = el.closest('button'); if (btn) btn.title = btn.title.replace(/^[^:]*:/, `${got.label}${got.label !== key ? ` (key ${key})` : ''}:`);
      }
      say(`Renamed to ${got.label}. The app keeps calling it ${key}.`);
    } catch (e) { say(String(e.message || e), true); }
  };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); };
  inp.onblur = () => fin(true);
}
function renameLayer(part, el) {
  if (!part || !el) return;
  const was = labelOf(part), made = D.labels[part].auto ? D.labels[part].label : D.labels[part].made;
  const inp = document.createElement('input');
  inp.value = was; inp.className = 'hotin'; inp.style.width = '160px'; inp.setAttribute('aria-label', `Name of ${was}`);
  el.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const fin = (ok) => {
    if (done) return; done = true;
    const text = inp.value.trim().slice(0, 40);
    if (!ok || text === was) return timeline();
    const labels = { ...(D.edits.labels || {}) };
    if (!text || text === made) delete labels[part]; else labels[part] = text;
    saveEdits({ poses: D.edits.poses, inputs: D.edits.inputs, labels });
  };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); };
  inp.onblur = () => fin(true);
}
