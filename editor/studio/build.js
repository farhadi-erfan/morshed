// The Build tab and the project steps the server runs.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- the toolbar: rigkit's project steps, run by the studio's server ------------
// What's going on behind the scenes (a save, a redraw, a build), shown in the header until it's done.
const WORK = new Map(); // what -> {text, at}
function working(what, text) { if (text) WORK.set(what, { text, at: Date.now() }); else if (!WORK.delete(what)) return; paintWork(); }
function paintWork() {
  for (const [k, v] of WORK) if (Date.now() - v.at > 120000) WORK.delete(k); // never stuck
  const last = [...WORK.values()].pop(), h = $('hWork');
  h.hidden = !last; $('hStatus').hidden = !!last || !cur || !!cur.noConfig;
  if (last) { h.querySelector('b').textContent = last.text; h.title = [...WORK.values()].map((v) => v.text).join('\n'); }
}
setInterval(() => { if (WORK.size) paintWork(); }, 5000);
let STATUS = {};
async function refreshStatus() {
  const r = await fetch(U('/studio/status'));
  if (!r.ok) return;
  const st = await r.json();
  STATUS = st.characters; PROJECT = st;
  // The header: this character's art (and the project's outputs) up to date?
  const h = $('hStatus');
  const mine = cur && !cur.noConfig ? STATUS[cur.name] || { ok: true, problems: [] } : null;
  const others = chars.filter((c) => !c.noConfig && c !== cur && STATUS[c.name] && !STATUS[c.name].ok).length + (st.projectOk ? 0 : 1);
  h.hidden = !mine;
  if (mine) {
    const ok = mine.ok && !others;
    h.className = 'b' + (mine.ok ? '' : ' primary');
    h.textContent = mine.ok ? 'Built ✓' : 'Build';
    h.title = (!mine.ok ? `Build ${cur.name}: its art is behind its edits:\n` + mine.problems.join('\n') : `${cur.name}'s art is up to date (Build again anyway)`) + (others ? `\n${others} other output${others > 1 ? 's' : ''} need Build: the Build tab has them all` : '');
    void ok;
  }
  paintWork();
  buildCards();
  const has = cur && !cur.noConfig;
  $('tBuild').disabled = !has; $('tRive').disabled = !has;
  // The Rive export is a fallback: shown only where the project opted in (rive: true).
  $('tRive').hidden = !(has && cur.rive);
  $('tBuildName').textContent = has ? cur.name : '';
  $('tDraw').disabled = !(has && cur.draw); $('tPreview').disabled = !(has && cur.draw);
  $('tDraw').title = has && cur.draw ? 'Redraw this character from its drawing code and refresh its parts' : 'This character has no drawing code to run';
}
let PROJECT = null;
$('hStatus').onclick = () => { if (cur && !cur.noConfig) run('build', { character: cur.name }, reloadChar); };
// A short note that fades.
const toast = (text) => UI.toast(text);
// The Build tab: a card per character and one for the project.
function buildCards() {
  const box = $('bCards'); if (!box) return;
  box.innerHTML = '';
  const row = (r) => {
    const d = document.createElement('div'); d.className = 'brow';
    d.innerHTML = `<span>${r.problem ? '●' : r.note ? '·' : '✓'}</span><span>${esc(r.what)}</span>${r.problem ? `<span class="p">${esc(r.problem)}</span>` : ''}${r.note ? `<span class="n">${esc(r.note)}</span>` : ''}`;
    d.firstChild.style.color = r.problem ? 'var(--warn)' : r.note ? 'var(--muted)' : 'var(--ok)';
    return d;
  };
  const card = (title, ok, rows, c) => {
    const k = document.createElement('div'); k.className = 'bcard' + (c && cur && c.name === cur.name ? ' cur' : '');
    const h = document.createElement('h3');
    h.innerHTML = `${esc(title)} <span class="badge ${ok ? 'ok' : 'stale'}">${ok ? 'up to date' : 'needs Build'}</span>`;
    if (c) {
      const b = document.createElement('button'); b.className = 'b sm'; b.textContent = 'Build'; b.title = `Build ${c.name}`;
      b.onclick = () => run('build', { character: c.name }, reloadChar);
      h.append(b);
      h.style.cursor = 'pointer'; h.title = `Switch to ${c.name}`;
      h.onclick = (ev) => { if (ev.target === b) return; $('char').value = c.dir; pick(c); };
    }
    k.append(h);
    // Problems first, then notes, then what's fine.
    for (const r of [...rows].sort((a, b) => (b.problem ? 2 : b.note ? 1 : 0) - (a.problem ? 2 : a.note ? 1 : 0))) k.append(row(r));
    if (!rows.length) k.append(Object.assign(document.createElement('div'), { className: 'hint', textContent: 'Nothing to check.' }));
    box.append(k);
  };
  for (const c of chars.filter((x) => !x.noConfig)) {
    const s = STATUS[c.name] || { ok: true, rows: [] };
    card(c.name, s.ok, s.rows || [], c);
  }
  if (PROJECT && PROJECT.project.length) card('Project: runtime and behaviors', PROJECT.projectOk, PROJECT.project, null);
  const list = chars.filter((x) => !x.noConfig), stale = list.filter((c) => STATUS[c.name] && !STATUS[c.name].ok).length + (PROJECT && PROJECT.project.length && !PROJECT.projectOk ? 1 : 0);
  $('bSum').textContent = stale ? `· ${stale} need${stale === 1 ? 's' : ''} Build` : `· all ${list.length} up to date`;
}
// The "?" window: what this tab checks (it was standing text), and the command behind each button.
function buildHelp() {
  UI.shortcuts('Build: what it checks, and the buttons', [
    'Status',
    ['What is up to date', "each character's art (and its copy in the app), the player and the behaviors"], ['needs Build', 'something it reads changed after it was built: Build brings it up to date'], ['Click a card\'s name', 'switch to that character'],
    'The buttons',
    ['Build', "this character's animated art"], ['Build all', 'every character, the player and the behaviors'], ['From drawing', 'redraw from the drawing code and refresh the parts'], ['Previews', 'pictures of the drawing beside its reference, and every view at game size'], ['New character…', 'start a new character'],
    'Keys',
    ['?', 'this list'],
  ]);
}
$('buildHelp').onclick = buildHelp;
$('logClear').onclick = () => { $('log').textContent = 'Nothing run yet: Build and the other buttons above write what they did here.'; $('log').classList.add('idle'); };
addEventListener('keydown', (e) => { if (tab === 'build' && e.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); buildHelp(); } });
// Run one step; the log shows as it goes, and the page catches up after.
async function run(step, extra = {}, after) {
  const r = await fetch(U('/studio/run'), { method: 'POST', body: JSON.stringify({ step, ...extra }) });
  if (!r.ok) return say(await r.text(), true);
  const { job, label } = await r.json();
  working('job' + job, step === 'build' ? `Updating ${extra.character ? charLabel(extra.character) : 'every character'} in every tab…` : `${label}…`);
  try {
  $('bJobs').textContent = `${label}…`;
  $('log').textContent = `${label}…\n`; $('log').classList.remove('idle');
  for (;;) {
    await new Promise((ok) => setTimeout(ok, 400));
    const j = await (await fetch(U(`/studio/job/${job}`))).json();
    $('log').textContent = j.log; $('log').scrollTop = $('log').scrollHeight;
    if (j.done) {
      $('bJobs').textContent = '';
      await refreshStatus();
      if (after && j.code === 0) await after();
      say(j.code === 0 ? `${label}: done.` : `${label} failed (exit ${j.code}): see the log in the Build tab.`, j.code !== 0);
      return j.code === 0;
    }
  }
  } finally { working('job' + job); }
}
const reloadChar = async () => { D = null; await show(tab); };
$('tBuild').onclick = () => run('build', { character: cur.name }, reloadChar);
$('tBuildAll').onclick = () => run('build', {}, reloadChar);
$('tDraw').onclick = () => run('draw', { character: cur.name, flags: ['--parts'] }, async () => {
  chars = chars.map((c) => (c.name === cur.name ? { ...c, parts: true } : c)); cur = chars.find((c) => c.name === cur.name);
  $('partsFrame').src = U(`/parts#${cur.dir}`); await reloadChar();
});
$('tPreview').onclick = () => run('draw', { character: cur.name, flags: ['--preview', '--turn'] }, showPreviews);
async function showPreviews() {
  const list = await (await fetch(U(`/studio/previews/${encodeURIComponent(cur.name)}`))).json();
  const b = document.createElement('div'); b.className = 'previews';
  b.innerHTML = list.map((p) => `<figure><img src="${U(p.url)}?t=${p.at}" alt="${esc(p.name)}"><figcaption class="hint">${esc(p.name)}</figcaption></figure>`).join('') || '<p class="hint">No preview images.</p>';
  UI.win({ title: `Previews of ${cur.name}`, body: b, wide: true, buttons: [{ label: 'Close', value: true, primary: true, plain: true }] });
}
$('tRive').onclick = async () => {
  const st = await (await fetch(U('/studio/rive-status'))).json();
  const b = document.createElement('div'); b.style.whiteSpace = 'normal';
  b.innerHTML = `<p>The animated SVG is what web pages and desktop apps play. A <code>.riv</code> is for native or mobile runtimes, or for handing the character to an animator in the Rive editor.</p>
    ${!st.installed ? '<p class="warn">The Rive CLI isn\'t installed. Install it (rive.app/docs/cli) and sign in to export.</p>'
      : st.ok ? `<p>Rive CLI: signed in as <b>${esc(st.who.split(' ')[0])}</b>.</p>`
      : `<p class="warn">The Rive CLI isn't signed in. Open a terminal and run <code>rive login</code> yourself: the studio never signs in for you. Then come back here.</p>`}
    <p class="warn">Each export publishes the <code>.riv</code> with your Rive account, which uses your monthly publish allowance (the Free plan allows 50 a month, and adds Rive's watermark).</p>`;
  const go = await UI.win({ title: 'Export to Rive (optional)', body: b, wide: true, buttons: st.ok
    ? [{ label: 'Cancel', value: undefined }, { label: 'Export every character', value: 'all' }, { label: `Export ${cur.name}`, value: 'one', primary: true }]
    : [{ label: 'Close', value: undefined, primary: true, plain: true }] });
  if (go === 'one') run('rive', { character: cur.name }, reloadChar);
  if (go === 'all') run('rive', {}, reloadChar);
};
$('tNew').onclick = () => newCharacter();
