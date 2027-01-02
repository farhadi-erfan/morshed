// The Parts tab's assistant.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- the Parts assistant ----------------------------------------------------------
const PCHATS = {}; // per character, this page session
const PHIST = {}; // per character: snapshots of the parts edits before each Apply
let PPROP = null;
const partsView = (v) => { try { $('partsFrame').contentWindow.postMessage({ morshed: 'show-view', view: v }, location.origin); } catch (e) { /* not open */ } };
async function pOpen() {
  if (!D) await loadChar();
  if (!D) return;
  const keep = $('pView').value;
  $('pView').innerHTML = ''; for (const v of D.views) $('pView').add(new Option(viewLabel(v), v));
  $('pView').onchange = () => partsView($('pView').value);
  if (D.views.includes(keep)) $('pView').value = keep;
  const c = AI && AI.chat;
  $('pChatWho').innerHTML = !c ? '' : c.kind === 'agent' ? `Sent to <b>${esc(c.label)}</b> as a task: no paid request. It shows in the header while your agent works on it; nothing changes until you Apply.`
    : c.kind === 'command' ? 'Uses your project\'s chat command.'
    : c.ready ? `${esc(c.label)}: it sees this view's parts (and the reference image), and proposes moves, recolours, splits (paths moved out of a part, exactly as drawn), redrawn parts and new parts or expressions. Each message is one paid request; nothing changes until you Apply. Saved as part edits; the drawing code stays as it is.`
    : `<b>No ${esc(keyWords(c.needs).replace(/^an? /, ''))} yet.</b> Add one in the <a href="#" onclick="PROJECT_AT='assistant';show('project');return false">Project tab</a>.`;
  $('pChatSend').disabled = !c || (c.kind === 'provider' && !c.ready);
  pLog();
}
function pLog() {
  saveChats();
  const log = $('pChatLog'); log.innerHTML = '';
  for (const m of PCHATS[cur.name] || []) {
    const d = document.createElement('div'); d.className = 'msg ' + m.role; d.textContent = m.text;
    if (m.summary) { const p = document.createElement('div'); p.className = 'prop'; p.style.whiteSpace = 'pre-wrap'; p.textContent = m.summary.join('\n') + (m.notes && m.notes.length ? `\n(${m.notes.join('; ')})` : ''); d.append(p); }
    if (m.live) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = '<button class="b primary">Apply</button><button class="b">Discard</button>';
      row.children[0].onclick = () => pApply(m); row.children[1].onclick = () => pDiscard(m); d.append(row);
    } else if (m.applied) { const u = document.createElement('div'); u.className = 'row'; u.innerHTML = '<span class="hint">Applied.</span><button class="b">Undo</button>'; u.children[1].onclick = pUndo; d.append(u); }
    log.append(d);
  }
  log.scrollTop = log.scrollHeight;
}
// The proposal drawn as the parts editor places parts, over the reference.
async function pDraw(prop, view = prop.view, { drafting = null, words = null, still = false } = {}) {
  const turn = ++PSHOW, who = cur;
  const shot = (prop.previews || {})[view] || prop.preview, vs = Object.keys(prop.previews || {});
  $('pPrevViews').style.display = vs.length < 2 ? 'none' : ''; $('pPrevViews').innerHTML = '';
  for (const v of vs) { const b = document.createElement('button'); b.type = 'button'; b.className = 'b' + (v === view ? ' on' : ''); b.textContent = viewLabel(v); b.setAttribute('aria-pressed', v === view); b.onclick = () => pDraw(prop, v, { still: true }); $('pPrevViews').append(b); }
  for (const b of [$('pPrevYes'), $('pPrevNo')]) b.hidden = !!drafting; // it isn't finished
  const m = () => (PCHATS[cur.name] || []).find((x) => x.live && x.prop === prop);
  $('pPrevYes').onclick = () => { PSHOW++; const x = m(); if (x) pApply(x); }; $('pPrevNo').onclick = () => { PSHOW++; const x = m(); if (x) pDiscard(x); else $('pPreview').hidden = true; };
  const id = encodeURIComponent(cur.dir);
  let ref = null;
  try { ref = await (await fetch(U(`/edit/${id}/reference.json`))).json(); } catch (e) { /* none */ }
  if (turn !== PSHOW || cur !== who) return;
  const [W, H] = (ref && ref.stage) || [700, 1000], under = ref && ((ref.views || {})[view] || (!ref.views && ref.image)); // this view's own picture
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  if (under) svg += `<image href="${U(`/edit/${id}/${encodeURI(under)}`)}" x="${(ref.offset || [0, 0])[0]}" y="${(ref.offset || [0, 0])[1]}" opacity="0.3"/>`;
  const fresh = new Set(still || !pPlays() ? [] : Object.keys(shot.svgs).filter((f) => DRAWN.get(f) !== shot.svgs[f]));
  for (const e of shot.entries) {
    const f = e[0].split('|').pop(), [w, h] = shot.sizes[f] || [0, 0];
    if (!w) continue;
    const [sx, sy] = Array.isArray(e[3]) ? e[3] : [e[3] ?? 1, e[3] ?? 1];
    const href = shot.svgs[f] ? 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(shot.svgs[f]))) : U(`/edit/${id}/${f}.svg?t=${Date.now()}`);
    const changed = !!shot.svgs[f] || prop.set.parts.parts[f];
    svg += `<g data-part="${esc(f)}"${changed ? ` class="chg"${fresh.has(f) ? ' style="opacity:0"' : ''}` : drafting ? ' style="opacity:.12"' : ''} transform="translate(${e[1] + w / 2} ${e[2]}) scale(${sx} ${sy}) rotate(${e[4] || 0}) translate(${-w / 2} 0)"><image href="${href}" width="${w}" height="${h}"/>${changed && !drafting ? `<rect width="${w}" height="${h}" fill="none" style="stroke:var(--accent)" stroke-dasharray="6 4" stroke-width="2"/>` : ''}</g>`;
  }
  $('pPrevArt').innerHTML = svg + '</svg>';
  $('pPrevTitle').textContent = drafting ? `Drawing (${viewLabel(view)}): ${prop.count} part${prop.count === 1 ? '' : 's'} so far` : `The assistant's proposal (${viewLabel(view)}; changed parts are outlined)`;
  $('pPreview').hidden = false;
  await pTrace(turn, shot, fresh, words);
}
// Each new part is drawn where it goes, one after the other, with the assistant's pointer on it: as it
// sends them, and, for what hadn't been shown by then, when the whole drawing is in.
let PSHOW = 0; // the showing under way: another one, Apply or Discard ends it
const DRAWN = new Map(); // what of this request's drawing has been shown
const pPlays = () => tab === 'parts' && !document.hidden && AgentPointer.pace() !== 'instant' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
async function pTrace(turn, shot, fresh, words) {
  const gs = [...$('pPrevArt').querySelectorAll('g.chg')].filter((g) => fresh.has(g.dataset.part));
  const ms = (AgentPointer.pace() === 'slow' ? 1.8 : 1) * (gs.length > 24 ? 260 : gs.length > 8 ? 400 : 620);
  for (const g of gs) {
    if (turn !== PSHOW) return;
    const part = g.dataset.part;
    if (pPlays()) await AgentPointer.draw(g, ms, { tab: 'parts', character: cur.name, part, words: `drawing ${words && words.parts.includes(part) ? words.text : labelWords(part)}`, by: 'mcp' });
    g.style.opacity = ''; g.style.clipPath = '';
    if (turn === PSHOW) DRAWN.set(part, shot.svgs[part]);
  }
}
const labelWords = (p) => (D && D.labels && D.labels[p] ? D.labels[p].label : p.replace(/_/g, ' ')).toLowerCase();
// The finished drawing: what's new in each view, then the view it was asked for.
async function pShow(prop) {
  const vs = Object.keys(prop.previews || {}), fresh = (v) => Object.entries(prop.previews[v].svgs).some(([f, s]) => prop.previews[v].entries.some((e) => e[0].split('|').pop() === f) && DRAWN.get(f) !== s);
  for (const v of [...vs.filter((x) => x !== prop.view), prop.view]) {
    if (v !== prop.view && !(pPlays() && fresh(v))) continue;
    const t = PSHOW + 1; await pDraw(prop, v); if (PSHOW !== t) return; // you chose a view, or Apply or Discard
  }
}
// Your agent sent parts as it draws: they join the ones on the stage.
let ASKED_PARTS = 0, DRAFTS = Promise.resolve();
function pDrafted(c) { DRAFTS = DRAFTS.then(() => pDraft(c)).catch(() => {}); return DRAFTS; }
async function pDraft(c) {
  if (!ASKED_PARTS || !cur || cur.name !== c.character) return; // another window's, or you went to another character
  if (tab !== 'parts' && !stayHere(c.character, { tab: 'parts', character: c.character })) await show('parts');
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/parts-draft?task=${encodeURIComponent(c.task)}`)); if (!r.ok) return;
  const d = await r.json(); if (!d || !ASKED_PARTS) return;
  const has = (v) => d.previews[v].entries.some((e) => { const f = e[0].split('|').pop(); return c.parts.includes(f) && DRAWN.get(f) !== d.previews[v].svgs[f]; });
  for (const v of Object.keys(d.previews).filter(has)) { if (!ASKED_PARTS) return; await pDraw(d, v, { drafting: true, words: c.words ? { text: c.words.replace(/^(drawing|adding|shaping|making)\s+/i, ''), parts: c.parts } : null }); }
}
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
  const w = WANT_VIEW;
  if (w && cur && w.who === cur.dir && Date.now() < w.until && !ev.data.picked && ev.data.view !== w.view) { partsView(w.view); return; }
  const want = seenView(); // it just opened: on the view you were looking at
  if (!ev.data.picked && want && want !== ev.data.view) return partsView(want);
  if (ev.data.picked) { if (w && ev.data.view !== w.view) WANT_VIEW = null; sawView(ev.data.view); }
  if ([...$('pView').options].some((o) => o.value === ev.data.view)) $('pView').value = ev.data.view;
});
addEventListener('message', async (ev) => {
  if (ev.source !== $('partsFrame').contentWindow || !ev.data || ev.data.morshed !== 'ask-part') return;
  await asstOpen('parts', { focus: false });
  const part = String(ev.data.part || '');
  if (ev.data.view && [...$('pView').options].some((o) => o.value === ev.data.view)) $('pView').value = ev.data.view;
  if (part && !$('pChatIn').value.includes(part)) $('pChatIn').value = `${part}: ` + $('pChatIn').value;
  $('pChatIn').focus();
});
$('pChatIn').onkeydown = (e) => sendKey(e, 'pChatSend');
$('pChatSend').onclick = async (o) => {
  const text = $('pChatIn').value.trim(); if (!text) return;
  if (!(o && o.fromCoordinator) && !(await inScope('parts', text))) return;
  const c = AI.chat;
  if ($('pChatAsk').checked && c.kind === 'provider' && !(await UI.confirm(`Send this to ${c.label}?`, `It's one paid request on your ${c.provider === 'openai' ? 'OpenAI' : 'Gemini'} account.`, { ok: 'Send' }))) return;
  const log = (PCHATS[cur.name] = PCHATS[cur.name] || []);
  const history = log.filter((m) => m.role !== 'err').map((m) => ({ role: m.role === 'you' ? 'user' : 'assistant', text: m.text })).slice(-8);
  log.push({ role: 'you', text }); $('pChatIn').value = ''; pLog();
  $('pChatSend').disabled = true; say(`Asking ${c.label}…`); DRAWN.clear(); ASKED_PARTS++;
  try {
    const a = await askServer(U(`/studio/${encodeURIComponent(cur.name)}/parts-assist`), { message: text, view: $('pView').value, history });
    for (const m of log) m.live = false;
    const has = a.summary && a.summary.length;
    const msg = { role: 'ai', text: withChanged(a), summary: has ? a.summary : null, notes: a.notes, live: !!has, prop: a };
    log.push(msg); PPROP = has ? a : null;
    if (a.changed && a.changed.length) await reloadChanged();
    if (has) { ASKED_PARTS = 0; pShow(a); say('Previewing the proposal: Apply or Discard it.'); } else { $('pPreview').hidden = true; say(''); }
  } catch (e) { log.push({ role: 'err', text: String(e.message || e) }); say('The assistant failed: see the panel.', true); if (!PPROP) $('pPreview').hidden = true; }
  ASKED_PARTS = 0; $('pChatSend').disabled = false; pLog();
};
async function pApply(m) {
  const id = encodeURIComponent(cur.name);
  const before = await (await fetch(U(`/studio/${id}/partset`))).json();
  const r = await fetch(U(`/studio/${id}/partset`), { method: 'POST', body: JSON.stringify({ set: m.prop.set }) });
  if (!r.ok) return say(await r.text(), true);
  (PHIST[cur.name] = PHIST[cur.name] || []).push(before);
  m.live = false; m.applied = true; PPROP = null; $('pPreview').hidden = true;
  $('partsFrame').contentWindow.location.reload(); D = null; refreshStatus(); pLog();
  say('Applied to the parts edits. every tab follows.');
}
async function pUndo() {
  const h = PHIST[cur.name] || [];
  if (!h.length) return say('Nothing to undo.');
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/partset`), { method: 'POST', body: JSON.stringify({ set: h.pop(), replace: true }) });
  if (!r.ok) return say(await r.text(), true);
  for (const m of PCHATS[cur.name] || []) if (m.applied) m.applied = false;
  $('partsFrame').contentWindow.location.reload(); D = null; refreshStatus(); pLog(); say('Undone.');
}
function pDiscard(m) { m.live = false; PPROP = null; $('pPreview').hidden = true; pLog(); say('Discarded.'); }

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
