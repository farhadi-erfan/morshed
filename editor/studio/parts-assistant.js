// The studio's side of the Parts tab: opening it, what it saved, the view it shows, and asking about a part.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
let PARTS_VIEW = null; // the view Parts is showing
const partsView = (v) => { try { $('partsFrame').contentWindow.postMessage({ morshed: 'show-view', view: v }, location.origin); } catch (e) { /* not open */ } };
const labelWords = (p) => (D && D.labels && D.labels[p] ? D.labels[p].label : p.replace(/_/g, ' ')).toLowerCase();
// Open the Parts tab on a character, redrawn once it's visible (a hidden frame has no size).
async function partsTo(dir) {
  D = null;
  const want = U(`/parts#${dir}`), f = $('partsFrame');
  let same = false, dirty = false;
  try { same = f.contentWindow.location.href === new URL(want, location.href).href; dirty = f.contentWindow.eval('dirty'); } catch (e) { /* not loaded */ }
  if (!same) f.src = want;
  else if (!dirty) f.contentWindow.location.reload(); // already on it: reload, for a new reference
  await show('parts');
  for (const ms of [300, 1000, 2500]) setTimeout(() => { try { $('partsFrame').contentWindow.dispatchEvent(new Event('resize')); } catch (e) { /* not loaded */ } }, ms);
}
// Generate's "Open in Parts".
addEventListener('message', (ev) => {
  if (ev.source !== $('genFrame').contentWindow || !ev.data || ev.data.morshed !== 'open-tab') return;
  if (ev.data.tab === 'parts') partsTo(cur.dir);
});
// Save layout in the Parts tab: build the character so the saved layout is
// in it right away (no separate Build), then tell the Parts tab.
addEventListener('message', (ev) => {
  if (ev.source === $('partsFrame').contentWindow && ev.data && ev.data.morshed === 'colors' && cur && !cur.noConfig) { colorsDialog(cur.name); return; }
  if (ev.source === $('partsFrame').contentWindow && ev.data && cur && !cur.noConfig && ev.data.morshed === 'from-drawing') { const why = unsavedHere(); if (why) return toast(`Save or undo first: ${why}.`); fromDrawing(); return; }
  if (ev.source === $('partsFrame').contentWindow && ev.data && cur && !cur.noConfig && ev.data.morshed === 'part-colours') { partColours(ev.data.file); return; }
  if (ev.source === $('partsFrame').contentWindow && ev.data && cur && !cur.noConfig && ev.data.morshed === 'previews') { previews(); return; }
  if (ev.source === $('partsFrame').contentWindow && ev.data && ev.data.morshed === 'hands' && cur && !cur.noConfig) { handsDialog(); return; }
  if (ev.source !== $('partsFrame').contentWindow || !ev.data || ev.data.morshed !== 'parts-saved' || !cur || cur.noConfig) return;
  const tell = (ok, error) => $('partsFrame').contentWindow.postMessage({ morshed: 'parts-applied', ok, error }, '*');
  run('build', { character: cur.name }, async () => { D = null; }).then((ok) => tell(!!ok, ok ? null : 'press Build failed at the top to see why'));
});
// A part renamed in the Parts tab's Layers: the other tabs reload the character.
addEventListener('message', (ev) => {
  if (ev.source !== $('partsFrame').contentWindow || !ev.data || ev.data.morshed !== 'parts-renamed') return;
  D = null; refreshStatus();
  say(`Renamed ${ev.data.from} to ${ev.data.to}; every tab follows.`);
});
// The parts editor's "Ask the assistant about this part": open the panel, on
// the part's view, with the part named in the message box.
// The view Parts shows: the assistant works on the same one.
addEventListener('message', (ev) => {
  if (ev.source !== $('partsFrame').contentWindow || !ev.data || ev.data.morshed !== 'view-shown') return;
  PARTS_VIEW = ev.data.view;
  const w = WANT_VIEW;
  if (w && cur && w.who === cur.dir && Date.now() < w.until && !ev.data.picked && ev.data.view !== w.view) { partsView(w.view); return; }
  const want = seenView(); // it just opened: on the view you were looking at
  if (!ev.data.picked && want && want !== ev.data.view) return partsView(want);
  if (ev.data.picked) { if (w && ev.data.view !== w.view) WANT_VIEW = null; sawView(ev.data.view); }
});
addEventListener('message', async (ev) => {
  if (ev.source !== $('partsFrame').contentWindow || !ev.data || ev.data.morshed !== 'ask-part') return;
  const part = String(ev.data.part || ''), view = ev.data.view && D && D.views.length > 1 ? viewLabel(ev.data.view) : '';
  await asstOpen({ text: part ? `${labelOf(part)}${view ? ` (${view})` : ''}: ` : '' });
});

// Expressions (Animate): each group (mouth, eyes…, a part's shape variants) is
// one layer whose Shape is keyed like any property: one shape held through the
// state, or keys, each holding until the next ({mouth: [{t, v}]} in poses.json).
const grpOf = (name) => (D.switches || []).find((g) => g.name === name);
const grpKeys = (g) => { const v = g.byState[A.state]; return Array.isArray(v) ? v.map((k) => ({ t: +k.t, v: k.v })).sort((a, b) => a.t - b.t) : null; };
function grpAt(g, t) {
  const ks = grpKeys(g);
  if (!ks) return g.byState[A.state] || g.options[0];
  let v = ks[0].v; for (const k of ks) if (k.t <= t + 1e-9) v = k.v;
  return v;
}
function grpSave(g, val) {
  const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
  const e = (poses[A.state] = poses[A.state] || {});
  e.switches = { ...(e.switches || {}), [g.name]: val };
  return saveEdits({ poses, inputs: D.edits.inputs });
}
const frameT = (t) => Math.round(t * stateOf().frames) / stateOf().frames;
// What the picker shows: the shape at the playhead, or that the hand turns with its arm.
const grpPick = (g) => (g.turns && !g.sides && ((D.edits.poses[A.state] || {}).switches || {})[g.name] === undefined ? '__auto' : grpAt(g, A.t));
// A hand: its shapes, whose side follows the arm; then each side by itself, for an animation that wants one.
const grpOpts = (g) => {
  const one = (o) => `<option value="${esc(o)}"${o === grpPick(g) ? ' selected' : ''}>${esc(optLabel(g.name, o))}</option>`;
  if (g.sides) return g.sides.map(one).join('') + `<optgroup label="Always one side">${g.options.filter((o) => !g.sides.includes(o)).map(one).join('')}</optgroup>`;
  return (g.turns ? `<option value="__auto"${grpPick(g) === '__auto' ? ' selected' : ''}>Follows the arm</option>` : '') + g.options.map(one).join('');
};
// Back to following it.
function grpAuto(g) {
  const poses = JSON.parse(JSON.stringify(D.edits.poses || {})), e = poses[A.state];
  if (!e || !e.switches || e.switches[g.name] === undefined) return timeline();
  delete e.switches[g.name];
  if (!Object.keys(e.switches).length) delete e.switches;
  return saveEdits({ poses, inputs: D.edits.inputs });
}
// A new shape at the playhead: a key when the Shape is animated (or Auto-key is on), else held through the state.
function grpSet(g, option) {
  if (option === '__auto') return grpAuto(g);
  const ks = grpKeys(g);
  if (!ks && !A.autokey) return grpSave(g, option);
  const t = frameT(A.t), base = ks || [{ t: 0, v: grpAt(g, 0) }];
  return grpSave(g, [...base.filter((k) => !nearT(k.t, t)), { t, v: option }].sort((a, b) => a.t - b.t));
}
function grpStopwatch(g) { const ks = grpKeys(g); return grpSave(g, ks ? grpAt(g, A.t) : [{ t: 0, v: grpAt(g, A.t) }]); }
function grpToggleKey(g) {
  const ks = grpKeys(g) || [{ t: 0, v: grpAt(g, 0) }], t = frameT(A.t);
  const at = ks.find((k) => nearT(k.t, t));
  if (!at) return grpSave(g, [...ks, { t, v: grpAt(g, A.t) }].sort((a, b) => a.t - b.t));
  const rest = ks.filter((k) => k !== at);
  return grpSave(g, rest.length ? rest : [{ t: 0, v: at.v }]);
}
function grpGo(g, dir) {
  const ts = (grpKeys(g) || []).map((k) => k.t), F = stateOf().frames;
  const t = dir < 0 ? PR.prevKey(ts, A.t, F) : PR.nextKey(ts, A.t, F);
  if (t !== undefined) { pause(); seek(t); timeline(); }
}
function groupRows(l, W) {
  const g = l.group, ks = grpKeys(g), F = stateOf().frames, open = A.open.has(l.name);
  const ed = !!((D.edits.poses[A.state] || {}).switches || {})[g.name];
  const name = g.variant ? `${labelOf(g.name)} shape` : g.sides ? `${exprLabel(g.name)} shape` : exprLabel(g.name);
  // Which shape plays where: a band per stretch, its name repeated along it, so it reads at any zoom or scroll.
  const spans = ks ? ks.map((k, i) => [k.t, i + 1 < ks.length ? ks[i + 1].t : 1, k.v]).filter(([a, b2]) => b2 > a) : [[0, 1, grpAt(g, 0)]];
  const bands = spans.map(([a, b2, v], i) => {
    const x0 = a * W, x1 = b2 * W;
    let txt = '';
    for (let x = x0 + (ks ? 14 : 6); x < x1 - 20; x += 220) txt += `<text x="${x}" y="16" font-size="10" style="fill:var(--muted)">${esc(optLabel(g.name, v))}</text>`;
    return `<rect x="${x0}" y="5" width="${Math.max(0, x1 - x0 - 1)}" height="16" rx="3" style="fill:var(--tick);opacity:${i % 2 ? 0.28 : 0.18}"><title>${esc(optLabel(g.name, v))}: frames ${Math.round(a * F)}–${Math.round(b2 * F)}</title></rect>${txt}`;
  }).join('');
  const dias = (ks || []).map((k) => `<g data-gt="${k.t}" style="cursor:pointer"><rect class="dia${nearT(k.t, A.t) ? ' sel' : ''}" x="${k.t * W - 5}" y="8" width="10" height="10" transform="rotate(45 ${k.t * W} 13)"><title>frame ${Math.round(k.t * F)}: ${esc(optLabel(g.name, k.v))}</title></rect></g>`).join('');
  const sw = `<button class="sw${ks ? ' on' : ''}" data-gsw="${esc(g.name)}" aria-pressed="${!!ks}" title="${ks ? `Animated: each shape you pick keys it at the playhead. Click to hold one shape (the one at the playhead) through ${esc(A.state)}` : `One shape through ${esc(A.state)}. Click to animate it: then each pick keys a shape at the playhead${A.autokey ? ' (Auto-key is on: picks key already)' : ''}`}">⏱</button>`;
  const sel = `<select data-gshape="${esc(g.name)}" aria-label="${esc(name)} at the playhead"${D.preview ? ' disabled' : ''}>${grpOpts(g)}</select>`;
  const ts = (ks || []).map((k) => k.t);
  const nav = ks ? `<span class="knav"><button data-ggo="${esc(g.name)}|-1" title="Previous key"${PR.prevKey(ts, A.t, F) === undefined ? ' disabled' : ''}>◀</button><button class="kdia${ts.some((t) => nearT(t, A.t)) ? ' on' : ''}" data-gtog="${esc(g.name)}" title="Add or remove a key at the playhead">◆</button><button data-ggo="${esc(g.name)}|1" title="Next key"${PR.nextKey(ts, A.t, F) === undefined ? ' disabled' : ''}>▶</button></span>` : '<span class="knav"></span>';
  const shapes = g.variant ? '' : `<button class="tw" data-toggle="${esc(l.name)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} the shapes of ${esc(name)}" title="Its shapes (${esc(g.options.map((o) => optLabel(g.name, o)).join(', '))}): open to move or scale one">${open ? '▾' : '▸'}</button>`;
  return `<div class="tlrow sum grp-layer${ed ? ' ed' : ''}"><div class="tllab" style="padding-left:${4 + l.depth * 12}px">${shapes || '<span class="tw"></span>'}<span class="pctl${ed ? ' ed' : ''}" title="${esc(name)}: one layer, ${g.options.length} shapes">${sw}<span class="lname">${esc(name)}</span>${sel}${nav}</span></div><div class="tltrack" style="width:${W}px"><svg width="${W}" height="26">${bands}${dias}</svg></div></div>`;
}
