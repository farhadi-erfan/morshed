// The Animate tab: posing by dragging a part, and the right-click menus.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- Posing: a part is pulled, its joints turn -----------------------------------
// Dragging a hand turns the forearm and the upper arm so the hand follows the
// pointer; dragging a head or an upper arm swings it on its own joint. The body
// (what the limbs hang from) has no joint of its own to turn on: it moves, and
// everything on it comes along. Alt slides one part off its place instead.
const parentPart = (part) => {
  const el = partEl(part);
  for (let g = el && el.parentNode; g && g !== A.p.svg; g = g.parentNode) { const c = g.getAttribute && [...(g.classList || [])].find((k) => k.startsWith('p-') && isLayer(k.slice(2)) && !D.views.includes(k.slice(2))); if (c) return c.slice(2); }
  return null;
};
const kidsOf = (part) => { const el = partEl(part); return el ? [...new Set([...el.querySelectorAll('g[class*="p-"]')].map(partAt))].filter((p) => p && p !== part && parentPart(p) === part) : []; };
// The body: limbs (parts with parts of their own) hang from it, or it hangs from nothing.
const isTrunk = (part) => !parentPart(part) || kidsOf(part).filter((k) => kidsOf(k).length).length > 1;
// A link of a limb; a head or a hand full of small parts is the end of one.
const isLink = (part) => !!part && !isTrunk(part) && kidsOf(part).length <= 3;
// A part that sits on another (a brow, an eye) has its joint in its middle: it has nothing to swing on.
function swings(part) {
  const b = ownBox(partEl(part), part), [x, y] = anchorOf(part);
  return Math.hypot(x - b.x - b.width / 2, y - b.y - b.height / 2) > 0.2 * Math.hypot(b.width, b.height);
}
// The joints a drag of this part turns, nearest first: [] moves the part itself.
function jointsFor(part) {
  if (isTrunk(part)) return [];
  const up = parentPart(part), top = isLink(up) ? parentPart(up) : null;
  if (isLink(up)) return isLink(top) ? [up, top] : [part, up]; // a hand or foot rides on the two above it
  return isTrunk(up) || swings(part) ? [part] : [];
}
const pivotAt = (part) => { const q = mat(partEl(part).getScreenCTM(), ...anchorOf(part)); return [q.x, q.y]; };
const turnSign = (part) => { const M = partEl(part).parentNode.getScreenCTM(); return M.a * M.d - M.b * M.c < 0 ? -1 : 1; };
// Which way the middle joint bends in this animation, for a limb that is straight now.
function usualBend(part) {
  const v = chanOf(part, 'rot'), now = valueNow(part, 'rot');
  const d = (Array.isArray(v) ? v.map((k) => k.v) : [+v || 0]).reduce((a, x) => (Math.abs(x - now) > Math.abs(a) ? x - now : a), 0);
  return Math.sign(d) * turnSign(part) || 1;
}
const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;
const angle = (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
// -> (x, y) => {part: {rot}} for a grab at `from` (all in screen points).
function poser(part, from) {
  const js = jointsFor(part); if (!js.length) return null;
  const was = Object.fromEntries(js.map((p) => [p, valueNow(p, 'rot')])), sign = Object.fromEntries(js.map((p) => [p, turnSign(p)]));
  const r1 = (v) => Math.round(v * 10) / 10;
  if (js.length === 1) {
    const o = pivotAt(js[0]);
    return (x, y) => ({ [js[0]]: { rot: r1(was[js[0]] + wrap180(angle(o, [x, y]) - angle(o, from)) * sign[js[0]]) } });
  }
  const [low, high] = js, S = pivotAt(high), E = pivotAt(low);
  const l1 = Math.hypot(E[0] - S[0], E[1] - S[1]) || 1, l2 = Math.hypot(from[0] - E[0], from[1] - E[1]) || 1;
  const cross = (E[0] - S[0]) * (from[1] - E[1]) - (E[1] - S[1]) * (from[0] - E[0]);
  const bend = Math.abs(cross) > 0.06 * l1 * l2 ? Math.sign(cross) : usualBend(low);
  const a1 = angle(S, E), a2 = angle(E, from);
  return (x, y) => {
    const d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, Math.hypot(x - S[0], y - S[1])));
    const k = (Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))) * 180) / Math.PI;
    const n1 = angle(S, [x, y]) - bend * k, t = (n1 * Math.PI) / 180, el = [S[0] + l1 * Math.cos(t), S[1] + l1 * Math.sin(t)];
    const aim = (angle(S, [x, y]) * Math.PI) / 180, n2 = angle(el, [S[0] + d * Math.cos(aim), S[1] + d * Math.sin(aim)]);
    const turn1 = wrap180(n1 - a1), turn2 = wrap180(n2 - a2 - turn1);
    return { [high]: { rot: r1(was[high] + turn1 * sign[high]) }, [low]: { rot: r1(was[low] + turn2 * sign[low]) } };
  };
}

// ---- right-click menus ---------------------------------------------------------------
let POSE = null; // a copied pose: {from, parts: {part: {channel: value}}}
const posedParts = () => [...new Set(layers().filter((l) => !l.group && !l.name.startsWith('@')).map((l) => l.name))];
// Everything animated, keyed where the playhead is: a pose to work from.
function keyAll(parts) {
  const st = stateOf(), touched = [];
  for (const p of parts) for (const c of CHS) {
    if (!PR.keyed(chanOf(p, c))) continue;
    st.parts[p][c] = PR.setValue(chanOf(p, c), { t: A.t, v: valueNow(p, c), frames: st.frames, autokey: true }); touched.push(`${p}|${c}`);
  }
  if (!touched.length) return say('Nothing here is animated yet: press the stopwatch beside a property to start.');
  return commit(touched);
}
function copyPose() {
  const parts = {};
  for (const p of posedParts()) { const v = Object.fromEntries(CHS.filter((c) => chanOf(p, c) !== undefined).map((c) => [c, valueNow(p, c)])); if (Object.keys(v).length) parts[p] = v; }
  POSE = { who: D.name, from: stateLabel(A.state), parts }; say(`Copied the pose from ${POSE.from}. Go to another moment or animation and paste it.`);
}
const pastePose = () => setChansOf(Object.fromEntries(Object.entries(POSE.parts).filter(([p]) => D.labels && D.labels[p])));
const canPaste = () => !!(POSE && POSE.who === D.name);
const poseItems = () => [
  { label: 'Copy pose', run: copyPose },
  { label: 'Paste pose', disabled: !canPaste(), title: canPaste() ? `From ${POSE.from}` : 'Copy a pose first', run: pastePose },
];
function partMenu(x, y, part) {
  A.layer = part; A.sel.clear(); timeline();
  const own = CHS.filter((c) => editedChan(part, c));
  UI.menu(x, y, [
    { note: labelOf(part) },
    { label: 'Edit shape\u2026', kb: 'Double-click', run: () => isolatePart(part) },
    { label: 'Colours and lines\u2026', run: () => openAppearance(part) },
    { label: 'Rename\u2026', run: () => renameLayer(part, document.querySelector('#aProps .phead .lname')) },
    '-',
    { label: 'Key this part here', title: 'A key at the playhead for everything animated on it', run: () => keyAll([part]) },
    { label: 'Key the whole pose here', run: () => keyAll(posedParts()) },
    ...poseItems(),
    '-',
    { label: 'Put this part back', disabled: !own.length, title: own.length ? 'Drops what you changed on it in this animation' : 'Nothing changed on it in this animation', run: () => resetChannels(own.map((c) => `${part}|${c}`)) },
    { label: 'Its joint in Rig', run: async () => { await show('rig'); if (partsInView().some((n) => n.name === part)) select(part); } },
  ]);
}
function stageMenu(x, y) {
  UI.menu(x, y, [
    { label: A.playing ? 'Pause' : 'Play', kb: 'Space', run: () => (A.playing ? pause() : play()) },
    { label: 'Key the whole pose here', run: () => keyAll(posedParts()) },
    ...poseItems(),
    '-',
    { label: 'Fit in view', kb: '0', run: () => zoomStep($('aStage'), 'fit') },
  ]);
}
function stateMenu(x, y, s) {
  if (A.state !== s) { A.state = s; A.t = 0; A.sel.clear(); applyAll(); }
  const views = viewsPick() ? [{ note: 'In your app or game' }, ...D.views.map((v) => ({ label: `${viewOfState(s) === v ? '\u2713 ' : ''}Plays on ${viewLabel(v)}${isStill(s, v) ? ' (no movement yet)' : ''}`, run: () => playOn(v) }))] : [];
  const row = () => [...$('states').children].find((b) => b.dataset.state === s);
  UI.menu(x, y, [
    { note: stateLabel(s) },
    { label: 'Rename\u2026', kb: 'Double-click', run: () => renameLabel('state', s, row().querySelector('.nm')) },
    { label: 'Duplicate\u2026', run: () => $('aNew').onclick() },
    { label: 'Copy to another character\u2026', run: () => $('aCopy').onclick() },
    { label: 'Share as a file\u2026', run: () => $('aShare').onclick() },
    ...(views.length ? ['-', ...views] : []),
    '-',
    { label: (D.newStates || []).includes(s) ? 'Delete\u2026' : 'Undo every change to it\u2026', disabled: !D.edits.poses[s] || !!D.preview, run: () => $('aRevertState').onclick() },
  ]);
}
$('aStage').addEventListener('contextmenu', (ev) => {
  if (!A.p || D.preview || ev.target.closest('.zoombar, #aHead')) return;
  ev.preventDefault();
  const part = partUnder(ev); if (part) partMenu(ev.clientX, ev.clientY, part); else stageMenu(ev.clientX, ev.clientY);
});
$('states').addEventListener('contextmenu', (ev) => { const b = ev.target.closest('[data-state]'); if (b && !D.preview) { ev.preventDefault(); stateMenu(ev.clientX, ev.clientY, b.dataset.state); } });
$('tlGrid').addEventListener('contextmenu', (ev) => {
  const row = ev.target.closest('.tlrow.layer'); if (!row || ev.defaultPrevented || D.preview || !D.labels[row.dataset.layer]) return;
  ev.preventDefault(); partMenu(ev.clientX, ev.clientY, row.dataset.layer);
});
$('jList').addEventListener('contextmenu', (ev) => { const r = ev.target.closest('.lrow'); if (!r) return; ev.preventDefault(); r.click(); jointMenu(ev.clientX, ev.clientY); });
document.querySelector('#tab-rig .stage').addEventListener('contextmenu', (ev) => { const p = ev.target.closest('.pv'); if (!p) return; ev.preventDefault(); select(p.dataset.part); jointMenu(ev.clientX, ev.clientY); });
function jointMenu(x, y) {
  const n = J.sel;
  UI.menu(x, y, [
    { note: labelOf(n) },
    { label: 'Put the joint back', disabled: !edited(n), title: edited(n) ? 'Where the drawing has it' : 'It hasn\u2019t been moved', run: () => $('jReset').onclick() },
    { label: 'Show it in Animate', run: async () => { await show('animate'); A.layer = n; timeline(); } },
  ]);
}
