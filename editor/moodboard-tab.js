// The Moodboard tab: the project's references on one board (js/lib/moodboard.js).
// Add pictures or links, write what each is for, put them in order, pick some and
// talk to the assistant about them, or bring one into a character. Uses
// studio.html's globals ($, U, esc, UI, say, toast, show, pickByName, asstOpen).
'use strict';
const MB = { items: [], sel: [], own: 0, look: null, adding: 0 };

async function moodCall(body, query) {
  MB.own = Date.now(); // this page's own change: it shows it already
  const r = await fetch(U('/studio/moodboard' + (query ? '?' + new URLSearchParams(query) : '')), body === undefined ? undefined : { method: 'POST', body: body instanceof Blob ? body : JSON.stringify(body) });
  MB.own = body === undefined ? 0 : Date.now();
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
const moodTry = async (f) => { try { return await f(); } catch (e) { say(String(e.message || e), true); return null; } };
const moodPic = (r) => esc(U('/' + r.id.split('/').map(encodeURIComponent).join('/')) + `?s=${r.bytes}`);
const moodHost = (r) => { try { return new URL(r.url).host.replace(/^www\./, ''); } catch (e) { return ''; } };
const moodSel = () => MB.sel.map((id) => MB.items.find((r) => r.id === id)).filter(Boolean);

async function moodboardTab() {
  const el = $('mbPage');
  if (!el.firstChild) {
    el.innerHTML = `<div class="asbar" id="mbBar"><button class="b primary" type="button" id="mbAdd" title="Pictures from this computer. You can also drop or paste them here">+ Pictures…</button>
      <input id="mbLink" type="url" placeholder="or paste a link to a picture" aria-label="A link to a picture"><button class="b" type="button" id="mbLinkGo">Add</button>
      <span class="grow"></span><button class="b" type="button" id="mbFind" title="Say what you need; it searches and adds what it finds here">Find pictures with the assistant</button></div>
      <div id="mbSel" class="mbsel" role="toolbar" aria-label="The pictures you picked" hidden></div>
      <div id="mbGrid" class="mbgrid" role="list"></div>`;
    $('mbAdd').onclick = () => { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.multiple = true; f.onchange = () => moodFiles([...f.files]); f.click(); };
    $('mbLinkGo').onclick = () => moodLink($('mbLink').value.trim());
    $('mbLink').onkeydown = (e) => { if (e.key === 'Enter') $('mbLinkGo').click(); };
    $('mbFind').onclick = () => { asstOpen('any'); $('xChatIn').placeholder = 'Find ten pictures of old puppet theatres \u00b7 What do these have in common?'; };
    const page = $('tab-moodboard');
    page.ondragover = (e) => { if (MB.drag || ![...e.dataTransfer.types].some((t) => t === 'Files' || t === 'text/uri-list')) return; e.preventDefault(); page.classList.add('mbover'); };
    page.ondragleave = (e) => { if (!page.contains(e.relatedTarget)) page.classList.remove('mbover'); };
    page.ondrop = (e) => {
      page.classList.remove('mbover'); if (MB.drag) return; e.preventDefault();
      const fs = [...e.dataTransfer.files].filter((f) => /^image\//.test(f.type)), link = e.dataTransfer.getData('text/uri-list').split('\n').find((x) => /^https?:/.test(x));
      if (fs.length) moodFiles(fs); else if (link) moodLink(link.trim()); else say('Drop pictures, or a picture from a web page.', true);
    };
    document.addEventListener('paste', (e) => {
      if (tab !== 'moodboard' || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      const fs = [...e.clipboardData.files].filter((f) => /^image\//.test(f.type)), t = e.clipboardData.getData('text').trim();
      if (fs.length) { e.preventDefault(); moodFiles(fs); } else if (/^https?:\S+$/.test(t)) { e.preventDefault(); moodLink(t); }
    });
    document.addEventListener('keydown', (e) => {
      if (tab !== 'moodboard' || !MB.sel.length || e.key !== 'Escape' || document.querySelector('dialog[open], .uiwin') || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      MB.sel = []; moodPaint();
    });
  }
  await moodTry(moodLoad);
}
async function moodLoad() {
  const j = await moodCall(); MB.items = j.items;
  MB.sel = MB.sel.filter((id) => j.items.some((r) => r.id === id));
  moodPaint();
}
// Pictures go in one after another, so the board fills in the order they were picked.
async function moodFiles(files) {
  MB.adding += files.length; let n = 0;
  for (const f of files) {
    say(`Adding ${f.name}…`);
    const j = await moodTry(() => moodCall(f, { add: f.name || 'picture.png' })); MB.adding--;
    if (j) { MB.items = j.items; n++; moodPaint(); }
  }
  if (n === files.length) say('');
}
async function moodLink(link) {
  if (!link) return $('mbLink').focus();
  say('Getting the picture…'); $('mbLinkGo').disabled = true;
  const j = await moodTry(() => moodCall({ act: 'add', link })); $('mbLinkGo').disabled = false;
  if (j) { $('mbLink').value = ''; MB.items = j.items; moodPaint(); say(''); }
}
function moodPaint() {
  const grid = $('mbGrid'); if (!grid) return;
  const top = $('mbPage').scrollTop;
  grid.innerHTML = MB.items.map((r, i) => {
    const on = MB.sel.indexOf(r.id), host = moodHost(r);
    return `<figure class="mbcard${on >= 0 ? ' on' : ''}" role="listitem" data-id="${esc(r.id)}"${r.shared ? ' draggable="true"' : ''}>
      <button type="button" class="mbpick" aria-pressed="${on >= 0}" aria-label="${esc(`Pick ${r.note || r.name}`)}" title="Click to pick it; double-click to look closely"><img src="${moodPic(r)}" alt="${esc(r.note || r.name)}" loading="lazy">${on >= 0 ? `<span class="mbn">${on + 1}</span>` : ''}</button>
      <button type="button" class="mbzoom" title="Look closely" aria-label="${esc(`Look closely at ${r.name}`)}">⤢</button>
      <figcaption>${r.shared ? `<input type="text" value="${esc(r.note || '')}" placeholder="What\u2019s it for?" aria-label="${esc(`What ${r.name} is for`)}">` : r.note ? `<span>${esc(r.note)}</span>` : ''}
      ${host || r.licence || r.from ? `<small>${r.from ? `in ${esc(charLabel(r.from))}` : ''}${host ? `${r.from ? ', ' : ''}<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(host)}</a>` : ''}${r.licence ? `${host || r.from ? ', ' : ''}${esc(r.licence)}` : ''}</small>` : ''}</figcaption></figure>`;
  }).join('') || `<p class="empty">Everything that should shape the look goes here: styles, photos, costumes, colors. Drop pictures in, paste a link, or ask the assistant to find some. Every character can be made from them.</p>`;
  $('mbPage').scrollTop = top;
  for (const c of grid.querySelectorAll('.mbcard')) {
    const id = c.dataset.id, r = MB.items.find((x) => x.id === id);
    c.querySelector('.mbpick').onclick = () => { const i = MB.sel.indexOf(id); if (i >= 0) MB.sel.splice(i, 1); else MB.sel.push(id); moodPaint(); const b = $('mbGrid').querySelector(`[data-id="${CSS.escape(id)}"] .mbpick`); if (b) b.focus({ preventScroll: true }); };
    c.querySelector('.mbpick').ondblclick = c.querySelector('.mbzoom').onclick = () => moodLook(r);
    const note = c.querySelector('figcaption input');
    if (note) {
      note.onchange = () => moodTry(async () => { const j = await moodCall({ act: 'note', id, text: note.value }); MB.items = j.items; });
      note.onkeydown = (e) => { if (e.key === 'Enter') note.blur(); };
    }
    if (!r.shared) continue;
    // Drag one (or all the picked ones) onto another: they go before it.
    c.ondragstart = (e) => { MB.drag = MB.sel.includes(id) ? moodSel().filter((x) => x.shared).map((x) => x.id) : [id]; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); c.classList.add('drag'); };
    c.ondragend = () => { MB.drag = null; for (const x of grid.children) x.classList.remove('drag', 'before'); };
    c.ondragover = (e) => { if (!MB.drag || MB.drag.includes(id)) return; e.preventDefault(); for (const x of grid.children) x.classList.toggle('before', x === c); };
    c.ondrop = (e) => { if (!MB.drag) return; e.preventDefault(); e.stopPropagation(); const ids = MB.drag; MB.drag = null; if (!ids.includes(id)) moodTry(async () => { const j = await moodCall({ act: 'order', ids, before: id }); MB.items = j.items; moodPaint(); }); };
  }
  moodBar(); moodAbout();
}
// What can be done with the picked ones.
function moodBar() {
  const l = moodSel(), bar = $('mbSel'); bar.hidden = !l.length; if (!l.length) return;
  const who = MB.who && chars.some((c) => c.name === MB.who) ? MB.who : cur ? cur.name : (chars[0] || {}).name;
  bar.innerHTML = `<b>${l.length} picked</b><button class="b primary" type="button" data-k="ask">Ask the assistant</button>
    ${who ? `<span class="mbuse"><select aria-label="Which character">${chars.filter((c) => !c.noConfig).map((c) => `<option value="${esc(c.name)}"${c.name === who ? ' selected' : ''}>${esc(charLabel(c.name))}</option>`).join('')}</select>
    <button class="b" type="button" data-k="new" ${l.length > 1 ? 'disabled title="Pick one picture for this"' : 'title="A new character, drawn from this picture"'}>New character</button>
    <button class="b" type="button" data-k="base" ${l.length > 1 ? 'disabled title="Pick one picture for this"' : 'title="The character is drawn from this picture"'}>Draw from it</button>
    <button class="b" type="button" data-k="gen" title="Opens Generate with these picked for the next pictures">Use in Generate</button></span>` : ''}
    <span class="grow"></span><button class="b" type="button" data-k="rm">Take out</button><button class="b" type="button" data-k="none">Clear</button>`;
  const on = (k, f) => { const b = bar.querySelector(`[data-k=${k}]`); if (b) b.onclick = f; }, sel = bar.querySelector('select');
  if (sel) sel.onchange = () => { MB.who = sel.value; };
  on('ask', () => asstOpen('any'));
  on('new', () => moodTry(() => approvedPicture({ from: { board: l[0].id }, src: new URL(U('/' + l[0].id.split('/').map(encodeURIComponent).join('/')), location.href).href })));
  on('none', () => { MB.sel = []; moodPaint(); });
  on('base', () => moodTry(async () => {
    const c = sel.value; await moodCall({ act: 'use', id: l[0].id, character: c });
    await pickByName(c, 'generate'); await moodGen(); toast(`${charLabel(c)} is drawn from this picture now.`);
  }));
  on('gen', () => moodTry(async () => { const c = sel.value; await pickByName(c, 'generate'); await moodGen(l); }));
  on('rm', async () => {
    const mine = l.filter((r) => r.shared); if (!mine.length) return say(`That picture belongs to ${charLabel(l[0].from)}: it stays with the character.`, true);
    if (!(await UI.confirm(mine.length > 1 ? `Take these ${mine.length} pictures out of the project?` : 'Take this picture out of the project?', 'No character can use them any more. What was made from them stays.', { ok: 'Take out', danger: true }))) return;
    for (const r of mine) { const j = await moodTry(() => moodCall({ act: 'remove', id: r.id })); if (j) MB.items = j.items; }
    MB.sel = MB.sel.filter((id) => MB.items.some((r) => r.id === id)); moodPaint();
  });
}
// Generate, caught up with the board; `l`: pictures to have picked there.
async function moodGen(l) {
  await frameReady($('genFrame'), cur.dir);
  const w = $('genFrame').contentWindow;
  w.postMessage({ morshed: 'refresh' }, location.origin);
  if (l) for (let i = 0; i < 40; i++) { if (w.pickRefs && w.pickRefs(l.map((r) => r.id))) return; await new Promise((ok) => setTimeout(ok, 100)); }
}
// The picked ones, in the assistant: what's asked there is about them.
function moodAbout() {
  const box = $('xAbout'); if (!box) return;
  const l = tab === 'moodboard' ? moodSel() : []; box.hidden = !l.length;
  box.innerHTML = l.length ? `<span>About</span>${l.slice(0, 8).map((r) => `<img src="${moodPic(r)}" alt="${esc(r.note || r.name)}" title="${esc(r.note || r.name)}">`).join('')}${l.length > 8 ? `<span>+${l.length - 8}</span>` : ''}<button class="b plain" type="button" aria-label="Ask about the whole board instead" title="Ask about the whole board instead">✕</button>` : '';
  const b = box.querySelector('button'); if (b) b.onclick = () => { MB.sel = []; moodPaint(); };
}
// Big, with the next and the one before.
function moodLook(r) {
  let i = MB.items.indexOf(r), d = $('mbLook');
  if (!d) { d = document.createElement('dialog'); d.id = 'mbLook'; d.onclick = (e) => { if (e.target === d) d.close(); }; document.body.append(d); }
  const put = () => { const x = MB.items[i]; d.innerHTML = `<img src="${moodPic(x)}" alt="${esc(x.note || x.name)}"><div class="row"><button class="b" type="button" data-k="-1" aria-label="The one before">‹</button><span>${esc(x.note || x.name)}</span><button class="b" type="button" data-k="1" aria-label="The next">›</button><button class="b" type="button" data-k="x">Close</button></div>`;
    for (const b of d.querySelectorAll('button')) b.onclick = () => { if (b.dataset.k === 'x') return d.close(); i = (i + +b.dataset.k + MB.items.length) % MB.items.length; put(); }; };
  d.onkeydown = (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { i = (i + k + MB.items.length) % MB.items.length; put(); } };
  put(); d.showModal();
}
// Changed by the assistant, a command or another window.
async function moodChanged(c) {
  if (c.by === 'studio' && Date.now() - MB.own < 2500) return;
  if (tab === 'moodboard') { await moodTry(moodLoad); const el = c.ids && $('mbGrid').querySelector(`[data-id="${CSS.escape(c.ids[c.ids.length - 1])}"]`); if (el && c.act !== 'remove') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  try { $('genFrame').contentWindow.postMessage({ morshed: 'refresh' }, location.origin); } catch (e) { /* not loaded */ }
}
