// An agent's edits: showing, following and pausing them.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- an agent editing the project over MCP (agentlive.js): show it, follow it, pause it ----
// The Assistant button's label: the agent editing (or paused), else a studio task it's on, else who answers.
let BRIDGE_TASK = null;
// The agent's edit is on what you're looking at (this character, or the
// Scenarios or Project tab when it edits those): only then does the studio
// show it working, and make it wait when you edit. Work elsewhere doesn't get in your way.
function agentHere(a) {
  const l = a && a.last;
  if (!a || !a.working || !l) return false;
  const c = l.character || l.target;
  if (c) return !!cur && (c === cur.name || c === cur.dir);
  if (l.tool === 'morshed_scenario') return tab === 'scenarios';
  if (l.tool === 'morshed_project') return tab === 'project';
  return false;
}
function assistantWho(task) {
  if (task !== undefined) BRIDGE_TASK = task;
  const who = $('asstWho'), l = AGL && AGL.last;
  who.classList.toggle('paused', !!(AGL && AGL.paused));
  who.classList.toggle('busy', !!((agentHere(AGL) && !AGL.paused) || BRIDGE_TASK || BUSY));
  const detail = BUSY ? BUSY.text : agentHere(AGL) ? agentWhat(l) : BRIDGE_TASK && BRIDGE_TASK.progress !== 'claimed' ? BRIDGE_TASK.progress || '' : '';
  who.title = detail || '';
  if (AGL && AGL.paused) who.textContent = AGL.cancelled ? 'cancelled' : 'paused';
  else if (agentHere(AGL)) who.textContent = 'editing…';
  else if (BRIDGE_TASK && BRIDGE_TASK.state === 'open') who.textContent = 'waiting…';
  else if (BUSY || BRIDGE_TASK) who.textContent = 'thinking…';
  else { who.classList.remove('busy'); aiLabel(); }
}
let AGL = null, AGL_AT = null; // AGL_AT: the last call already seen (null before the first message)
const TOOL_TAB = { morshed_draw: 'parts', morshed_anim: 'animate', morshed_parts: 'parts', morshed_rig: 'rig', morshed_behavior: 'behavior' }; // the rest follow their change (onChange)
// What the agent is doing, in words: "animating cat" rather than its raw tool call.
const TOOL_WORDS = { draw: 'drawing', anim: 'animating', parts: 'editing parts of', rig: 'rigging', build: 'building', behavior: 'editing the behavior of', render_frame: 'looking at', verify: 'checking', status: 'checking', generate: 'making images for', reference: 'setting up a reference for', new_character: 'starting', source: 'working on images for', project: 'changing the project settings', moodboard: 'putting pictures on the moodboard', assets: 'sorting the assets', scenario: 'editing the scenario', import: 'importing', export: 'exporting' };
function agentWhat(l) {
  if (!l) return '';
  const name = l.character || l.target || '', who = name ? charLabel(name) : '';
  const t = String(l.tool || '').replace(/^morshed_/, '');
  if (t === 'moodboard' && name) return `giving ${who} a picture from the moodboard`;
  if (t === 'rig' && l.args && l.args[0] === 'view') return `adding a view to ${who}`;
  const verb = who ? TOOL_WORDS[t] || 'working on' : { source: 'bringing in pictures' }[t] || String(TOOL_WORDS[t] || 'working').replace(/ (of|for|on)$/, '');
  const st = l.args && l.args.length > 1 && D && D.states && D.states.some((s) => s.name === l.args[1]) ? ` (${l.args[1]})` : '';
  return `${verb}${who ? ' ' + who : ''}${st}`;
}
// Where the assistant's pointer goes for a tool call.
function pointAt(l) {
  const a = l.args || [], word = (v) => (v && !String(v).startsWith('-') ? v : null), character = l.character || l.target || null;
  const t = { ...TOOL_TAB, morshed_scenario: 'scenarios', morshed_assets: 'assets', morshed_moodboard: 'moodboard', morshed_project: 'project', morshed_generate: 'generate', morshed_source: 'generate', morshed_reference: 'parts', morshed_new_character: 'generate', morshed_import: 'parts' }[l.tool];
  if (l.tool === 'morshed_project') { const k = a[1]; return { tab: 'project', character: null, by: 'mcp', pane: { views: 'views', rules: 'rules', ai: 'assistant', inputs: 'controls' }[k] || 'overview', words: { views: 'changing the project\u2019s views', rules: 'changing the rules', ai: 'changing who answers' }[k] || (a[0] === 'remove' ? 'taking a character out' : 'changing the project settings'), args: a }; }
  if (l.tool === 'morshed_rig' && a[0] === 'view') return { tab: 'parts', character, by: 'mcp', view: a[1] === 'add' ? a[2] : null, words: a[1] === 'add' ? `adding the ${viewLabel(a[2])} view` : 'changing the views', args: a };
  if (!t || l.tool === 'morshed_generate') return null; // pictures say more in their own change
  const who = () => charLabel(character || ''), file = (v) => String(v || '').split(/[\\/]/).pop().replace(/\.\w+$/, '');
  if (l.tool === 'morshed_new_character') return { tab: t, character, by: 'mcp', words: `making ${who()}`, args: a };
  if (l.tool === 'morshed_source') return { tab: t, character, by: 'mcp', words: { import: `bringing in ${who()}\u2019s picture`, choose: `choosing a picture for ${who()}` }[l.step || a[0]] || `working on ${who()}\u2019s pictures`, step: l.step || a[0], args: a };
  if (l.tool === 'morshed_assets') return { tab: t, character: null, by: 'mcp', words: a[0] === 'add' ? `adding ${file(a[1]) || 'a picture'} to the assets` : 'sorting the assets', args: a };
  return { tab: l.tool === 'morshed_rig' && a[0] === 'view' ? 'parts' : t, character, by: 'mcp', ...(l.view && t === 'parts' ? { inView: l.view } : {}), ...(t === 'animate' ? { state: word(a[1]), part: word(a[2]) } : (t === 'parts' || t === 'rig') && a[0] !== 'view' ? { part: word(a[1]) } : {}), args: a };
}
async function agentLive(a) {
  const was = AGL;
  AGL = a;
  const l = a.last;
  assistantWho();
  $('agentPause').hidden = !(a.working || a.paused);
  $('agentPause').textContent = a.paused ? '▶ Continue' : '⏸';
  $('agentPause').setAttribute('aria-label', a.paused ? 'Resume the agent' : 'Pause the agent');
  $('agentPause').title = a.paused ? 'Let the agent carry on; it\'s told what you changed' : 'Pause the agent\'s edits to change things yourself';
  if (was && was.paused && !a.paused) goesOn(); // also when it was another window that said so
  if (was && was.paused && !was.cancelled && !a.paused) toast('Resumed: the agent carries on, and its next answer says what you changed.');
  // Follow a new edit to its character, tab, state and part.
  const first = AGL_AT === null;
  if (first) { AGL_AT = l ? l.at : 0; return; } // what was there when the page opened isn't news
  if (!l || l.at === AGL_AT) return;
  AGL_AT = l.at;
  if (a.paused) AgentPointer.hide(); // (its moves are played from the change log: onChange)
  if (l.cli) return; // a command says itself where it worked (onChange)
  if (!l.write || !l.ok || a.paused || stayHere(l.character || l.target, pointAt(l))) return;
  const c = chars.find((x) => x.name === (l.character || l.target) || x.dir === l.character);
  let t = TOOL_TAB[l.tool];
  if (l.tool === 'morshed_rig' && l.args[0] === 'view') t = 'parts';
  if (t === 'animate' && l.args[1]) { A.state = l.args[1]; if (l.args[2] && !l.args[2].startsWith('-')) A.sel = new Set([l.args[2]]); }
  if (c && c !== cur) { $('char').value = c.dir; if (t) tab = t; await pick(c); return; }
  if (t && t !== tab) await show(t);
  else if (t === 'animate' && D) animate();
}
// The studio always follows the assistant's edits. While you look somewhere else it stays with you,
// and a button that's only there then takes you back to where the assistant is.
let MISSED = null; // the latest place it worked that the studio didn't go to
function missed(place) { if (place && place.tab) { MISSED = { ...place, seen: Date.now() }; backButton(); } }
function backButton() {
  const m = MISSED, whole = m && ['scenarios', 'assets', 'moodboard', 'project'].includes(m.tab);
  if (m && (Date.now() - m.seen > 120000 || (m.tab === tab && (whole || !m.character || (cur && (cur.name === m.character || cur.dir === m.character)))))) MISSED = null;
  $('agentBack').hidden = !MISSED || !!(AGL && AGL.paused);
}
$('agentBack').onclick = async () => {
  const why = unsavedHere(), m = MISSED;
  if (why) return toast(`Save or undo first: ${why}.`);
  if (!m) return;
  TOUCHED = LOOKED = 0; STAYED = 0; MISSED = null; backButton();
  const c = chars.find((x) => x.name === m.character || x.dir === m.character);
  await agentShow(c ? { ...m, character: c.name } : m);
};
// Why the studio shouldn't move by itself just now: you're in the middle of something here.
// (Talking to the assistant isn't that: it's what it's waiting for.)
let TOUCHED = 0, LOOKED = 0; // LOOKED: when you last went to a tab or character yourself
{
  const mark = (w) => { for (const e of ['pointerdown', 'keydown', 'wheel']) w.addEventListener(e, (ev) => { if (!ev.isTrusted || (ev.target.closest && ev.target.closest('#goOn, #agentBack, #agentPause, #asst, #askCard'))) return; TOUCHED = Date.now(); if (ev.type !== 'wheel' && ev.target.closest && ev.target.closest('[data-tab], #char')) LOOKED = TOUCHED; }, { capture: true, passive: true }); };
  mark(window);
  // You went to another tab or character: the agent waits there and then.
  for (const e of ['click', 'keydown', 'change']) window.addEventListener(e, (ev) => {
    if (!ev.isTrusted || (ev.target.closest && ev.target.closest('#goOn, #agentBack, #agentPause, #asst, #askCard'))) return;
    const was = tab + '|' + (cur && cur.dir);
    setTimeout(() => { if (tab + '|' + (cur && cur.dir) !== was) { TOUCHED = Date.now(); if (withAgent()) return; LOOKED = Date.now(); holdAgent(); } }, 60);
  }, { capture: true });
  for (const f of document.querySelectorAll('iframe')) f.addEventListener('load', () => { try { mark(f.contentWindow); } catch (e) { /* not ours */ } });
}
function busyHere() {
  if (Date.now() - TOUCHED < 8000) return 'you were just using it';
  if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return 'a window is open';
  if (Date.now() - LOOKED < 60000) return 'you came here to look';
  return unsavedHere();
}
// (anywhere: in every tab, for what loads the whole page again and would lose it.)
function unsavedHere(anywhere = false) {
  if ((anywhere || tab === 'rig') && !$('jSave').disabled) return 'the joints have unsaved changes';
  if ((anywhere || tab === 'behavior') && typeof bDirty === 'function' && bDirty()) return 'the behavior has unsaved changes';
  try { const w = $('partsFrame').contentWindow; if ((anywhere || tab === 'parts') && (w.eval('dirty') || w.eval('!!SE'))) return 'the parts have unsaved changes'; } catch (e) { /* not loaded */ }
  return '';
}
// An agent's edits don't pull you away from what you're looking at: said once, not for every edit.
let STAYED = 0;
function stayHere(name, place) {
  const busy = busyHere();
  if (busy && Date.now() - LOOKED < 60000 && !withAgent(place)) holdAgent(); // it started again after you'd gone to look
  if (!busy) { STAYED = 0; MISSED = null; backButton(); return false; }
  missed(place);
  if (!STAYED) { STAYED = 1; toast(`Your agent carries on${name ? ` with ${charLabel(name)}` : ''}. Staying here, since ${busy}.`); }
  return true;
}
// Look around the tab you're in while an agent edits. When you change something, or go to another tab or
// character, the agent waits (before your change is saved). Once you're quiet, the studio says it's about to
// go on: Yes now, Wait until you press Continue, or Cancel the work.
let HOLDING = false;
// Where it's working, and whether that's what you have open: going there is to watch it, not to take over.
// (Its newest edit, or the one being shown.)
const isOpen = (p) => !!p && p.tab === tab && (!p.character || !!(cur && (p.character === cur.name || p.character === cur.dir)));
const withAgent = (p) => isOpen(p) || isOpen(AgentPointer.place) || !!(AGL && AGL.last && isOpen(pointAt(AGL.last)));
// You said it may go on. What you did before that doesn't pause it again; something you do after may.
let WENT_ON = 0;
function goesOn() { HOLDING = false; TOUCHED = LOOKED = STAYED = 0; WENT_ON = Date.now(); }
const EDITS = /\/(save|svg|drawing)\/|\/edits\/|\/(rename|variant|apply-anim|shapekey|partset)(\?|$)|\/studio\/(labels|relink|behavior\/save|scenario|project|project\/remove|project\/start|history|edit-cmd|import|import-ref|behavior-file|scenario-library)(\?|$)|\/source\/[^/]+\/(?!generate)[\w-]+(\?|$)/;
const agentWorks = () => !!AGL && !AGL.paused && !!AGL.working;
async function holdAgent() {
  if (!agentWorks() || HOLDING) return;
  HOLDING = true;
  try {
    const r = await fetch(U('/studio/agent/pause?soft=1'), { method: 'POST' });
    if (!r.ok) { HOLDING = false; return; }
    toast('The assistant is paused while you work here.');
    agentLive(await r.json());
  } catch (e) { HOLDING = false; }
}
{
  const watch = (w) => {
    if (w.MORSHED_HOLDS) return;
    w.MORSHED_HOLDS = true;
    const send = w.fetch.bind(w);
    w.fetch = async (url, o) => {
      if (o && o.method === 'POST' && Date.now() - TOUCHED < 5000 && EDITS.test(String((url && url.url) || url))) await holdAgent();
      return send(url, o);
    };
  };
  watch(window);
  for (const f of document.querySelectorAll('iframe')) f.addEventListener('load', () => { try { watch(f.contentWindow); } catch (e) { /* not ours */ } });
}
const QUIET = 10000, COUNT = 10000; // quiet this long, it asks; unanswered this long, it goes on
let MOVED = 0, ASKED = 0; // MOVED: the pointer last moved here; ASKED: when the card came up
for (const w of [window]) w.addEventListener('pointermove', () => { MOVED = Date.now(); }, { passive: true });
for (const f of document.querySelectorAll('iframe')) f.addEventListener('load', () => { try { f.contentWindow.addEventListener('pointermove', () => { MOVED = Date.now(); }, { passive: true }); } catch (e) { /* not ours */ } });
const goOnCard = (up) => { ASKED = up ? Date.now() : 0; $('goOn').hidden = !up; };
async function agentAnswer(how) { // 'resume' | 'pause' (until Continue) | 'cancel'
  goOnCard(false); HOLDING = false;
  if (how === 'resume') goesOn();
  try {
    const r = await fetch(U('/studio/agent/' + how), { method: 'POST' });
    if (!r.ok) return say(await r.text(), true);
    agentLive(await r.json());
    if (how === 'pause') toast('The assistant waits until you press Continue, next to the Assistant button.');
    if (how === 'cancel') toast('Cancelled. The assistant stops here; what it already did stays, and you can undo it.');
  } catch (e) { say('That didn\u2019t reach the assistant. Try again.', true); }
}
$('goYes').onclick = () => agentAnswer('resume');
$('goWait').onclick = () => agentAnswer('pause');
$('goCancel').onclick = () => agentAnswer('cancel');
setInterval(() => {
  backButton();
  if (agentWorks() && !HOLDING) { if (TOUCHED > WENT_ON && unsavedHere()) holdAgent(); return; }
  if (!HOLDING || !AGL || !AGL.paused) { if (ASKED) goOnCard(false); return; }
  const now = Date.now(), unsaved = unsavedHere();
  if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) { if (ASKED) goOnCard(false); return; }
  if (!ASKED) { if (now - Math.max(TOUCHED, MOVED) > QUIET) goOnCard(true); else return; }
  if (TOUCHED > ASKED) { goOnCard(false); return; } // you carried on
  // Your unsaved changes would be in its way: then it asks, and doesn't go on by itself.
  if (unsaved) { ASKED = now; $('goText').textContent = `The assistant is waiting, since ${unsaved}. Continue anyway?`; return; }
  const left = Math.ceil((ASKED + COUNT - now) / 1000);
  $('goText').textContent = `The assistant continues in ${Math.max(left, 1)} s. OK?`;
  if (left <= 0) agentAnswer('resume');
}, 500);
addEventListener('pagehide', () => { if (HOLDING) navigator.sendBeacon(U('/studio/agent/resume?leaving=1')); });
const TAB_WORDS = { animate: 'Animate', parts: 'Parts', rig: 'Rig', behavior: 'Behavior', scenarios: 'Scenarios', assets: 'Assets', moodboard: 'Moodboard', project: 'Project', generate: 'Generate', build: 'Build' };
const placeWords = (c) => (c.scenario ? 'A scenario' : c.character ? charLabel(c.character) : 'The project');
// The Generate tab with its latest pictures, a run of them opened big ('last': the newest).
async function genShow(run) {
  try {
    await frameReady($('genFrame'), cur.dir);
    const w = $('genFrame').contentWindow;
    await w.load(cur.dir);
    const l = w.eval('S').generations || [];
    if (run) w.showRun(run === 'last' ? (l[l.length - 1] || {}).id : run); else w.setView('chosen');
  } catch (e) { /* not loaded */ }
}
// Go where the agent says: tab, character, state, view, part, or a scenario.
let WANT_VIEW = null; // the view Parts was taken to, until you pick one
async function agentShow(c) {
  const who0 = c.by === 'mcp' ? 'Your agent opened' : 'Following the latest edit:', tell = c.by === 'mcp' ? say : toast;
  if (c.tab === 'scenarios' || c.tab === 'assets' || c.tab === 'moodboard' || c.tab === 'project') {
    if (c.pane) PROJECT_AT = c.pane;
    if (tab !== c.tab || c.tab === 'project') await show(c.tab);
    if (c.tab === 'scenarios' && c.scenario) {
      const f = $('scFrame');
      for (let i = 0; i < 40; i++) { try { if (f.contentWindow.openScenario) break; } catch (e) { /* loading */ } await new Promise((ok) => setTimeout(ok, 150)); }
      try { await f.contentWindow.openScenario(c.scenario); } catch (e) { /* gone since */ }
    }
    return tell(`${who0} ${TAB_WORDS[c.tab]}.`);
  }
  const who = c.character ? chars.find((x) => x.name === c.character) || (await loadChars(), chars.find((x) => x.name === c.character)) : cur;
  if (!who) return;
  if (c.tab === 'animate' && c.state) { A.state = c.state; A.t = 0; A.sel.clear(); if (c.part) A.sel = new Set([c.part]); }
  if (who !== cur) { $('char').value = who.dir; tab = c.tab; await pick(who); } else if (c.tab !== tab) await show(c.tab);
  else if (c.tab === 'animate' && D) animate();
  if (c.tab === 'generate' && c.making) return tell(`Making ${c.making > 1 ? `${c.making} pictures` : 'a picture'} of ${charLabel(who.name)}: ${c.making > 1 ? 'they show' : 'it shows'} here when ready.`);
  if (c.tab === 'generate') { if (c.by !== 'mcp' || c.run) await genShow(c.run); else try { $('genFrame').contentWindow.postMessage({ morshed: 'refresh', show: null }, location.origin); } catch (e) { /* not loaded */ } }
  if (c.tab === 'animate' && c.view && D && A.p && D.views.includes(c.view)) seeView(c.view);
  if (c.tab === 'rig' && c.view) rigView(c.view);
  if (c.tab === 'parts' && (c.view || c.part)) {
    const f = $('partsFrame');
    if (c.view) WANT_VIEW = { who: who.dir, view: c.view, until: Date.now() + 20000 }; // also when it loads again in between
    for (const ms of [400, 1500, 3500]) setTimeout(() => { try {
      if (c.view) f.contentWindow.postMessage({ morshed: 'show-view', view: c.view }, location.origin);
      if (c.part) f.contentWindow.postMessage({ morshed: 'select-part', part: c.part }, location.origin);
    } catch (e) { /* not loaded yet */ } }, ms);
  }
  tell(`${who0} ${TAB_WORDS[c.tab] || c.tab}${who ? ` (${charLabel(who.name)}${c.state ? ', ' + c.state : ''}${c.view ? ', ' + c.view + ' view' : ''})` : ''}.`);
}
async function agentToggle() {
  if (AGL && AGL.paused) goesOn(); else HOLDING = false; // your own pause stays until you press ▶
  const r = await fetch(AGL && AGL.paused ? U('/studio/agent/resume') : U('/studio/agent/pause'), { method: 'POST' });
  if (!r.ok) return say(await r.text(), true);
  const st = await r.json();
  if (st.paused) AgentPointer.hide();
  if (st.paused) toast('Paused: the agent\'s edits wait until you press Continue. Edit away.');
  agentLive(st);
}
$('agentPause').onclick = agentToggle;
