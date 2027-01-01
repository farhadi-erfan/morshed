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
  if (!viewsPick() || !D.views.includes(A.vf)) A.vf = 'all';
  if (A.vf !== 'all' && viewOfState(A.state) !== A.vf) A.state = D.art.meta.states.find((x) => viewOfState(x) === A.vf) || A.state;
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
    b.innerHTML = `<span class="nm">${esc(lab)}</span><span class="sm">${info.loop ? '↻ ' : ''}${info.frames ? `${+(info.frames / 60).toFixed(1)} s` : ''}</span>`;
    b.title = `${lab}${lab !== s ? ` (key ${s})` : ''}: ${info.frames} frames${info.loop ? ', loops' : ''}${isNew ? ' (a new state, from the studio)' : ed ? ' (edited here)' : ''}. Double-click to rename, right-click for more.`;
    b.ondblclick = (e) => { e.preventDefault(); if (A.state !== s) { A.state = s; A.t = 0; A.sel.clear(); applyAll(); } renameLabel('state', s, b.querySelector('.nm')); };
    b.classList.toggle('ed', ed || isNew);
    b.onclick = () => { A.state = s; A.t = 0; A.sel.clear(); applyAll(); };
    $('states').append(b);
  }
  chatHeader();
  applyAll();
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
  const shown = stateView();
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
// View (top of the pane): which animations the list shows, all or one view's
// (remembered in this browser). Plays on (over the stage): the view this state
// plays on, saved like any edit (Undo takes it back).
try { A.vf = localStorage.getItem('morshed-viewfilter') || 'all'; } catch (e) { A.vf = 'all'; }
const viewsPick = () => !viewInput() && D.views.length > 1;
const viewOfState = (s) => (D.states.find((x) => x.name === s) || {}).view || D.views[0];
function viewPicker() {
  const box = $('aView'), btns = box, po = $('aPlaysOn');
  $('aStandIn').hidden = true;
  box.hidden = po.hidden = !viewsPick();
  if (box.hidden) return;
  btns.innerHTML = '';
  for (const v of ['all', ...D.views]) {
    const n = v === 'all' ? D.art.meta.states.length : D.art.meta.states.filter((x) => viewOfState(x) === v).length;
    const b = document.createElement('button'); b.type = 'button'; b.className = v === A.vf ? 'on' : '';
    b.textContent = v === 'all' ? 'All' : cap1(v); b.setAttribute('aria-pressed', String(v === A.vf));
    b.title = v === 'all' ? `Every animation (${n})` : `Only the animations that play on ${viewLabel(v)} (${n})`;
    b.onclick = () => {
      A.vf = v; try { localStorage.setItem('morshed-viewfilter', v); } catch (e) { /* this page only */ }
      if (v !== 'all' && viewOfState(A.state) !== v) { const first = D.art.meta.states.find((x) => viewOfState(x) === v); if (first) { A.state = first; A.t = 0; A.sel.clear(); } }
      applyAll();
    };
    btns.append(b);
  }
  const sel = po.querySelector('select');
  sel.innerHTML = D.views.map((v) => `<option value="${esc(v)}">${esc(viewLabel(v))}</option>`).join('');
  sel.value = stateView(); sel.disabled = !!D.preview;
  // Made for a view this character doesn't have: say where it plays instead.
  const st = stateOf(), si = $('aStandIn');
  si.hidden = !(st && st.asked && st.view && st.asked !== st.view);
  if (!si.hidden) si.textContent = `made for ${st.asked}, which ${D.name} doesn't have`;
  sel.onchange = () => playOn(sel.value);
}
async function playOn(v) {
  const poses = JSON.parse(JSON.stringify(D.edits.poses || {}));
  poses[A.state] = { ...(poses[A.state] || {}), view: v };
  if (A.vf !== 'all') { A.vf = v; try { localStorage.setItem('morshed-viewfilter', v); } catch (e) { /* this page only */ } } // the list follows it, so the state stays in view
  await saveEdits({ poses, inputs: D.edits.inputs });
}
function setInput(name, v) { A.inputs[name] = v; A.p.set(name, v); }
function applyAll() {
  for (const [k, v] of Object.entries(A.inputs)) if (A.p.art.meta.inputs[k]) A.p.set(k, v);
  inputsPanel();
  A.p.svg.dataset.state = ''; A.p.state = null; A.p.setState(A.state);
  for (const b of $('states').children) { b.classList.toggle('on', b.dataset.state === A.state); b.setAttribute('aria-selected', String(b.dataset.state === A.state)); b.hidden = A.vf !== 'all' && viewOfState(b.dataset.state) !== A.vf; }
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
