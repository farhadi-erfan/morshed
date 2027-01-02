// The Git working copy, publishing, the connected agent, and starting the page.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- the Git working copy (morshed editor --repo), verify on GitHub, publish ----
let GIT = null, PUB = null, VER = null;
async function gitWatch() {
  try { const r = await fetch(U('/studio/git')); if (r.ok) GIT = await r.json(); } catch (e) { return; }
  const chip = $('gitWho');
  chip.hidden = !(GIT && GIT.enabled);
  if (GIT && GIT.enabled) {
    const ago = GIT.lastSync ? Math.max(0, Math.round((Date.now() - Date.parse(GIT.lastSync)) / 60000)) : null;
    chip.className = 'chip ' + (GIT.state === 'error' || GIT.rescue ? 'stale' : 'ok');
    chip.textContent = GIT.rescue ? `⎇ edits rescued to ${GIT.rescue.branch}` : `⎇ ${GIT.draft} · ${GIT.state === 'synced' ? `saved${ago != null ? ago ? ` ${ago} min ago` : ' just now' : ''}` : GIT.state === 'pending' ? 'saving soon' : GIT.state === 'syncing' ? 'saving…' : GIT.state === 'error' ? 'save failed' : 'up to date'}${GIT.pr ? ` · PR #${GIT.pr.number}` : ''}`;
    chip.title = `Saves go to ${GIT.draft} (never ${GIT.base}) in ${GIT.repo}${GIT.pr ? `; pull request ${GIT.pr.url}` : ''}${GIT.error ? `\n${GIT.error}` : ''}`;
    if (GIT.pr) chip.href = GIT.pr.url; else chip.removeAttribute('href');
  }
  if (buildOpen()) remoteCards();
}
async function remoteCards() {
  const box = $('bRemote'); if (!box) return;
  if (!PUB) { try { PUB = await (await fetch(U('/studio/publish'))).json(); } catch (e) { PUB = { enabled: false }; } }
  box.innerHTML = '';
  if (GIT && GIT.enabled) {
    const k = document.createElement('div'); k.className = 'bcard';
    k.innerHTML = `<h3>Git working copy <span class="badge ${GIT.state === 'error' ? 'stale' : 'ok'}">${esc(GIT.state)}</span></h3>
      <div class="brow"><span></span><span>repository</span><span class="f">${esc(GIT.repo)}</span></div>
      <div class="brow"><span></span><span>base</span><span class="f">${esc(GIT.base)} (never pushed to)</span></div>
      <div class="brow"><span></span><span>draft branch</span><span class="f">${esc(GIT.draft)}${GIT.commit ? ' @ ' + esc(GIT.commit.slice(0, 8)) : ''}</span></div>
      <div class="brow"><span></span><span>pull request</span><span class="f">${GIT.pr ? `<a href="${esc(GIT.pr.url)}" target="_blank" rel="noopener">#${GIT.pr.number}</a>` : 'opens on the first save'}</span></div>
      <div class="brow"><span></span><span>last saved</span><span class="f">${GIT.lastSync ? esc(new Date(GIT.lastSync).toLocaleString()) : 'not yet'}</span></div>
      ${GIT.error ? `<div class="brow"><span>●</span><span>error</span><span class="p">${esc(GIT.error)}</span></div>` : ''}
      ${GIT.rescue ? `<div class="brow"><span>●</span><span>rescued</span><span class="p">your edits are safe on ${esc(GIT.rescue.branch)} (${esc(new Date(GIT.rescue.at).toLocaleString())}): merge them into ${esc(GIT.draft)} by hand</span></div>` : ''}
      ${GIT.prError ? `<div class="brow"><span>·</span><span>pull request</span><span class="n">couldn't open or check it: ${esc(GIT.prError)} (saving still works)</span></div>` : ''}
      <div class="row"><button class="b" id="gSync">Save to ${esc(GIT.draft)} now</button><button class="b" id="gVerify" title="Run the project's verify workflow (${esc(GIT.verifyWorkflow)}) on GitHub, on the draft branch">Verify on GitHub</button></div>
      <div id="gVer"></div>`;
    box.append(k);
    $('gSync').onclick = async () => { $('gSync').disabled = true; const r = await fetch(U('/studio/git/sync'), { method: 'POST' }); say(r.ok ? 'Saved to the draft branch.' : await r.text(), !r.ok); gitWatch(); };
    $('gVerify').onclick = async () => {
      $('gVerify').disabled = true;
      const r = await fetch(U('/studio/git/verify'), { method: 'POST' });
      if (!r.ok) { say(await r.text(), true); $('gVerify').disabled = false; return; }
      VER = await r.json(); verifyPoll();
    };
    verifyView();
  }
  if (PUB && PUB.enabled) {
    const k = document.createElement('div'); k.className = 'bcard';
    k.innerHTML = `<h3>Publish</h3><p class="hint">Tells ${esc(PUB.host)} to build and publish the ${GIT && GIT.enabled ? 'draft branch\'s' : 'current'} commit.${PUB.ready ? '' : ` <b>${esc(PUB.tokenEnv)} isn't set on the server.</b>`}</p>
      <div class="row"><label class="tick">channel <select id="pubCh">${PUB.channels.map((c) => `<option${c === PUB.channel ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label><button class="b primary" id="pubGo" ${PUB.ready ? '' : 'disabled'}>Publish</button></div><div id="pubOut" class="hint"></div>`;
    box.append(k);
    $('pubGo').onclick = async () => {
      if (!(await UI.confirm(`Publish to ${$('pubCh').value}?`, `${PUB.host} builds and publishes the commit to the ${$('pubCh').value} channel.`, { ok: 'Publish' }))) return;
      $('pubGo').disabled = true; $('pubOut').textContent = 'Publishing…';
      const r = await fetch(U('/studio/publish'), { method: 'POST', body: JSON.stringify({ channel: $('pubCh').value }) });
      const a = r.ok ? await r.json() : { ok: false, status: r.status, body: await r.text() };
      $('pubOut').textContent = a.ok ? `Published (${a.status}): commit ${a.sent && a.sent.commit ? a.sent.commit.slice(0, 8) : '?'} to ${a.sent ? a.sent.channel : ''}. ${typeof a.body === 'string' ? a.body : JSON.stringify(a.body)}`.slice(0, 400) : `Failed (${a.status}): ${typeof a.body === 'string' ? a.body : JSON.stringify(a.body)}`.slice(0, 400);
      $('pubGo').disabled = false; gitWatch();
    };
  }
}
async function verifyPoll() {
  for (;;) {
    const r = await fetch(U('/studio/git/verify'));
    VER = r.ok ? await r.json() : { state: 'error', note: await r.text() };
    verifyView();
    if (VER.state === 'completed' || VER.state === 'error' || VER.state === 'none') break;
    await new Promise((ok) => setTimeout(ok, 5000));
  }
  const b = $('gVerify'); if (b) b.disabled = false;
}
function verifyView() {
  const box = $('gVer'); if (!box || !VER) return;
  const rep = VER.report;
  box.innerHTML = `<p class="hint">Verify on GitHub: ${esc(VER.state === 'completed' ? (VER.conclusion || 'done') : VER.state)}${VER.url ? ` · <a href="${esc(VER.url)}" target="_blank" rel="noopener">the run</a>` : ''}${VER.note ? ' · ' + esc(VER.note) : ''}</p>` +
    (rep ? `<p><b class="${rep.pass ? '' : 'p'}">${rep.pass ? 'pass' : 'mismatch'}</b> · ${esc(rep.renderer ? rep.renderer.label : '')}</p>${rep.notes.map((n) => `<p class="hint">${esc(n)}</p>`).join('')}` +
      rep.characters.map((c) => c.states.map((st) => `<div class="brow"><span>${st.pass ? '✓' : '●'}</span><span>${esc(c.name)} ${esc(st.state)}</span><span class="f">${st.worstBaseline != null ? `baseline ${st.worstBaseline}%` : ''} ${st.worstRive != null ? `Rive ${st.worstRive}%` : ''}</span></div>${st.pass ? '' : `<img src="${U('/studio/git/verify/file/' + st.sheet)}" alt="${esc(c.name)} ${esc(st.state)}" style="max-width:100%;border:1px solid var(--line)">`}`).join('')).join('') : '');
}
addEventListener('DOMContentLoaded', () => { gitWatch(); setInterval(gitWatch, 4000); });

// Work sent to your agent that it hasn't picked up because it's between turns
// (or not running): say so where you asked, how to wake it, and offer to stop
// waiting or (with a key) send that one message as a paid request.
// Woken once from here, it's woken again by what you send after: sending is asking it. Work that
// was waiting before this page opened still waits for the button, and so does one it can't start for.
const WOKE_FOR = new Set(), OPENED_AT = Date.now();
async function wakeForNew(a) {
  const W = a.wake || {}; if (!W.can || !W.last || W.last.state !== 'ended' || a.where === 'active' || a.where === 'oncall') return;
  const t = (a.tasks || []).filter((x) => x.state === 'open' && x.created > OPENED_AT && !WOKE_FOR.has(x.id)); if (!t.length) return;
  for (const x of t) WOKE_FOR.add(x.id); // once for each: if it ends without taking it, the button says so
  try { const r = await fetch(U('/studio/agent/wake'), { method: 'POST', body: '{}' }); if (r.ok) agentWatch(); } catch (e) { /* the button stays */ }
}
// It went on in a copy, since the chat is open in the Codex app: how to keep to one. Asked once.
async function oneChat(a) {
  const l = a.wake && a.wake.last; if (!l || !l.copied || l.inApp || l.state === 'running' || oneChat.asked || document.querySelector('dialog[open]')) return;
  oneChat.asked = true; try { if (localStorage.getItem('morshed-one-chat') === 'no') return; } catch (e) { /* private window */ }
  const yes = await UI.confirm('Keep to one chat in Codex?', 'This chat is open in the Codex app, and the app lets nobody else write in it, so the work went on in a copy that remembers it all. To go on in the same chat, where you can watch it live, the Codex app needs to use this project\u2019s Morshed tools without asking you each time. That changes Codex\u2019s own settings, for this project only. Restart the Codex app after.', { ok: 'Allow it', cancel: 'Use copies' });
  if (!yes) { try { localStorage.setItem('morshed-one-chat', 'no'); } catch (e) { /* asked again next time */ } return; }
  const r = await fetch(U('/studio/agent/one-chat'), { method: 'POST', body: '{}' }); toast(r.ok ? 'Done. Restart the Codex app, and the work goes on in the chat you have open.' : await r.text(), !r.ok);
}
function agentAsleep(a) {
  oneChat(a);
  wakeForNew(a);
  let n = $('agentAsleep');
  if (!n) { n = document.createElement('div'); n.id = 'agentAsleep'; n.className = 'hint'; n.setAttribute('role', 'status'); n.style.cssText = 'margin:6px 0;padding:8px;border:1px solid var(--line);border-radius:6px;background:var(--panel)'; const at = document.querySelector('#asst .pane:not([hidden])') || $('asst'); at.insertBefore(n, at.querySelector(':scope > .composer')); }
  const open = (a.tasks || []).filter((t) => (t.state === 'open' && Date.now() - (t.created || 0) > 4000) || (t.left && !(a.live && a.live.paused)));
  const t = open[open.length - 1];
  n.hidden = !(t && a.harness && (t.left || (a.where !== 'active' && a.where !== 'oncall'))); // on call: the work wakes it
  if (n.hidden) return;
  const at = document.querySelector('#asst .pane:not([hidden])'); if (at && n.parentNode !== at) at.insertBefore(n, at.querySelector('.composer'));
  const wk = a.wake || {}, w = wk.last && wk.last.at > (t.created || 0) - 60000 ? wk.last : null, how = `${t.left}|${a.where}|${w ? w.state : ''}|${wk.can ? wk.can.label : ''}`;
  if (n.dataset.task === t.id && n.dataset.where === how) return;
  n.dataset.task = t.id; n.dataset.where = how;
  if (t.left) {
    n.innerHTML = `<b>${esc((wk.last && wk.last.label) || 'Your agent')} stopped before it finished this.</b> What it did so far is kept. <div class="row" style="margin-top:6px"><button class="b primary" type="button" data-k="on">Go on</button><button class="b" type="button" data-k="stop">Stop waiting</button></div>`;
    n.querySelector('[data-k=on]').onclick = async (e) => { e.target.disabled = true; const r = await fetch(U('/studio/agent/go-on'), { method: 'POST', body: '{}' }); if (!r.ok) toast(await r.text(), true); n.dataset.where = ''; agentWatch(); };
    n.querySelector('[data-k=stop]').onclick = async () => { await fetch(U('/studio/agent/stop'), { method: 'POST', body: JSON.stringify({ id: t.id }) }); n.hidden = true; };
    return;
  }
  const keys = AI && AI.keys;
  const starting = w && w.state === 'running';
  const can = wk.can && !starting;
  n.innerHTML = starting ? `<b>${esc(w.label)} is starting</b> and will pick this up in a moment. <div class="row" style="margin-top:6px"><button class="b" type="button" data-k="stop">Stop waiting</button></div>`
    : `<b>${a.where === 'idle' ? 'Your agent is between turns' : 'Your agent isn\'t running'}</b>, so it hasn't picked this up yet. ${w ? `${esc(w.label)} was started and ended without taking it${w.said ? `: “${esc(w.said.slice(-200))}”` : ''}. ` : ''}${can ? 'Wake it here, or send' : 'Send'} it any message in its own chat (for example “check the studio”): this waits for it, and nothing is sent anywhere else. <div class="row" style="margin-top:6px">${can ? `<button class="b primary" type="button" data-k="wake" title="Starts ${esc(wk.can.label)} on this computer, signed in as you, for the work that waits. It counts toward your own plan, and gets Morshed's tools only. What you send after that wakes it again by itself.">Wake ${esc(wk.can.label)}</button>` : ''}<button class="b" type="button" data-k="stop">Stop waiting</button>${keys ? `<button class="b" type="button" data-k="keys">Send it to ${esc(keys)} instead (paid)</button>` : ''}</div>${can ? `<div style="margin-top:4px">Waking starts ${esc(wk.can.label)} on this computer with your own account; it counts toward your plan.</div>` : ''}`;
  const wb = n.querySelector('[data-k=wake]');
  if (wb) wb.onclick = async () => { for (const x of open) WOKE_FOR.add(x.id); wb.disabled = true; wb.textContent = 'Starting…'; try { const r = await fetch(U('/studio/agent/wake'), { method: 'POST', body: '{}' }); if (!r.ok) throw new Error(await r.text()); } catch (e) { toast(e.message); } n.dataset.where = ''; agentWatch(); };
  n.querySelector('[data-k=stop]').onclick = async () => { await fetch(U('/studio/agent/stop'), { method: 'POST', body: JSON.stringify({ id: t.id }) }); n.hidden = true; };
  const kb = n.querySelector('[data-k=keys]');
  if (kb) kb.onclick = async () => { KEYS_ONCE = true; await fetch(U('/studio/agent/stop'), { method: 'POST', body: JSON.stringify({ id: t.id }) }); n.hidden = true; };
}
// ---- the harness bridge: an agent connected through morshed mcp takes the AI work ----
// (the assistants and Generate become tasks for it; with none, the project's keys).
let AGENT = null;
async function agentWatch() {
  let a; try { const r = await fetch(U('/studio/agent')); if (!r.ok) return; a = await r.json(); } catch (e) { return; }
  const was = AGENT && !!AGENT.connected;
  AGENT = a;
  if (was !== !!a.connected) aiStatus(); // the assistants switch between the agent and the keys
  if (AGL) { $('agentPause').hidden = !(AGL.working || AGL.paused); }
  agentAsleep(a);
  // One place for the AI in the header: the Assistant button says who answers and, while your agent works, what on.
  const live = a.tasks.filter((t) => t.state === 'open' || t.state === 'claimed');
  const t = live[live.length - 1] || null; // null: nothing open, so the label clears
  assistantWho(t);
  const note = t && t.progress && t.progress !== 'claimed' ? t.progress : null;
  if (BUSY) { BUSY.task = t; if (a.live && a.live.last && a.live.last.write) BUSY.lastWrite = a.live.last.at; busyRender(); }
  if (BUSY && t) { if (a.live && a.live.paused) busyText('Paused. Press Continue and it goes on from here.'); else if (t.left) busyText('Stopped before it finished.'); else if (t.state === 'claimed') busyText(note || 'Your agent is thinking…'); for (const x of t.steps && t.steps.length ? t.steps : note ? [note] : []) if (!BUSY.steps.includes(x)) busyStep(x); }
  if (BUSY && a.live && a.live.last && a.live.last.write && a.live.last.at > (BUSY.since || 0)) { BUSY.since = a.live.last.at; busyStep(`${a.live.last.ok ? '✓' : '✗'} ${agentWhat(a.live.last)}`); }
  $('asstBtn').title = (a.connected ? `${a.connected.client} is connected: the assistant sends it the work; images come from your image provider.` : a.harness ? (a.where === 'oncall' ? 'Your agent is on call: work you send wakes it.' : a.where === 'idle' ? 'Your agent is between turns: the assistant\'s work waits for it. Send it a message in its own chat to wake it.' : 'Your agent isn\'t running: the assistant\'s work waits for it. Start it, or send it a message.') : 'No agent connected: the assistant uses the project\'s keys.') + (a.tasks.length ? '\nRecent tasks:\n' + a.tasks.slice().reverse().slice(0, 6).map((x) => `${x.title}: ${x.state}${x.error ? ' (' + x.error + ')' : ''}`).join('\n') : '');
}
addEventListener('DOMContentLoaded', () => { agentWatch(); setInterval(agentWatch, 3000); });
addEventListener('DOMContentLoaded', liveUpdates);
addEventListener('DOMContentLoaded', boot);
addEventListener('DOMContentLoaded', () => {
  const b = $('asstEffort'); if (!b) return;
  effortShow();
  b.onclick = () => { const all = ['low', 'medium', 'high'], n = all[(all.indexOf(effortOf()) + 1) % 3]; try { localStorage.setItem('rk-effort', n); } catch (e) { /* private mode */ } effortShow(); };
});

// ---- the header's undo and redo work on the open tab; panels resize ------------------
const UNDOS = {
  parts: { can: () => { const w = $('partsFrame').contentWindow; return w.eval('SE ? [0, 0] : [past.length, future.length]'); }, go: (redo) => $('partsFrame').contentWindow.eval(`undo(${redo})`) },
  animate: { can: () => (D && cur ? [hist().past.length, hist().future.length] : [0, 0]), go: (redo) => (redo ? redo_() : undo()) },
  behavior: { can: () => [BV.past.length, BV.future.length], go: (redo) => bUndo(redo) },
};
function redo_() { return redo(); }
function undoButtons() {
  const t = UNDOS[tab]; $('hUndos').hidden = !t; if (!t) return;
  let c = [0, 0]; try { c = t.can(); } catch (e) { /* still loading */ }
  $('hUndo').disabled = !c[0]; $('hRedo').disabled = !c[1];
}
$('hUndo').onclick = () => { UNDOS[tab].go(false); undoButtons(); };
$('hRedo').onclick = () => { UNDOS[tab].go(true); undoButtons(); };
setInterval(undoButtons, 250);
for (const [id, edge] of [['jLeft', 'right'], ['jSide', 'left'], ['aStates', 'right'], ['aSide', 'left'], ['aLib', 'left'], ['bLeft', 'right'], ['bSide', 'left'], ['tl', 'top'], ['asst', 'left']]) UI.resizable($(id), { key: id, edge, min: id === 'tl' ? 120 : 170 });
$('hPanels').onclick = () => { UI.resetPanels(); try { $('partsFrame').contentWindow.UI.resetPanels(); } catch (e) { /* not open */ } toast('Panels are back to their usual sizes.'); };
