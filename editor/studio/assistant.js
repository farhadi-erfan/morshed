// The assistant: its drawer and its one conversation.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- the assistant -----------------------------------------------------------------
let AI = null;
async function aiStatus() {
  const r = await fetch(U('/studio/ai'));
  AI = r.ok ? await r.json() : null;
  const c = AI && AI.chat;
  aiLabel();
  if (!$('asst').hidden) { paidChat(); xHeader(false); }
}
// The header's Assistant button: who answers (the one place the studio names its AI).
function aiLabel() {
  const c = AI && AI.chat, who = $('asstWho');
  if (who.classList.contains('busy')) return;
  who.textContent = !c ? '' : c.kind === 'agent' ? 'your agent' : c.kind === 'command' ? 'project command' : c.ready ? (c.provider === 'openai' ? 'OpenAI' : c.provider === 'gemini' ? 'Gemini' : c.label) : `needs ${keyWords(c.needs)}`;
  if (!AGENT) $('asstBtn').title = c ? `The assistant: ask it for anything here. It uses ${c.label}${c.kind === 'provider' && !c.ready ? ` (needs ${keyWords(c.needs)})` : ''}.` : 'The assistant needs a Morshed project.';
}
// One assistant message. The page says which AI it told the user about
// (expect); if that was the agent and it went away, the server refuses (409)
// rather than make a paid call, and the user is asked before it's re-sent as one.
// How hard it works, kept in this browser.
function effortOf() { try { return localStorage.getItem('rk-effort') || 'high'; } catch (e) { return 'high'; } }
function effortShow() {
  const b = $('asstEffort'); if (!b) return;
  const e = effortOf();
  b.textContent = `Effort: ${e}`;
  b.title = `How hard the assistant works: ${e}. Click to change (low, medium, high). High takes longer (and with an API key costs more), and draws better.`;
}
let KEYS_ONCE = false; // the person chose the keys for the message that's waiting
async function askServer(url, body) {
  const c = AI && AI.chat;
  let expect = c ? c.kind : undefined, use = null;
  for (;;) {
    const r = await fetch(url, { method: 'POST', headers: { 'X-Morshed-Effort': effortOf(), ...(use ? { 'X-Morshed-Use': use } : {}) }, body: JSON.stringify({ ...body, expect }) });
    if (!r.ok && r.status !== 409 && KEYS_ONCE) { KEYS_ONCE = false; use = 'keys'; expect = 'provider'; continue; }
    if (r.status === 409) {
      const j = await r.json();
      if (j.fallbackKind === 'provider' && !(await UI.confirm(`Send it to ${j.fallback} instead?`, `${j.error}\n\nThat is a paid request.`, { ok: 'Send' }))) throw new Error('Not sent: your agent went away, and you chose not to make a paid request.');
      expect = j.fallbackKind; aiStatus(); continue;
    }
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  }
}
window.askServer = askServer;
window.studioAI = () => AI; // the Scenarios tab (a frame) asks who answers

// ---- one assistant, one conversation: a drawer on the right, opened from the header ----
// Whatever you ask, it does it in the tab where it belongs, and you watch it there.
const agentOn = () => !!(AI && AI.chat && AI.chat.kind === 'agent');
// (asstOpen is a top-level function, so frames reach it as parent.asstOpen.) text: what to start your message with.
async function asstOpen({ focus = true, text = '' } = {}) {
  $('asst').hidden = false; $('asstBtn').setAttribute('aria-expanded', 'true');
  paidChat(); chatsShow(false); busyRender(); effortShow(); xHeader();
  const box = $('xChatIn');
  if (text && !box.value.includes(text.trim())) { box.value = text + box.value; box.setSelectionRange(box.value.length, box.value.length); growBox(); }
  if (focus) box.focus();
  askCard();
}
function asstClose() {
  $('asst').hidden = true; $('asstBtn').setAttribute('aria-expanded', 'false');
  askCard();
  $('asstBtn').focus();
}
// Your message, sent for you (a tab's own "describe it" box).
async function asstSend(text) { await asstOpen({ focus: false }); $('xChatIn').value = text; $('xChatSend').click(); }
// Enter sends; Shift+Enter starts a new line.
function sendKey(e, send) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $(send).click(); } }
// Asking before a paid message only makes sense when messages are paid.
const paidChat = () => $('asst').classList.toggle('paid', !!(AI && AI.chat && AI.chat.kind === 'provider'));
$('asstBtn').onclick = () => ($('asst').hidden ? asstOpen() : asstClose());
$('asstClose').onclick = asstClose;
// ---- what's working: the end of the conversation, with the steps above it as they happen ----
let BUSY = null; // { text, steps: [], ats: [] } (ats: when each step happened)
function busyStart(text) { BUSY = { text, steps: [], ats: [], since: Date.now() }; busyRender(); assistantWho(); }
function busyStep(text) { if (!BUSY) return; if (BUSY.steps[BUSY.steps.length - 1] !== text) { BUSY.steps.push(text); BUSY.ats.push(Date.now()); } xDraw(); }
function busyText(text) { if (!BUSY) return; BUSY.text = text; busyRender(); }
function busyEnd() { BUSY = null; xDraw(); assistantWho(); }
function busyRender() {
  const b = $('asstBusy'), log = $('xChatLog'); if (!b || !log) return;
  const low = atEnd(log); b.hidden = !BUSY;
  if (!BUSY) return;
  if (log.lastElementChild !== b) log.append(b);
  // An agent that's gone quiet: say how long, and let you stop waiting.
  const t = BUSY.task, quiet = t && t.lastAt ? Math.floor((Date.now() - Math.max(t.lastAt, BUSY.lastWrite || 0)) / 60000) : 0;
  let q = b.querySelector('.quiet');
  if (!q) { q = document.createElement('div'); q.className = 'quiet hint'; b.append(q); }
  q.hidden = !(t && quiet >= 3);
  if (!q.hidden) {
    q.innerHTML = `No word from your agent for ${quiet} min. It may still be working in its own window, or it may have stopped without answering. <button class="b" type="button">Stop waiting</button>`;
    q.querySelector('button').onclick = async () => { await fetch(U('/studio/agent/stop'), { method: 'POST', body: JSON.stringify({ id: t.id }) }); };
  }
  $('asstBusyText').textContent = BUSY.text;
  if (low) log.scrollTop = log.scrollHeight;
}

// ---- the coordinator: one chat for the whole project ----
// A connected agent does the work itself with Morshed's tools, and the studio plays each edit
// where it happens. A paid chat answers with steps, which run here one by one and show the same way.
const XCHAT = [];
// A message written here. What you say answers the question that was open.
function xAdd(m) {
  const q = xOpen();
  if (q && m.role === 'you') q.answered = m.text.slice(0, 200); else if (q && m.ask) q.answered = '\u2013';
  m.id = m.id || 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); m.at = m.at || Date.now();
  XCHAT.push(m); return m;
}
let XID = null; // which chat this page shows: the project's open one
const xOpen = () => [...XCHAT].reverse().find((m) => m.ask && !m.answered) || null;
// The conversation as it stands in the project: written in another window, or passed on from your agent's own chat.
async function xSync() {
  if (!xLoaded && cur) return; // loadChats brings it
  let l, id; try { const r = await (await fetch(U('/studio/chats'))).json(); l = r.coordinator; id = r.chat; } catch (e) { return; }
  if (!Array.isArray(l)) return;
  if (id && XID && id !== XID && !(BUSY)) XCHAT.length = 0; // another chat was opened, in another window
  else if (id && XID && id !== XID) return; // an answer is on its way here: it stays until it's in
  XID = id || XID;
  const mine = new Map(XCHAT.filter((m) => m.id).map((m) => [m.id, m])), here = new Set(l.map((m) => m.id));
  // Messages this page is still adding to stay the ones it holds.
  const all = l.map((m) => { const o = m.id && mine.get(m.id); if (!o) return m; if (m.answered) o.answered = m.answered; return o; }).concat(XCHAT.filter((m) => m.id && !here.has(m.id)));
  XCHAT.splice(0, XCHAT.length, ...all); xHeader(false);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) xSync(); });
window.addEventListener('focus', () => xSync());
// A question waiting for you, in view while the chat isn't.
function askCard() {
  const q = xOpen(), old = $('askCard'), seen = !$('asst').hidden;
  if (!q || seen || q.later) { if (old) old.remove(); return; }
  if (old && old.dataset.id === q.id) return;
  if (old) old.remove();
  const d = document.createElement('div'); d.id = 'askCard'; d.dataset.id = q.id; d.setAttribute('role', 'status');
  d.innerHTML = `<div class="ahead"><b>\u2726 The assistant asks</b><button class="b plain" type="button" aria-label="Later" title="Later: it stays in the assistant's chat">\u2715</button></div><p></p><div class="mpick"></div>`;
  d.querySelector('p').textContent = q.text.length > 260 ? `${q.text.slice(0, 260)}\u2026` : q.text;
  d.querySelector('.ahead button').onclick = () => { q.later = true; d.remove(); };
  const row = d.querySelector('.mpick'), add = (t, run) => { const b = document.createElement('button'); b.className = 'b'; b.textContent = t; b.onclick = run; row.append(b); };
  for (const ch of q.choices || []) add(ch, () => xAnswer(ch));
  add((q.choices || []).length ? 'Say something else\u2026' : 'Answer\u2026', () => asstOpen());
  document.body.append(d);
}
// ---- the chats: new, earlier ones, archived ----
const chatTitle = (l) => { const m = l.find((x) => x.role === 'you') || l[0]; const t = m ? m.text.replace(/\s+/g, ' ').trim() : ''; return t.length > 70 ? `${t.slice(0, 69)}\u2026` : t || 'New chat'; };
const chatWhen = (t) => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }); };
async function chatMove(act, id) {
  if (BUSY && !(act === 'archive' && id)) { toast('It\u2019s still answering here. Wait for it, or stop it first.'); return; }
  clearTimeout(chatsTimer);
  try {
    // What this page holds goes first, so nothing just said is missed.
    if (XCHAT.length) await fetch(U('/studio/chats'), { method: 'POST', body: JSON.stringify({ coordinator: XCHAT, chat: XID }) });
    const res = await fetch(U('/studio/chats'), { method: 'POST', body: JSON.stringify({ act, id, area: 'any' }) });
    if (!res.ok) throw new Error(await res.text());
    const r = await res.json();
    if (act === 'archive' && id) return chatsDraw(r);
    XCHAT.splice(0, XCHAT.length, ...r.messages); XID = r.id; xHeader(false);
    if (act === 'archive') { chatsDraw(r); toast('Archived. It\u2019s in the list, under Archived.'); } else { chatsShow(false); $('xChatIn').focus(); }
  } catch (e) { toast(String(e.message || e)); }
}
function chatsShow(on) {
  $('chatList').hidden = !on; $('asstChats').setAttribute('aria-expanded', String(on)); $('asstChats').classList.toggle('on', on);
  document.querySelectorAll('#asst .pane').forEach((p) => (p.hidden = on));
  if (on) chatsLoad();
}
async function chatsLoad() {
  try { chatsDraw(await (await fetch(U('/studio/chats?area=any'))).json()); } catch (e) { $('chatList').textContent = 'The chats couldn\u2019t be read.'; }
}
function chatsDraw({ chats = [], archived = [] }) {
  const box = $('chatList'), now = XCHAT, was = box.querySelector('details'), opened = was && was.open; box.innerHTML = '';
  const btn = (text, title, run, cls = 'b') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.title = title; b.onclick = run; return b; };
  const row = (c, to) => {
    const d = document.createElement('div'); d.className = `chatrow${c.on ? ' on' : ''}`;
    const t = btn('', c.on ? 'The chat that\u2019s open' : 'Open this chat', () => (c.on ? chatsShow(false) : chatMove('open', c.id)), 'chatopen');
    t.innerHTML = `<span class="t">${esc(c.title)}</span><span class="w">${c.on ? 'Open now' : chatWhen(c.updated)}${c.count ? ` \u00b7 ${c.count} message${c.count === 1 ? '' : 's'}` : ''}</span>`;
    d.append(t); if (!c.archived && c.count) d.append(btn('Archive', 'Put it away: it stays under Archived, and can be opened again', () => chatMove('archive', c.on ? undefined : c.id)));
    to.append(d);
  };
  const head = document.createElement('div'); head.className = 'row'; head.append(btn('New chat', 'Start afresh: this one stays in the list', () => (now.length ? chatMove('new') : chatsShow(false)), 'b primary')); box.append(head);
  row({ on: true, title: chatTitle(now), count: now.length }, box);
  for (const c of chats) row(c, box);
  if (archived.length) { const d = document.createElement('details'); d.open = !!opened; d.innerHTML = `<summary>Archived (${archived.length})</summary>`; for (const c of archived) row(c, d); box.append(d); }
}
$('asstChats').onclick = () => chatsShow($('chatList').hidden);
const xAnswer = (t) => { $('xChatIn').value = t; $('xChatSend').click(); };
// The conversation is kept in the project, so a reload keeps it.
let chatsTimer = null, xLoaded = false;
function saveChats() {
  if (!xLoaded && !XCHAT.length) return;
  clearTimeout(chatsTimer);
  chatsTimer = setTimeout(() => fetch(U('/studio/chats'), { method: 'POST', body: JSON.stringify({ coordinator: XCHAT, chat: XID }) }).catch(() => {}), 400);
}
async function loadChats() {
  if (xLoaded) return;
  try {
    const r = await (await fetch(U('/studio/chats'))).json();
    if (!XCHAT.length && Array.isArray(r.coordinator)) XCHAT.push(...r.coordinator);
    XID = r.chat || null;
  } catch (e) { /* no server: it stays in this page */ }
  xLoaded = true; xHeader(false);
}
$('hExport').onclick = (e) => {
  if (!cur) return;
  const r = e.currentTarget.getBoundingClientRect();
  const go = (history) => { const a = document.createElement('a'); a.href = U(`/studio/export?character=${encodeURIComponent(cur.name)}&history=${history ? 1 : 0}`); a.download = `${cur.name}.golzar`; document.body.append(a); a.click(); a.remove(); say(`Exported ${cur.name}: the file is in your downloads`); };
  UI.menu(r.left, r.bottom + 4, [
    { note: `${cur.name} as one file to share or keep` },
    { label: 'With its history', title: 'Also its Generate gallery (prompts, test generations, imported references) and the assistant chats', run: () => go(true) },
    { label: 'Character only', title: 'Its drawing, rig, parts, poses and behavior: to share it', run: () => go(false) },
  ]);
};
$('hImport').onclick = () => $('hImportFile').click();
$('hImportFile').onchange = () => { const f = $('hImportFile').files[0]; $('hImportFile').value = ''; if (f) window.morshedImport(f); };
// A character file into the project (Import, or dropped anywhere in the studio):
// -> its name, or null. open: false stays on the tab you're on.
window.morshedImport = (f, o) => (/\.ezati$/i.test(f.name || '') ? importAnimations(f) : /\.ayish$/i.test(f.name || '') ? importLimbs(f) : /\.modiri$/i.test(f.name || '') ? importBehavior(f) : /\.hatami$/i.test(f.name || '') ? importScenario(f) : importCharacter(f, o));
// A shared scenario (with what's inside it and, maybe, its characters) into the project; opens it in Scenarios.
async function importScenario(f) {
  try {
    say(`Bringing in ${f.name}…`);
    const r0 = await fetch(U('/studio/scenario-hatami'), { method: 'POST', body: f });
    const t = await r0.text(); let r = {}; try { r = JSON.parse(t); } catch (e) { r = { error: t }; } if (!r0.ok || r.error) throw new Error(r.error || r0.statusText);
    say('');
    const box = document.createElement('div'); box.className = 'pj';
    const li = (x) => `<li>${x}</li>`;
    box.innerHTML = `<p>The scenario <b>${escH(r.main)}</b>${r.scenarios.length > 1 ? `, with ${escH(r.scenarios.slice(1).join(', '))} inside` : ''}.</p><ul style="margin:0;padding-left:18px">${[
      ...Object.entries(r.renamed || {}).map(([a, b]) => li(`${escH(a)} is called ${escH(b)} here: the name was taken`)),
      ...r.characters.map((c) => li(`${escH(c.name)}: ${c.how === 'yours' ? 'this project\u2019s own' : 'came in from the file'}`)),
      ...[...(r.notes || []), ...(r.warnings || [])].map((n) => li(escH(n)))].join('')}</ul>`;
    if (r.characters.some((c) => c.how === 'imported')) await loadChars();
    await UI.win({ title: `${f.name} is in`, body: box, wide: true, buttons: [{ label: 'Open it', value: true, primary: true }] });
    await show('scenarios');
    const fr = $('scFrame'); const go = () => { try { fr.contentWindow.openScenario(r.main); return true; } catch (e) { return false; } };
    if (!go()) fr.addEventListener('load', () => setTimeout(go, 500), { once: true });
    return r.main;
  } catch (e) { say(`Couldn't bring in ${f.name}: ${e.message || e}`, true); return null; }
}
// A shared behavior as the open character's own (or the behavior open in the
// Behavior tab): its one character plays as this one. Asks before replacing.
async function importBehavior(f, target) {
  const who = target || (tab === 'behavior' && window.behaviorTarget && window.behaviorTarget()) || (cur && cur.name);
  if (!who) { toast('Open a character first: the behavior goes on it.'); return null; }
  const send = async (replace) => { const r = await fetch(U(`/studio/behavior-file?target=${encodeURIComponent(who)}${replace ? '&replace=1' : ''}`), { method: 'POST', body: f }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { j = { error: t }; } if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j; };
  const name = who.replace(/^project:/, '');
  try {
    let r;
    try { r = await send(false); } catch (e) {
      if (!/has a behavior already/.test(e.message)) throw e;
      if (!(await UI.confirm(`${name} has a behavior already`, `Put the one in ${f.name} in its place? The one there now is saved as a version first, so you can get it back.`, { ok: 'Replace', cancel: 'Keep mine' }))) return null;
      r = await send(true);
    }
    const box = document.createElement('div'); box.className = 'pj';
    const ren = Object.entries(r.renamed || {}).map(([a, b]) => `${a} plays as ${b}`);
    box.innerHTML = `<p>${escH(r.from || 'The file')}'s behavior is ${escH(name)}'s now${ren.length ? ` (${escH(ren.join(', '))})` : ''}.</p>${(r.errors || []).length + (r.warnings || []).length ? `<p>To look at in the Behavior tab:</p><ul style="margin:0;padding-left:18px">${[...(r.errors || []), ...(r.warnings || [])].map((m) => `<li>${escH(m)}</li>`).join('')}</ul>` : '<p class="hint">No problems found.</p>'}`;
    await UI.win({ title: `${f.name} on ${name}`, body: box, wide: true, buttons: [{ label: 'OK', value: true, primary: true }] });
    if (window.behaviorReload) window.behaviorReload();
    if (tab !== 'behavior') await show('behavior');
    return name;
  } catch (e) { say(`Couldn't use ${f.name}: ${e.message || e}`, true); return null; }
}
// A shared limb mapping onto the open character: its choices for the same views
// (or the same kinds of view), for the parts it has.
async function importLimbs(f) {
  if (!cur) { toast('Open a character first: the limb choices go on it.'); return null; }
  try {
    const up = await fetch(U(`/studio/motion-upload?name=${encodeURIComponent(f.name)}`), { method: 'POST', body: f });
    const t = await up.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { j = { error: t }; } if (!up.ok || j.error) throw new Error(j.error || up.statusText);
    const r = await editCmd({ tool: 'anim', character: cur.name, json: true, args: ['limbs', 'import', `upload:${j.token}`] });
    const lines = r.views.map((v) => v.skipped ? `<li>${escH(viewLabel(v.from))}: skipped, ${escH(v.skipped)}</li>` : `<li><b>${escH(viewLabel(v.view))}</b>${v.view !== v.from ? ` (from ${escH(viewLabel(v.from))})` : ''}: ${v.set.length} part${v.set.length === 1 ? '' : 's'} set${v.unknown.length ? `; ${escH(cur.name)} has no ${escH(v.unknown.map((x) => { try { return labelOf(x); } catch (e) { return x; } }).join(', '))}` : ''}</li>`).join('');
    const box = document.createElement('div'); box.className = 'pj';
    box.innerHTML = `<p>${escH(r.from || 'The file')}'s limb choices, for captures and clips on ${escH(cur.name)}:</p><ul style="margin:0;padding-left:18px">${lines}</ul>`;
    await UI.win({ title: `${f.name} on ${cur.name}`, body: box, wide: true, buttons: [{ label: 'OK', value: true, primary: true }] });
    return cur.name;
  } catch (e) { say(`Couldn't use ${f.name}: ${e.message || e}`, true); return null; }
}
// Animations from a shared file onto the open character: by part name, else by
// body part (its forearm onto this one's forearm). Asks before replacing.
async function importAnimations(f) {
  if (!cur) { toast('Open a character first: the animations go on it.'); return null; }
  say(`Reading ${f.name}…`);
  try {
    const up = await fetch(U(`/studio/motion-upload?name=${encodeURIComponent(f.name)}`), { method: 'POST', body: f });
    const t = await up.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { j = { error: t }; } if (!up.ok || j.error) throw new Error(j.error || up.statusText);
    let res = await editCmd({ tool: 'anim', character: cur.name, json: true, args: ['import', `upload:${j.token}`] });
    const taken = res.filter((r) => /state already/.test(r.skipped || '')).map((r) => /"([^"]+)"/.exec(r.skipped)[1]);
    if (taken.length && (await UI.confirm(`${cur.name} has ${taken.join(', ')} already`, `Replace ${taken.length > 1 ? 'their' : 'its'} keys with the ones in ${f.name}? ${cur.name} is saved as a version first, so you can undo it.`, { ok: 'Replace', cancel: 'Keep mine' }))) {
      const again = await editCmd({ tool: 'anim', character: cur.name, json: true, args: ['import', `upload:${j.token}`, '--state', taken.join(','), '--replace'] });
      res = res.filter((r) => !taken.some((n) => (r.skipped || '').includes(`"${n}"`))).concat(again);
    }
    const done = res.filter((r) => !r.skipped);
    const lines = res.map((r) => r.skipped ? `<li>skipped: ${escH(r.skipped)}</li>` : `<li><b>${escH(r.state)}</b>: ${r.parts.length} parts${r.byRole ? `, ${Object.keys(r.byRole).length} by body part` : ''}${r.missing.length ? `; nothing here for ${escH(r.missing.join(', '))}` : ''}${r.note ? ` <span class="hint">(${escH(r.note)})</span>` : ''}</li>`).join('');
    if (done.length) await run('build', { character: cur.name }, async () => { D = null; });
    say(done.length ? `${done.length} animation${done.length > 1 ? 's' : ''} from ${f.name} on ${cur.name}.` : `Nothing from ${f.name} went on ${cur.name}.`);
    const box = document.createElement('div'); box.className = 'pj';
    box.innerHTML = `<ul style="margin:0;padding-left:18px">${lines}</ul>`;
    await UI.win({ title: `${f.name} on ${cur.name}`, body: box, wide: true, buttons: [{ label: 'OK', value: true, primary: true }] });
    if (done.length && tab !== 'animate') await show('animate');
    return cur.name;
  } catch (e) { say(`Couldn't use ${f.name}: ${e.message || e}`, true); return null; }
}
async function importCharacter(f, { open = true } = {}) {
  // A name for it when the one it carries is taken.
  const askName = async (taken) => {
    const v = await UI.form({ title: `Import ${f.name}`, intro: `There's a ${taken} already.`, fields: [{ k: 'name', label: 'Name this one', value: `${taken}-2` }], ok: 'Import',
      check: (x) => (/^[a-z][a-z0-9-]{0,40}$/.test(x.name) ? (chars.some((c) => c.name === x.name) ? `There's a ${x.name} too` : null) : 'Lowercase letters, digits and -, starting with a letter') });
    return v ? v.name : null;
  };
  const fromName = f.name.replace(/\.(golzar|zip)$/i, '').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^[^a-z]+/, '');
  let name = '';
  if (chars.some((c) => c.name === fromName)) { name = await askName(fromName); if (!name) return null; }
  say(`Importing ${f.name}…`);
  try {
    for (let tries = 0; tries < 3; tries++) {
      const res = await fetch(U(`/studio/import${name ? `?name=${encodeURIComponent(name)}` : ''}`), { method: 'POST', body: f });
      const text = await res.text();
      let r; try { r = JSON.parse(text); } catch (e) { r = { error: text.trim() || res.statusText }; }
      // The file's own character name is taken (the file name said something else): ask, and try again.
      const clash = !res.ok && /there's a character called ([a-z][a-z0-9-]*) already/.exec(r.error || '');
      if (clash) { name = await askName(clash[1]); if (!name) return null; continue; }
      if (!res.ok || r.error) throw new Error(r.error || res.statusText);
      await loadChars(); if (open) await pickByName(r.name, 'parts');
      say(`Imported ${r.name}${r.history ? ' with its history' : ''}.`);
      if ((r.notes || []).length) UI.confirm(`${r.name} is in`, r.notes.join('\n\n'), { ok: 'OK', cancel: 'Close' });
      return r.name;
    }
    return null;
  } catch (e) { say(`Couldn't import ${f.name}: ${e.message || e}`, true); return null; }
}
function xHeader(save = true) {
  if (save) saveChats();
  askCard();
  const c = AI && AI.chat;
  const agent = c && c.kind === 'agent';
  $('xChatWho').innerHTML = !c ? 'Nothing answers here yet. Connect your agent in the Project tab.' : agent ? `${esc(cap1(c.label.replace(/\s*\(.*\)$/, '')))} answers here. Only images cost money.` : c.ready ? `<b>${esc(c.label)}</b> answers here. Each message is a paid request.` : `It needs ${esc(keyWords(c.needs))} first (Project tab).`;
  $('xChatSend').disabled = !c || (c.kind === 'provider' && !c.ready); // open while it works: new messages reach the running task
  xDraw(save);
}
// The conversation in the order it happened: what was done comes before the answer it led to,
// and a message you sent meanwhile is where you sent it. -> [{m} | {did: [], id}]
function xOrder() {
  const out = [], work = (list, ats, from, id) => { // steps, each before the first message said after it
    list.forEach((t, k) => {
      const at = ats && ats[k]; let i = out.length;
      if (at) for (let n = from; n < out.length; n++) if (out[n].m && (out[n].m.at || 0) > at) { i = n; break; }
      const prev = out[i - 1];
      if (prev && prev.did && i > from) prev.did.push(t); else out.splice(i, 0, { did: [t], id: `${id}/${k}` });
    });
  };
  let from = 0; // where this turn's work starts
  for (const m of XCHAT) {
    const did = [...(m.steps || []).filter((x) => x !== 'Undone'), ...(m.changed || [])];
    work(did, m.stepAt, from, m.id);
    out.push({ m });
    if (m.role !== 'you' && !m.said) from = out.length;
  }
  if (BUSY) work(BUSY.steps, BUSY.ats, from, 'now');
  return out;
}
const atEnd = (log) => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
const OPENED = new Set(); // the long lists of steps you've opened
function didEl({ did, id }, live) {
  const line = (x) => { const k = /^([\u2713\u2717\u2013]) ?/.exec(x); return `<li class="${k ? (k[1] === '\u2713' ? 'ok' : k[1] === '\u2717' ? 'bad' : '') : 'say'}">${esc(k ? cap1(x.slice(k[0].length)) : x)}</li>`; };
  const ul = `<ul>${did.map(line).join('')}</ul>`, d = document.createElement(!live && did.length > 5 ? 'details' : 'div'); d.className = 'did';
  if (d.tagName === 'DETAILS') { d.innerHTML = `<summary>${did.length} steps</summary>${ul}`; d.open = OPENED.has(id); d.ontoggle = () => OPENED[d.open ? 'add' : 'delete'](id); } else d.innerHTML = ul;
  return d;
}
let DRAWN = '';
function xDraw(mine = false) {
  const log = $('xChatLog'), items = xOrder();
  const now = JSON.stringify([items, [...UNDO.keys()], !!BUSY]);
  if (now === DRAWN) return busyRender(); // nothing new: what you've selected or scrolled to stays
  const low = atEnd(log) || !DRAWN || (mine && XCHAT.length && XCHAT[XCHAT.length - 1].role === 'you'), was = log.scrollTop, busy = $('asstBusy');
  DRAWN = now; busy.remove();
  log.innerHTML = XCHAT.length || BUSY ? '' : '<p class="empty">Ask for a new character, a change to a part, a movement or a scene. You\u2019ll see it happen in its tab.</p>';
  items.forEach((it, i) => {
    if (it.did) return log.append(didEl(it, BUSY && !items.slice(i).some((x) => x.m && x.m.role !== 'you' && !x.m.said)));
    const m = it.m, d = document.createElement('div'); d.className = 'msg ' + m.role; d.textContent = m.text;
    if (m.live === 'held') { const n = document.createElement('div'); n.className = 'mnote'; n.textContent = 'Waits for this answer'; d.append(n); }
    if (m.note) { const n = document.createElement('div'); n.className = 'mnote'; n.textContent = m.note; d.append(n); }
    if ((m.steps || []).includes('Undone')) { const n = document.createElement('div'); n.className = 'mnote'; n.textContent = 'Undone'; d.append(n); }
    if (UNDO.has(m.id)) { const r = document.createElement('div'); r.className = 'mpick'; r.innerHTML = '<button class="b" type="button">Undo this</button>'; r.firstChild.onclick = async () => { const f = UNDO.get(m.id); UNDO.delete(m.id); try { await f(); m.steps = [...(m.steps || []), 'Undone']; } catch (e) { say(String(e.message || e), true); } xHeader(); }; d.append(r); }
    // The images it made or points at: click to look closely (Generate's viewer).
    if ((m.images || []).length) {
      const row = document.createElement('div'); row.className = 'mimgs' + (m.images.length === 1 ? ' one' : '');
      for (const im of m.images) {
        const b = document.createElement('button'); b.className = 'mimg'; b.title = `${im.label}: click to look closely`;
        b.innerHTML = `<img src="${esc(U(`/${im.dir}/${im.file}`.replace(/\/+/g, '/')))}" alt="${esc(im.label)}">`;
        b.onclick = () => lookAt(im);
        row.append(b);
      }
      d.append(row);
    }
    // The coordinator's question, answered with a click while it's open,
    // always with a way to say something else first.
    if (m.ask ? !m.answered : m === XCHAT[XCHAT.length - 1] && (m.choices || []).length) {
      d.classList.add('asks');
      const row = document.createElement('div'); row.className = 'mpick';
      for (const ch of m.choices || []) { const b = document.createElement('button'); b.className = 'b'; b.textContent = ch; b.onclick = () => xAnswer(ch); row.append(b); }
      if ((m.choices || []).length && !m.choices.some((ch) => /^change something/i.test(ch))) { const b = document.createElement('button'); b.className = 'b'; b.textContent = 'Change something\u2026'; b.title = 'Say what to change before going on'; b.onclick = () => { $('xChatIn').focus(); $('xChatIn').placeholder = 'What should change?'; }; row.append(b); }
      if (row.firstChild) d.append(row);
    } else if (m.ask && m.answered && m.answered !== '\u2013') { const n = document.createElement('div'); n.className = 'mnote answered'; n.textContent = `Answered: ${m.answered}`; d.append(n); }
    log.append(d);
  });
  log.append(busy); busyRender();
  log.scrollTop = low ? log.scrollHeight : was;
}
// An image from the chat, big, in Generate's viewer (with ‹ › through its gallery).
async function lookAt(im) {
  if (im.board) { if (tab !== 'moodboard') await show('moodboard'); const r = MB.items.find((x) => x.id === im.board); return r ? moodLook(r) : toast('That picture isn\u2019t on the moodboard any more.'); }
  const c = im.character ? await pickByName(im.character, 'generate') : (await show('generate'), cur);
  if (!c) return;
  await frameReady($('genFrame'), c.dir);
  const w = $('genFrame').contentWindow; const L = w.galleryList(); const i = L.findIndex((x) => x.pick === im.label || x.file === im.file);
  w.look(i >= 0 ? L : [{ file: im.file, label: im.label }], Math.max(0, i));
}
// The box is as tall as what you've written, up to half the panel; then it scrolls.
function growBox() { const t = $('xChatIn'); if (CSS.supports('field-sizing', 'content')) return; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; }
$('xChatIn').addEventListener('input', growBox);
$('xChatIn').onkeydown = (e) => sendKey(e, 'xChatSend');
// Messages while the coordinator works: to the running task when an agent has
// it (it gets them with its next step), else held and sent when the answer is in.
let TELL = { task: null, held: [] };
async function tellWhileBusy(text) {
  const m = { role: 'you', text, character: cur ? cur.name : null };
  xAdd(m); $('xChatIn').value = ''; growBox(); xHeader();
  let r = { delivered: null };
  try { r = await (await fetch(U('/studio/agent/tell'), { method: 'POST', body: JSON.stringify({ text }) })).json(); } catch (e) { /* held below */ }
  if (r.delivered) TELL.task = r.delivered;
  else { TELL.held.push(text); m.live = 'held'; } // (this page's own: not kept with the chat)
  xHeader();
}
// After an answer: what the agent didn't read, and what was held, go next.
async function tellLeftover() {
  const left = [...TELL.held];
  if (TELL.task) { try { const a = await (await fetch(U('/studio/agent'))).json(); const t = a.tasks.find((x) => x.id === TELL.task); if (t && t.unread) left.unshift(...t.unread); } catch (e) { /* none */ } }
  TELL = { task: null, held: [] };
  for (const m of XCHAT) if (m.live === 'held') { delete m.live; m.at = Date.now(); XCHAT.push(...XCHAT.splice(XCHAT.indexOf(m), 1)); } // its turn now
  if (!left.length) return;
  return xSend(left.length > 1 ? left.map((x) => `- ${x}`).join('\n') : left[0], { own: true }); // it's in the chat already
}
$('xChatSend').onclick = () => { const text = $('xChatIn').value.trim(); return text ? xSend(text) : undefined; };
// own: your agent's own next step, not something you said.
async function xSend(text, { own = false } = {}) {
  if (BUSY) return tellWhileBusy(text);
  const c = AI && AI.chat;
  if (c && c.kind === 'provider' && $('xChatAsk').checked && !(await UI.confirm(`Send this to ${c.label}?`, `It's one paid request on your ${c.provider === 'openai' ? 'OpenAI' : 'Gemini'} account.`, { ok: 'Send' }))) return;
  const history = XCHAT.filter((m) => m.role !== 'err').map((m) => ({ role: m.role === 'you' ? 'user' : 'assistant', text: m.text })).slice(-8);
  const about = tab === 'moodboard' ? moodSel() : [];
  if (!own) xAdd({ role: 'you', text, character: cur ? cur.name : null, ...(about.length ? { images: about.map((r) => ({ dir: '', file: r.id, label: r.note || r.name, board: r.id })) } : {}) });
  if (!own) { $('xChatIn').value = ''; growBox(); }
  busyStart(c && c.kind === 'agent' ? 'Your agent is thinking…' : `Asking ${c ? c.label : ''}…`); xHeader();
  try {
    // The motion the user asked the agent to import goes with the first message after.
    const motion = XMOTION; XMOTION = null;
    const a = await askServer(U('/studio/coordinate'), { message: text, character: cur ? cur.name : null, tab, state: (typeof A !== 'undefined' && A.state) || null, history, ...(motion ? { motion } : {}), ...(about.length ? { pictures: about.map((r) => r.id) } : {}) });
    const msg = { role: 'ai', text: a.reply || '(done)', changed: a.changed || [], steps: BUSY ? BUSY.steps : [], stepAt: BUSY ? BUSY.ats : [], choices: a.choices || [], ...((a.choices || []).length ? { ask: true } : {}), character: cur ? cur.name : null };
    if (BUSY) { BUSY.steps = []; BUSY.ats = []; } // they're the answer's now
    xAdd(msg); xHeader();
    if (a.changed && a.changed.length) { D = null; $('partsFrame').contentWindow.location.reload(); $('genFrame').contentWindow.location.reload(); if (typeof BV !== 'undefined') BV.char = null; await loadChars(); }
    await runActions(a.actions || [], msg);
    refreshStatus(); if (!(a.actions || []).length) await show(tab);
    say(a.actions && a.actions.length ? 'The assistant\'s steps are done.' : '');
  } catch (e) { xAdd({ role: 'err', text: String(e.message || e), character: cur ? cur.name : null }); say('The assistant couldn\'t do it: its chat says why.', true); }
  busyEnd(); xHeader();
  if (GO_ON.length) return xSend(`Go on with what was waiting for the person\u2019s answer about the view: ${GO_ON.splice(0).join(' ')}`, { own: true });
  tellLeftover();
}
// The coordinator's steps, one at a time, each shown above and in its tab.
const UNDO = new Map(); // message -> how to take back what its steps changed
const GO_ON = []; // your agent's own next step, once you've answered what it needed
async function runActions(actions, msg) {
  const note = (t) => { for (const x of [...(BUSY ? BUSY.steps.splice(0) : []), t]) { msg.steps.push(x); (msg.stepAt = msg.stepAt || []).push(Date.now()); } if (BUSY) BUSY.ats = []; xHeader(); };
  const views = {}; // what you said about a view the project lacks: for the steps after it too
  for (const a of actions) {
    try {
      if (a.do === 'new_character') {
        busyText(`Creating ${a.name}…`);
        const r = await fetch(U('/studio/new-character'), { method: 'POST', body: JSON.stringify({ name: a.name, kind: a.kind }) });
        if (!r.ok) throw new Error(await r.text());
        const j = await r.json();
        await pickByName(j.name, 'generate');
        note(`✓ created ${j.name} (${j.dir})`);
      } else if (a.do === 'generate') {
        const who = a.character || (cur && cur.name);
        busyText(`Generating ${a.count} image${a.count > 1 ? 's' : ''} for ${who}…`);
        const gc = await pickByName(who, 'generate');
        if (!gc) throw new Error(`no character called ${who}`);
        await frameReady($('genFrame'), gc.dir);
        const done = new Promise((ok) => { const on = (ev) => { if (ev.source === $('genFrame').contentWindow && ev.data && ev.data.morshed === 'gen-done') { removeEventListener('message', on); ok(ev.data); } }; addEventListener('message', on); });
        $('genFrame').contentWindow.postMessage({ morshed: 'gen-run', dir: gc.dir, prompt: a.prompt, count: a.count, turnaround: '', useRef: !!a.reference, references: Array.isArray(a.references) ? a.references : null }, location.origin);
        const r = await done;
        note(r.ok ? `✓ ${r.count} image${r.count === 1 ? '' : 's'} for ${who} (${r.id})` : `✗ images for ${who}: ${r.error || 'nothing was made'}`);
        if (r.ok) { try { const g = ($('genFrame').contentWindow.S.generations || []).find((x) => x.id === r.id); if (g) (msg.images = msg.images || []).push(...g.files.map((f, i) => ({ dir: gc.dir, file: f, label: `${r.id}:${i + 1}`, character: gc.name }))); } catch (e) { /* no pictures */ } }
      } else if (a.do === 'import') {
        const who = a.character || (cur && cur.name);
        busyText('Downloading a reference…');
        const r = await fetch(U('/studio/import-ref'), { method: 'POST', body: JSON.stringify({ character: who, url: a.url, note: a.message, licence: a.licence }) });
        if (!r.ok) throw new Error(await r.text());
        const j = await r.json(), host = (() => { try { return new URL(j.ref.url).host; } catch (e) { return ''; } })();
        note(`✓ kept ${j.ref.file.split('/').pop()} on the moodboard (${(j.ref.bytes / 1024).toFixed(0)} KB${host ? ', from ' + host : ''}${j.ref.licence ? ', ' + j.ref.licence : ''})`);
        const c = chars.find((x) => x.name === who); if (c) (msg.images = msg.images || []).push({ dir: '', file: 'references/' + j.ref.file, label: j.ref.note || j.ref.file, board: 'references/' + j.ref.file });
        try { if (cur && cur.name === who) $('genFrame').contentWindow.postMessage({ morshed: 'refresh' }, location.origin); } catch (e) { /* not loaded */ }
      } else if (a.do === 'use') {
        const who = a.character || (cur && cur.name);
        const c = await pickByName(who, 'generate');
        if (!c) throw new Error(`no character called ${who}`);
        const shows = a.view; a.view = await viewFor(a.view, who, views, a.pick);
        if (!a.view) { note(`The picture wasn\u2019t set up: there\u2019s no ${kindWords(shows)} view, and you didn\u2019t add one`); continue; }
        busyText(`Setting up ${a.view ? `the ${a.view} view` : 'a view'} of ${who} to draw over…`);
        const post = async (step, body) => { const r = await fetch(U(`/source/${encodeURIComponent(c.dir)}/${step}`), { method: 'POST', body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); try { return await r.json(); } catch (e) { return null; } };
        if (a.pick) await post('choose', { pick: a.pick });
        const used = await post('use', { view: a.view || null, column: a.column ? String(a.column).split('/').map(Number) : null, row: a.row ? String(a.row).split('/').map(Number) : null });
        $('genFrame').contentWindow.location.reload();
        await partsTo(c.dir);
        note(`✓ ${who}'s ${(used && used.view) || a.view} view is ready to draw over (Parts)`);
      } else if (a.do === 'ask' && a.area === 'scenarios' && !agentOn()) {
        busyText(`Scenarios: ${a.message.slice(0, 60)}…`);
        show('scenarios');
        const fr = $('scFrame');
        for (let i = 0; i < 50 && !(fr.contentWindow && fr.contentWindow.askScript); i++) await new Promise((ok) => setTimeout(ok, 200));
        await new Promise((ok) => setTimeout(ok, 400));
        const r = await fr.contentWindow.askScript(a.name || 'scene', a.message);
        if (r && r.scenario) await AgentPointer.play({ tab: 'scenarios', by: 'mcp', at: Date.now() });
        note(`✓ Scenarios: ${(r && r.reply) || a.message.slice(0, 80)}`);
      } else if (a.do === 'ask') {
        const who = a.character || (cur && cur.name);
        if (a.area === 'parts' && a.view) {
          const shows = a.view; a.view = await viewFor(a.view, who, views);
          if (!a.view) { note(`Nothing was drawn: there\u2019s no ${kindWords(shows)} view, and you didn\u2019t add one`); continue; }
          if (a.view !== shows) a.message += `\n(The person chose to have this drawn as the ${a.view} view.)`;
        }
        // Your agent draws it itself, now that it knows the view.
        if (agentOn()) { GO_ON.push(`${a.message}${who ? ` (${who}${a.view ? `, the ${a.view} view` : ''})` : ''}`); continue; }
        busyText(`${{ parts: 'Drawing', animate: 'Animating', behavior: 'Changing the behavior' }[a.area] || 'Working'}: ${a.message.slice(0, 60)}…`);
        const r = await doAsk(a.area, who, a.view, a.message);
        note(`${r.changed ? '✓' : '\u2013'} ${r.text}`);
        if (r.undo) { const was = UNDO.get(msg.id); UNDO.set(msg.id, async () => { await r.undo(); if (was) await was(); }); }
      }
    } catch (e) { note(`✗ ${({ new_character: 'Starting the character', generate: 'Making images', import: 'Importing the image', use: 'Setting up the reference', ask: 'That change' })[a.do] || 'That step'} didn't work: ${String(e.message || e)}`); }
  }
}
// The view a picture shows. One the project hasn't got is yours to add, or the picture is used for a view there is.
// -> the view to use, or null
const kindWords = (v) => ({ front: 'front', quarter: 'three-quarter', side: 'side', back: 'back', down: 'top-down', up: 'top-down back', downQuarter: 'top-down diagonal', upQuarter: 'top-down back diagonal' }[v] || v);
const VIEW_ORDER = ['front', 'quarter', 'side', 'back', 'down', 'up', 'downQuarter', 'upQuarter'];
async function viewsIn(who) { try { return (await (await fetch(U(`/studio/${encodeURIComponent(who)}`))).json()).views || []; } catch (e) { return []; } } // (none: not drawn yet)
async function viewFor(view, who, said, pick = null) {
  if (!view) return null;
  if (view in said) return said[view];
  const drawn = (await (await fetch(U('/studio/project'))).json()).views || [];
  const has = drawn.find((v) => v.name === view) || drawn.find((v) => v.kind === view);
  if (has) return (said[view] = has.name);
  const c = chars.find((x) => x.name === who);
  if (c && (await viewsIn(who)).includes(view)) return (said[view] = view); // the character has it, though the project doesn't
  if (!VIEW_ORDER.includes(view)) throw new Error(`there\u2019s no view called ${view}`);
  const w = kindWords(view), b = document.createElement('div'); b.className = 'apwin';
  let pic = null;
  if (c) try { const s = await (await fetch(U(`/source/${encodeURIComponent(c.dir)}/source.json`))).json(), m = /^(\w+):(\d+)$/.exec(pick || ''), g = m && (s.generations || []).find((x) => x.id === m[1]), f = (g && g.files[m[2] - 1]) || (s.base && s.base.file); if (f) pic = U(`/source/${encodeURIComponent(c.dir)}/${f}`); } catch (e) { /* no picture */ }
  if (!pic) b.className = '';
  b.innerHTML = `${pic ? `<img src="${escH(pic)}" alt="The picture">` : ''}<div class="wform"><p>${pic ? `This picture shows ${escH(charLabel(who))} in a ${w} view` : `This is for a ${w} view`}, and the project doesn\u2019t have one yet.</p><p>Adding it gives every character that view. It starts as a copy of the nearest one, until it\u2019s drawn.</p></div>`;
  const near = drawn[0];
  const v = await UI.win({ title: `Add a ${w} view?`, body: b, buttons: [{ label: `Use it for ${cap1(near.name)}`, value: 'near' }, { label: 'Add the view', value: 'add', primary: true }] });
  if (v === 'near') return (said[view] = near.name);
  if (v !== 'add') return (said[view] = null);
  const at = (x) => { const i = VIEW_ORDER.indexOf(x.kind); return i < 0 ? 99 : i; }, n = { name: view, kind: view };
  const i = drawn.findIndex((x) => at(x) > at(n)), next = i < 0 ? [...drawn, n] : [...drawn.slice(0, i), n, ...drawn.slice(i)];
  const r = await fetch(U('/studio/project'), { method: 'POST', body: JSON.stringify({ settings: { views: { drawn: next } }, confirm: true }) });
  if (!r.ok) throw new Error(await r.text());
  const bad = ((await r.json()).added || []).find((x) => x.failed && x.character === who); if (bad) throw new Error(`the view couldn\u2019t be added to ${charLabel(who)}`);
  busyStep(`\u2713 added the ${w} view`); D = null; await loadChars();
  return (said[view] = view);
}
// An iframe that has loaded its page (after a src change).
// want: the end of the page's address (its character), so the old page doesn't count.
function frameReady(f, want) {
  return new Promise((ok, no) => {
    const t0 = Date.now();
    const done = () => {
      try {
        const w = f.contentWindow, href = w.location.href;
        if (f.contentDocument.readyState === 'complete' && href !== 'about:blank' && (!want || w.genDir === want)) return ok();
      } catch (e) { /* not yet */ }
      if (Date.now() - t0 > 20000) return no(new Error('the Generate page didn\'t open'));
      setTimeout(done, 150);
    };
    setTimeout(done, 300);
  });
}
$('asst').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); asstClose(); } });
// A paid chat's change: worked out from its message, made at once, and played like an agent's.
// -> {text, changed, undo}
async function doAsk(area, who, view, message) {
  const c = await pickByName(who, area); if (!c) throw new Error(`no character called ${who}`);
  const at = (x) => U(`/studio/${encodeURIComponent(who)}/${x}`), post = async (url, body) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json().catch(() => null); };
  const play = async (steps) => { for (const p of steps.slice(0, 40)) await AgentPointer.play({ character: who, by: 'mcp', at: Date.now(), ...p }); };
  const said = (a, n) => [a.reply || (n ? 'Done.' : 'Nothing changed.'), ...(a.notes || [])].join(' ');
  if (area === 'parts') {
    const a = await askServer(at('parts-assist'), { message, view: view || null, history: [] });
    if (!a.summary || !a.summary.length) return { text: said(a, 0), changed: false };
    const was = await (await fetch(at('partset'))).json(), put = async (set, replace) => { await post(at('partset'), { set, ...(replace ? { replace: true } : {}) }); D = null; $('partsFrame').contentWindow.location.reload(); refreshStatus(); };
    AgentPointer.before(); await put(a.set);
    await play(a.drawn.map((d) => ({ tab: 'parts', part: d.part, inView: d.view, args: [d.how, d.part] })));
    return { text: said(a, 1), changed: true, undo: async () => { await put(was, true); } };
  }
  if (area === 'animate') {
    if (!D) await loadChar();
    const a = await askServer(at('assist'), { message, state: A.state, history: [] }), names = Object.keys(a.poses || {});
    if (!names.length && !Object.keys(a.inputs || {}).length) return { text: said(a, 0), changed: false };
    const was = snapshot(); AgentPointer.before(); hist().past.push(was); hist().future = [];
    try { await post(at('apply-anim'), { proposal: { poses: a.poses, inputs: a.inputs } }); } catch (e) { hist().past.pop(); throw e; }
    if (names[0]) A.state = names[0];
    await reloadAnim(); refreshStatus();
    await play(names.flatMap((s) => { const ps = Object.keys(a.poses[s].parts || {}); return ps.length ? ps.map((part) => ({ tab: 'animate', state: s, part, args: ['key', s, part] })) : [{ tab: 'animate', state: s, args: ['new-state', s] }]; }));
    return { text: said(a, 1), changed: true, undo: async () => { const c2 = await pickByName(who, 'animate'); if (c2) await saveEdits(JSON.parse(was), { record: true }); } };
  }
  const r = await window.behaviorAsk(message); return { text: said(r, r.changed), changed: r.changed, undo: r.undo };
}
async function previewProposal(prop) {
  // The server merges it into the saved edits (ops.js mergeAnim), as Apply would.
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}/preview`), { method: 'POST', body: JSON.stringify({ proposal: prop }) });
  if (!r.ok) { say(await r.text(), true); return; }
  const saved = D.edits;
  D = await r.json(); aliasKeys(D); D.edits = saved; version++;
  const first = Object.keys(prop.poses || {})[0];
  if (first) A.state = first;
  A.sel.clear(); A.t = 0; A.playing = true;
  animate();
}
