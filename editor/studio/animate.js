// The Animate tab: the preview, playing, and what the selected layer is.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- Animate: one preview (the SVG), a timeline, the assistant ---------------------
// A: what the tab shows. Keys on the timeline are the state's channels (with the
// saved edits); a change is written to edits/poses.json and the preview rebuilt.
let A = { state: null, playing: true, t: 0, inputs: {}, zoom: 8, open: new Set(), sel: new Set(), loop: true, proposal: null };
const HIST = {}; // per character: {past: [], future: []} of {poses, inputs} snapshots
const CHATS = {}; // per character: [{role, text}] for this page session
const CHS = ['rot', 'x', 'y', 'sx', 'sy', 'opacity'];
// A dynamic layer's key shapes are properties of their part too: "Shape: open",
// 0 to 100% (how much of the key shape shows), keyed like any other.
const keysOfPart = (p) => ((D && D.art && D.art.meta && D.art.meta.dynamic && D.art.meta.dynamic[p]) || {}).keys || [];
const keyProp = (k) => ({ id: `k:${k}`, label: `Shape: ${k}`, key: '', chans: [`k:${k}`], unit: '%', scale: 100, step: 1, title: `How much of the key shape "${k}" shows: 0% is the part as drawn, 100% the key shape` });
const propOf = (id) => PR.propOf(id) || (/^k:/.test(id) ? keyProp(id.slice(2)) : null);
const propsOf = (p) => [...PR.PROPS, ...keysOfPart(p).map(keyProp)];
const EASES = ['inout', 'in', 'out', 'linear', 'hold'];
// Easings and channels in words (the values stay as saved).
const EASE_WORDS = { inout: 'ease in and out', in: 'ease in', out: 'ease out', linear: 'steady', hold: 'hold' };
const CHAN_WORDS = { rot: 'turn', x: 'move across', y: 'move up/down', sx: 'stretch across', sy: 'stretch up/down', opacity: 'show/hide', skew: 'lean' };
const easeWord = (e) => EASE_WORDS[e] || e;
const chanWord = (c) => CHAN_WORDS[c] || c;
const LABW = 300;

function animate() {
  const hold = $('aHold');
  hold.innerHTML = '<div></div>';
  const [w, h] = D.art.meta.box, st = $('aStage').getBoundingClientRect();
  hold.firstChild.dataset.fit = Math.max(80, Math.min((st.width * 0.8) / w, (st.height - 20) / (h * 1.3)) * w);
  hold.firstChild.style.width = +hold.firstChild.dataset.fit * Z.k + 'px';
  A.p = puppet(hold.firstChild);
  zoomTo($('aStage'));
  if (!$('aOver')) $('aStage').insertAdjacentHTML('beforeend', '<svg id="aOver" aria-hidden="true"></svg>');
  if (!D.art.meta.states.includes(A.state)) A.state = D.art.meta.states[0];
  $('aBanner').hidden = !D.preview;
  $('aBanner').textContent = !D.preview ? '' : LIB.live ? `Preview: ${LIB.live.label}` : 'Previewing the assistant\'s proposal: Apply or Discard it in the assistant panel.';
  $('aSide').title = 'Your animation edits are saved with this character; Build puts them in the app.';
  // States
  $('states').innerHTML = '';
  for (const s of D.art.meta.states) {
    const b = document.createElement('button'); b.dataset.state = s; b.setAttribute('role', 'option');
    const info = D.states.find((x) => x.name === s) || {};
    const isNew = (D.newStates || []).includes(s), ed = !!D.edits.poses[s];
    const lab = stateLabel(s);
    b.innerHTML = `<span class="nm">${esc(lab)}</span>${viewTags(s)}<span class="sm">${info.loop ? '↻ ' : ''}${info.frames ? `${+(info.frames / 60).toFixed(1)} s` : ''}</span>`;
    b.title = `${lab}${lab !== s ? ` (key ${s})` : ''}: ${info.frames} frames${info.loop ? ', loops' : ''}${isNew ? ' (a new state, from the studio)' : ed ? ' (edited here)' : ''}. Double-click to rename, right-click for more.`;
    b.ondblclick = (e) => { e.preventDefault(); if (A.state !== s) { A.state = s; A.t = 0; A.sel.clear(); applyAll(); } renameLabel('state', s, b.querySelector('.nm')); };
    b.classList.toggle('ed', ed || isNew);
    b.onclick = () => { A.state = s; A.t = 0; A.sel.clear(); applyAll(); };
    $('states').append(b);
  }
  chatHeader();
  applyAll();
}
// The views an animation moves in, beside its name; a mark when it plays on one where it stands still.
function viewTags(s) {
  if (!viewsPick()) return '';
  const m = movesIn(s), plays = viewOfState(s), off = isStill(s, plays);
  const said = !m.length ? '' : m.length > 2 ? `${m.length} views` : m.map(viewLabel).join(', ');
  const tip = !m.length ? 'No movement yet' : `Moves in ${m.map(viewLabel).join(', ')}; plays on ${viewLabel(plays)}${off ? ', where it has no movement' : ''}`;
  return `<span class="vw${off ? ' off' : ''}" title="${esc(tip)}">${off ? '<span aria-label="Plays on a view with no movement">!</span> ' : ''}${esc(said)}</span>`;
}
// What an input does, in words; one the project made up is its name, spaced.
const INPUT_WORDS = { lookX: 'Look sideways', lookY: 'Look up and down', dir: 'Face the other way', facing: 'Facing', holding: 'Holding something' };
const inputWord = (n) => INPUT_WORDS[n] || cap1(n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase());
// The preview inputs that apply to the state's view: one that only moves parts
// of other views (dir mirrors the side view) is listed under them, not shown.
const stateView = () => (stateOf() && stateOf().view) || D.views[0];
// A part's view; the build's view wrappers (side, sideFlip) count as their view's.
const viewOfPart = (p) => D.viewOf[p] || (D.views.includes(p) ? p : D.views.find((v) => p === `${v}Flip`));
const inputViews = (name) => [...new Set(((D.inputParts || {})[name] || []).map(viewOfPart).filter(Boolean))];
function inputsPanel() {
  $('aInputs').innerHTML = '';
  const shown = lookView();
  for (const [name, def] of Object.entries(D.art.meta.inputs)) {
    const vs = inputViews(name);
    if (vs.length && !vs.includes(shown) && !def.views) continue;
    const l = document.createElement('label'); l.className = 'inp'; l.textContent = inputWord(name); l.title = `${name}: only how it looks here, nothing is saved`;
    let input;
    if (def.views) {
      input = document.createElement('select');
      def.views.forEach((v, i) => input.add(new Option(v.view + (v.mirror ? ' (mirrored)' : ''), i)));
      input.onchange = () => setInput(name, +input.value);
    } else if (def.type === 'boolean') { input = document.createElement('input'); input.type = 'checkbox'; input.onchange = () => setInput(name, input.checked); }
    else if (def.blend) { input = document.createElement('input'); input.type = 'range'; input.min = def.blend.from; input.max = def.blend.to; input.oninput = () => setInput(name, +input.value); }
    else { input = document.createElement('input'); input.type = 'checkbox'; const [op, v] = def.toggle.when; const on = op === 'lessThan' ? v - 1 : op === 'greaterThan' ? v + 1 : v; input.onchange = () => setInput(name, input.checked ? on : def.default); }
    input.setAttribute('aria-label', inputWord(name));
    const v = name in A.inputs ? A.inputs[name] : def.default;
    if (input.type === 'checkbox') input.checked = def.type === 'boolean' ? !!v : v !== def.default; else input.value = v;
    l.append(input); $('aInputs').append(l);
  }
  $('aTry').hidden = !$('aInputs').children.length;
  viewPicker();
}
// Looking at a view (over the stage) changes nothing: A.look is the view shown for
// this animation, until another one is picked. The view it plays on in the app or
// game is a setting of its own, in its menu (pose.js stateMenu).
const viewsPick = () => !viewInput() && D.views.length > 1;
const viewOfState = (s) => (D.states.find((x) => x.name === s) || {}).view || D.views[0];
const lookView = () => (viewsPick() && !D.preview && A.look && A.look.state === A.state && D.views.includes(A.look.view) ? A.look.view : stateView());
const movesIn = (s) => (D.states.find((x) => x.name === s) || {}).moves || [];
const isStill = (s, v) => { const m = movesIn(s); return m.length > 0 && !m.includes(v); }; // it moves, but not in this view
const seeView = (v) => { A.look = { state: A.state, view: v }; if (J) J.view = v; A.sel.clear(); applyAll(); }; // Rig opens on it too
// The view buttons over a stage (Animate, Rig): a menu when there are many.
// still: faded, nothing moves there; words: what a button says when pointed at.
function viewButtons(box, now, pick, { still = () => false, words = viewLabel } = {}) {
  box.innerHTML = '';
  if (box.hidden) return;
  if (D.views.length > 4) {
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Look at a view');
    sel.innerHTML = D.views.map((v) => `<option value="${esc(v)}">${esc(viewLabel(v))}${still(v) ? ' (no movement yet)' : ''}</option>`).join('');
    sel.value = now; sel.onchange = () => pick(sel.value); box.append(sel);
    return;
  }
  for (const v of D.views) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.view = v; b.textContent = viewLabel(v);
    b.classList.toggle('still', still(v)); b.setAttribute('aria-pressed', String(v === now));
    b.title = `Look at ${words(v)}`; b.setAttribute('aria-label', words(v)); b.onclick = () => pick(v);
    box.append(b);
  }
}
function viewPicker() {
  const box = $('aView'), now = lookView(), plays = stateView();
  box.hidden = !viewsPick() || !!D.preview;
  viewButtons(box, now, seeView, {
    still: (v) => isStill(A.state, v),
    words: (v) => `${viewLabel(v)}${isStill(A.state, v) ? ': no movement yet' : ''}${v === plays ? ' (plays here in your app or game)' : ''}`,
  });
  // Show it: over the state's own choice of view.
  if (viewsPick()) for (const v of D.views) {
    const g = A.p.svg.querySelector('.p-' + CSS.escape(v)); if (!g) continue;
    if (now === plays) g.style.removeProperty('opacity'); else g.style.setProperty('opacity', v === now ? '1' : '0', 'important');
  }
  // Made for a view this character doesn't have: say where it plays instead.
  const st = stateOf(), si = $('aStandIn');
  si.hidden = !(st && st.asked && st.view && st.asked !== st.view);
  if (!si.hidden) si.textContent = `made for ${st.asked}, which ${D.name} doesn't have`;
  noMove(now, plays);
}
// A view with no movement says so, and offers a start.
function noMove(now, plays) {
  const box = $('aNoMove'), name = stateLabel(A.state);
  box.hidden = !viewsPick() || !!D.preview || !isStill(A.state, now);
  if (box.hidden) return;
  const from = movesIn(A.state).includes(plays) ? plays : movesIn(A.state)[0], low = (v) => viewLabel(v).toLowerCase();
  box.innerHTML = `<span><b>${esc(name)}</b> has no ${esc(low(now))} movement yet.${now === plays ? ` It plays here, so it stands still in your app or game.` : ''}</span>`;
  const add = (label, title, run, first) => { const b = document.createElement('button'); b.type = 'button'; b.className = `b sm${first ? ' primary' : ''}`; b.textContent = label; b.title = title; b.onclick = run; box.append(b); };
  if (now === plays) add(`Play it on ${viewLabel(from)}`, `Your app or game shows its ${low(from)} view instead`, () => playOn(from), true);
  add(`Start from ${viewLabel(from)}`, `Copy its ${low(from)} movement onto the matching parts here, then adjust it. Undo takes it back.`, () => startView(from, now), now !== plays);
}
async function startView(from, to) {
  const state = A.state;
  try {
    const r = await editCmd({ tool: 'anim', character: cur.name, json: true, args: ['start-view', state, to, '--from', from, '--keys'] });
    const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
    poses[state] = { ...(poses[state] || {}) };
    poses[state].parts = { ...(poses[state].parts || {}), ...r.keys };
    if (await saveEdits({ poses, inputs: D.edits.inputs })) say(`${stateLabel(state)} moves in ${viewLabel(to)} now, starting from its ${viewLabel(from).toLowerCase()} movement. Check it and adjust.`);
  } catch (e) { say(e.message.replace(/^morshed:\s*/, ''), true); }
}
async function playOn(v) {
  const state = A.state;
  if (isStill(state, v) && !(await UI.confirm(`Play ${stateLabel(state)} on ${viewLabel(v)}?`, `It has no movement there yet, so it would stand still in your app or game.`, { ok: 'Play it there' }))) return;
  const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
  poses[state] = { ...(poses[state] || {}), view: v };
  A.look = { state, view: v };
  await saveEdits({ poses, inputs: D.edits.inputs });
}
function setInput(name, v) { A.inputs[name] = v; A.p.set(name, v); }
function applyAll() {
  for (const [k, v] of Object.entries(A.inputs)) if (A.p.art.meta.inputs[k]) A.p.set(k, v);
  inputsPanel();
  A.p.svg.dataset.state = ''; A.p.state = null; A.p.setState(A.state);
  for (const b of $('states').children) { b.classList.toggle('on', b.dataset.state === A.state); b.setAttribute('aria-selected', String(b.dataset.state === A.state)); }
  $('aName').textContent = stateLabel(A.state); $('aMore').hidden = !!D.preview;
  timeline();
  requestAnimationFrame(() => { if (!D) return; seek(A.t); if (A.playing) play(); else pause(); }); // D: gone if the character reloaded meanwhile
}
const stateOf = () => D.states.find((s) => s.name === A.state);
// A state played on a stand-in or an extra view (quarter_…) moves that view's
// parts with the keys of the parts it names: its key table answers for the
// played parts too, and edits there go to the keyed part.
const keyOf = (p) => (((stateOf() || {}).alias) || {})[p] || p; // the keyed part a played part takes its keys from
function aliasKeys(d) {
  for (const s of d.states || []) {
    const al = s.alias || {};
    if (!Object.keys(al).length || !s.parts) continue;
    const name = (p) => (typeof p === 'string' && al[p] && !Object.prototype.hasOwnProperty.call(s.parts, p) ? al[p] : p);
    s.parts = new Proxy(s.parts, {
      get: (t, p) => t[name(p)],
      set: (t, p, v) => { t[name(p)] = v; return true; },
      has: (t, p) => name(p) in t,
      deleteProperty: (t, p) => { delete t[name(p)]; return true; },
    });
  }
}
const durMs = () => (stateOf().frames / 60) * 1000;
const anims = () => A.p.svg.getAnimations({ subtree: true }).filter((a) => a.animationName);
function seek(t) { A.t = Math.max(0, Math.min(1, t)); for (const a of anims()) a.currentTime = A.t * durMs(); tick(); }
function play() { A.playing = true; for (const a of anims()) a.play(); $('aPlay').textContent = '⏸'; loop(); }
function pause() { A.playing = false; for (const a of anims()) a.pause(); $('aPlay').textContent = '▶'; tick(); }
function tick() {
  if (!D || !stateOf()) return;
  const a = anims()[0], st = stateOf();
  if (a && A.playing) {
    const ms = a.currentTime || 0;
    if (!A.loop && ms >= durMs()) { pause(); A.t = 1; }
    else A.t = st.loop || A.loop ? (ms % durMs()) / durMs() : Math.min(1, ms / durMs());
    if (A.loop && !st.loop && ms >= durMs()) for (const x of anims()) x.currentTime = 0; // replay one-shot states
  }
  if (window.morshed && morshed.reshapeAll) morshed.reshapeAll(); // dynamic layers: shaped for this moment now
  const f = A.t * st.frames;
  $('aTime').textContent = `frame ${f.toFixed(0)} / ${st.frames} · ${(f / 60).toFixed(2)} s`;
  const ph = $('playhead'); if (ph) ph.style.left = LABW + A.t * st.frames * A.zoom + 'px';
  document.querySelectorAll('select[data-gshape]').forEach((s) => { const g = grpOf(s.dataset.gshape); if (g && document.activeElement !== s) s.value = grpPick(g); });
  drawStage();
  for (const h of document.querySelectorAll('#tab-animate .hot[data-chan]:not(.drag)')) h.textContent = fmt(PR.show(propOf(h.dataset.chan), valueNow(h.dataset.part, h.dataset.chan)));
  for (const c of document.querySelectorAll('#tab-animate .pctl[data-prop]')) {
    const prop = propOf(c.dataset.prop), ts = PR.keyTimes(propChans(c.dataset.part, prop), st.frames);
    const [pv, kd, nx] = c.querySelectorAll('.knav button');
    if (!kd) continue;
    pv.disabled = PR.prevKey(ts, A.t, st.frames) === undefined; nx.disabled = PR.nextKey(ts, A.t, st.frames) === undefined;
    kd.classList.toggle('on', ts.some((t) => nearT(t, A.t)));
  }
}
function loop() { if (!A.playing || tab !== 'animate') return; tick(); requestAnimationFrame(loop); }
$('aPlay').onclick = () => (A.playing ? pause() : play());
$('aLoop').onchange = () => (A.loop = $('aLoop').checked);
$('aZoom').oninput = () => { A.zoom = +$('aZoom').value; timeline(); };
for (const b of document.querySelectorAll('[data-tz]')) b.onclick = () => { $('aZoom').value = +$('aZoom').value + +b.dataset.tz; $('aZoom').oninput(); };
$('aMore').onclick = () => { const r = $('aMore').getBoundingClientRect(); stateMenu(r.left, r.bottom + 4, A.state); };

// Easing as the build plays it (CSS cubic-beziers; hold = step).
const BEZ = { inout: [0.42, 0, 0.58, 1], in: [0.42, 0, 1, 1], out: [0, 0, 0.58, 1] };
function bez([x1, y1, x2, y2], x) {
  const f = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 25; i++) { const v = f(t, x1, x2) - x; if (Math.abs(v) < 1e-5) break; if (v > 0) hi = t; else lo = t; t = (lo + hi) / 2; }
  return f(t, y1, y2);
}
function valueAt(ks, t) {
  if (typeof ks === 'number') return ks;
  if (t <= ks[0].t) return ks[0].v;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1]; if (t > b.t) continue;
    if (a.ease === 'hold') return t < b.t ? a.v : b.v;
    const u = (t - a.t) / (b.t - a.t || 1);
    return a.v + (b.v - a.v) * (a.ease === 'linear' ? u : bez(BEZ[a.ease] || BEZ.inout, u));
  }
  return ks[ks.length - 1].v;
}
const rest = (ch) => (ch === 'sx' || ch === 'sy' || ch === 'opacity' ? 1 : 0);
const chanOf = (part, ch) => { const p = stateOf().parts[part]; return p && ch in p ? p[ch] : undefined; };
const valueNow = (part, ch) => { const v = chanOf(part, ch); return v === undefined ? rest(ch) : valueAt(v, A.t); };
const fmt = (v) => (Math.round(v * 100) / 100).toString();
const kid = (part, ch, i) => `${part}|${ch}|${i}`;

// The timing table (js/lib/timing.js, shared with morshed anim timing and MCP):
// one row per segment, edits saved like the timeline's (Undo takes them back).
A.table = false;
$('aTiming').onclick = () => { A.table = !A.table; $('aTiming').setAttribute('aria-pressed', String(A.table)); $('aTiming').classList.toggle('on', A.table); timeline(); };
function timingTable() {
  const st = stateOf(), F = st.frames, T = window.morshedTiming;
  const ed = (D.edits.poses[A.state] || {}).parts || {};
  const rows = T.table({ frames: F, parts: st.parts });
  const box = $('tlTable');
  box.innerHTML = `<div class="wbar"><span class="wtitle">Timing table: ${esc(A.state)}</span><button class="wx" type="button" data-tclose aria-label="Close the timing table" title="Back to the timeline (Esc)">×</button></div><table class="grid"><thead><tr><th>Part</th><th>What</th><th>Step</th><th>Start (fr)</th><th>Duration (fr)</th><th>From</th><th>To</th><th>Easing</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${ed[r.part] && ed[r.part][r.channel] !== undefined ? 'ed' : ''}" data-i="${i}"><td>${esc(labelOf(r.part))}</td><td>${esc(chanWord(r.channel))}</td><td>${r.segment || '–'}</td><td><input type="number" min="0" max="${F}" step="1" data-k="start" value="${r.start}" aria-label="${esc(labelOf(r.part))} ${esc(chanWord(r.channel))} start"></td><td><input type="number" min="1" max="${F}" step="1" data-k="duration" value="${r.duration}" aria-label="duration"></td><td><input type="number" step="any" data-k="from" value="${r.from}" aria-label="from"></td><td><input type="number" step="any" data-k="to" value="${r.to}" aria-label="to"></td><td><select data-k="easing" aria-label="easing">${(T.EASES.includes(r.easing) ? T.EASES : [r.easing, ...T.EASES]).map((e) => `<option value="${esc(e)}"${e === r.easing ? ' selected' : ''}>${esc(easeWord(e))}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>` +
    (rows.length ? '' : '<p class="hint">Nothing animates in this state yet: key a part on the timeline, or use + animate another part.</p>') +
    `<p class="hint">Times are frames at 60 fps (${F} in this state). A held value turns into two keys when edited.</p>`;
  box.querySelector('[data-tclose]').onclick = () => $('aTiming').click();
  box.onkeydown = (e) => { if (e.key === 'Escape' && !e.target.closest('select')) { e.stopPropagation(); $('aTiming').click(); $('aTiming').focus(); } };
  box.querySelectorAll('input, select').forEach((el) => (el.onchange = () => {
    const r = rows[+el.closest('tr').dataset.i], k = el.dataset.k;
    if (k === 'easing' && !T.EASES.includes(el.value)) return; // "held", or an easing this table doesn't know: left as it is
    // An emptied box is no value (not 0): put the row back as it was.
    if (k !== 'easing' && (el.value.trim() === '' || !Number.isFinite(+el.value))) { say(`${k}: a number, please`, true); return timingTable(); }
    const change = { [k]: k === 'easing' ? el.value : +el.value };
    try {
      const keys = T.edit(chanOf(r.part, r.channel), r.segment || 1, change, F);
      stateOf().parts[r.part][r.channel] = keys;
      commit([`${r.part}|${r.channel}`]);
    } catch (e) { say(e.message, true); timingTable(); }
  }));
}
