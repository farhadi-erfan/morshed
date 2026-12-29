// The Assets tab: everything the project can put on a stage (js/lib/assets.js),
// in one place: characters, props, backdrops, pictures and sounds, with tags, a
// note and whose each is. Uses studio.html's globals ($, U, esc, UI, say,
// loadChars, pickByName) and UI's windows.
'use strict';
const AS = { items: [], own: [], kinds: {}, kind: '', q: '', tag: '' };
const AS_ONE = { character: 'Character', prop: 'Prop', backdrop: 'Backdrop', picture: 'Picture', sound: 'Sound' };

async function assetCall(body, query) {
  const r = await fetch(U('/studio/assets' + (query ? '?' + new URLSearchParams(query) : '')), body === undefined ? undefined : { method: 'POST', body: body instanceof Blob ? body : JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
const assetFile = (accept) => new Promise((ok) => { const f = document.createElement('input'); f.type = 'file'; f.accept = accept; f.onchange = () => ok(f.files[0] || null); f.oncancel = () => ok(null); f.click(); });
const assetTry = async (f) => { try { return await f(); } catch (e) { say(String(e.message || e), true); return null; } };
const assetKey = (label) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 40);

async function assetsTab() {
  const el = $('asPage');
  if (!el.firstChild) {
    el.innerHTML = `<div class="asbar"><div id="asKinds" class="askinds" role="group" aria-label="Kind"></div>
      <input id="asQ" type="search" placeholder="Search names, tags and notes" aria-label="Search the assets"><select id="asTag" aria-label="Tag"></select>
      <span class="grow"></span><button class="b" type="button" id="asAdd" title="Pictures, backdrops and sounds, for every scenario">+ Picture or sound…</button><button class="b primary" type="button" id="asProp" title="A thing to put on the stage or in a character's hand, with its own animations">+ Prop…</button></div>
      <div id="asGrid" class="asgrid" role="list"></div><div id="asOwn"></div>`;
    $('asQ').oninput = () => { AS.q = $('asQ').value; assetsPaint(); };
    $('asTag').onchange = () => { AS.tag = $('asTag').value; assetsPaint(); };
    $('asAdd').onclick = () => assetTry(assetsAdd);
    $('asProp').onclick = () => newProp();
  }
  await assetTry(assetsLoad);
}
async function assetsLoad() {
  const j = await assetCall();
  AS.v = Date.now(); // a character's picture is drawn when asked: never the browser's old one
  Object.assign(AS, { items: j.items, own: j.own, kinds: j.kinds, at: j.at });
  if (AS.tag && !j.items.some((a) => a.tags.includes(AS.tag))) AS.tag = '';
  assetsPaint();
}
const assetPic = (a) => (a.thumb ? `<img src="${esc(U(a.thumb) + (a.thumb.includes('asset-picture') ? `&v=${AS.v}` : ''))}" alt="" loading="lazy">` : `<span class="asnone" aria-hidden="true">${a.kind === 'sound' ? '♪' : '?'}</span>`);
const ownerLabel = (key) => (AS.items.find((a) => a.id === `char:${key}`) || { label: key }).label;
function assetsPaint() {
  const count = (k) => AS.items.filter((a) => !k || a.kind === k).length;
  $('asKinds').innerHTML = [['', 'All'], ...Object.entries(AS.kinds)].map(([k, l]) => `<button class="b sm${AS.kind === k ? ' on' : ''}" type="button" data-kind="${k}" aria-pressed="${AS.kind === k}">${esc(l)} <span class="hint">${count(k)}</span></button>`).join('');
  for (const b of $('asKinds').children) b.onclick = () => { AS.kind = b.dataset.kind; assetsPaint(); };
  const tags = [...new Set(AS.items.flatMap((a) => a.tags))].sort();
  $('asTag').innerHTML = `<option value="">Any tag</option>${tags.map((t) => `<option${t === AS.tag ? ' selected' : ''}>${esc(t)}</option>`).join('')}`;
  $('asTag').disabled = !tags.length;
  const words = AS.q.toLowerCase().split(/\s+/).filter(Boolean);
  const l = AS.items.filter((a) => (!AS.kind || a.kind === AS.kind) && (!AS.tag || a.tags.includes(AS.tag)) && words.every((w) => `${a.label} ${a.key} ${a.kind} ${a.tags.join(' ')} ${a.note} ${a.of ? ownerLabel(a.of) : ''}`.toLowerCase().includes(w)));
  $('asGrid').innerHTML = l.map((a) => `<button type="button" class="ascard" role="listitem" data-id="${esc(a.id)}" title="${esc(a.note || `${a.label}: its name, tags and what can be done with it`)}">${assetPic(a)}<b>${esc(a.label)}</b>
    <small>${AS_ONE[a.kind]}${a.of ? ` of ${esc(ownerLabel(a.of))}` : ''}${a.drawn === false ? ', not drawn yet' : ''}${a.used.length ? `, in ${a.used.length} scenario${a.used.length > 1 ? 's' : ''}` : ''}</small>
    ${a.tags.length ? `<span class="astags">${a.tags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}</button>`).join('')
    || `<p class="hint">${AS.items.length && (AS.q || AS.tag || AS.kind) ? 'Nothing like that here.' : 'Nothing here yet: add a picture or a sound, or make a prop.'}</p>`;
  for (const b of $('asGrid').querySelectorAll('.ascard')) b.onclick = () => assetWindow(AS.items.find((a) => a.id === b.dataset.id));
  // Pictures and sounds only one scenario has: share them to have them here.
  $('asOwn').innerHTML = AS.own.length && !AS.q && !AS.tag && (!AS.kind || ['picture', 'sound'].includes(AS.kind)) ? `<h2>In one scenario only</h2><div class="asgrid">${AS.own.map((x, i) => `<div class="ascard">${x.kind === 'picture' ? `<img src="${esc(U(AS.at + encodeURIComponent(x.scenario) + '/' + encodeURIComponent(x.file)))}" alt="" loading="lazy">` : '<span class="asnone" aria-hidden="true">♪</span>'}<b>${esc(x.file.replace(/\.[^.]+$/, ''))}</b><small>from ${esc(x.scenario)}</small><button class="b sm" type="button" data-own="${i}">Add to the assets</button></div>`).join('')}</div>` : '';
  for (const b of $('asOwn').querySelectorAll('[data-own]')) b.onclick = () => assetTry(async () => { const x = AS.own[+b.dataset.own]; const r = await fetch(U('/studio/scenario-library?' + new URLSearchParams({ do: 'share', name: x.scenario, file: x.file })), { method: 'POST', body: '' }); if (!r.ok) throw new Error(await r.text()); await assetsLoad(); });
}

async function assetsAdd() {
  const f = await assetFile('image/*,audio/*');
  if (!f) return;
  const a = await assetCall(f, { add: f.name });
  await assetsLoad();
  await assetWindow(AS.items.find((x) => x.id === a.id), 'Added');
}

// One asset: its picture, what's said about it, and what can be done with it.
async function assetWindow(a, title) {
  if (!a) return;
  const isChar = a.id.startsWith('char:');
  const box = document.createElement('div'); box.className = 'aswin';
  const kinds = isChar ? ['character', 'prop'] : a.kind === 'sound' ? ['sound'] : ['picture', 'backdrop'];
  const owners = AS.items.filter((x) => x.id.startsWith('char:') && x.id !== a.id && !x.of);
  box.innerHTML = `<div class="aspic">${assetPic(a)}${a.sound ? `<audio controls src="${esc(U(a.sound))}"></audio>` : ''}</div><div class="wform">
    <label class="wrow"><span>Name</span><input data-k="label" value="${esc(a.label)}"></label>
    ${kinds.length > 1 ? `<label class="wrow"><span>Kind</span><select data-k="kind">${kinds.map((k) => `<option value="${k}"${k === a.kind ? ' selected' : ''}>${AS_ONE[k]}</option>`).join('')}</select></label>` : ''}
    <label class="wrow" title="Words to find it by, with commas between them. Your agent searches them too, before it makes something new."><span>Tags</span><input data-k="tags" value="${esc(a.tags.join(', '))}" placeholder="street, night"></label>
    <label class="wrow" title="It goes along when that character is shared"><span>Belongs to</span><select data-k="of"><option value="">Nobody</option>${owners.map((o) => `<option value="${esc(o.key)}"${o.key === a.of ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>
    <label class="wrow"><span>Note</span><input data-k="note" value="${esc(a.note)}" placeholder="what it is, or when to use it"></label>
    <p class="hint">${a.used.length ? `Used in ${esc(a.used.join(', '))}.` : 'No scenario uses it yet.'}</p><p class="hint asay" role="status"></p><div class="asacts"></div></div>`;
  const acts = box.querySelector('.asacts'), close = () => box.closest('dialog').close();
  const act = (label, tip, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'b sm'; b.textContent = label; b.title = tip; b.onclick = async () => { try { await run(); } catch (e) { box.querySelector('.asay').textContent = String(e.message || e); } }; acts.append(b); };
  if (isChar) act(`Open in ${a.drawn ? 'Parts' : 'Generate'}`, 'Its drawing, joints and animations are edited like any character\u2019s', async () => { close(); await pickByName(a.key, a.drawn ? 'parts' : 'generate'); });
  else {
    if (a.kind !== 'sound') act('Make it a prop…', 'A copy that can be animated, and put in a character\u2019s hand', async () => { close(); await newProp(a); });
    act('Replace…', 'Another one in its place, in every scenario using it', async () => {
      const f = await assetFile(a.kind === 'sound' ? 'audio/*' : 'image/*'); if (!f) return;
      const r = await fetch(U('/studio/scenario-library?' + new URLSearchParams({ do: 'replace', file: a.file, from: f.name })), { method: 'POST', body: f });
      if (!r.ok) throw new Error(await r.text());
      close(); await assetsLoad(); say(`Replaced ${a.label}${a.used.length ? ' in every scenario using it' : ''}.`);
    });
    act('Remove', a.used.length ? 'A scenario uses it: take it out there first' : 'It\u2019s kept in the project\u2019s trash', async () => { await assetCall({ rm: a.id }); close(); await assetsLoad(); say(`Removed ${a.label}.`); });
    if (a.used.length) acts.lastChild.disabled = true;
  }
  const v = await UI.win({ title: title ? `${title} ${a.label}` : a.label, body: box, wide: true, buttons: [{ label: 'Cancel', value: undefined }, { label: 'Save', primary: true, value: (d) => Object.fromEntries([...d.querySelectorAll('[data-k]')].map((e) => [e.dataset.k, e.value.trim()])) }] });
  if (!v) return;
  if (v.label === a.label) delete v.label;
  await assetTry(async () => { await assetCall({ set: a.id, ...v }); await assetsLoad(); await loadChars(); say(`Saved ${v.label || a.label}.`); });
}

// A new prop: from a picture of the project, one from the computer, or a plain box.
async function newProp(from = null) {
  let pics = [];
  try { pics = (await assetCall()).items.filter((a) => a.kind === 'picture' || a.kind === 'backdrop'); } catch (e) { /* none */ }
  const v = await UI.form({
    title: from ? `Make ${from.label} a prop` : 'New prop', ok: 'Make it',
    intro: 'A prop starts with one part and two animations, still and a shake. Give it more parts, joints and animations like any character, and put it in a character\u2019s hand in Scenarios.',
    fields: [{ k: 'label', label: 'Name', value: from ? from.label : '', placeholder: 'Lamp' },
      ...(from ? [] : [{ k: 'from', label: 'Starts as', value: '', options: [['', 'A plain box, to draw over'], ['file', 'A picture from your computer…'], ...pics.map((p) => [p.id, p.label])] }]),
      { k: 'as', label: 'A picture\u2019s pixels', value: '', options: [['', 'Stay as they are'], ['4', 'Become shapes, 4 colours'], ['8', 'Become shapes, 8 colours'], ['16', 'Become shapes, 16 colours']], title: 'A drawing made of shapes always comes in as shapes to edit. A photo or pixel art can stay a picture, or be drawn again in flat colours.' }],
    check: ({ label }) => (!assetKey(label) ? 'Give it a name with a letter in it.' : chars.some((c) => c.name === assetKey(label)) ? 'There\u2019s a character or a prop with that name already.' : null),
  });
  if (!v) return;
  await assetTry(async () => {
    const how = v.as ? { as: 'shapes', colors: v.as } : {}, key = assetKey(v.label), src = from ? from.id : v.from;
    let r;
    if (src === 'file') { const f = await assetFile('image/*'); if (!f) return; say('Making it…'); r = await assetCall(f, { prop: key, file: f.name, ...how }); } else { say('Making it…'); r = await assetCall({ prop: key, from: src || null, ...how }); }
    if (v.label !== key) await assetCall({ set: `char:${r.name}`, label: v.label });
    await loadChars();
    if (tab === 'assets') await assetsLoad(); else await pickByName(r.name, 'parts');
    say(r.notes && r.notes.length ? r.notes.join(' ') : `${v.label} is a prop now: animate it in Animate, or put it on the stage in Scenarios.`, !!(r.notes && r.notes.length));
  });
}
