// The studio's theme and stage colour, per browser (localStorage), loaded in
// the <head> of every studio page so there's no flash of the wrong theme.
//   morshed-theme: system (default) | light | dark  -> html[data-theme] light | dark
//   morshed-stage: light (default) | dark | checker -> html[data-stage]
// A change in one page (the header's pickers) reaches the others, the Parts
// and Generate frames included, through the storage event; pages that draw on
// a canvas listen for 'morshed-theme' on window to redraw.
(function () {
  'use strict';
  // What this browser remembers moved to the new name once.
  try {
    for (const k of Object.keys(localStorage)) if (/^rigkit[-.]/.test(k)) { const now = k.replace('rigkit', 'morshed'); if (localStorage.getItem(now) == null) localStorage.setItem(now, localStorage.getItem(k)); localStorage.removeItem(k); }
  } catch (e) { /* private window */ }
  const THEMES = ['system', 'light', 'dark'];
  const STAGES = ['light', 'dark', 'checker'];
  const get = (k, all, def) => { try { const v = localStorage.getItem(k); return all.includes(v) ? v : def; } catch (e) { return def; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window: this page only */ } };
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const root = document.documentElement;
  let pref = get('morshed-theme', THEMES, 'system');
  let stage = get('morshed-stage', STAGES, 'light');
  function apply() {
    const theme = pref === 'system' ? (mq && mq.matches ? 'dark' : 'light') : pref;
    const changed = root.dataset.theme !== theme || root.dataset.stage !== stage;
    root.dataset.theme = theme;
    root.dataset.themePref = pref;
    root.dataset.stage = stage;
    document.querySelectorAll('select[data-theme-pick]').forEach((s) => { s.value = s.dataset.themePick === 'stage' ? stage : pref; });
    if (changed) window.dispatchEvent(new CustomEvent('morshed-theme', { detail: { theme, pref, stage } }));
  }
  if (mq) (mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply));
  window.addEventListener('storage', (e) => {
    if (e.key === 'morshed-theme') pref = get('morshed-theme', THEMES, 'system');
    else if (e.key === 'morshed-stage') stage = get('morshed-stage', STAGES, 'light');
    else return;
    apply();
  });
  // A CSS colour of the current theme (for canvas drawing): MorshedTheme.color('--stage').
  const color = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  function set(kind, v) {
    if (kind === 'stage' && STAGES.includes(v)) { stage = v; put('morshed-stage', v); }
    else if (kind === 'theme' && THEMES.includes(v)) { pref = v; put('morshed-theme', v); }
    apply();
  }
  // <select data-theme-pick="theme|stage"> anywhere in the page: filled and wired.
  function wire() {
    document.querySelectorAll('select[data-theme-pick]').forEach((s) => {
      if (s.dataset.wired) return;
      s.dataset.wired = '1';
      const kind = s.dataset.themePick;
      const opts = kind === 'stage' ? STAGES : THEMES;
      s.innerHTML = opts.map((o) => `<option value="${o}">${o[0].toUpperCase() + o.slice(1)}</option>`).join('');
      s.onchange = () => set(kind, s.value);
    });
    apply();
  }
  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  window.MorshedTheme = { set, color, wire, get theme() { return root.dataset.theme; }, get pref() { return pref; }, get stage() { return stage; } };
})();
