// Copying animations to other characters, sharing them as files, and colour variants.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- copy a state to other characters, and colour variants -----------------------
// Hands: a part with its wrist on each arm, and the shapes it can take.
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
    } catch (e) { toast(e.message.replace(/^morshed:\s*/, '')); }
  };
  const now = has && (D.switches.find((g) => g.made) || {}).made;
  const v = await UI.form({
    title: 'Hands', ok: has ? 'Apply' : 'Draw them',
    intro: has ? 'Changing them draws the hands again in the arm\u2019s colours and line. Animations keep their hand shapes and wrist turns; changes you made to the hands\u2019 own drawings don\u2019t carry over. A version is saved first.'
      : 'Each arm gets a hand that turns at the wrist, in the arm\u2019s own colours and line. Pick its shape in Animate: open, a fist or holding, and pointing if it has fingers. Whether its back or its palm shows follows the arm (Project, Rules). You can redraw, move and recolour them like any part.',
    fields: [{ k: 'style', label: 'Hands', value: now ? now.style : 'fingers', options: [['fingers', 'With fingers'], ['fingerless', 'Fingerless, with a thumb'], ['round', 'Round, no thumb'], ...(has ? [['none', 'No hands']] : [])] },
      { k: 'size', label: 'Size', value: String(now ? now.size : 1), options: [...new Map([['0.7', 'Small'], ['1', 'Usual'], ['1.3', 'Large'], ['1.7', 'Very large'], ...(now && !['0.7', '1', '1.3', '1.7'].includes(String(now.size)) ? [[String(now.size), `As it is (${Math.round(now.size * 100)}%)`]] : [])])] }],
  });
  if (!v) return;
  if (v.style === 'none') {
    if (await UI.confirm('Take the hands out?', `${who}'s arms go back to how they were drawn. Animations that picked a hand shape or turned a wrist lose that. A version is saved first.`, { ok: 'Take them out', danger: true })) await act(['hands', 'remove'], 'The hands are out.');
    return;
  }
  if (has && v.style === now.style && +v.size === +now.size) return;
  await act(['hands', '--style', v.style, '--size', v.size], has ? 'The hands are drawn again.' : 'Hands drawn. Pick a shape in Animate, or turn the wrist.');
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
    <fieldset><legend>For</legend><label class="tick" title="Any Morshed studio: every animation you picked, by body part"><input type="radio" name="shFor" value="morshed" checked> Morshed</label>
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

// Colours: the character's colours by area, other looks for them, and how the far
// side (the arm and leg away from us) differs, over its views as built.
const COL = {
  hsl(c) { const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2; return [(!d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; },
  hex([h, s, l]) { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${f(0)}${f(8)}${f(4)}`; },
  // A shade drawn with `from` (its grain, its outline), when `from` becomes `to`: as far from it as before.
  follow(c, from, to) {
    if (c === from) return to;
    const [h, s, l] = COL.hsl(c), [H, S, L] = COL.hsl(from), [h2, s2, l2] = COL.hsl(to);
    const l3 = l <= L ? l2 * (L ? l / L : 1) : 1 - (1 - l2) * ((1 - l) / (1 - L || 1));
    return COL.hex([(h2 + (S < 0.08 ? 0 : h - H) + 360) % 360, Math.max(0, Math.min(1, S < 0.08 ? s2 : s2 * Math.min(1.4, s / S))), Math.max(0, Math.min(1, l3))]);
  },
  farther(c, t) { return '#' + [1, 3, 5].map((k, i) => Math.round(parseInt(c.slice(k, k + 2), 16) * (1 - t) + [26, 8, 6][i] * t).toString(16).padStart(2, '0')).join(''); },
};
async function colorsDialog(name) {
  const el = document.createElement('div'); el.className = 'colwin';
  el.innerHTML = '<p class="hint">Loading…</p>';
  let C = null, art = null, pups = [], busy = false, open = null, farSeen = {};
  const load = async () => {
    C = await editCmd({ tool: 'parts', character: name, json: true, args: ['colours'] });
    try { const r = await fetch(U(`/studio/${encodeURIComponent(name)}`)); if (r.ok) art = (await r.json()).art; } catch (e) { /* no preview */ }
    paint();
  };
  const sw = (c, title = '') => `<i class="cw" style="background:${c}" title="${escH(title || c)}"></i>`;
  const Cap = (s) => s[0].toUpperCase() + s.slice(1);
  const slotOf = (a) => Object.keys(C.slots).find((k) => C.slots[k].colors[0] === a.main) || Object.keys(C.slots).find((k) => C.slots[k].colors.includes(a.main));
  // The far colour a slot's first colour has now.
  const farNow = (c) => ((C.far.colors || {})[c] || (C.far.parts.length ? COL.farther(c, C.far.shade) : C.twins[c]) || null);
  const views = () => { const by = {}; for (const [s, v] of Object.entries((art && art.meta.views) || {})) if (!by[v] || /^(idle|stand|walk)$/.test(s) && !/^(idle|stand)$/.test(by[v])) by[v] = s; return C.views.filter((v) => by[v]).map((v) => [v, by[v]]); };
  function pictures() {
    const box = el.querySelector('#cvPrev'); if (!box) return;
    pups.forEach((p) => { try { p.destroy(); } catch (e) { /* gone */ } }); pups = []; box.innerHTML = '';
    if (!art) { box.innerHTML = '<p class="hint">Build this character to see it here.</p>'; return; }
    for (const [v, s] of views()) {
      const d = document.createElement('figure'); d.innerHTML = `<div class="cvArt"></div><figcaption>${escH(Cap(v))}</figcaption>`; box.append(d);
      const p = morshed.puppet(d.firstChild, { ...art, meta: { ...art.meta, name: `${art.meta.name}#cv${++version}` } }); pups.push(p);
      try { p.setState(s); } catch (e) { /* as it stands */ }
      for (const n of C.outside) d.querySelectorAll(`.p-${CSS.escape(n)}`).forEach((g) => { g.style.display = 'none'; });
    }
  }
  const show = (slot, pick) => pups.forEach((p) => { try { p.setColors({ [slot]: pick }); } catch (e) { /* not built yet */ } });
  // One rule for each view: a view at an angle has a far side; one facing us doesn't, unless you say so.
  const farSection = () => {
    const by = {}; for (const p of C.pairs) (by[p.view] = by[p.view] || []).push(p);
    const rows = Object.entries(by).map(([v, ps]) => {
      const all = (k) => C.far.views[v] && ps.some((p) => C.far.parts.includes(p[k])), on = all('a') ? 'a' : all('b') ? 'b' : '';
      const depth = ps[0].kind === 'depth', drawn = depth && Object.keys(C.twins).length && !on;
      const b = (k, t) => `<button type="button" data-far="${escH(v)}|${k}" aria-pressed="${on === k}">${t}</button>`;
      return `<div class="crow"><span class="cl">${escH(Cap(v))}</span>${drawn ? '<span class="hint">the far side is drawn darker already</span>' : `<span class="seg" role="group" aria-label="${escH(Cap(v))}: the far side">${b('', 'No shade')}${depth ? b('b', 'Far side darker') : b('a', 'Left is far') + b('b', 'Right is far')}</span>`}</div>`;
    });
    const any = C.far.parts.length && Object.values(C.far.views).some(Boolean);
    return !rows.length ? '' : `<section><h3>Near and far</h3><p class="hint">For each view: whether the arm and leg on the far side get a darker shade. Facing us, neither side is farther, so there's no shade unless you pick one.</p>${rows.join('')}
      <label class="crow"${any ? '' : ' hidden'}><span class="cl">How much darker</span><input type="range" id="cvShade" min="0" max="60" step="2" value="${Math.round(C.far.shade * 100)}"><output>${Math.round(C.far.shade * 100)}%</output></label></section>`;
  };
  const areaRow = (a) => {
    const k = slotOf(a), sl = k && C.slots[k], far = farNow(a.main), opts = sl ? Object.entries(sl.options).filter(([o]) => o !== 'drawn') : [];
    const main = sl ? Math.max(0, sl.colors.indexOf(a.main)) : 0;
    return `<div class="carea${open === a.main ? ' open' : ''}"><div class="crow">${sw(a.main, 'near')}${far ? sw(far, 'far') : ''}<span class="cl">${escH(k ? Cap(k) : a.label)}${k && a.label ? ` <span class="hint">${escH(a.label)}</span>` : ''}</span>
        ${far && C.far.parts.length ? `<label class="b sm" title="Pick the far side's colour by hand">Far colour <input type="color" data-farc="${a.main}" value="${far}"></label>` : ''}<button class="b sm" type="button" data-open="${a.main}" aria-expanded="${open === a.main}">New look</button></div>
      ${opts.length ? `<div class="looks"><button class="b sm" type="button" data-look="${escH(k)}|drawn">${sw(a.main)} As drawn</button>${opts.map(([o, l]) => `<span class="lk"><button class="b sm" type="button" data-look="${escH(k)}|${escH(o)}">${sw(l[main] || a.main)} ${escH(Cap(o))}</button><button class="lx" type="button" data-rmo="${escH(k)}|${escH(o)}" aria-label="Remove ${escH(o)}" title="Remove this look">×</button></span>`).join('')}</div>` : ''}
      ${open === a.main ? `<div class="cnew"><input id="cvLook" placeholder="blue" aria-label="The look's name"><label title="Its shades follow it">Near <input type="color" id="cvNear" value="${a.main}"></label><label title="The far side; it follows the near colour until you pick one">Far <input type="color" id="cvFar" value="${far || COL.farther(a.main, C.far.shade)}"></label><button class="b sm primary" type="button" id="cvAdd">Add</button></div>` : ''}</div>`;
  };
  const paint = () => {
    const top = el.scrollTop, mine = new Set(C.areas.map(slotOf).filter(Boolean)), rest = Object.keys(C.slots).filter((k) => !mine.has(k));
    el.innerHTML = `<div class="cgrid"><div>${farSection()}
        <section><h3>Looks</h3><p class="hint">Other colours for the same drawing: each copy of ${escH(name)} can wear a different one. Pick one colour and its shades follow.</p>
        ${C.areas.filter((a) => a.colors.length).map(areaRow).join('') || '<p class="hint">Build this character first to see its colours.</p>'}
        ${rest.map((k) => `<div class="carea"><div class="crow">${C.slots[k].colors.slice(0, 3).map((c) => sw(c)).join('')}<span class="cl">${escH(Cap(k))}</span>${Object.keys(C.slots[k].options).map((o) => `<button class="b sm" type="button" data-look="${escH(k)}|${escH(o)}">${escH(Cap(o))}</button>`).join('')}<button class="lx" type="button" data-rm="${escH(k)}" aria-label="Remove ${escH(k)}" title="Remove these looks">×</button></div></div>`).join('')}</section></div>
      <div class="cside"><div id="cvPrev"></div><p class="hint" role="status" id="cvSay">${busy ? 'Updating…' : 'Click a look to see it.'}</p></div></div>`;
    el.scrollTop = top; farSeen = {};
    pictures();
  };
  // One or more changes, saved, then built once.
  const act = async (...cmds) => {
    if (busy) return; busy = true; const s = el.querySelector('#cvSay'); if (s) s.textContent = 'Updating…'; el.classList.add('busy');
    try { for (const args of cmds) await editCmd({ tool: 'parts', character: name, args }); await run('build', { character: name }, async () => { D = null; }); if (cur && cur.name === name) await reloadChar(); } catch (e) { toast(e.message); }
    busy = false; el.classList.remove('busy'); await load();
    try { const f = $('partsFrame').contentWindow; if (!f.eval('dirty')) f.location.reload(); } catch (e) { /* not open */ }
  };
  const keyFor = (a) => { const w = (a.label.split(',')[0].replace(/[^A-Za-z0-9 ]/g, '').trim() || 'colour').toLowerCase().replace(/ +/g, '-'); let k = /^[a-z]/.test(w) ? w : `c-${w}`, i = 2; while (C.slots[k]) k = `${w}-${i++}`; return k; };
  el.addEventListener('input', (e) => {
    const t = e.target, a = C.areas.find((x) => x.main === open);
    if (t.id === 'cvShade') t.nextElementSibling.textContent = `${t.value}%`;
    if (t.id === 'cvFar') farSeen.by = 'hand';
    if (t.id === 'cvNear' && farSeen.by !== 'hand') el.querySelector('#cvFar').value = COL.farther(t.value, C.far.shade);
    if ((t.id === 'cvNear' || t.id === 'cvFar') && a) { const k = slotOf(a); if (k) show(k, C.slots[k].colors.map((c) => COL.follow(c, a.main, el.querySelector('#cvNear').value))); }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'cvShade') act(['far', '--shade', String(t.value / 100)]);
    if (t.dataset.farc) act(['far', '--color', `${t.dataset.farc}=${t.value}`]);
  });
  el.addEventListener('keydown', (e) => { if (e.target.id === 'cvLook' && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); el.querySelector('#cvAdd').click(); } });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.far !== undefined) {
      const [v, k] = t.dataset.far.split('|'), ps = C.pairs.filter((p) => p.view === v);
      return act(['far', ...ps.flatMap((p) => [p.a, p.b]), '--clear', '--view', v], ...(k ? [['far', ...ps.map((p) => p[k]), '--view', v]] : []));
    }
    if (t.dataset.open) { open = open === t.dataset.open ? null : t.dataset.open; paint(); const i = el.querySelector('#cvLook'); if (i) i.focus(); return; }
    if (t.dataset.look) { const [k, o] = t.dataset.look.split('|'); return show(k, o === 'drawn' ? null : o); }
    if (t.dataset.rm) { if (await UI.confirm(`Remove ${Cap(t.dataset.rm)}'s looks?`, 'The drawing stays as it is.', { ok: 'Remove' })) act(['slot', t.dataset.rm, '--clear']); return; }
    if (t.dataset.rmo) { const [k, o] = t.dataset.rmo.split('|'); return act(Object.keys(C.slots[k].options).filter((x) => x !== 'drawn').length > 1 ? ['slot', k, 'option', o, '--clear'] : ['slot', k, '--clear']); }
    if (t.id === 'cvAdd') {
      const a = C.areas.find((x) => x.main === open), o = el.querySelector('#cvLook').value.trim().toLowerCase().replace(/ +/g, '-');
      if (!/^[\w-]{1,30}$/.test(o) || o === 'drawn') return toast('Give the look a short name, like blue.');
      const near = el.querySelector('#cvNear').value, far = el.querySelector('#cvFar').value, k = slotOf(a) || keyFor(a), covers = slotOf(a) ? C.slots[k].colors : a.colors;
      const list = covers.map((c) => COL.follow(c, a.main, near)), fars = list.map((c) => COL.follow(c, near, far));
      open = null;
      return act(...(slotOf(a) ? [] : [['slot', k, '--colors', covers.join(',')]]), ['slot', k, 'option', o, list.join(','), '--far', fars.join(',')]);
    }
  });
  load().catch((e) => { el.innerHTML = `<p class="warn">${escH(e.message)}</p>`; });
  await UI.win({ title: 'Colours', body: el, wide: true, buttons: [{ label: 'Close', value: true, primary: true, plain: true }] });
  pups.forEach((p) => { try { p.destroy(); } catch (e) { /* gone */ } });
}
