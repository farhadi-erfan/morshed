// Copying animations to other characters, sharing them as files, and colour variants.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- copy a state to other characters, and colour variants -----------------------
// Two-sided hands: a palm and a back per arm, turning with the forearm.
async function handsDialog() {
  const who = cur.name;
  if (!D || !D.switches) { try { await loadChar(); } catch (e) { /* asked again below */ } }
  const has = ((D && D.switches) || []).some((g) => g.name === 'handL' || g.name === 'handR');
  const act = async (args, said) => {
    try {
      await editCmd({ tool: 'parts', character: who, json: true, args });
      await run('build', { character: who }, async () => { D = null; });
      if (cur && cur.name === who) { $('partsFrame').contentWindow.location.reload(); await reloadChar(); }
      toast(said);
    } catch (e) { toast(e.message.replace(/^rigkit:\s*/, '')); }
  };
  if (has) {
    if (await UI.confirm('Take the two-sided hands out?', `${who}'s arms go back to how they were drawn. Animations that picked a palm or a back lose that choice. A version is saved first.`, { ok: 'Take them out', danger: true })) await act(['hands', 'remove'], 'The hands are out.');
    return;
  }
  const v = await UI.form({ title: 'Two-sided hands', intro: 'Each arm gets a hand with a palm and a back, in the arm\u2019s own colours and line. The back shows when the arm hangs and the palm when it\u2019s raised; an animation can pick a side in Animate. You can redraw, move and recolour them like any part.', ok: 'Draw them', fields: [{ k: 'size', label: 'Size', value: '1', options: [['0.7', 'Small'], ['1', 'Usual'], ['1.3', 'Large'], ['1.7', 'Very large']] }] });
  if (v) await act(['hands', '--size', v.size], 'Hands drawn. Raise an arm in Animate to see the palm.');
}
const editCmd = async (body) => { const r = await fetch(U('/studio/edit-cmd'), { method: 'POST', body: JSON.stringify(body) }); const j = await r.json().catch(() => ({ error: r.statusText })); if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j.out; };
const escH = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

$('aShare').onclick = async () => {
  if (!D || !cur) return;
  const st = stateOf().name, all = D.states.map((s) => s.name);
  const el = document.createElement('div'); el.className = 'pj';
  el.innerHTML = `<p>Save ${escH(cur.name)}'s animations as one file. Drop it on Morshed to put them on the character open there: parts with the same name get the keys, and the rest go by body part (an arm onto an arm).</p>
    <fieldset><legend>Animations</legend><div class="ticks">${all.map((n) => `<label class="tick"><input type="checkbox" value="${escH(n)}"${n === st ? ' checked' : ''}> ${escH(n)}</label>`).join('')}</div>
      <div><button class="b sm" type="button" id="shAll">Pick all</button></div></fieldset>
    <fieldset><legend>For</legend><label class="tick" title="Any Morshed studio: every animation you picked, by body part"><input type="radio" name="shFor" value="rigkit" checked> rigkit</label>
      <label class="tick" title="Blender, game engines and other 3D tools: one animation as a skeleton (the parts as joints of the view it plays on). Stretching and fades stay behind."><input type="radio" name="shFor" value="bvh"> 3D tools (one animation)</label></fieldset>`;
  el.querySelector('#shAll').onclick = () => el.querySelectorAll('fieldset input[type=checkbox]').forEach((x) => { x.checked = true; });
  const forOf = () => (el.querySelector('input[name=shFor]:checked') || {}).value;
  const v = await UI.win({ title: 'Share animations', body: el, wide: true, buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: true, primary: true }],
    check: () => { const n = el.querySelectorAll('fieldset input[type=checkbox]:checked').length; return !n ? 'Pick at least one animation.' : forOf() === 'bvh' && n > 1 ? 'For 3D tools, pick one animation: each goes in its own file.' : null; } });
  if (!v) return;
  const pick = [...el.querySelectorAll('fieldset input[type=checkbox]:checked')].map((x) => x.value);
  const bvh = forOf() === 'bvh';
  const a = document.createElement('a');
  a.href = U(`/studio/animations-file?character=${encodeURIComponent(cur.name)}&states=${encodeURIComponent(pick.join(','))}${bvh ? '&for=bvh' : ''}`);
  a.download = `${cur.name}-${pick.length === 1 ? pick[0] : 'animations'}.${bvh ? 'bvh' : 'ezati'}`;
  document.body.append(a); a.click(); a.remove();
};
$('aCopy').onclick = async () => {
  if (!D || !cur) return;
  const st = stateOf().name, others = chars.filter((c) => c.name !== cur.name && !c.noConfig).map((c) => c.name);
  if (!others.length) return toast('There are no other characters to copy to.');
  const el = document.createElement('div'); el.className = 'pj';
  el.innerHTML = `<p>${escH(cur.name)}'s <b>${escH(st)}</b> onto other characters: every part they share by name gets its keys. Each one is saved as a version first, so you can undo it.</p>
    <fieldset><legend>Copy to</legend><div class="ticks">${others.map((n) => `<label class="tick"><input type="checkbox" value="${escH(n)}"> ${escH(n)}</label>`).join('')}</div>
      <div><button class="b sm" type="button" id="cpAll">Pick all</button></div></fieldset>
    <label>Name it <input id="cpAs" value="${escH(st)}"></label>
    <label class="tick"><input type="checkbox" id="cpReplace"> Replace it where they have one already</label>
    <label>Scale the moves <input id="cpScale" type="number" step="0.05" min="0.1" max="5" value="1" style="width:70px"> <span class="hint">(smaller characters: under 1; rotations stay as they are)</span></label>`;
  el.querySelector('#cpAll').onclick = () => el.querySelectorAll('fieldset input[type=checkbox]').forEach((x) => { x.checked = true; });
  const v = await UI.win({ title: `Copy ${st} to…`, body: el, wide: true, buttons: [{ label: 'Cancel', value: null }, { label: 'Copy', value: true, primary: true }],
    check: () => (el.querySelectorAll('fieldset input:checked').length ? (/^[\w-]+$/.test(el.querySelector('#cpAs').value) ? null : 'Name it with letters, digits and -.') : 'Pick at least one character.') });
  if (!v) return;
  const to = [...el.querySelectorAll('fieldset input:checked')].map((x) => x.value);
  try {
    const out = await editCmd({ tool: 'anim', character: cur.name, json: true, touched: to, args: ['copy', st, '--to', to.join(','), '--as', el.querySelector('#cpAs').value, '--scale', el.querySelector('#cpScale').value || '1', ...(el.querySelector('#cpReplace').checked ? ['--replace'] : [])] });
    const lines = out.results.map((r) => r.skipped ? `<li><b>${escH(r.character)}</b>: skipped: ${escH(r.skipped)}</li>` : `<li><b>${escH(r.character)}</b>: ${r.replaced ? 'replaced the keys of' : 'new state'} ${escH(r.state)}, ${r.parts.length} part${r.parts.length === 1 ? '' : 's'}${r.missing.length ? `; it has no ${escH(r.missing.join(', '))}` : ''}${r.note ? `<br><span class="hint">${escH(r.note)}</span>` : ''}</li>`).join('');
    const done = out.results.filter((r) => !r.skipped).map((r) => r.character);
    for (const n of done) await run('build', { character: n });
    const box = document.createElement('div'); box.className = 'pj';
    box.innerHTML = `<ul style="margin:0;padding-left:18px">${lines}</ul>${done.length ? '<p class="hint">Built. Open each one to check it; walks: also check the feet.</p>' : ''}`;
    await UI.win({ title: `Copied ${st}`, body: box, wide: true, buttons: [{ label: 'OK', value: true, primary: true }] });
  } catch (e) { toast(`Couldn't copy: ${e.message}`); }
};

// Colour variants: slots (named groups of drawn colours) and their looks, with
// a live preview of each look on the built character.
async function colorsDialog(name) {
  const el = document.createElement('div'); el.className = 'pj';
  el.innerHTML = '<p class="hint">Loading…</p>';
  let slots = {}, drawn = [], art = null;
  const load = async () => {
    slots = await editCmd({ tool: 'parts', character: name, json: true, args: ['slots'] }) || {};
    try { const r = await fetch(U(`/studio/${encodeURIComponent(name)}`)); if (r.ok) art = (await r.json()).art; } catch (e) { /* no preview */ }
    drawn = [];
    try { const svg = (art && art.svg) || ''; for (const m of svg.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)) { const c = m[1].toLowerCase(); if (!drawn.includes(c)) drawn.push(c); } } catch (e) { /* none */ }
    paint();
  };
  const swatch = (c, extra = '') => `<span title="${c}" style="display:inline-block;width:18px;height:18px;border-radius:4px;border:1px solid var(--line);background:${c};vertical-align:middle" ${extra}></span>`;
  const preview = (slot, opt) => {
    const box = el.querySelector('#cvPrev'); if (!box || !art) return;
    // Its own style element (the page may hold this character's older CSS).
    box.innerHTML = ''; const p = rigkit.puppet(box, { ...art, meta: { ...art.meta, name: `${art.meta.name}#cv${++version}` } });
    if (slot) try { p.setColors({ [slot]: opt }); } catch (e) { /* not built yet */ }
  };
  const paint = () => {
    const names = Object.keys(slots);
    el.innerHTML = `
      <p>Name some of ${escH(name)}'s colours as a slot (hair, robe, skin…) and add other looks. The drawing doesn't change; in the game, <code>setColors({hair: 'red'})</code> or <code>randomColors()</code> picks one per copy.</p>
      <div style="display:grid;grid-template-columns:1fr 200px;gap:12px;align-items:start">
        <div>${names.length ? names.map((s) => `<fieldset><legend>${escH(s)} <button class="b danger" type="button" data-rm="${escH(s)}" title="Remove this slot">×</button></legend>
            <div class="hint">covers ${slots[s].colors.map((c) => swatch(c)).join(' ')}</div>
            ${Object.entries(slots[s].options).map(([o, l]) => `<div class="row" style="margin:4px 0"><button class="b" type="button" data-prev="${escH(s)}" data-opt="${escH(o)}">${escH(o)}</button> ${l.map((c) => swatch(c)).join(' ')} ${o === 'drawn' ? '' : `<button class="b" type="button" data-rmo="${escH(s)}" data-opt="${escH(o)}" title="Remove this look">×</button>`}</div>`).join('')}
            <div class="row"><input data-on="${escH(s)}" placeholder="new look: red" style="width:110px">${slots[s].colors.map((c, i) => `<input type="color" data-c="${escH(s)}" data-i="${i}" value="${c}">`).join('')}<button class="b" type="button" data-add="${escH(s)}">Add look</button></div>
          </fieldset>`).join('') : '<p class="hint">No slots yet.</p>'}
          <fieldset><legend>New slot</legend>
            <div class="hint">Click the colours it covers (a main colour and its shade):</div>
            <div id="cvPick" style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0">${drawn.map((c) => `<label style="cursor:pointer">${swatch(c)}<input type="checkbox" value="${c}" style="display:none"></label>`).join('') || '<span class="hint">Build this character first to pick its colours.</span>'}</div>
            <div class="row"><input id="cvName" placeholder="hair" style="width:110px"><button class="b" type="button" id="cvNew">Make the slot</button></div>
          </fieldset>
        </div>
        <div><div id="cvPrev" style="border:1px solid var(--line);border-radius:6px;background:var(--stage);padding:6px;min-height:120px"></div><p class="hint">Click a look to preview it.</p></div>
      </div>`;
    el.querySelectorAll('#cvPick label').forEach((l) => { l.onclick = (e) => { e.preventDefault(); const i = l.querySelector('input'); i.checked = !i.checked; l.firstElementChild.style.outline = i.checked ? '2px solid var(--accent)' : ''; }; });
    preview();
  };
  const act = async (args) => { try { await editCmd({ tool: 'parts', character: name, args }); await run('build', { character: name }, async () => { D = null; }); if (cur && cur.name === name) await reloadChar(); await load(); } catch (e) { toast(e.message); } };
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.prev) return preview(t.dataset.prev, t.dataset.opt);
    if (t.dataset.rm) { if (await UI.confirm(`Remove the ${t.dataset.rm} slot?`, 'Its looks go with it. The drawing stays as it is.', { ok: 'Remove' })) act(['slot', t.dataset.rm, '--clear']); return; }
    if (t.dataset.rmo) return act(['slot', t.dataset.rmo, 'option', t.dataset.opt, '--clear']);
    if (t.dataset.add) {
      const s = t.dataset.add, o = (el.querySelector(`[data-on="${s}"]`).value || '').trim();
      if (!/^[\w-]+$/.test(o)) return toast('Name the look with letters, digits and -.');
      return act(['slot', s, 'option', o, [...el.querySelectorAll(`[data-c="${s}"]`)].map((x) => x.value).join(',')]);
    }
    if (t.id === 'cvNew') {
      const n = (el.querySelector('#cvName').value || '').trim(), picked = [...el.querySelectorAll('#cvPick input:checked')].map((x) => x.value);
      if (!/^[a-z][\w-]*$/i.test(n)) return toast('Name the slot (hair, robe…).');
      if (!picked.length) return toast('Click the colours it covers.');
      return act(['slot', n, '--colors', picked.join(',')]);
    }
  });
  load().catch((e) => { el.innerHTML = `<p class="warn">${escH(e.message)}</p>`; });
  await UI.win({ title: `${name}: colour variants`, body: el, wide: true, buttons: [{ label: 'Close', value: true, primary: true, plain: true }] });
}
