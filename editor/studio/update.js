// The Update button: shown when a newer Morshed is out than this project's own
// (js/lib/selfupdate.js) or than the desktop app (desktop/main.js). One click brings both.
let UPD = { project: null, app: null };
async function updateCheck(now) {
  const APP = window.morshedDesktop;
  const [project, app] = await Promise.all([
    fetch(U(`/studio/update${now ? '?now=1' : ''}`)).then(async (r) => (r.ok ? r.json() : Promise.reject(new Error(await r.text())))),
    APP && APP.version ? APP.version() : null,
  ]);
  UPD = { project, app }; paintUpdate();
  return UPD;
}
const updateTo = () => { const v = [UPD.project, UPD.app].filter((x) => x && x.can).map((x) => x.newest); return v.length ? v.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop() : null; };
function paintUpdate() {
  const to = updateTo(), b = $('hUpdate');
  b.hidden = !to; if (to) b.title = `Morshed ${to} is out. Update to it.`;
}
const tell = (title, text) => { const d = document.createElement('p'); d.textContent = text; return UI.win({ title, body: d, buttons: [{ label: 'OK', value: true, primary: true }] }); };
async function updateNow() {
  const to = updateTo(); if (!to) return;
  const why = unsavedHere(true);
  if (why) return UI.toast(`Save first: ${why}.`);
  if (agentWorks()) return UI.toast('The assistant is working. Update when it\u2019s done.');
  const p = UPD.project && UPD.project.can, a = UPD.app && UPD.app.can;
  const have = [p && `This project has ${UPD.project.version}.`, a && `The app has ${UPD.app.version}.`].filter(Boolean).join(' ');
  if (!(await UI.confirm(`Update Morshed to ${to}?`, `${have} It takes up to a minute, then ${a ? 'the app opens again' : 'the studio comes back'} where you are. Your characters and animations stay as they are.`, { ok: 'Update', cancel: 'Not now' }))) return;
  const b = $('hUpdate'); b.disabled = true; b.textContent = 'Updating\u2026'; working('update', 'Updating Morshed\u2026');
  const still = setInterval(() => working('update', 'Updating Morshed\u2026'), 30000);
  try {
    if (p) {
      const r = await fetch(U('/studio/update'), { method: 'POST' });
      if (!r.ok) throw new Error(await r.text());
      const j = await r.json();
      if (!j.built) await tell('Updated, but one thing needs a look', `Morshed ${j.version} is in, but it couldn\u2019t bring every character up to date. The log (Built, at the top) says which.`);
      if (!j.again && !a) { await tell('Morshed is updated', `Close Morshed and start it again to use ${j.version}.`); UPD.project = { ...j, can: false }; return; }
      if (!a) { // the project's studio starts again on the new one
        for (let i = 0; i < 60; i++) {
          await new Promise((ok) => setTimeout(ok, 700));
          const v = await fetch(U('/studio/update')).then((x) => x.json()).catch(() => null);
          if (v && v.version === j.version) { UPD.project = { ...v, can: false }; startAgain(); return; }
        }
        throw new Error('The studio didn\u2019t come back by itself. Close this project and open it again.');
      }
    }
    if (a) { const no = await window.morshedDesktop.update(); if (no) throw new Error(no); }
  } catch (e) { tell('Updating didn\u2019t work', e.message); }
  finally { clearInterval(still); working('update'); b.disabled = false; b.textContent = 'Update'; paintUpdate(); }
}
$('hUpdate').onclick = updateNow;
// The Project tab's line: which Morshed runs, and a way to look for a newer one now.
function versionLine() {
  const el = document.createElement('div'); el.className = 'row pjVersion';
  const show = (note = '') => {
    const v = (UPD.project && UPD.project.version) || '', app = UPD.app && UPD.app.version !== v ? ` The app has ${UPD.app.version}.` : '', to = updateTo();
    el.innerHTML = `<span>Morshed ${escH(v)}.${escH(app)}</span> <button class="b" type="button">${to ? `Update to ${escH(to)}` : 'Check for updates'}</button> <span class="hint" role="status">${escH(note)}</span>`;
    el.querySelector('button').onclick = async (e) => {
      if (updateTo()) return updateNow();
      e.target.disabled = true;
      try { const s = await updateCheck(true); show(updateTo() ? '' : (s.project.newest || (s.app && s.app.newest)) ? 'You have the newest one.' : 'This one isn\u2019t updated from here.'); } catch (x) { show(x.message); }
    };
  };
  show(); if (!UPD.project) updateCheck().then(() => show(), () => show());
  return el;
}
setTimeout(() => updateCheck().catch(() => { /* offline: looked for again next time */ }), 1500);
