// The studio page: shared helpers, the characters and the tabs.
// One of the studio page's scripts (studio.html loads them in order; they share their names).
// A file the studio heard about, as the thing it holds ("animations", not edits/poses.json).
const FILE_WORDS = [[/draw\.py$/, 'the drawing'], [/\/parts\/[^/]+\.svg$/, 'parts'], [/edits\/parts\/[^/]+\.svg$|edits\/parts\.json$/, 'part edits'], [/poses\.json$/, 'animations'], [/pivots\.json$/, 'joints'], [/labels\.json$/, 'layer names'], [/inputs\.json$/, 'inputs'], [/expressions\.json$/, 'expressions'], [/paint\.json$/, 'colours'], [/names\.json$/, 'renames'], [/views\.json$/, 'copied views'], [/\.rig\.json$/, 'the rig'], [/source\.json$|\.(png|jpe?g|webp)$/, 'images'], [/behaviou?r[^/]*\.json$/, 'behavior'], [/morshed\.config\.js$/, "the project's settings"], [/morshed\.project\.json$/, "the project's settings"], [/\.morshed\.js$/, 'the built art']];
const fileWord = (f) => { for (const [re, w] of FILE_WORDS) if (re.test(f)) return w; return 'other files'; };
const fileWords = (files) => [...new Set(files.map(fileWord))].join(', ');
const keyWords = (n) => (/OPENAI/.test(n || '') ? 'an OpenAI key' : /GEMINI/.test(n || '') ? 'a Gemini key' : 'a key');
const U = (p) => (window.MORSHED_BASE || '') + p; // under the studio's base path (morshed editor --base)

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NS = 'http://www.w3.org/2000/svg';
let chars = [], cur = null, D = null, tab = 'generate', version = 0;
// The project's config didn't load: a notice that stays (say() messages come and go).
let CONFIG_ERROR = null;
function configError(text) {
  CONFIG_ERROR = text;
  let n = $('configError');
  if (!n) { n = document.createElement('div'); n.id = 'configError'; n.setAttribute('role', 'alert'); document.querySelector('header').after(n); }
  n.textContent = text;
}
function say(t, err) { $('status').textContent = t || ''; $('status').title = t || ''; $('status').classList.toggle('err', !!err); }

// ---- characters and tabs ------------------------------------------------------
async function loadChars() {
  const r = await fetch(U('/studio/characters'));
  if (r.ok) chars = await r.json();
  else configError(await r.text());
  // Folders with a draw.py or a source record, for Generate, even without a config.
  const extra = await (await fetch(U('/source-dirs'))).json();
  for (const d of extra) if (!chars.some((c) => c.dir === d)) chars.push({ name: d.split('/').pop(), dir: d, noConfig: true });
  $('char').innerHTML = '';
  // Characters and props apart, when there are both.
  const groups = {};
  if (chars.some((c) => c.kind === 'prop')) for (const [k, l] of [['character', 'Characters'], ['prop', 'Props']]) { groups[k] = document.createElement('optgroup'); groups[k].label = l; if (k === 'prop' || chars.some((c) => c.kind !== 'prop')) $('char').append(groups[k]); }
  for (const c of chars) (groups[c.kind === 'prop' ? 'prop' : 'character'] || $('char')).append(new Option(c.noConfig ? `${c.dir.split('/').pop()} (${CONFIG_ERROR ? "settings didn't load" : 'not in the project yet'})` : !c.built && !c.draw ? `${c.label || c.name} (not drawn yet)` : c.label || c.name, c.dir));
  $('char').add(new Option('+ New character…', '__new'));
  $('char').add(new Option('+ New prop…', '__prop'));
  if (cur) $('char').value = cur.dir;
}
// Switch to a character by name (one just made: the list is reloaded first).
async function pickByName(name, toTab) {
  let c = chars.find((x) => x.name === name);
  if (!c) { await loadChars(); c = chars.find((x) => x.name === name); }
  if (!c) return null;
  if (toTab) tab = toTab;
  if (c !== cur) { $('char').value = c.dir; await pick(c); } else if (toTab) await show(toTab);
  return c;
}
// The project's name on the settings button: its saved name, else the folder's.
// Opened from morshed home: a way back to every project.
if (window.MORSHED_HOME) { $('homeBtn').href = window.MORSHED_HOME; $('homeBtn').hidden = false; }
async function projectName(j) {
  try { j = j || await (await fetch(U('/studio/project'))).json(); } catch (e) { return null; }
  const full = (j.settings && j.settings.name) || j.folder || '';
  $('projName').textContent = full.length > 18 ? full.slice(0, 17) + '…' : full;
  $('projBtn').title = (full ? full + ': p' : 'P') + 'roject settings: the assistant and image keys, the views every character is drawn in, and the characters';
  return j;
}
let EARLY = null;
async function boot() {
  aiStatus();
  await loadChars();
  // A project without settings yet: ask once (Later keeps asking on the next visit).
  try { if (!(await projectName()).exists) setTimeout(() => projectDialog({ first: true }), 300); } catch (e) { /* older server */ }
  if (!chars.length) return say('No characters here yet: choose + New character… in the list.', true);
  const [want, wantTab] = decodeURIComponent(location.hash.slice(1)).split('@');
  const c = chars.find((x) => x.dir === want || x.name === want) || chars[0];
  $('char').value = c.dir;
  tab = EARLY || (['moodboard', 'assets', 'generate', 'parts', 'rig', 'animate', 'behavior'].includes(wantTab) ? wantTab : 'generate');
  await pick(c);
}
async function pick(c) {
  cur = c; D = null;
  loadChats(); // its saved assistant chats, whichever tab is open
  refreshStatus();
  history.replaceState(null, '', `#${c.dir}@${tab}`);
  $('genFrame').src = U(`/source#${c.dir}`);
  $('partsFrame').src = c.parts ? U(`/parts#${c.dir}`) : 'about:blank';
  await show(tab);
}
$('char').onchange = () => {
  if ($('char').value === '__new') { $('char').value = cur ? cur.dir : ''; return newCharacter(); }
  if ($('char').value === '__prop') { $('char').value = cur ? cur.dir : ''; return newProp(); }
  pick(chars.find((c) => c.dir === $('char').value));
};
document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => show(b.dataset.tab)));
function partsTab() {
  const f = $('partsFrame');
  if (!cur.parts) {
    f.hidden = true;
    let m = $('partsEmpty');
    if (!m) { m = document.createElement('p'); m.id = 'partsEmpty'; m.className = 'empty'; f.after(m); }
    m.hidden = false;
    if (!cur.built && !cur.draw && !cur.noConfig) {
      m.innerHTML = `<b>${esc(cur.name)} isn't drawn for this project yet.</b> Its references (in Generate) may include a drawing for another setup to work from. <button class="b primary" type="button" id="startDraw">Start a drawing</button> writes Morshed's starter for this project's setup, or ask the assistant.`;
      $('startDraw').onclick = async () => {
        say('Drawing a starter…');
        const r = await fetch(U('/studio/project/start'), { method: 'POST', body: JSON.stringify({ character: cur.name }) });
        if (!r.ok) return say(await r.text(), true);
        const j = await r.json();
        await loadChars(); await pick(chars.find((x) => x.name === j.name) || cur);
        say(j.notes && j.notes.length ? j.notes.join(' ') : `Drew a starter for ${j.name}.`, !!(j.notes && j.notes.length));
      };
      return;
    }
    m.innerHTML = `No parts for this character yet: <button class="b primary" type="button" id="emptyDraw">From drawing</button> makes them from its drawing.`;
    $('emptyDraw').disabled = !cur.draw; $('emptyDraw').onclick = () => fromDrawing();
  } else { f.hidden = false; if ($('partsEmpty')) $('partsEmpty').hidden = true; }
}
async function show(name) {
  if (!$('tab-' + name)) return; // a tab that's gone (an old link, an older agent)
  if (!cur) { EARLY = name; return; } // clicked before the characters are in: opened by boot
  tab = name;
  history.replaceState(null, '', `#${cur.dir}@${tab}`);
  document.querySelectorAll('nav button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === name); if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + name));
  // The assistant follows the tab (Rig works on parts).
  if (!$('asst').hidden && AREA_OF[name] && AREA !== 'any' && AREA !== AREA_OF[name]) setArea(AREA_OF[name], { focus: false, follow: false });
  if (name === 'generate') return say('');
  if (name === 'project') { projectTab(); return say(''); }
  moodAbout();
  if (name === 'moodboard') { say(''); return moodboardTab(); }
  if (name === 'assets') { say(''); return assetsTab(); }
  if (name === 'parts') { partsTab(); if (seenView()) partsView(seenView()); return say(''); }
  if (name === 'behavior') return behaviorTab();
  // Scenarios are the project's, not one character's: the page loads once, and catches up when the tab comes back.
  if (name === 'scenarios') { const f = $('scFrame'); if (!f.src || f.src === 'about:blank') f.src = U('/scenarios'); else { try { f.contentWindow.refresh(); } catch (e) { /* still loading */ } } return say(''); }
  if (cur.noConfig) { say(CONFIG_ERROR ? `The project's settings didn't load, so ${cur.dir.split('/').pop()} can't be rigged or animated here (see the notice at the top).` : `${cur.dir.split('/').pop()} isn't in the project yet: add it in the Project tab to rig and animate it.`, true); return; }
  if (!cur.built && !cur.draw) return say(`${cur.name} isn't drawn for this project yet: start a drawing in the Parts tab, or ask the assistant.`, true);
  if (!D) await loadChar();
  if (D && name === 'rig') joints();
  if (D && name === 'animate') animate();
}
async function loadChar() {
  say('Loading…');
  const r = await fetch(U(`/studio/${encodeURIComponent(cur.name)}`));
  if (!r.ok) { D = null; return say(await r.text(), true); }
  D = await r.json(); aliasKeys(D); version++;
  if (typeof LIB !== 'undefined' && LIB.open) libViews();
  say('');
  loadChats();
}

// A puppet of the art the server built (with the edits). Each rebuild gets its
// own style element, and the old one goes.
function puppet(el, opts = {}) {
  const art = { ...D.art, meta: { ...D.art.meta, name: `${D.art.meta.name}#${++version}` } }; // its own style element
  const before = new Set(document.querySelectorAll('style'));
  el.innerHTML = '';
  const p = morshed.puppet(el, art, { blendMs: 0, ...opts });
  const added = [...document.querySelectorAll('style')].filter((s) => !before.has(s));
  for (const s of added) s.dataset.rk = D.name;
  for (const s of document.querySelectorAll(`style[data-rk="${CSS.escape(D.name)}"]`)) if (!added.includes(s) && !s.dataset.keep) s.remove();
  return p;
}
const viewInput = () => Object.entries(D.art.meta.inputs).find(([, d]) => d.views);
