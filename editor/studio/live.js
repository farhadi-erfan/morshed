// Live updates: edits made outside the studio show here.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- live updates: edits made outside the studio (CLI, MCP, another tab) show here ----
// The page's own writes (and the parts editor's) are ignored for a moment.
let OWN = 0;
{ const f0 = window.fetch; window.fetch = (u, o) => { if (o && o.method && o.method !== 'GET') { OWN = Date.now(); return f0(u, o).finally(() => { OWN = Date.now(); }); } return f0(u, o); }; }
// A hand on something (a part being dragged): what came in waits until it lets go,
// since a reload would put the part back under the pointer.
let HELD = 0;
addEventListener('pointerdown', () => { HELD = Date.now(); }, true);
for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, (ev) => { if (e !== 'blur' || ev.target === window) HELD = 0; }, true); // a field losing focus isn't the window losing it
const handsOff = async () => { while (HELD && Date.now() - HELD < 30000) await new Promise((r) => setTimeout(r, 60)); };
// Only a tab on screen keeps the stream open: a browser allows six connections
// per host, and every studio tab left open in the background held one, until a
// new tab couldn't load at all. A tab back on screen reconnects and reloads what
// it shows, in case something changed while it wasn't listening.
function liveUpdates() {
  if (!window.EventSource) return;
  let es = null, closer = null, again = null, missed = 0, boot = null;
  const waiting = {}; // the message of a kind not shown yet
  let q = Promise.resolve(); // one message at a time: a reload and following the agent mustn't overlap
  const open = () => {
    clearTimeout(closer); closer = null; clearTimeout(again); again = null;
    if (es) return;
    es = new EventSource(U('/studio/events') + (missed ? `?since=${missed}` : ''));
    es.onmessage = (ev) => {
      // Edits can come faster than the page draws them: changed files that are still
      // waiting join into one reload, and of the places to go only the last is gone to.
      let m = null; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.gone) { es.close(); return movedAway(m.gone); }
      if (m.hello) {
        // Connected. Another run of the server (it was restarted, maybe with a newer morshed): the page starts again too.
        if (boot && boot !== m.hello) { boot = m.hello; missed = 0; return startAgain(); }
        boot = m.hello;
        if (missed) { missed = 0; q = q.then(catchUp).catch(() => {}); }
        return;
      }
      const kind = m.agent || m.built ? '' : m.change ? (m.change.type === 'show' ? 'show' : '') : m.files ? 'files' : '';
      const w = kind && waiting[kind];
      if (w && kind === 'show') { w.change = m.change; return; }
      if (w) { w.files = [...new Set([...w.files, ...m.files])]; w.by = [...new Set([...(w.by || []), ...(m.by || [])])]; return; }
      if (kind) waiting[kind] = m;
      q = q.then(handsOff).then(() => { if (kind) waiting[kind] = null; return onLive(m); }).catch((e) => console.warn('a live update:', e));
    };
    // Lost (the server restarted, the computer slept). The browser gives up for good when the
    // answer isn't a stream, as while a project's studio starts: so keep trying here.
    es.onerror = () => {
      if (es) { es.close(); es = null; missed = missed || Date.now(); }
      clearTimeout(again); again = setTimeout(() => { if (document.visibilityState === 'visible') open(); }, 1500);
    };
  };
  const close = () => { if (es) { es.close(); es = null; missed = missed || Date.now(); } clearTimeout(again); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') open();
    else if (!closer) closer = setTimeout(close, 15000); // a quick look at another tab keeps it
  });
  addEventListener('pagehide', close);
  if (document.visibilityState === 'visible') open(); // else when it first comes on screen
}
// The page again, at the same character and tab. Only work it would lose holds it back:
// unsaved changes, or something typed in an open window; an open window alone doesn't.
// The project's folder isn't there any more: said once, over everything, so nothing more is changed here.
function movedAway(text) {
  const d = document.createElement('p'); d.textContent = text;
  UI.win({ title: 'This project moved', body: d, buttons: [{ label: window.MORSHED_HOME ? 'Your projects' : 'OK', value: true, primary: true }] }).then(() => { if (window.MORSHED_HOME) location.href = window.MORSHED_HOME; });
}
function startAgain() {
  const typed = (d) => [...d.querySelectorAll('input, textarea')].some((x) => (x.type === 'checkbox' || x.type === 'radio' ? x.checked !== x.defaultChecked : x.type !== 'color' && x.type !== 'range' && x.type !== 'file' && x.value !== x.defaultValue));
  const go = () => { if (unsavedHere(true) || [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].some(typed)) return false; location.reload(); return true; };
  if (go()) return;
  const why = unsavedHere(true); toast(`The studio was updated. This page reloads once your changes are saved${why ? `: ${why}` : ''}.`);
  const t = setInterval(() => { if (go()) clearInterval(t); }, 2000);
}
// Back from the background: the status, the pictures, and the open tab's character again (unless it has unsaved joints).
async function catchUp() {
  refreshStatus();
  if (cur) try { $('genFrame').contentWindow.postMessage({ morshed: 'refresh', show: null }, location.origin); } catch (e) { /* not loaded */ }
  if (!cur) return;
  if (tab === 'rig' && !$('jSave').disabled) return;
  if (tab === 'rig' || tab === 'animate') { D = null; await show(tab); }
}
// Who saved a change laid out from the project file (follow.js), in words.
function byWords(by) {
  const w = { studio: 'in another studio window', agent: 'by your agent', mcp: 'by your agent', cli: 'by a command', undo: 'by an undo', back: 'by going back in the history', merge: 'by a merge' };
  const said = [...new Set((by || []).map((b) => w[b]).filter(Boolean))];
  return said.length ? said.join(' and ') : 'from outside the studio';
}
// Characters were built again after a change: what shows the built ones follows.
function onBuilt({ built, failed }) {
  refreshStatus();
  if (built.length) {
    if (tab === 'assets') assetsLoad().catch(() => {});
    try { $('scFrame').contentWindow.recast(built); } catch (e) { /* Scenarios isn't open */ }
    if (window.behaviorArt) window.behaviorArt(built);
  }
  for (const f of failed || []) toast(`${charLabel(f.name)} couldn't be built after that change, so Scenarios still shows it as it was: ${f.error}`, true);
}
async function onLive(msg) {
    if (msg.agent) return agentLive(msg.agent);
    if (msg.building) return working('build', `Updating ${msg.building.map(charLabel).join(', ')}…`);
    if (msg.built) { working('build'); return onBuilt(msg); }
    if (msg.change) return onChange(msg.change);
    const frame = $('partsFrame').contentWindow;
    const own = Math.max(OWN, (frame && frame.MORSHED_OWN) || 0);
    if (Date.now() - own < 2500) return;
    const files = msg.files || [];
    refreshStatus();
    const mine = cur && files.some((f) => f.startsWith(cur.dir + '/'));
    const behaviorFile = window.BV && BV.data && (BV.data.files.find((x) => x.id === BV.id) || {}).file;
    const notes = [];
    if (mine) {
      AgentPointer.before(); // how it stood, for playing the change
      D = null;
      if (tab === 'rig' && !$('jSave').disabled) notes.push('the joints have unsaved changes here, so the Rig tab wasn\'t reloaded: saving keeps yours over the new ones; reload the page to take the new ones');
      else if (tab === 'rig' || tab === 'animate') await show(tab);
      let dirty = false, editing = false; try { dirty = frame && frame.eval('dirty'); editing = !!frame.document.querySelector('#vedit:not([hidden])'); } catch (e) { /* not loaded */ }
      // Parts follows its files on any tab (redrawn parts, a new layout), unless you have unsaved changes there.
      if (frame && frame.location.href !== 'about:blank' && !dirty && !editing) frame.location.reload();
      else if (dirty || editing) notes.push('the parts layout has unsaved changes here, so it wasn\'t reloaded: saving keeps your layout over the new change; reload Parts to take the new one instead');
    }
    if (behaviorFile && files.includes(behaviorFile) && !mine) AgentPointer.before();
    if (behaviorFile && files.includes(behaviorFile) && window.behaviorReload) { if (!window.behaviorReload()) notes.push('the behavior has unsaved changes here, so it wasn\'t reloaded: saving keeps yours over the new one'); }
    // A change that met your unsaved work: always say so, even while the agent works.
    if (notes.length && AGL && AGL.working) toast(`Your agent changed ${cur ? cur.name : 'this character'} while you have unsaved work: ${notes.join('; ')}`);
    else if ((mine || (behaviorFile && files.includes(behaviorFile))) && !(AGL && AGL.working)) toast(`Updated ${byWords(msg.by)}: ${fileWords(files)}${notes.length ? ' (' + notes.join('; ') + ')' : ''}`);
}
// A change from the project's change log (actions.js), made here, in another
// studio, or by an agent over MCP: every page shows it, and the studio follows
// an agent's (unless it's paused, or you're in the middle of something here).
async function onChange(c) {
  if (tab === 'assets' && ['character', 'scenario', 'labels', 'drawn'].includes(c.type) && !(Date.now() - OWN < 2500 && c.by === 'studio')) assetsLoad().catch(() => {});
  let genOwn = 0; try { genOwn = $('genFrame').contentWindow.MORSHED_OWN || 0; } catch (e) { /* not loaded */ }
  const ownHere = Date.now() - Math.max(OWN, genOwn) < 4000 && c.by === 'studio'; // this page did it, and shows it already
  const follow = c.by === 'mcp' && !(AGL && AGL.paused) && !stayHere(c.character, c.type === 'show' ? c : null);
  const here = cur && cur.dir === c.dir;
  // The agent wrote in the coordinator chat (morshed_agent_say).
  if (c.type === 'say') {
    await xSync();
    if ($('asst').hidden && !c.ask && c.role !== 'you') toast(`Your agent: ${c.text.slice(0, 120)}`);
    return;
  }
  // Something was said in another window.
  if (c.type === 'chat') { await xSync(); return; }
  // An edit of the agent's: played where it happens, one after the other.
  if (c.type === 'did') { if (!(AGL && AGL.paused)) { 
      const at = pointAt(c); if (!at) return;
      // A view added to every character: shown on the one you're on.
      if (at.view && !(cur && cur.name === c.character)) return;
      await AgentPointer.play({ ...at, at: c.at });
      // What belongs to no character is shown where it is, too.
      if (!at.pane && ['moodboard', 'assets', 'scenarios'].includes(at.tab) && tab !== at.tab && !stayHere(null, at)) await agentShow({ ...at, by: 'mcp' });
      // Settings, and a new view: the studio goes there, as it does for other edits.
      if ((at.pane || at.view) && !stayHere(c.character, at)) { await agentShow({ ...at, by: 'mcp' }); await new Promise((ok) => setTimeout(ok, AgentPointer.pace() === 'instant' ? 0 : 1200)); } // long enough to be seen
    }
    return;
  }
  // The project's settings: what shows them, and the views every tab offers.
  if (c.type === 'project' && !(Date.now() - OWN < 2500 && c.by === 'studio')) { projectName(); if (tab === 'project' && !unsavedHere() && $('pjPage').querySelector('.pjBar[hidden]')) await projectTab(); return; }
  // Something no tool could do, or changed by hand: it waits for you in the Project tab.
  if (c.type === 'unplanned') {
    if (UNPLANNED_DRAW && tab === 'project') UNPLANNED_DRAW();
    if (c.state === 'open') toast(`${c.by === 'noticed' ? 'Changed by hand, outside the tools' : 'The assistant needs something Morshed can\u2019t do yet'}: ${c.need}${c.character ? ` (${charLabel(c.character)})` : ''}. It\u2019s in Project, under Can\u2019t do yet.`);
    return;
  }
  // The agent moves the studio to what it works on (morshed_agent_show).
  if (c.type === 'show') {
    if (!(AGL && AGL.paused)) { if (c.args || c.mark || c.words || c.prompt) await AgentPointer.play(c); else AgentPointer.point(c); }
    if (c.by === 'mcp') { if (follow) await agentShow(c); return; }
    if (AGL && AGL.paused) return;
    const busy = busyHere();
    if (busy) missed(c);
    // New pictures show in the Generate tab even when the studio stays where it is.
    if (busy && c.tab === 'generate' && cur && cur.name === c.character && !c.making) genShow(null);
    if (busy) toast(`${placeWords(c)} was changed ${c.by === 'cli' ? 'by a command' : 'outside the studio'}. Staying here, since ${busy}.`);
    else await agentShow(c);
    return;
  }
  if (c.type === 'character') {
    await loadChars();
    if (follow) await pickByName(c.character, 'generate');
    if (!ownHere) toast(`New character: ${c.character}`);
    return;
  }
  // The drawing code was saved: its parts are drawn again (parts edited by hand keep their edits).
  if (c.type === 'redrawing') working('draw' + c.character, `Drawing ${charLabel(c.character)}…`);
  if (c.type === 'redrawn' || c.type === 'redraw-failed') working('draw' + c.character);
  if (c.type === 'redrawing') { if (cur && cur.name === c.character) say(`Drawing ${c.character} again from its drawing code…`); return; }
  if (c.type === 'redraw-failed') { toast(c.error, true); return; }
  if (c.type === 'redrawn') {
    if (cur && cur.name === c.character) say(`Drew ${c.character} again from its drawing code. Parts edited by hand kept their edits.`);
    for (const x of c.renamed || []) {
      const what = x.uses.length > 1 ? `${x.uses.slice(0, -1).join(', ')} and ${x.uses[x.uses.length - 1]}` : x.uses[0];
      const ok = await UI.confirm('A part renamed in the drawing?', `${c.character}'s drawing code doesn't draw ${x.label || x.key} under its old name any more, and draws a new part, "${x.to}", in the same place. If it's the same part, it keeps its ${what}.`, { ok: 'Same part', cancel: 'A new part' });
      if (!ok) continue;
      try {
        const r = await fetch(U('/studio/relink'), { method: 'POST', body: JSON.stringify({ character: c.character, from: x.from, to: x.to }) });
        if (!r.ok) throw new Error(await r.text());
        say(`${x.label || x.key} kept its ${what}.`);
        if (cur && cur.name === c.character) { D = null; if (tab === 'rig' || tab === 'animate') await show(tab); }
      } catch (e) { say(String(e.message || e), true); }
    }
    return;
  }
  // The moodboard: pictures added, noted, moved or taken out.
  if (c.type === 'moodboard') {
    // A picture brought into a character lands on the board too: the studio stays with the character then.
    const there = !(AGL && AGL.last && AGL.last.tool && AGL.last.tool !== 'morshed_moodboard');
    if (c.by === 'mcp' && there && !(AGL && AGL.paused)) {
      AgentPointer.point({ tab: 'moodboard', picture: (c.ids || [])[(c.ids || []).length - 1], by: 'mcp' });
      if (tab !== 'moodboard' && !stayHere(null, null)) await show('moodboard');
    }
    return moodChanged(c);
  }
  if (ownHere) return;
  if (['generated', 'chosen', 'marked', 'reference', 'imported'].includes(c.type)) {
    if (c.by === 'mcp' && !(AGL && AGL.paused)) AgentPointer.point({ tab: c.type === 'reference' ? 'parts' : 'generate', character: c.character, ...(c.type === 'generated' ? { run: 'last' } : c.type === 'marked' && c.id ? { run: c.id } : {}), by: 'mcp' });
    const showIt = c.type === 'generated' ? c.id : null; // a new run opens big in the gallery
    if (follow && !here) { await pickByName(c.character, c.type === 'reference' ? 'parts' : 'generate'); if (c.type === 'reference') await partsTo(cur.dir); else if (showIt) { await frameReady($('genFrame'), cur.dir); try { $('genFrame').contentWindow.showRun(showIt); } catch (e) { /* not loaded */ } } return; }
    if (!here) return;
    try { $('genFrame').contentWindow.postMessage({ morshed: 'refresh', show: showIt }, location.origin); } catch (e) { /* not loaded */ }
    if (c.type === 'reference') {
      let dirty = false; try { dirty = $('partsFrame').contentWindow.eval('dirty'); } catch (e) { /* not loaded */ }
      if (follow && tab !== 'parts') await partsTo(cur.dir);
      else if (!dirty) { try { $('partsFrame').contentWindow.location.reload(); } catch (e) { /* not loaded */ } }
    } else if (follow && tab !== 'generate') await show('generate');
  }
}
