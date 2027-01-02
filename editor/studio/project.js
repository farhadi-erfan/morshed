// The Project tab: settings, versions and history.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// ---- project settings (morshed.project.json): asked once for a new project, then ⓘ ----
async function projectForm({ first = false, focus = null } = {}) {
  const j = await (await fetch(U('/studio/project'))).json();
  const st = j.settings || {}, ai = { mode: 'harness', images: 'auto', provider: 'openai', harness: null, ...(st.ai || {}) };
  const req = ((st.views || {}).required || []).join(', ');
  const el = document.createElement('div'); el.className = 'pj';
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const opt = (v, cur, label) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`;
  const hs = j.harness;
  el.innerHTML = `
    ${first ? '<p>A few choices for this project. You can change all of them later in the Project tab.</p>' : ''}
    <label id="pjNameRow">Project name <input id="pjName" value="${esc(st.name || '')}" placeholder="${esc(j.folder || '')}"></label>
    <fieldset id="pjAI"><legend>Assistant</legend>
      <label><input type="radio" name="pjMode" value="harness"${ai.mode === 'harness' ? ' checked' : ''}> My agent (Claude Code, Codex or another), signed in with my own account</label>
      <label><input type="radio" name="pjMode" value="keys"${ai.mode === 'keys' ? ' checked' : ''}> API keys only (every message is a paid request)</label>
      <label><input type="radio" name="pjMode" value="none"${ai.mode === 'none' ? ' checked' : ''}> No AI: I draw, rig and animate by hand</label>
      <div id="pjHarness"><label>Which agent <select id="pjH">${hs.list.map((h) => opt(h.id, ai.harness || (hs.connected ? '' : 'claude'), `${h.label}${h.installed === true ? ' (installed)' : h.installed === false ? ' (not found)' : ''}`)).join('')}</select></label>
        <p class="hint" id="pjHState">${hs.connected ? `● Your agent is connected${hs.connected.client && hs.connected.client !== 'an agent' ? ` (${esc(hs.connected.client)})` : ''}.` : '○ Not connected yet.'}</p>
        <div class="row"${hs.connected ? ' hidden' : ''}><button class="b" type="button" id="pjCopyAsk">Copy the message for my agent</button><span class="hint">Paste it into your agent's chat. It connects by itself.</span></div>
        <details id="pjHow"><summary>${hs.connected ? 'Connect another agent' : 'See the message, or connect from a terminal'}</summary>
          <div class="row"><code id="pjAsk"></code></div>
          <p class="hint">Or run this once in a terminal, then ask your agent to watch the studio's tasks:</p>
          <div class="row"><code id="pjCmd"></code><button class="b" type="button" id="pjCopy">Copy</button></div>
        </details></div>
    </fieldset>
    <fieldset id="pjImg"><legend>Images (Generate)</legend>
      <label>Make images with <select id="pjImages">${opt('auto', ai.images, 'My agent if it can, otherwise my image key')}${opt('provider', ai.images, 'Always my image key')}${opt('none', ai.images, 'Nothing: I import images myself')}</select></label>
      <label>Image key for <select id="pjProv">${opt('openai', ai.provider, 'OpenAI (GPT Image)')}${opt('gemini', ai.provider, 'Google Gemini')}</select></label>
      <p class="hint" id="pjHNote"></p>
      <div id="pjKey"></div>
    </fieldset>
    <fieldset id="pjViews"><legend>Views</legend>
      <p class="hint">The views every character is drawn in: new characters start with them and Generate asks for them. Add one, and the characters you have get it too: a copy of their nearest view, to redraw in Parts.</p>
      <label>Start from <select id="pjSet">${Object.entries(j.viewSets || {}).map(([k, v]) => opt(k, j.viewSet, esc(v.label))).join('')}${opt('custom', j.viewSet, 'My own list')}</select></label>
      <table class="pjChars grid" id="pjViewRows"><thead><tr><th>Name</th><th>Kind</th><th></th></tr></thead><tbody></tbody></table>
      <div class="row" style="margin:4px 0 8px"><button class="b" type="button" id="pjAddView">+ Add a view</button></div>
      <details class="pjMore"${req ? ' open' : ''}><summary>Directions every character must have</summary>
      <label>Directions every character must have <input id="pjReq" value="${esc(req)}" placeholder="every view above" title="Camera directions, comma-separated: front, back, down, up, right, left, downRight… Empty: every view above. Characters, in Overview, says who lacks one"></label>
      </details>
    </fieldset>
    <details class="pjMore" id="pjAdv"${st.make ? ' open' : ''}><summary>Advanced</summary>
      <label>Build step <input id="pjMake" value="${esc(st.make || '')}" placeholder="none: the drawings make the rigs" title="Only if this project makes its rigs from the drawings with its own command. It runs after a character is drawn or imported, for that character."></label>
    </details>`;
  // The characters: a section of its own (they aren't settings: no Save).
  const chEl = document.createElement('section');
  const isProp = (n) => ((chars || []).find((c) => c.name === n) || {}).kind === 'prop';
  chEl.innerHTML = `<h2>Characters${j.check.some((c) => isProp(c.character)) ? ' and props' : ''}</h2><table class="pjChars grid"><tbody>${j.check.map((c) => `<tr data-n="${esc(c.character)}"><td><b>${esc(charLabel(c.character))}</b>${charLabel(c.character).toLowerCase() !== c.character.replace(/-/g, ' ') ? ` <span class="hint" title="Its key: what the app and the project's files use">${esc(c.character)}</span>` : ''}</td>${c.error ? `<td colspan="2" class="warn">can't load: ${esc(c.error)}</td>` : c.state ? `<td colspan="2" class="warn">${c.state === 'not-drawn' ? 'not drawn yet' : 'its rig isn\'t made'}: ${esc(c.note)}</td>` : `<td>${esc(c.views.join(', '))}</td><td class="${c.missing.length ? 'warn' : 'hint'}">${isProp(c.character) ? 'prop' : c.missing.length ? 'missing ' + esc(c.missing.join(', ')) : req ? 'all directions' : ''}</td>`}<td class="acts"><button class="b sm" type="button" data-ren="${esc(c.character)}">Rename…</button> <button class="b sm" type="button" data-ver="${esc(c.character)}">Versions</button> <button class="b sm danger" type="button" data-del="${esc(c.character)}">Delete…</button></td></tr>`).join('') || '<tr><td class="hint">No characters yet: + New character… in the list.</td></tr>'}</tbody></table>`;
  const $$ = (q) => el.querySelector(q);
  const viewsNow = () => JSON.stringify([views.filter((v) => v.name), $$('#pjReq').value.trim()]);
  const mode = () => (el.querySelector('input[name=pjMode]:checked') || {}).value;
  const keyRow = () => {
    const pv = $$('#pjProv').value, k = j.keys[pv];
    $$('#pjKey').innerHTML = k.set ? `<p class="hint">✓ ${k.name} is set for this project. <button class="b" type="button" id="pjKeyChange">Replace it…</button></p>` : `<p class="hint">No ${pv === 'openai' ? 'OpenAI' : 'Gemini'} key yet. Make one on their page (your account is billed per image), then paste it here. It's saved with this project, on this computer only, which git ignores, and never shown again.</p>`;
    if (!k.set || $$('#pjKeyChange')) {
      const box = document.createElement('div'); box.className = 'row'; if (k.set) box.style.display = 'none';
      box.innerHTML = `<button class="b" type="button" id="pjGet">Get a key ↗</button><input id="pjKeyIn" type="password" autocomplete="off" spellcheck="false" placeholder="Paste the key"><button class="b" type="button" id="pjSave">Save key</button>`;
      $$('#pjKey').append(box);
      if (k.set) $$('#pjKeyChange').onclick = () => { box.style.display = ''; $$('#pjKeyChange').hidden = true; $$('#pjKeyIn').focus(); };
      box.querySelector('#pjGet').onclick = () => window.open(k.page, '_blank', 'noopener');
      box.querySelector('#pjSave').onclick = async () => {
        const v = $$('#pjKeyIn').value; $$('#pjKeyIn').value = '';
        const r = await fetch(U('/studio/keys'), { method: 'POST', body: JSON.stringify({ provider: pv, value: v }) });
        if (!r.ok) return toast(await r.text());
        j.keys[pv].set = true; keyRow(); toast(`${keyWords(k.name).replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase())} saved for this project (never shared or committed).`);
      };
    }
  };
  const sync = () => {
    const m = mode(), h = hs.list.find((x) => x.id === $$('#pjH').value) || hs.list[0];
    $$('#pjHarness').hidden = m !== 'harness';
    $$('#pjCmd').textContent = h.connect; $$('#pjHNote').textContent = h.note;
    $$('#pjAsk').textContent = `Be the assistant for my Morshed studio${j.folder ? ` (project ${j.folder})` : ''}. If you don't have the Morshed MCP tools yet, add them with: ${h.connect} and reload your tools. Once connected, tell me so here in one line. Then keep checking morshed_agent_tasks: claim each task, post a short progress note (morshed_agent_progress) at least every couple of minutes and whenever you start a new step, and always finish it with morshed_agent_complete (your answer) or morshed_agent_fail (the reason) as your last step: the studio waits on that. Answer in the studio, not here, until I tell you to stop.`;
    $$('#pjImg').hidden = m === 'none';
    $$('#pjKey').hidden = $$('#pjImages').value === 'none' && m !== 'keys';
  };
  // The views: a set to start from, or the rows as edited.
  let views = (j.views || []).map((v) => ({ ...v }));
  const KINDS = ['front', 'quarter', 'side', 'back', 'down', 'up', 'downQuarter', 'upQuarter'];
  const KLABEL = { front: 'front (facing us)', quarter: 'three-quarter', side: 'side (profile; the other side mirrors it)', back: 'back', down: 'down (top-down, facing us)', up: 'up (top-down, from behind)', downQuarter: 'diagonal, facing us (top-down / isometric)', upQuarter: 'diagonal, from behind (top-down / isometric)' };
  const drawViews = () => {
    $$('#pjViewRows tbody').innerHTML = views.map((v, i) => `<tr><td><input data-vi="${i}" data-f="name" value="${esc(v.name)}" aria-label="View name" style="width:9em"></td><td><select data-vi="${i}" data-f="kind" aria-label="What the view shows">${KINDS.map((k) => opt(k, v.kind, KLABEL[k])).join('')}</select></td><td>${views.length > 1 ? `<button class="b sm" type="button" data-rm="${i}" title="Remove this view">Remove</button>` : ''}</td></tr>`).join('');
  };
  const setFromRows = () => { const hit = Object.entries(j.viewSets || {}).find(([, v]) => JSON.stringify(v.views) === JSON.stringify(views)); $$('#pjSet').value = hit ? hit[0] : 'custom'; };
  $$('#pjSet').addEventListener('change', () => { const set = (j.viewSets || {})[$$('#pjSet').value]; if (set) { views = set.views.map((v) => ({ ...v })); drawViews(); } });
  const edit = (e) => { const i = e.target.dataset.vi; if (i == null) return; views[i][e.target.dataset.f] = e.target.value.trim(); setFromRows(); };
  $$('#pjViewRows').addEventListener('input', edit);
  $$('#pjViewRows').addEventListener('change', edit);
  $$('#pjViewRows').addEventListener('click', (e) => { const i = e.target.dataset.rm; if (i == null) return; views.splice(+i, 1); drawViews(); setFromRows(); });
  $$('#pjAddView').onclick = () => { let n = 'view', k = 2; while (views.some((v) => v.name === n)) n = `view${k++}`; views.push({ name: n, kind: 'front' }); drawViews(); setFromRows(); };
  drawViews();
  el.addEventListener('change', sync);
  $$('#pjProv').addEventListener('change', keyRow);
  $$('#pjCopyAsk').onclick = () => navigator.clipboard.writeText($$('#pjAsk').textContent).then(() => toast('Copied: paste it into your agent.'));
  $$('#pjCopy').onclick = () => navigator.clipboard.writeText($$('#pjCmd').textContent).then(() => toast('Copied.'));
  // Rename: the name people see (its label); changing the key moves its folder, files and every use.
  chEl.addEventListener('click', async (e) => {
    const n = e.target.dataset && e.target.dataset.ren; if (!n) return;
    const v = await UI.form({ title: `Rename ${charLabel(n)}`, intro: 'The name is what the studio shows; you can use any text. The key is what the app and the project\u2019s files use: change it only if the app should call it something else too.', fields: [{ k: 'label', label: 'Name', value: charLabel(n) }, { k: 'key', label: 'Key', value: n, title: 'Lowercase letters, digits and -' }], ok: 'Rename', check: (x) => (!/^[a-z][a-z0-9-]{0,40}$/.test(x.key) ? 'The key: lowercase letters, digits and -, starting with a letter' : x.label.length > 40 ? 'The name: at most 40 characters' : null) });
    if (!v) return;
    const post = async (url, body) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json(); };
    try {
      let key = n;
      if (v.key !== n) {
        if (!(await UI.confirm(`Change the key to ${v.key}?`, `${charLabel(n)}'s folder, files and built art move to ${v.key}, and the project's scenarios, behaviors and settings follow. An app that loads its built art or plays it by ${n} has to be pointed at ${v.key}.`, { ok: 'Change the key' }))) return;
        await post(U('/studio/rekey'), { kind: 'character', key: n, to: v.key }); key = v.key;
      }
      if (v.label !== charLabel(n)) await post(U('/studio/labels'), { kind: 'character', key, label: v.label });
      await loadChars();
      if (cur && cur.name === n) await pickByName(key, tab);
      await show('project');
      toast(key !== n ? `${n} is ${key} now${v.label !== charLabel(n) ? `, shown as ${v.label}` : ''}. every tab follows.` : `Shown as ${v.label} now; the app still calls it ${n}.`);
    } catch (err) { toast(String(err.message || err)); }
  });
  chEl.addEventListener('click', async (e) => {
    const n = e.target.dataset && e.target.dataset.del; if (!n) return;
    if (!(await UI.confirm(`Delete ${n}?`, `${n} leaves the project. Its drawing, gallery and history move to the project's trash, where they can still be got back.`, { ok: 'Delete', danger: true }))) return;
    const r = await fetch(U('/studio/project/remove'), { method: 'POST', body: JSON.stringify({ character: n }) });
    if (!r.ok) return toast(await r.text());
    const x = await r.json(); e.target.closest('tr').remove();
    toast(`Deleted ${n}${x.moved ? `; its folder is in ${x.moved}` : ''}.`);
    await loadChars(); if (cur && cur.name === n) await pickByName((chars[0] || {}).name, tab);
  });
  keyRow(); sync();
  const collect = () => {
    const reqs = $$('#pjReq').value.split(',').map((x) => x.trim()).filter(Boolean);
    return { name: $$('#pjName').value.trim() || undefined, ai: { mode: mode(), harness: mode() === 'harness' ? $$('#pjH').value : null, images: $$('#pjImages').value, provider: $$('#pjProv').value }, views: { ...(st.views || {}), required: reqs.length ? reqs : undefined, drawn: views.filter((v) => v.name) }, make: $$('#pjMake').value.trim() || null };
  };
  setTimeout(() => { const f = focus === 'keys' ? $$('#pjKeyIn') || $$('#pjProv') : focus === 'ai' ? $$('#pjImages') : null; if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } }, 50);
  return { el, chEl, collect, j, viewsNow };
}
// Save project settings (morshed.project.json), asking first when the change has consequences.
async function saveProject(v, { quiet = false } = {}) {
  let r = await (await fetch(U('/studio/project'), { method: 'POST', body: JSON.stringify({ settings: v }) })).json();
  if (r.error) { toast(r.error); return null; }
  if (r.warnings && r.warnings.length && !r.saved) {
    if (!(await UI.confirm('Change the project settings?', r.warnings.join('\n\n'), { ok: 'Change them' }))) return null;
    r = await (await fetch(U('/studio/project'), { method: 'POST', body: JSON.stringify({ settings: v, confirm: true }) })).json();
  }
  if (r.saved) { if (!quiet) toast('Project settings saved.'); aiStatus(); projectName(); }
  return r.saved ? r : null;
}
async function projectDialog(o = {}) {
  const { el, collect } = await projectForm(o);
  const v = await UI.win({ title: o.first ? 'Set up this project' : 'Project settings', body: el, wide: true, buttons: [{ label: o.first ? 'Later' : 'Cancel', value: null }, { label: 'Save', value: collect, primary: true }] });
  if (v) await saveProject(v);
}
// The Project tab: one section at a time, listed on the left. What you change is saved as
// you change it; the views alone wait for Save, since every new character follows them.
const PROJECT_PANES = [['overview', 'Overview'], ['views', 'Views'], ['rules', 'Rules'], ['unplanned', 'Can\u2019t do yet'], ['assistant', 'Assistant and images'], ['controls', 'Variables']];
let PROJECT_AT = 'overview';
async function projectTab() {
  const box = $('pjPage');
  if (!box.firstChild) box.innerHTML = '<p class="hint">Loading…</p>';
  let f; try { f = await projectForm({}); } catch (e) { box.innerHTML = ''; return say(`Project settings didn't load: ${e.message}`, true); }
  const { el, chEl, collect, j, viewsNow } = f, q = (s) => el.querySelector(s);
  const nav = document.createElement('div'); nav.className = 'pjNav'; nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Project');
  nav.innerHTML = PROJECT_PANES.map(([k, t]) => `<button type="button" role="tab" id="pjTab-${k}" data-pane="${k}">${t}</button>`).join('');
  const main = document.createElement('div'); main.className = 'pjMain'; main.setAttribute('role', 'tabpanel');
  const head = document.createElement('h2'), rules = rulesSection(), missing = unplannedSection(), vars = variablesSection(j);
  // Each piece of the form, in its section.
  const IN = [[q('#pjNameRow'), 'overview'], [q('#pjAdv'), 'overview'], [q('#pjViews'), 'views'], [q('#pjAI'), 'assistant'], [q('#pjImg'), 'assistant'], [chEl, 'overview'], [rules, 'rules'], [missing, 'unplanned'], [vars, 'controls']];
  const ver = versionLine(); IN.push([ver, 'overview']);
  q('#pjNameRow').after(chEl); chEl.after(ver);
  const bar = document.createElement('div'); bar.className = 'row pjBar'; bar.hidden = true;
  bar.innerHTML = '<button class="b primary" type="button" data-v="save">Save views</button><button class="b" type="button" data-v="undo">Undo</button><span class="hint">New characters are drawn in these views. The ones you have get the new ones too, as a copy to redraw.</span>';
  q('#pjViews').append(bar);
  main.append(head, el, rules, missing, vars);
  const open = (k) => {
    PROJECT_AT = PROJECT_PANES.some(([p]) => p === k) ? k : 'overview';
    head.textContent = PROJECT_PANES.find(([p]) => p === PROJECT_AT)[1];
    main.setAttribute('aria-labelledby', `pjTab-${PROJECT_AT}`);
    nav.querySelectorAll('button').forEach((b) => { const on = b.dataset.pane === PROJECT_AT; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    IN.forEach(([x, p]) => x.classList.toggle('pjOff', p !== PROJECT_AT));
    el.classList.toggle('pjOff', !IN.some(([x, p]) => p === PROJECT_AT && el.contains(x)));
    main.scrollTop = 0;
  };
  nav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) open(b.dataset.pane); });
  nav.addEventListener('keydown', (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault();
    const at = PROJECT_PANES.findIndex(([p]) => p === PROJECT_AT); open(PROJECT_PANES[(at + d + PROJECT_PANES.length) % PROJECT_PANES.length][0]); nav.querySelector('[aria-selected=true]').focus();
  });
  let was = viewsNow();
  const changed = () => { bar.hidden = viewsNow() === was; };
  q('#pjViews').addEventListener('input', changed); q('#pjViews').addEventListener('change', changed); q('#pjViews').addEventListener('click', () => setTimeout(changed));
  bar.addEventListener('click', async (e) => {
    const v = e.target.dataset.v; if (!v) return; e.stopPropagation();
    if (v === 'undo') return projectTab();
    if (await saveProject({ views: collect().views })) { was = viewsNow(); changed(); D = null; projectTab(); }
  });
  // Everything else saves itself.
  el.addEventListener('change', async (e) => {
    if (q('#pjViews').contains(e.target) || e.target.id === 'pjKeyIn' || chEl.contains(e.target)) return;
    const { name, ai, make } = collect();
    if (await saveProject({ name: name || null, ai, make }, { quiet: true })) say('Saved.');
  });
  box.replaceChildren(nav, main); open(PROJECT_AT);
}
// The project's rules: what Morshed works out by itself, and what editing a character set.
// One list: a rule for everyone with its exceptions under it, then each character's own.
function rulesSection() {
  const sec = document.createElement('section'); sec.id = 'pjRules';
  let rules = null, busy = false;
  const sw = (r, label) => `<label class="rsw"><input type="checkbox" data-rule="${escH(r.id)}"${r.on ? ' checked' : ''} aria-label="${escH(label)}"><span>${r.on ? 'On' : 'Off'}</span></label>`;
  const row = (r) => {
    const own = rules.filter((x) => x.of === r.id), free = (r.fits || []).filter((n) => !r.except.includes(n));
    return `<div class="rrow"><div class="rw"><b>${escH(r.words)}</b><span class="hint">${escH(r.note || '')}</span>
      ${own.map((x) => `<div class="rex"><span>Except ${escH(charLabel(x.character))}</span>${sw(x, `${r.words}, for ${charLabel(x.character)}`)}<button class="lx" type="button" data-rmrule="${escH(x.id)}" aria-label="Remove the exception for ${escH(charLabel(x.character))}" title="${escH(charLabel(x.character))} follows the project again">\u00d7</button></div>`).join('')}</div>
      ${free.length ? `<button class="b sm" type="button" data-except="${escH(r.id)}" title="A different choice for one character">Except\u2026</button>` : ''}${sw(r, r.words)}</div>`;
  };
  const draw = () => {
    const mine = rules.filter((r) => r.character && !r.of), who = [...new Set(mine.map((r) => r.character))];
    sec.innerHTML = `<p class="hint">What Morshed works out by itself. Each rule is for every character, and one character can have an exception.</p>
      <div class="rlist">${rules.filter((r) => !r.character).map(row).join('')}</div>
      ${who.length ? `<h3>Set on one character</h3><p class="hint">These came from edits, and stay until you remove them.</p>${who.map((n) => `<div class="rlist"><div class="rwho">${escH(charLabel(n))}</div>${mine.filter((r) => r.character === n).map((r) => `<div class="rrow"><div class="rw"><b>${escH(r.words)}</b><span class="hint">${escH(r.note || '')}</span></div><button class="b sm" type="button" data-rmrule="${escH(r.id)}">Remove</button></div>`).join('')}</div>`).join('')}` : ''}`;
  };
  // A change is saved and built at once, so every tab has it.
  const act = async (body) => {
    if (busy) return; busy = true; sec.setAttribute('aria-busy', 'true');
    try {
      const j = await (await fetch(U('/studio/rules'), { method: 'POST', body: JSON.stringify(body) })).json(); if (j.error) throw new Error(j.error);
      rules = j.rules; draw();
      const one = /@(.+)$/.exec(body.id);
      await run('build', one ? { character: one[1] } : {}, async () => { D = null; }); if (cur) await reloadChar();
      try { const f = $('partsFrame').contentWindow; if (!f.eval('dirty')) f.location.reload(); } catch (e) { /* not open */ }
    } catch (e) { toast(e.message); if (rules) draw(); }
    busy = false; sec.removeAttribute('aria-busy');
  };
  sec.addEventListener('change', (e) => { if (e.target.dataset.rule) act({ id: e.target.dataset.rule, on: e.target.checked }); });
  sec.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.rmrule) return act({ id: t.dataset.rmrule, remove: true });
    const r = t.dataset.except && rules.find((x) => x.id === t.dataset.except); if (!r) return;
    const b = t.getBoundingClientRect();
    UI.menu(b.left, b.bottom + 4, r.fits.filter((n) => !r.except.includes(n)).map((n) => ({ label: `${r.on ? 'Off' : 'On'} for ${charLabel(n)}`, run: () => act({ id: `${r.id}@${n}`, on: !r.on }) })));
  });
  sec.innerHTML = '<p class="hint">Loading\u2026</p>';
  fetch(U('/studio/rules')).then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error); rules = j.rules; draw(); }).catch((e) => { sec.innerHTML = `<p class="hint">The rules didn't load: ${escH(e.message)}</p>`; });
  return sec;
}
// Can't do yet: what no tool of Morshed's could do, said by the assistant or noticed when
// something was changed by hand. You decide on each; the assistant hears it.
let UNPLANNED_DRAW = null;
function unplannedSection() {
  const sec = document.createElement('section'); sec.id = 'pjUnplanned';
  const SAID = { once: 'By hand, this once', add: 'To be added to Morshed', dropped: 'Dropped' };
  const row = (e) => `<div class="rrow"><div class="rw"><b>${escH(e.need)}</b><span class="hint">${[e.character ? escH(charLabel(e.character)) : '', e.by === 'noticed' ? 'Noticed' : e.by === 'agent' ? 'From the assistant' : 'From a command', new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }), e.times > 1 ? `${e.times} times` : ''].filter(Boolean).join(' \u00b7 ')}</span>
    ${e.why ? `<span class="hint">${escH(e.why)}</span>` : ''}${e.did ? `<span class="hint">Done meanwhile: ${escH(e.did)}</span>` : ''}</div>
    <div class="row">${e.state === 'open' ? `<button class="b sm" type="button" data-set="add" data-id="${e.id}" title="Opens a request on Morshed\u2019s page, filled in, for you to read and send">Ask for it</button>${e.by === 'noticed' ? `<button class="b sm" type="button" data-set="dropped" data-id="${e.id}">It\u2019s fine</button>` : `<button class="b sm" type="button" data-set="once" data-id="${e.id}" title="The assistant does it by hand, this once">By hand, once</button><button class="b sm" type="button" data-set="dropped" data-id="${e.id}">Drop</button>`}`
      : `<span class="hint">${SAID[e.state]}</span><button class="b sm" type="button" data-set="open" data-id="${e.id}">Undo</button>`}</div></div>`;
  let l = [];
  const draw = () => {
    const open = l.filter((e) => e.state === 'open'), done = l.filter((e) => e.state !== 'open');
    sec.innerHTML = `<p class="hint">Things the assistant needed for your project that Morshed can\u2019t do yet. For each, ask for it to be added to Morshed, or let the assistant do it by hand this once. Changes made outside Morshed are listed too. What you asked the assistant to do is in its chats, not here.</p>
      ${open.length ? `<div class="rlist">${open.map(row).join('')}</div>` : '<p>Nothing is waiting for you.</p>'}
      ${done.length ? `<h3>Decided</h3><div class="rlist">${done.map(row).join('')}</div>` : ''}`;
    const b = $('pjTab-unplanned'); if (b) b.textContent = `Can\u2019t do yet${open.length ? ` (${open.length})` : ''}`;
  };
  const load = async (o) => { const j = await (await fetch(U('/studio/unplanned'), o)).json(); if (j.error) throw new Error(j.error); l = j.list; draw(); };
  sec.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-set]'); if (!b) return;
    const e = l.find((x) => x.id === b.dataset.id);
    if (b.dataset.set === 'add') window.open(e.url, '_blank', 'noopener');
    try {
      await load({ method: 'POST', body: JSON.stringify({ id: e.id, state: b.dataset.set }) });
      // The assistant that asked carries on with your answer.
      if (b.dataset.set === 'once' && AI && AI.chat && AI.chat.kind === 'agent') { await asstOpen('any'); $('xChatIn').value = `Yes, do this by hand, this once: ${e.need}`; $('xChatSend').click(); }
    } catch (x) { toast(x.message); }
  });
  sec.innerHTML = '<p class="hint">Loading\u2026</p>';
  UNPLANNED_DRAW = () => load().catch((x) => { sec.innerHTML = `<p class="hint">The list didn't load: ${escH(x.message)}</p>`; });
  setTimeout(UNPLANNED_DRAW);
  return sec;
}
// Variables: the inputs the project's setup (and its kind of character) defines, each
// used in this project or not (kept as "inputs": {name: null}). Their names are what the
// game's code sets, so they show too, small.
const CONTROL_WORDS = { lookX: 'Look left and right', lookY: 'Look up and down', dir: 'Face left or right', talking: 'Talking', holding: 'Holding something', view: 'Which way it faces' };
function variablesSection(j) {
  const sec = document.createElement('section'); sec.id = 'pjControls';
  const dropped = { ...((j.settings || {}).inputs || {}) };
  const words = (v) => CONTROL_WORDS[v.name] || v.name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const KIND = { slider: 'A slider', switch: 'On or off', toggle: 'On or off', view: 'Picks the view' };
  const moves = (v) => { const l = [...new Set(v.parts.filter((n) => typeof D !== 'undefined' && D && D.labels && D.labels[n]).map((n) => labelOf(n).toLowerCase()))]; return l.length ? `, moves the ${l.slice(0, 4).join(', ')}` : ''; };
  const draw = () => {
    sec.innerHTML = `<p class="hint">What can change on a character while it plays: where it looks, which way it faces, whether it talks. Its behavior, a scenario or your own code sets them. Turn off the ones this project doesn't need.</p>` +
      (j.variables.length ? `<div class="rlist">${j.variables.map((v) => { const on = !(v.name in dropped); return `<div class="rrow"><div class="rw"><b>${escH(words(v))}</b><span class="hint">${KIND[v.kind] || 'A setting'}${escH(moves(v))}. In code: ${escH(v.name)}</span></div><label class="rsw"><input type="checkbox" data-var="${escH(v.name)}"${on ? ' checked' : ''} aria-label="${escH(words(v))}"><span>${on ? 'On' : 'Off'}</span></label></div>`; }).join('')}</div>` : '<p class="hint">This project has none.</p>');
  };
  sec.addEventListener('change', async (e) => {
    const n = e.target.dataset.var; if (!n) return;
    const next = { ...dropped }; if (e.target.checked) delete next[n]; else next[n] = null;
    sec.setAttribute('aria-busy', 'true');
    try {
      if (await saveProject({ inputs: next }, { quiet: true })) {
        for (const k of Object.keys(dropped)) delete dropped[k]; Object.assign(dropped, next);
        await run('build', {}, async () => { D = null; }); if (cur) await reloadChar();
      }
    } catch (err) { toast(err.message); }
    sec.removeAttribute('aria-busy'); draw();
  });
  draw();
  return sec;
}
window.projectDialog = projectDialog;
$('projBtn').onclick = () => show('project');
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-ver]'); if (b) versionsDialog(b.dataset.ver); });
$('hVersions').onclick = () => { if (cur) versionsDialog(cur.name); };
// A project kept as one file keeps every edit: the History window lists them.
$('hHistory').onclick = () => historyDialog();
fetch(U('/studio/history')).then((r) => r.json()).then((j) => { $('hHistory').hidden = !j.file; }).catch(() => { /* older server */ });
// An edit's pieces, in words: "stick: animations, joints; the scenario intro".
function editWords(paths) {
  const groups = new Map();
  const add = (k, w) => { if (!groups.has(k)) groups.set(k, new Set()); if (w) groups.get(k).add(w); };
  for (const f of paths) {
    let m;
    if ((m = /^characters\/([^/]+)\//.exec(f))) add(m[1], fileWord(f) === 'other files' ? 'its files' : fileWord(f));
    else if ((m = /^scenarios\/([^/.]+)/.exec(f))) add(`the scenario ${m[1]}`);
    else if (/^morshed\.project\.json$/.test(f)) add('project settings');
    else if (/^morshed\.config\.js$/.test(f)) add('the project\u2019s setup');
    else add('other project files');
  }
  const parts = [...groups].map(([k, ws]) => (ws.size ? `${k}: ${[...ws].join(', ')}` : k));
  return parts.length > 4 ? `${parts.slice(0, 4).join('; ')}; and ${parts.length - 4} more` : parts.join('; ');
}
async function historyDialog() {
  const el = document.createElement('div'); el.className = 'ver';
  const when = (at) => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  el.innerHTML = `<div class="hint">Every edit to this project, newest first. Undo takes back one edit (undo the undo to redo it). Go back here returns the whole project to just after that edit. Both are new edits, so you can undo them too.</div>
    <div class="vlist"><table class="grid"><tbody id="hRows"><tr><td class="hint">Loading\u2026</td></tr></tbody></table></div><div id="hOut" class="hint"></div>`;
  const q = (s) => el.querySelector(s);
  const load = async () => {
    const j = await (await fetch(U('/studio/history'))).json();
    q('#hRows').innerHTML = (j.edits || []).map((e, i) => `<tr data-id="${e.id}"><td class="num">${esc(when(e.at))}</td><td class="who">${esc(e.who[0].toUpperCase() + e.who.slice(1))}</td><td>${esc(editWords(e.paths))}</td>
      <td class="acts"><button class="b sm" data-undo="${e.id}" type="button">${e.by === 'undo' ? 'Redo' : 'Undo'}</button>${i ? ` <button class="b sm" data-back="${e.id}" type="button">Go back here\u2026</button>` : ''}</td></tr>`).join('') || '<tr><td class="hint">No edits yet.</td></tr>';
  };
  q('#hRows').onclick = async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const back = b.dataset.back;
    if (back && !(await UI.confirm('Take the whole project back?', 'Every character, scenario and setting goes back to how it was just after this edit. This is a new edit, so you can undo it.'))) return;
    b.disabled = true;
    try {
      const r = await fetch(U('/studio/history'), { method: 'POST', body: JSON.stringify(back ? { back: +back } : { undo: +b.dataset.undo }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.statusText);
      const d = j.data || {}, changed = d.undone || d.changed || [];
      q('#hOut').textContent = changed.length ? `Done: ${editWords(changed)}.${d.skipped && d.skipped.length ? ` Left as they are, since they changed again after it: ${editWords(d.skipped)}.` : ''} The studio follows in a moment.` : 'Nothing to change: it\u2019s already like that.';
      await load();
    } catch (e) { q('#hOut').textContent = `Couldn\u2019t do it: ${e.message}`; b.disabled = false; }
  };
  load().catch((e) => { q('#hRows').innerHTML = `<tr><td class="warn">${esc(e.message)}</td></tr>`; });
  await UI.win({ title: 'Project history', body: el, wide: true, buttons: [{ label: 'Close', value: true, primary: true, plain: true }] });
}

// A character's versions: click one to compare it (left) with now (right),
// shift-click a second to compare the two; restore one (what it replaces is
// saved first, so a restore can be undone); save one now with a note.
async function versionsDialog(name) {
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const call = async (args) => { const r = await fetch(U('/studio/versions'), { method: 'POST', body: JSON.stringify({ character: name, args }) }); const j = await r.json().catch(() => ({ error: r.statusText })); if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j; };
  const states = (() => { try { return (cur && cur.name === name && D && D.setup && Object.keys(D.setup.states)) || []; } catch (e) { return []; } })();
  const el = document.createElement('div'); el.className = 'ver';
  let list = [], A = null, B = 'now';
  const when = (at) => { const d = new Date(at); return isNaN(d) ? String(at) : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const byId = (id) => list.find((v) => v.id === id) || {};
  el.innerHTML = `
    <div class="hint">Click a version to see it (left) next to now (right). Shift-click a second one to compare those two.</div>
    <div class="vlist"><table class="grid"><tbody id="vRows"><tr><td class="hint">Loading…</td></tr></tbody></table></div>
    <div class="row">
      ${D && cur && cur.name === name && D.views.length > 1 ? `<label>View <select id="vView"><option value="">any</option>${D.views.map((v) => `<option value="${esc(v)}">${esc(viewLabel(v))}</option>`).join('')}</select></label>` : ''}
      <label>State <select id="vState">${states.map((s) => `<option>${esc(s)}</option>`).join('') || '<option value="">(the first)</option>'}</select></label>
      <label>Frame <input id="vFrame" type="number" min="0" value="0" style="width:64px"></label>
      <button class="b" id="vCompare" type="button">Compare</button>
      <button class="b" id="vRestore" type="button" disabled>Restore…</button>
      <span style="flex:1"></span>
      <button class="b" id="vSave" type="button">Save a version now…</button>
    </div>
    <div id="vOut"></div>`;
  const q = (s) => el.querySelector(s);
  // View: the states that play on it (or, for a character whose input picks the view, every state, shown on it).
  const played = (s) => ((D && D.states.find((x) => x.name === s)) || {}).view;
  const byInput = () => !!(D && viewInput());
  const fillStates = (all) => {
    const v = q('#vView') ? q('#vView').value : '';
    const list = v && !byInput() ? all.filter((s) => played(s) === v) : all;
    q('#vState').innerHTML = list.map((s) => `<option>${esc(s)}</option>`).join('') || (v ? `<option value="" disabled selected>none play on ${esc(viewLabel(v))}</option>` : '<option value="">(the first)</option>');
  };
  let ALL = states;
  if (q('#vView')) q('#vView').onchange = () => fillStates(ALL);
  const paint = () => {
    q('#vRows').innerHTML = list.length ? list.map((v) => `<tr data-id="${esc(v.id)}" class="${v.id === A ? 'sel-a' : v.id === B ? 'sel-b' : ''}" style="cursor:pointer"><td style="white-space:nowrap">${esc(when(v.at))}</td><td>${esc(v.note || (v.git ? 'a commit' : ''))}${v.auto ? '<span class="tag">auto</span>' : ''}${v.git ? '<span class="tag">git</span>' : ''}${v.current ? '<span class="tag">same as now</span>' : ''}</td><td class="hint" style="white-space:nowrap">${esc(v.by || '')}</td></tr>`).join('') : '<tr><td class="hint">No versions yet. One is saved before every agent edit, import and restore, or save one now.</td></tr>';
    q('#vRestore').disabled = !A;
    q('#vRestore').textContent = A ? `Restore ${when(byId(A).at)}…` : 'Restore…';
  };
  const load = async () => {
    const j = await call(['list']); list = j.data || [];
    const sel = q('#vState');
    if (j.states && j.states.length && sel.options.length <= 1) { ALL = j.states; fillStates(ALL); }
    paint();
  };
  const compare = async () => {
    if (!A) { q('#vOut').innerHTML = '<p class="hint">Pick a version first.</p>'; return; }
    q('#vOut').innerHTML = '<p class="hint">Drawing both…</p>';
    try {
      const st = q('#vState').value, fr = q('#vFrame').value || '0';
      const vv = q('#vView') ? q('#vView').value : '';
      const j = await call(['compare', A, B, ...(st ? ['--state', st] : []), '--frame', fr, ...(vv && byInput() ? ['--view', vv] : [])]);
      const lab = (id) => (id === 'now' ? 'now' : `${when(byId(id).at)}${byId(id).note ? ' · ' + byId(id).note : ''}`);
      const d = j.data.diff, files = [...d.changed, ...d.added.map((f) => '+' + f), ...d.removed.map((f) => '- ' + f)];
      q('#vOut').innerHTML = `<div class="pair">${j.images.map((b, i) => `<figure><img alt="" src="data:image/png;base64,${b}"><figcaption>${esc(lab(i ? B : A))}</figcaption></figure>`).join('')}</div>
        <p class="hint">${d.parts.length ? `Parts that differ: <b>${esc(d.parts.join(', '))}</b>. ` : ''}${files.length ? `Changed: ${esc(fileWords(files))}` : 'No differences.'}</p>`;
    } catch (e) { q('#vOut').innerHTML = `<p class="warn">Couldn't compare: ${esc(e.message)}</p>`; }
  };
  q('#vRows').onclick = (e) => { const tr = e.target.closest('tr[data-id]'); if (!tr) return; if (e.shiftKey && A && tr.dataset.id !== A) B = tr.dataset.id; else { A = tr.dataset.id; B = 'now'; } paint(); compare(); };
  q('#vCompare').onclick = compare;
  q('#vSave').onclick = async () => {
    const v = await UI.form({ title: `Save a version of ${name}`, fields: [{ k: 'note', label: 'A note: what this version is', value: '' }], ok: 'Save' });
    if (!v) return;
    try { toast((await call(['save', v.note])).text); await load(); } catch (e) { toast(e.message); }
  };
  q('#vRestore').onclick = async () => {
    const v = byId(A); if (!v.id) return;
    if (!(await UI.confirm(`Restore ${name} to ${when(v.at)}?`, `${name}'s drawing, parts, poses and behavior go back to this version${v.note ? ` (${v.note})` : ''}. What it is now is saved as a version first, so you can undo this. Its gallery stays as it is.`, { ok: 'Restore' }))) return;
    try {
      const r = await call(['restore', A]);
      toast(`${name} is back to ${when(v.at)}.`);
      await run('build', { character: name }, async () => { D = null; });
      A = null; await load();
      q('#vOut').innerHTML = `<p class="hint">${esc(name)} is back to ${esc(when(v.at))}${r.data && r.data.before ? ', and what it was just before is saved at the top of the list, so you can undo this' : ''}.</p>`;
    } catch (e) { toast(e.message); }
  };
  load().catch((e) => { q('#vRows').innerHTML = `<tr><td class="warn">${esc(e.message)}</td></tr>`; });
  await UI.win({ title: `${name}: versions`, body: el, wide: true, buttons: [{ label: 'Close', value: true, primary: true, plain: true }] });
}


// A picture was approved: a new character from it, unless it's for the one that's open.
// from: {character, pick} or {board}; `dir`: whose Generate it is. -> 'new', 'here' or null (neither).
async function approvedPicture({ from, src, dir = null }) {
  const who = (chars.find((c) => c.dir === dir) || {}).name || null;
  const b = document.createElement('div'); b.className = 'apwin';
  b.innerHTML = `<img src="${escH(src)}" alt="The picture"><div class="wform"><p>It gets its own drawing, parts and movements.${who ? ` ${escH(charLabel(who))} stays as it is.` : ''}</p><label class="wrow"><span>Name</span><input data-k="name" aria-label="Name" placeholder="Its name" spellcheck="false"></label></div>`;
  const key = (d) => d.querySelector('[data-k=name]').value.trim().toLowerCase().replace(/\s+/g, '-');
  const v = await UI.win({
    title: 'Make a new character from this picture?', body: b,
    buttons: [...(who ? [{ label: `Use it for ${charLabel(who)}`, value: 'here' }] : [{ label: 'Cancel', value: undefined }]), { label: 'Create character', primary: true, value: (d) => ({ name: key(d) }) }],
    check: (_, d) => (!key(d) ? 'Give it a name.' : !/^[a-z][a-z0-9-]*$/.test(key(d)) ? 'Use letters, digits and -, starting with a letter.' : chars.some((c) => c.name === key(d)) ? 'There\u2019s a character with that name already.' : null),
  });
  if (!v || v === 'here') return v || null;
  say('Creating\u2026');
  const r = await fetch(U('/studio/new-character'), { method: 'POST', body: JSON.stringify({ name: v.name, from }) });
  if (!r.ok) { say(await r.text(), true); return null; }
  const j = await r.json();
  await pickByName(j.name, 'generate'); say('');
  try { await frameReady($('genFrame'), cur.dir); $('genFrame').contentWindow.setView('chosen'); } catch (e) { /* it opens on the gallery */ }
  // It starts as the starter figure: drawing it from the picture is the next thing to ask for.
  if (AI && AI.chat && AI.chat.ready) { await asstOpen('any'); $('xChatIn').value = `Draw ${charLabel(j.name)} from the chosen picture.`; $('xChatIn').focus(); toast(`${charLabel(j.name)} is made. Send the message to have it drawn from the picture.`); }
  else toast(`${charLabel(j.name)} is made. Draw it over the picture in Parts.`);
  return 'new';
}
async function newCharacter() {
  let pv = [];
  try { pv = (await (await fetch(U('/studio/project'))).json()).views || []; } catch (e) { /* older server */ }
  const v = await UI.form({
    title: 'New character', ok: 'Create',
    intro: `Starts it as a simple figure you then reshape in Parts, or draw over a generated image, ${pv.length ? `drawn in the project's views (${pv.map((x) => x.name).join(', ')}: change them in the Project tab)` : 'with a front and a side view'}. Or ask the coordinator in the Assistant to create it and generate ideas for it.`,
    fields: [{ k: 'name', label: 'Name', placeholder: 'shir' }],
    check: ({ name }) => (/^[a-z][a-z0-9-]*$/.test(name.toLowerCase()) ? (chars.some((c) => c.name === name.toLowerCase()) ? 'There\'s a character with that name already.' : null) : 'Use lowercase letters, digits and -, starting with a letter.'),
  });
  if (!v) return;
  say('Creating…');
  const r = await fetch(U('/studio/new-character'), { method: 'POST', body: JSON.stringify({ name: v.name.toLowerCase() }) });
  if (!r.ok) return say(await r.text(), true);
  const j = await r.json();
  await pickByName(j.name, 'generate');
  say(`Created ${j.name}. Generate a reference for it here, or reshape it in Parts.`);
}
setInterval(refreshStatus, 15000);

// After every script on the page has run (the Behavior tab's comes after this one).
