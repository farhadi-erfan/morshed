// Import motion: the motion library, captures and files.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- import motion: mocap, library clips, Stick Nodes files ------------
// ---- the motion library: click a clip, it plays on this character ------------------
// Each click runs from-mocap without --apply (the keys come back as JSON) and
// previews them as a proposal; Keep saves a version and applies it.
const LIB = { open: false, clips: null, cats: [], cat: '', suits: 'side', shown: 150, sel: null, live: null, seq: 0, view: 'auto', file: null };
// The clips the search and filters leave; byCat: counts per category under the other filters.
function libRows() {
  const words = $('libQ').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const src = $('libSrc').value, loops = $('libLoops').checked;
  const keep = (c) => (LIB.suits === 'any' || c.view === LIB.suits)
    && (!src || c.set === src)
    && (!loops || c.loop)
    && words.every((w) => `${c.id} ${c.title} ${(c.tags || []).join(' ')} ${c.source || ''} ${c.category}`.toLowerCase().includes(w));
  // Built-in clips (in morshed, no download) first; the list keeps its order otherwise.
  const base = (LIB.clips || []).filter(keep).sort((a, b) => (b.shipped ? 1 : 0) - (a.shipped ? 1 : 0));
  const byCat = {}; for (const c of base) byCat[c.category] = (byCat[c.category] || 0) + 1;
  return { rows: LIB.cat ? base.filter((c) => c.category === LIB.cat) : base, byCat, total: base.length };
}
function libPaint() {
  const { rows, byCat, total } = libRows(), box = $('libList');
  $('libCats').innerHTML = `<button type="button" data-cat="" aria-pressed="${!LIB.cat}">All<span class="n">${total}</span></button>` +
    LIB.cats.filter((c) => byCat[c] || c === LIB.cat).map((c) => `<button type="button" data-cat="${escH(c)}" aria-pressed="${LIB.cat === c}">${escH(c)}<span class="n">${byCat[c] || 0}</span></button>`).join('');
  const row = (c) => `<button type="button" role="option" data-id="${escH(c.id)}" class="${LIB.sel === c.id ? 'on' : ''}" aria-selected="${LIB.sel === c.id}" title="${escH(`${c.id}: ${c.title}${c.loop ? ' (loops)' : ''}${c.seconds ? `, ${c.seconds}s` : ''} · ${c.source || ''} · ${c.category} · suits ${c.view === 'front' ? 'a face-on' : 'a profile'} view${c.measured ? '' : ' (judged from its description)'}${c.shipped ? ' · ★ built in: plays without a download' : ' · downloads on first use'}`)}"><span class="lid">${escH(c.set === 'morshed' ? c.state : c.shipped ? c.id : c.title)}</span><span class="lt">${escH(c.set === 'morshed' ? 'ours' : c.shipped ? c.title : c.id)}</span><span class="ls">${c.shipped ? '<span class="star" aria-label="built in">★</span> ' : ''}${c.loop ? '↻ ' : ''}${c.measured ? '' : '~'}${c.view === 'front' ? 'face on' : 'profile'} · ${escH(String(c.source || '').split(/[ ,(]/)[0])}</span></button>`;
  const shown = rows.slice(0, LIB.shown);
  box.innerHTML = shown.map(row).join('') + (rows.length > shown.length ? `<button type="button" class="more" data-more="1">Show ${Math.min(300, rows.length - shown.length)} more of ${rows.length - shown.length}</button>` : '')
    || `<p class="hint" style="padding:8px">No clip matches.${LIB.suits !== 'any' ? ' Try Suits: Any.' : ''}</p>`;
  const on = box.querySelector('button.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
// What a clip is called (and its state named after): a shipped clip's id, a CMU clip's description.
function libLabel(id) { const c = (LIB.clips || []).find((x) => x.id === id); if (c && c.set === 'morshed') return c.state; return c && !c.shipped ? c.title.replace(/\s*\(.*$/, '').split(/[,;]/)[0].trim().slice(0, 36) || id : null; }
function libName(id) {
  let base = String(id).toLowerCase().replace(/[^\w-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'clip';
  if (/^\d/.test(base)) base = 'cmu-' + base;
  let n = base, k = 2;
  while (D.art.meta.states.includes(n) && !(LIB.live && LIB.live.name === n)) n = `${base}-${k++}`;
  return n;
}
async function libPreview(id, label) {
  if (!D || !cur) return;
  const seq = ++LIB.seq;
  LIB.sel = id; libPaint();
  const name = LIB.live && LIB.live.id === id && $('libName').value ? $('libName').value : libName(label || id);
  $('libInfo').textContent = `Loading ${label || id}…`;
  try {
    // Our own clips (the biped preset's states): the server works the keys out for this character.
    if (/^morshed:/.test(id)) {
      const pr = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/ours?state=${encodeURIComponent(id.slice(7))}&as=${encodeURIComponent(name)}`)).then(async (r) => { if (!r.ok) throw new Error(await r.text()); return r.json(); });
      if (seq !== LIB.seq) return;
      const e = pr.poses[name];
      LIB.live = { id, label: label || id, name, out: { frames: e.frames, loop: e.loop, view: e.view, notes: [] }, proposal: pr };
      $('libName').value = name;
      await previewProposal(pr);
      if (seq !== LIB.seq) return;
      $('libKeep').disabled = false; $('libDrop').disabled = false;
      $('libInfo').innerHTML = `<b>${escH(label || id)}</b>: one of Morshed's own, ${e.frames} frames${e.loop ? ', loops' : ', plays once'}, the <b>${escH(e.view)}</b> view${e.switches ? `, ${Object.entries(e.switches).map(([g, o]) => `${escH(g)} ${escH(o)}`).join(', ')}` : ''}; keys ${Object.keys(e.parts).length} parts.`;
      return;
    }
    const args = ['from-mocap', id, '--view', LIB.view, '--keys', ...($('libCycle').checked ? ['--cycle'] : []), ...($('libDrawn').checked ? ['--drawn', 'front'] : [])];
    if (D.art.meta.states.includes(name) && !(LIB.live && LIB.live.name === name)) args.push('--state', name);
    const out = await editCmd({ tool: 'anim', character: cur.name, json: true, args });
    if (seq !== LIB.seq) return; // a later click won
    const pose = { frames: out.frames, loop: !!out.loop, view: out.view, parts: out.keys };
    if (out.switches) pose.switches = out.switches; // a captured face: the expressions over time
    if (out.travel != null) pose.ground = out.travel;
    LIB.live = { id, label: label || id, name, out, proposal: { poses: { [name]: pose } } };
    const known = (LIB.clips || []).find((c) => c.id === id); // measured now: its row says so from here on
    if (known && out.detected && !known.measured) { known.view = out.detected.view; known.measured = true; }
    $('libName').value = name;
    await previewProposal(LIB.live.proposal);
    if (seq !== LIB.seq) return;
    $('libKeep').disabled = false; $('libDrop').disabled = false;
    const why = out.detected ? ` (auto: ${out.detected.why})` : '';
    // A captured face: which expressions it changes, in order.
    // The face in short: each group's options and how often it changes (a blink is many changes).
    const faceSay = out.switches ? ` Face: ${Object.entries(out.switches).map(([g, ks]) => { const opts = [...new Set(ks.map((k) => k.v))]; const n = ks.length - 1; return `${escH(g)} ${opts.map(escH).join(' / ')}${n > 2 ? ` (${n} changes)` : n ? ` (${ks.map((k) => escH(k.v)).join(' → ')})` : ''}`; }).join('; ')}.` : '';
    const shapeSay = out.shapes ? ` Lip sync: ${Object.entries(out.shapes).map(([p, ks]) => `${escH(labelOf(p))} ${Object.keys(ks).map(escH).join(', ')}`).join('; ')}.` : '';
    $('libInfo').innerHTML = `<b>${escH(label || id)}</b>: ${out.frames} frames${out.loop ? ', loops' : ', plays once'}, the <b>${escH(out.view)}</b> view${escH(why)}.${out.travel != null ? ` Travels ${out.travel} per loop.` : ''}${faceSay}${shapeSay} <span title="${escH(out.notes.join('\n'))}">ⓘ</span>`;
  } catch (e) { if (seq === LIB.seq) $('libInfo').textContent = `Couldn't play ${label || id}: ${e.message}`; }
}
async function libDiscard() {
  LIB.seq++;
  if (!LIB.live) return;
  LIB.live = null; $('libKeep').disabled = true; $('libDrop').disabled = true;
  await reloadAnim();
}
async function libKeep() {
  if (!LIB.live) return;
  const name = $('libName').value.trim();
  if (!/^[\w-]+$/.test(name)) return toast('Name the state with letters, digits and -.');
  const live = LIB.live, prop = name === live.name ? live.proposal : { poses: { [name]: live.proposal.poses[live.name] } };
  if (name !== live.name && D.art.meta.states.includes(name) && !(await UI.confirm(`Put ${live.label} into "${name}"?`, `"${name}" exists: its limbs get ${live.label}'s keys (parts it doesn't key keep theirs). A version is saved first.`, { ok: 'Put it there' }))) return;
  $('libKeep').disabled = true;
  hist().past.push(snapshot()); hist().future = [];
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/apply-anim`), { method: 'POST', body: JSON.stringify({ proposal: prop, note: `before keeping ${live.label} as ${name}` }) });
  if (!r.ok) { hist().past.pop(); $('libKeep').disabled = false; return toast(await r.text()); }
  LIB.live = null; $('libDrop').disabled = true;
  A.state = name;
  await run('build', { character: cur.name });
  await reloadChar();
  $('libInfo').innerHTML = `Kept <b>${escH(live.label)}</b> as <b>${escH(name)}</b> (a version was saved first; Undo takes it back). Pick another.`;
  refreshStatus();
}
// Play on: Auto and each of the character's views a clip can go on (profile,
// face-on, three-quarter or back; not the top-down ones). Suits starts on
// what the character has.
function libViews() {
  const K = (D && D.viewKinds) || {};
  const vs = D ? D.views.filter((v) => !['down', 'up', 'downQuarter', 'upQuarter'].includes(K[v])) : [];
  if (LIB.view !== 'auto' && !vs.includes(LIB.view)) LIB.view = 'auto';
  $('libView').innerHTML = `<button type="button" data-v="auto" aria-pressed="${LIB.view === 'auto'}" title="A profile view for motion forward and back (walks, kicks), a face-on one for motion sideways (waves, cartwheels)">Auto</button>`
    + vs.map((v) => `<button type="button" data-v="${esc(v)}" aria-pressed="${LIB.view === v}">${esc(viewLabel(v))}</button>`).join('');
  if (LIB.char !== (D && D.name)) {
    LIB.char = D && D.name;
    const side = vs.some((v) => K[v] === 'side'), face = vs.some((v) => K[v] && K[v] !== 'side');
    LIB.suits = side && face ? LIB.suits : side ? 'side' : face ? 'front' : 'any';
    $('libSuits').querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === LIB.suits)));
  }
}
// rec: a recording of yours is on show, so the panel is about it, without the clips.
async function libOpen(open, { rec = false } = {}) {
  $('aLib').classList.toggle('rec', open && rec); $('libTitle').textContent = rec ? 'Your recording' : 'Motion library';
  if (open === LIB.open) return;
  LIB.open = open;
  if (open) libViews();
  $('aLib').hidden = !open; $('aSide').hidden = open;
  $('aImport').setAttribute('aria-pressed', String(open && !rec)); $('aImport').classList.toggle('on', open && !rec);
  if (!open) { await libDiscard(); return; }
  if (!LIB.clips) {
    $('libList').innerHTML = '<p class="hint" style="padding:8px">Loading…</p>';
    const r = await fetch(U('/studio/mocap-list')).then((x) => x.json()).catch(() => ({}));
    LIB.clips = Array.isArray(r.clips) ? r.clips : []; LIB.cats = Array.isArray(r.categories) ? r.categories : [];
  }
  libPaint(); $('libQ').focus();
  drawStage();
}
$('aImport').onclick = () => libOpen(!LIB.open || $('aLib').classList.contains('rec'));
$('libClose').onclick = () => libOpen(false);
$('libQ').oninput = () => { LIB.shown = 150; libPaint(); };
$('libQ').onkeydown = (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); const b = $('libList').querySelector('button[data-id]'); if (b) { b.focus(); b.click(); } }
};
$('libCats').onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; LIB.cat = b.dataset.cat; LIB.shown = 150; libPaint(); };
$('libSuits').onclick = (e) => {
  const b = e.target.closest('[data-v]'); if (!b) return;
  LIB.suits = b.dataset.v; LIB.shown = 150; $('libSuits').querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  libPaint();
};
for (const id of ['libSrc', 'libLoops']) $(id).onchange = () => { LIB.shown = 150; libPaint(); };
$('libList').onclick = (e) => {
  if (e.target.closest('[data-more]')) { LIB.shown += 300; return libPaint(); }
  const b = e.target.closest('button[data-id]'); if (b) libPreview(b.dataset.id, libLabel(b.dataset.id));
};
$('libList').onkeydown = (e) => {
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Enter') return libKeep();
  const all = [...$('libList').querySelectorAll('button[data-id]')], i = all.indexOf(document.activeElement);
  const nx = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
  if (nx && nx !== document.activeElement) { nx.focus(); clearTimeout(LIB.t); LIB.t = setTimeout(() => libPreview(nx.dataset.id, libLabel(nx.dataset.id)), 180); LIB.sel = nx.dataset.id; all.forEach((b) => b.classList.toggle('on', b === nx)); }
};
$('libView').onclick = (e) => {
  const b = e.target.closest('[data-v]'); if (!b) return;
  LIB.view = b.dataset.v; $('libView').querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  if (LIB.live) libPreview(LIB.live.id, LIB.live.label);
};
for (const id of ['libCycle', 'libDrawn']) $(id).onchange = () => { if (LIB.live) libPreview(LIB.live.id, LIB.live.label); };
$('libKeep').onclick = () => libKeep();
$('libDrop').onclick = async () => { await libDiscard(); $('libInfo').textContent = 'Discarded.'; };
$('libName').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); libKeep(); } };
$('libFile').onclick = () => $('libFileIn').click();
// Capture: a webcam recording or a video of a person, tracked in the page; it
// plays on the character like any clip (Keep saves it).
$('libCap').onclick = async () => {
  if (!D || !cur) return;
  const take = await RigCapture.open({ face: true });
  if (!take) return;
  await libOpen(true, { rec: true });
  try {
    $('libInfo').textContent = 'Reading the capture…';
    const r = await fetch(U('/studio/motion-upload?name=capture.pose.json'), { method: 'POST', body: JSON.stringify(take) });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (err) { j = { error: t }; } if (!r.ok || j.error) throw new Error(j.error || r.statusText);
    LIB.sel = null; libPaint();
    await libPreview(`upload:${j.token}`, take.source === 'webcam' ? 'capture' : 'video capture');
  } catch (e) { $('libInfo').textContent = `Couldn't use the capture: ${e.message}`; }
};
// Ask the agent: the coordinator, with the motion on show handed to it (the
// agent does the import with morshed's tools, as an animator would).
let XMOTION = null;
$('libAgent').onclick = async () => {
  if (!D || !cur) return;
  if (!agentOn()) { $('libInfo').textContent = 'Connect your agent first (Project settings, the assistant): it does the import with morshed\'s own tools, no paid request.'; return; }
  const live = LIB.live;
  XMOTION = live && live.id ? { id: live.id, label: live.label || live.id, state: live.name || null } : null;
  await asstOpen('any', { focus: true });
  $('xChatIn').value = XMOTION
    ? `Import ${XMOTION.label} onto ${cur.name}${XMOTION.state ? ` as ${XMOTION.state}` : ''}. `
    : `Find motion for ${cur.name} in the motion library and import it: `;
  $('xChatIn').focus(); $('xChatIn').setSelectionRange($('xChatIn').value.length, $('xChatIn').value.length);
};

// Limbs: which body part of a person moves each part, per view. Worked out
// from the parts' names; a change is kept for every later capture and clip.
const LIMB_SAY = { hips: 'hips', spine: 'spine', head: 'head', arm: 'upper arm', forearm: 'forearm', hand: 'hand', thigh: 'thigh', shin: 'shin', foot: 'foot' };
const limbSay = (v) => { if (!v) return 'nothing (keeps its own motion)'; const w = /^whole (arm|leg) ([LR])$/.exec(v); if (w) return `the whole ${w[2] === 'L' ? 'left' : 'right'} ${w[1]}, down from here`; const [r, sd] = v.split(' '); return `${sd === 'L' ? 'left ' : sd === 'R' ? 'right ' : ''}${LIMB_SAY[r] || r}`; };
$('libLimbs').onclick = async () => {
  if (!D || !cur) return;
  const box = document.createElement('div');
  box.className = 'rk-limbs';
  box.innerHTML = `<style>
      .rk-limbs { width: min(480px, 80vw); max-width: 100%; white-space: normal; }
      .rk-limbs .row { margin: 8px 0 0; }
      .rk-limbs .list { overflow-y: auto; overflow-x: hidden; max-height: 52vh; margin: 8px 0; }
      .rk-limbs .r { display: flex; gap: 8px; align-items: center; padding: 3px 0; }
      .rk-limbs .r span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .rk-limbs .r select { flex: 0 1 58%; min-width: 0; }
      .rk-limbs .r.set span { font-weight: 600; }
      .rk-limbs details summary { cursor: pointer; margin: 6px 0; }
    </style>
    <div class="row"><label title="Set every part of this view at once; change any of them after">Body <select data-k="setup"><option value="">Choose a setup…</option><option value="auto">Like a person (automatic)</option><option value="four-legs">Four legs: arms move the front ones</option><option value="swap">Swap left and right</option><option value="head-body">Only the head and body follow</option></select></label></div>
    <div class="hint" style="margin-top:8px">For captures and clips. Left and right are the person's own; a part set to nothing keeps its own motion. For a tail, a wing or an extra leg, pick a whole arm or leg for its top part: the parts below follow too. Changes are kept for every later capture.</div>
    <div class="row" style="margin-top:8px"><label>View <select data-k="view"></select></label><span class="grow"></span><button class="b" type="button" data-k="reset">Back to automatic</button> <button class="b" type="button" data-k="share" title="Save these choices as a file, for a character built the same way in another project">Share…</button> <button class="b" type="button" data-k="use" title="Use limb choices saved from another character">Use a file…</button><input type="file" accept=".ayish" data-k="file" hidden></div>
    <div class="list"></div>
    <div class="hint say" aria-live="polite"></div>`;
  const q = (sel) => box.querySelector(sel), say = (t) => { q('.say').textContent = t; };
  let data = null, changed = false;
  const run = async (args) => { data = await editCmd({ tool: 'anim', character: cur.name, json: true, args: ['limbs', ...args] }); paint(); };
  function paint() {
    const vs = q('[data-k=view]');
    if (!vs.options.length) vs.innerHTML = data.views.map((v) => `<option value="${escH(v)}">${escH(v)}</option>`).join('');
    vs.value = data.view;
    const opts = (r) => [`<option value="auto">automatic: ${escH(limbSay(r.auto))}</option>`, ...data.limbs.map((l) => `<option value="${escH(l)}">${escH(limbSay(l))}</option>`), ...(r.chain && r.chain.length > 1 ? [`<optgroup label="With the parts below">${data.whole.map((l) => `<option value="${escH(l)}">${escH(limbSay(l))}</option>`).join('')}</optgroup>`] : []), '<option value="none">nothing (keeps its own motion)</option>'].join('');
    const row = (r) => `<div class="r${r.saved !== undefined ? ' set' : ''}"><span title="${escH(r.part)}">${escH(labelOf(r.part))}</span><select data-part="${escH(r.part)}" aria-label="What moves ${escH(labelOf(r.part))}">${opts(r)}</select></div>`;
    const moved = data.rows.filter((r) => r.auto || r.saved !== undefined), rest = data.rows.filter((r) => !(r.auto || r.saved !== undefined));
    q('.list').innerHTML = moved.map(row).join('') + (rest.length ? `<details><summary>Other parts (${rest.length})</summary>${rest.map(row).join('')}</details>` : '');
    for (const sel of q('.list').querySelectorAll('select')) {
      const r = data.rows.find((x) => x.part === sel.dataset.part);
      sel.value = r.saved === undefined ? 'auto' : r.saved === '' ? 'none' : r.saved;
      sel.onchange = async () => { const was = q('.list').scrollTop; try { await run([sel.dataset.part, sel.value, '--view', data.view]); changed = true; say(`${labelOf(sel.dataset.part)}: ${sel.value === 'auto' ? 'automatic' : limbSay(sel.value === 'none' ? '' : sel.value)}.`); } catch (e) { say(e.message); } q('.list').scrollTop = was; };
    }
  }
  q('[data-k=view]').onchange = async (e) => { try { await run(['--view', e.target.value]); } catch (err) { say(err.message); } };
  q('[data-k=setup]').onchange = async (e) => {
    const how = e.target.value, label = e.target.selectedOptions[0].textContent; e.target.value = '';
    if (!how) return;
    try { await run(['setup', how, '--view', data.view]); changed = true; say(`${label}: set for this view.`); } catch (err) { say(err.message.replace(/^morshed:\s*/, '')); }
  };
  q('[data-k=share]').onclick = () => { const a = document.createElement('a'); a.href = U(`/studio/limbs-file?character=${encodeURIComponent(cur.name)}`); a.download = `${cur.name}-limbs.ayish`; document.body.append(a); a.click(); a.remove(); };
  q('[data-k=use]').onclick = () => q('[data-k=file]').click();
  q('[data-k=file]').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (await importLimbs(f)) { changed = true; await run(['--view', data.view]); } };
  q('[data-k=reset]').onclick = async () => {
    try { for (const r of data.rows.filter((x) => x.saved !== undefined)) await run([r.part, 'auto', '--view', data.view]); changed = true; say('Back to automatic for this view.'); } catch (e) { say(e.message); }
  };
  try { await run([...(D.views && D.views.includes(LIB.view) ? ['--view', LIB.view] : [])]); } catch (e) { $('libInfo').textContent = `Couldn't read the limbs: ${e.message}`; return; }
  await UI.win({ title: 'Which part of a person moves each part', body: box, buttons: [{ label: 'Done', value: true, primary: true }] });
  // The clip on show: again, with the new limbs.
  if (changed && LIB.live && LIB.live.id && !/^morshed:/.test(LIB.live.id)) await libPreview(LIB.live.id, LIB.live.label);
};
$('libFileIn').onchange = async () => {
  const f = $('libFileIn').files[0]; if (!f) return;
  $('libFileIn').value = '';
  try {
    $('libInfo').textContent = `Uploading ${f.name}…`;
    const r = await fetch(U(`/studio/motion-upload?name=${encodeURIComponent(f.name)}`), { method: 'POST', body: f });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (err) { j = { error: t }; } if (!r.ok || j.error) throw new Error(j.error || r.statusText);
    if (/\.(bvh|fbx|glb|gltf|dae)$/i.test(f.name) && !$('libCycle').checked) $('libCycle').checked = true;
    LIB.sel = null; libPaint();
    await libPreview(`upload:${j.token}`, f.name.replace(/\.[^.]+$/, ''));
  } catch (e) { $('libInfo').textContent = `Couldn't read ${f.name}: ${e.message}`; }
};
addEventListener('keydown', (e) => { if (e.key === 'Escape' && LIB.open && !document.querySelector('dialog[open]') && e.target.closest && e.target.closest('#aLib')) { e.preventDefault(); libOpen(false); } });
