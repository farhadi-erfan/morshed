// The studio's shared controls (editor/ui.css styles them): hot text (drag to
// scrub, click to type, as in After Effects), toasts, windows (one style for
// every dialog: a title bar, a body, buttons; Esc cancels, Enter takes the
// primary button, focus stays inside) and a tab's "?" shortcuts list.
// Every studio page loads it after theme.js; it sets window.UI.
'use strict';
(function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v) => String(+(+v).toFixed(2));

  // ---- hot text -------------------------------------------------------------------------
  // o: { value(h) -> number, step(h) -> number, set(h, v), clamp?(h, v) -> v,
  //      fmt?(v) -> text, cancel?(h) (a typed value dropped: redraw) }
  // Drag left/right to scrub (Shift x10, Alt x0.1); a click types a number in.
  function scrub(ev, h, o) {
    const f = o.fmt || fmt;
    const x0 = ev.clientX, v0 = o.value(h), st = o.step(h);
    let v = v0, dragging = false;
    h.setPointerCapture(ev.pointerId);
    h.onpointermove = (e) => {
      const dx = e.clientX - x0;
      if (!dragging && Math.abs(dx) < 3) return;
      dragging = true; h.classList.add('drag');
      v = +(v0 + dx * st * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)).toFixed(3);
      if (o.clamp) v = o.clamp(h, v);
      h.textContent = f(v);
      if (o.live) o.live(h, v);
    };
    h.onpointerup = () => { h.onpointermove = h.onpointerup = null; h.classList.remove('drag'); if (dragging) o.set(h, v); else typeIn(h, o); };
  }
  function typeIn(h, o) {
    const f = o.fmt || fmt;
    const v0 = o.value(h), inp = document.createElement('input');
    inp.type = 'number'; inp.step = 'any'; inp.className = 'hotin'; inp.value = f(v0);
    if (h.getAttribute('aria-label')) inp.setAttribute('aria-label', h.getAttribute('aria-label'));
    h.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const fin = (ok) => {
      if (done) return; done = true;
      let v = +inp.value;
      if (ok && inp.value.trim() !== '' && Number.isFinite(v) && v !== v0) { if (o.clamp) v = o.clamp(h, v); inp.replaceWith(h); o.set(h, v); }
      else { if (inp.isConnected) inp.replaceWith(h); if (o.cancel) o.cancel(h); }
    };
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); };
    inp.onblur = () => fin(true);
  }
  // One listener for every .hot in root: pointer to scrub, Enter/Space to type.
  function wireHot(root, o) {
    root.addEventListener('pointerdown', (ev) => { const h = ev.target.closest('.hot'); if (h && root.contains(h)) { ev.preventDefault(); scrub(ev, h, o); } });
    root.addEventListener('keydown', (ev) => { const h = ev.target.closest('.hot'); if (h && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); typeIn(h, o); } });
  }
  // A hot value's markup: <span class="hot" ...data>text</span>.
  function hot(v, data = {}, label = '', f = fmt) {
    const d = Object.entries(data).map(([k, x]) => ` data-${k}="${esc(x)}"`).join('');
    return `<span class="hot" tabindex="0" role="spinbutton" aria-label="${esc(label)}"${d}>${esc(f(v))}</span>`;
  }

  // ---- toasts ---------------------------------------------------------------------------
  function toast(text) {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.append(box); }
    // The same words again (many quick edits): the one on screen stays longer. At most four show.
    let t = [...box.children].find((x) => x.textContent === text);
    if (t) { for (const id of t.timers) clearTimeout(id); t.classList.remove('out'); } else {
      t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
      box.append(t);
      while (box.children.length > 4) { for (const id of box.firstChild.timers) clearTimeout(id); box.firstChild.remove(); }
    }
    t.timers = [setTimeout(() => t.classList.add('out'), 4000), setTimeout(() => t.remove(), 4700)];
  }

  // ---- windows --------------------------------------------------------------------------
  // win({title, body (text or a Node), buttons: [{label, value, primary, danger, plain}], wide, check})
  // plain: the default button (Enter) drawn as a plain one, for a window whose
  // only button is Close: closing is not the action that moves the work on.
  // -> Promise of the button's value (undefined on Esc / the close button).
  // check(value, dialog): before the primary button closes the window; a string
  // keeps it open and shows as the window's error line.
  function win({ title = '', body = '', buttons = [{ label: 'OK', value: true, primary: true }], wide = false, check = null } = {}) {
    const back = document.activeElement;
    const d = document.createElement('dialog'); d.className = 'win' + (wide ? ' wide' : '');
    d.innerHTML = `<div class="wbar"><span class="wtitle"></span><button class="wx" type="button" aria-label="Close" title="Close (Esc)">×</button></div><div class="wbody"></div><div class="werr" role="alert" hidden></div><div class="wfoot"></div>`;
    d.querySelector('.wtitle').textContent = title;
    d.setAttribute('aria-label', title);
    const b = d.querySelector('.wbody');
    if (typeof body === 'string') b.textContent = body; else if (body) b.append(body);
    const foot = d.querySelector('.wfoot');
    let primary = null;
    return new Promise((resolve) => {
      let out;
      const close = (v) => { out = v; d.close(); };
      for (const k of buttons) {
        const x = document.createElement('button'); x.type = 'button'; x.className = 'b' + (k.primary && !k.plain ? ' primary' : '') + (k.danger ? ' danger' : '');
        x.textContent = k.label;
        x.onclick = () => {
          const bad = k.primary && check ? check(k.value, d) : null;
          if (bad) { const e = d.querySelector('.werr'); e.textContent = bad; e.hidden = false; return; }
          close(typeof k.value === 'function' ? k.value(d) : k.value);
        };
        if (k.primary) primary = x;
        foot.append(x);
      }
      if (!buttons.length) foot.remove();
      d.querySelector('.wx').onclick = () => close(undefined);
      d.addEventListener('cancel', (e) => { e.preventDefault(); close(undefined); });
      d.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && primary && !primary.classList.contains('danger') && !(e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON')) { e.preventDefault(); primary.click(); }
        if (e.key === 'Tab') trap(e, d); // focus stays inside the window
      });
      d.addEventListener('close', () => { d.remove(); if (back && back.focus) back.focus(); resolve(out); });
      document.body.append(d);
      d.showModal();
      // A destructive primary button never has the focus to start with: Enter on it would be too easy.
      (b.querySelector('input,select,textarea') || (primary && primary.classList.contains('danger') ? foot.querySelector('.b:not(.primary)') : primary) || d.querySelector('.wx')).focus();
    });
  }

  // Tab and Shift+Tab go round the window's controls, never out of it.
  function trap(e, root) {
    const f = [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && !x.hidden && x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }

  // confirm(title, body, {ok, cancel, danger}) -> Promise<boolean>: the browser's
  // confirm(), in the studio's window.
  async function confirm(title, body = '', { ok = 'OK', cancel = 'Cancel', danger = false } = {}) {
    return (await win({ title, body, buttons: [{ label: cancel, value: false }, { label: ok, value: true, primary: true, danger }] })) === true;
  }

  // form({title, intro, fields: [{k, label, value, options, placeholder, title, multiline, rows, pick}], ok, check})
  // pick: async () => a value or null; adds a Choose… button beside the field (a system dialog, say).
  // -> Promise of {k: value} (trimmed), or undefined on Cancel/Esc. check(values)
  // returns an error to keep the window open.
  function form({ title, intro = '', fields = [], ok = 'OK', check = null, wide = false }) {
    const b = document.createElement('div'); b.className = 'wform';
    if (intro) { const p = document.createElement('p'); p.className = 'hint'; p.innerHTML = intro; b.append(p); }
    for (const x of fields) {
      const l = document.createElement('label'); l.className = 'wrow'; if (x.title) l.title = x.title;
      l.innerHTML = `<span>${esc(x.label)}</span>` + (x.options
        ? `<select data-k="${esc(x.k)}">${x.options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === x.value ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`
        : x.multiline ? `<textarea data-k="${esc(x.k)}" rows="${+x.rows || 6}" placeholder="${esc(x.placeholder || '')}" style="width:100%;min-width:min(560px,70vw);resize:vertical">${esc(x.value ?? '')}</textarea>`
        : `<input data-k="${esc(x.k)}" value="${esc(x.value ?? '')}" placeholder="${esc(x.placeholder || '')}" spellcheck="false">`);
      l.lastChild.setAttribute('aria-label', x.label);
      if (x.pick) {
        const c = document.createElement('button'); c.type = 'button'; c.className = 'b sm'; c.textContent = 'Choose\u2026'; c.title = `Choose the ${x.label.toLowerCase()}`;
        const input = l.querySelector('input');
        c.onclick = async (e) => { e.preventDefault(); const v = await x.pick(input.value); if (v) input.value = v; };
        l.append(c);
      }
      b.append(l);
    }
    const values = (d) => Object.fromEntries([...d.querySelectorAll('[data-k]')].map((e) => [e.dataset.k, e.value.trim()]));
    return win({ title, body: b, wide, buttons: [{ label: 'Cancel', value: undefined }, { label: ok, value: values, primary: true }], check: check && ((v, d) => check(values(d))) });
  }

  // menu(x, y, items): a context menu. items: {label, kb, title, run, disabled} | '-' | {note}.
  // Arrow keys move, Enter runs, Esc or a click elsewhere closes; focus goes back.
  function menu(x, y, items) {
    document.querySelectorAll('.menu').forEach((m) => m.remove());
    const back = document.activeElement;
    const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
    for (const it of items) {
      if (it === '-') { m.append(document.createElement('hr')); continue; }
      if (it.note) { const n = document.createElement('div'); n.className = 'mnote'; n.textContent = it.note; m.append(n); continue; }
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.disabled = !!it.disabled;
      b.innerHTML = `${esc(it.label)}${it.kb ? `<span class="kb">${esc(it.kb)}</span>` : ''}`;
      if (it.title) b.title = it.title;
      b.onclick = () => { close(); it.run(); };
      m.append(b);
    }
    const away = (ev) => { if (!m.contains(ev.target)) close(true); };
    function close(restore) { m.remove(); removeEventListener('pointerdown', away, true); if (restore && back && back.focus) back.focus(); }
    m.addEventListener('keydown', (e) => {
      const bs = [...m.querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); bs[e.key === 'Home' ? 0 : bs.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'Tab') { e.preventDefault(); close(true); }
      e.stopPropagation();
    });
    m.style.left = x + 'px'; m.style.top = y + 'px'; document.body.append(m);
    const r = m.getBoundingClientRect(); // keep it on screen
    if (r.bottom > innerHeight - 4) m.style.top = Math.max(4, y - r.height) + 'px';
    if (r.right > innerWidth - 4) m.style.left = Math.max(4, x - r.width) + 'px';
    setTimeout(() => addEventListener('pointerdown', away, true));
    const first = m.querySelector('button:not(:disabled)'); if (first) first.focus();
    return m;
  }

  // ---- the "?" shortcuts list -----------------------------------------------------------
  // rows: [[keys, what], ...] or a string heading.
  function shortcuts(title, rows) {
    const t = document.createElement('table'); t.className = 'kbd';
    for (const r of rows) {
      const tr = t.insertRow();
      if (typeof r === 'string') { const th = document.createElement('th'); th.colSpan = 2; th.textContent = r; tr.append(th); continue; }
      tr.insertCell().innerHTML = r[0].split(' / ').map((k) => `<kbd>${esc(k)}</kbd>`).join(' / ');
      tr.insertCell().textContent = r[1];
    }
    return win({ title, body: t, buttons: [{ label: 'Close', value: true, primary: true }] });
  }

  // Dropping a character file (.golzar) or animations (.ezati) anywhere imports it: the studio page
  // does it (window.morshedImport); a page inside it passes the file up. A page
  // can take a drop itself first (UI.onCharacterDrop(fn): fn(file, event) -> true when handled).
  const isChar = (f) => /\.(golzar|zip|ezati|ayish|modiri|hatami)$/i.test(f.name || ''); // characters; animations, limb mappings and behaviors for the open one
  const hasFiles = (e) => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files');
  let ownDrop = null;
  function onCharacterDrop(fn) { ownDrop = fn; }
  function importer() { try { if (window.morshedImport) return window.morshedImport; if (window.parent !== window && window.parent.morshedImport) return window.parent.morshedImport; } catch (e) { /* another origin */ } return null; }
  if (typeof addEventListener === 'function') addEventListener('dragover', (e) => { if (hasFiles(e) && importer() && !e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  if (typeof addEventListener === 'function') addEventListener('drop', async (e) => {
    if (!hasFiles(e) || e.defaultPrevented) return;
    const files = [...e.dataTransfer.files].filter(isChar), imp = importer();
    if (!files.length || !imp) return;
    e.preventDefault();
    for (const f of files) { if (ownDrop && (await ownDrop(f, e))) continue; await imp(f); }
  });

  // ---- panels: drag an edge to resize, double-click it (or Reset panels) for the usual size ----
  // resizable(el, {key, edge: 'right' | 'left' | 'top', min, max}): kept in this browser, per key.
  const PANELS = [], PKEY = 'morshed-panels';
  const sizes = () => { try { return JSON.parse(localStorage.getItem(PKEY)) || {}; } catch (e) { return {}; } };
  const fitted = () => window.dispatchEvent(new Event('resize'));
  function resizable(el, { key, edge = 'right', min = 170, max = 620 }) {
    const across = edge !== 'top', h = document.createElement('div');
    h.className = `rz rz-${edge}`; h.tabIndex = 0; h.title = 'Drag to resize; double-click for the usual size';
    h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', across ? 'vertical' : 'horizontal'); h.setAttribute('aria-label', `Resize ${el.getAttribute('aria-label') || 'the panel'}`);
    edge === 'right' ? el.after(h) : el.before(h);
    const now = () => { const b = el.getBoundingClientRect(); return across ? b.width : b.height; };
    const cap = (v) => { const box = el.parentElement.getBoundingClientRect(), room = (across ? box.width : box.height) * 0.6; return Math.round(Math.max(min, Math.min(max, room || max, v))); };
    const put = (v) => { if (across) { el.style.width = v ? `${v}px` : ''; el.style.flex = v ? 'none' : ''; } else { el.style.height = v ? `${v}px` : ''; el.style.maxHeight = v ? 'none' : ''; el.style.flex = v ? 'none' : ''; } };
    const keep = (v) => { const s = sizes(); if (v) s[key] = v; else delete s[key]; try { localStorage.setItem(PKEY, JSON.stringify(s)); } catch (e) { /* this visit only */ } };
    const to = (v) => { const c = cap(v); put(c); keep(c); fitted(); };
    const reset = () => { put(0); keep(0); fitted(); };
    const sign = edge === 'right' ? 1 : -1;
    h.onpointerdown = (ev) => {
      ev.preventDefault(); h.setPointerCapture(ev.pointerId); h.classList.add('on');
      const a = across ? ev.clientX : ev.clientY, was = now(); let v = was;
      h.onpointermove = (e) => { v = cap(was + sign * ((across ? e.clientX : e.clientY) - a)); put(v); fitted(); };
      h.onpointerup = h.onpointercancel = () => { h.onpointermove = h.onpointerup = h.onpointercancel = null; h.classList.remove('on'); if (v !== was) keep(v); };
    };
    h.ondblclick = reset;
    h.onkeydown = (e) => { const d = { ArrowRight: across ? 1 : 0, ArrowLeft: across ? -1 : 0, ArrowDown: across ? 0 : 1, ArrowUp: across ? 0 : -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); to(now() + sign * d * (e.shiftKey ? 50 : 10)); } else if (e.key === 'Enter') { e.preventDefault(); reset(); } };
    const load = () => put(sizes()[key] || 0);
    load(); PANELS.push({ load });
    return h;
  }
  // Every panel of every tab back to its usual size (the pages inside follow).
  function resetPanels() { try { localStorage.removeItem(PKEY); } catch (e) { /* none kept */ } PANELS.forEach((p) => p.load()); fitted(); }
  if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (e.key === PKEY || e.key === null) { PANELS.forEach((p) => p.load()); fitted(); } });

  // ---- icons: line drawings in the text's colour ----
  const ICONS = {
    plus: '<path d="M8 3.5v9M3.5 8h9"/>', minus: '<path d="M3.5 8h9"/>',
    undo: '<path d="M6 3.5 2.5 7 6 10.5"/><path d="M2.5 7H10a3.5 3.5 0 0 1 0 7H7"/>', redo: '<path d="M10 3.5 13.5 7 10 10.5"/><path d="M13.5 7H6a3.5 3.5 0 0 0 0 7h3"/>',
    mirror: '<path d="M8 2v12" stroke-dasharray="1.6 1.8"/><path d="M6 4.5v7L1.8 11.5z"/><path d="M10 4.5v7l4.2 0z"/>', straighten: '<path d="M3.2 6.2A5.3 5.3 0 1 1 2.7 9"/><path d="M2.6 3v3.4H6"/><path d="M8 5.5V8"/>',
    back: '<rect x="6" y="6" width="8" height="8" rx="1.4" fill="currentColor" stroke="none" opacity=".35"/><rect x="6" y="6" width="8" height="8" rx="1.4"/><path d="M3.5 2v7M1.3 6.8 3.5 9l2.2-2.2"/>', front: '<rect x="2" y="6" width="8" height="8" rx="1.4" fill="currentColor" stroke="none" opacity=".35"/><rect x="2" y="6" width="8" height="8" rx="1.4"/><path d="M12.5 9V2M10.3 4.2 12.5 2l2.2 2.2"/>',
    shapes: '<path d="M3 13C3 7 7 3 13 3"/><rect x="1.5" y="11.5" width="3" height="3"/><rect x="11.5" y="1.5" width="3" height="3"/>', split: '<circle cx="4" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><path d="M5 10.5 11 2M11 10.5 5 2"/>',
    redraw: '<path d="M2.5 13.5 3.3 10.500 10.600 3.200a1.3 1.3 0 0 1 1.9 0l.3.3a1.3 1.3 0 0 1 0 1.9L5.500 12.700z"/><path d="M9 13.500h5"/>', previews: '<rect x="1.800" y="3" width="12.400" height="10" rx="1.400"/><circle cx="5.500" cy="6.500" r="1.100"/><path d="M2 11.500 6 8.500l2.500 2L11 7.800l3.200 3"/>',
    colours: '<path d="M8 1.800a6.2 6.2 0 1 0 0 12.400c1.3 0 1.6-.9 1.2-1.7-.5-1 .2-2 1.3-2h1.500c1.3 0 2.2-.9 2.2-2.300C14.2 4.4 11.4 1.8 8 1.800z"/><circle cx="5" cy="7" r=".7"/><circle cx="8" cy="4.7" r=".7"/><circle cx="11" cy="7" r=".7"/>',
    hand: '<path d="M4.5 8.500V4.500a1 1 0 0 1 2 0V7.500M6.5 7V3a1 1 0 0 1 2 0v4M8.5 7V3.700a1 1 0 0 1 2 0V8M10.5 8V5.500a1 1 0 0 1 2 0V10c0 2.5-1.5 4-4 4-2 0-3-1-4-2.500L2.7 9.300a1 1 0 0 1 1.7-1z"/>',
    face: '<circle cx="8" cy="8" r="6"/><path d="M5.5 9.700c1.4 1.7 3.6 1.7 5 0"/><path d="M6 6.200v.3M10 6.200v.3"/>', link: '<path d="M6.8 9.2 9.2 6.8"/><path d="M7.3 4.7 8.8 3.200a2.8 2.8 0 0 1 4 4l-1.5 1.500M8.7 11.300l-1.5 1.500a2.8 2.8 0 0 1-4-4l1.5-1.5"/>', unlink: '<path d="M7.3 4.7 8.8 3.200a2.8 2.8 0 0 1 4 4l-1.5 1.500M8.7 11.300l-1.5 1.500a2.8 2.8 0 0 1-4-4l1.5-1.5"/><path d="M3 3l10 10"/>',
    panels: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.5"/><path d="M5.5 2.800v10.400M10.8 2.800v10.4"/>', eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  };
  const icon = (n, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  if (typeof document !== 'undefined' && document.querySelectorAll) { const fill = () => document.querySelectorAll('[data-icon]').forEach((b) => { if (!b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)); }); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill(); }

  // The view buttons over a stage (Animate, Rig, Parts): a menu when there are many.
  // still: faded, nothing moves there; label: a button's text; words: what it says when pointed at.
  function viewButtons(box, views, now, pick, { still = () => false, words = (v) => v, label = (v) => v } = {}) {
    box.innerHTML = '';
    if (box.hidden) return;
    if (views.length > 4) {
      const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Look at a view');
      sel.innerHTML = views.map((v) => `<option value="${esc(v)}">${esc(label(v))}${still(v) ? ' (no movement yet)' : ''}</option>`).join('');
      sel.value = now; sel.onchange = () => { sel.blur(); pick(sel.value); }; box.append(sel);
      return;
    }
    for (const v of views) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.view = v; b.textContent = label(v);
      b.classList.toggle('still', still(v)); b.setAttribute('aria-pressed', String(v === now));
      b.title = `Look at ${words(v)}`; b.setAttribute('aria-label', words(v)); b.onclick = () => pick(v);
      box.append(b);
    }
  }

  window.UI = { viewButtons, resizable, resetPanels, icon, esc, fmt, scrub, typeIn, wireHot, hot, toast, win, confirm, form, menu, shortcuts, onCharacterDrop };
})();
