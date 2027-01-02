// The assistant's pointer: where an agent (or a command) is working in the
// studio, and on what. It goes to the part, joint, animation, picture or actor
// being edited; when that's in a tab or character you aren't looking at, to that
// tab. It never takes a click. Each edit is played as a person would make it: to the tab,
// to the part in the list, to the control, then the change itself moves from how it was
// (play, before). Slow, normal or instant; your own hand on something stops the play. Used by studio.html (its globals: tab, cur, D, $).
'use strict';
const AgentPointer = (() => {
  const STAY = 12000; // how long it stays after the last edit
  let el = null, place = null, until = 0, timer = 0;
  const css = `
  #agentPointer { position: fixed; left: 0; top: 0; z-index: 60; pointer-events: none; opacity: 0; transition: transform .55s cubic-bezier(.3,.8,.3,1), opacity .25s; will-change: transform; }
  #agentPointer.on { opacity: 1; }
  #agentPointer svg { display: block; filter: drop-shadow(0 1px 2px var(--shadow)); }
  #agentPointer .say { position: absolute; left: 16px; top: 17px; white-space: nowrap; max-width: 260px; overflow: hidden; text-overflow: ellipsis; background: var(--blue); color: var(--on-blue); font-size: 12px; font-weight: 600; line-height: 1.3; padding: 3px 9px; border-radius: 4px 11px 11px 11px; box-shadow: 0 2px 8px var(--shadow); }
  #agentPointer.left .say { left: auto; right: 2px; border-radius: 11px 4px 11px 11px; }
  #agentPointer.up .say { top: auto; bottom: 26px; }
  #agentPointer .ring { position: absolute; left: -13px; top: -13px; width: 26px; height: 26px; box-sizing: border-box; border: 3px solid var(--blue); border-radius: 50%; opacity: 0; }
  #agentPointer.hit .ring { animation: agentHit .7s ease-out .5s; }
  #agentPointer.drag { transition: opacity .25s; }
  #agentPointer.drag .ring { opacity: .9; animation: none; transform: scale(.55); }
  #agentMark { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 59; pointer-events: none; fill: none; stroke: var(--blue); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  #agentMark path { stroke-dasharray: 1; stroke-dashoffset: 1; animation: agentDraw .6s ease-out forwards; }
  @keyframes agentDraw { to { stroke-dashoffset: 0; } }
  @keyframes agentHit { 0% { opacity: .9; transform: scale(.4); } 100% { opacity: 0; transform: scale(2.2); } }
  @media (prefers-reduced-motion: reduce) { #agentPointer { transition: opacity .25s; } #agentPointer.hit .ring { animation: none; } }`;
  function make() {
    const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    el = document.createElement('div'); el.id = 'agentPointer'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<span class="ring"></span><svg width="22" height="24" viewBox="0 0 22 24"><path d="M2 2 L2 19 L6.6 15 L9.8 22 L13 20.6 L9.9 13.8 L16 13.4 Z" fill="var(--blue)" stroke="var(--on-blue)" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="say"></span>';
    document.body.append(el);
  }
  // The middle of an element on this page, if any of it shows. frames: the iframes it's inside, outermost first.
  function spot(e, frames = []) {
    if (!e) return null;
    const r = e.getBoundingClientRect(); if (!r.width && !r.height) return null;
    const w = e.ownerDocument.defaultView;
    const x0 = Math.max(0, r.left), x1 = Math.min(w.innerWidth, r.right), y0 = Math.max(0, r.top), y1 = Math.min(w.innerHeight, r.bottom);
    if (x1 <= x0 || y1 <= y0) return null;
    return out({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, frames);
  }
  function out(p, frames) {
    for (const f of [...frames].reverse()) { const r = f.getBoundingClientRect(); p = { x: p.x + r.left + f.clientLeft, y: p.y + r.top + f.clientTop }; }
    return p;
  }
  const by = (doc, attr, v) => (v ? doc.querySelector(`[${attr}="${CSS.escape(v)}"]`) : null);
  // A part on the stage: its own drawing, without the parts that hang from it (an arm's hand and string).
  function onStage(hold, part) {
    const e = part && document.querySelector(`#${hold} .p-${CSS.escape(part)}`); if (!e) return null;
    const own = [...e.querySelectorAll('path, rect, circle, ellipse, image, use')].filter((x) => x.closest('[class*="p-"]') === e).map((x) => x.getBoundingClientRect()).filter((r) => r.width || r.height);
    if (!own.length) return spot(e);
    const x = (Math.min(...own.map((r) => r.left)) + Math.max(...own.map((r) => r.right))) / 2, y = (Math.min(...own.map((r) => r.top)) + Math.max(...own.map((r) => r.bottom))) / 2;
    return x > 0 && y > 0 && x < innerWidth && y < innerHeight ? { x, y } : spot(e);
  }
  const inTab = {
    parts() {
      if (place.part && !$('pPreview').hidden) { const g = $('pPrevArt').querySelector(`[data-part="${CSS.escape(place.part)}"]`); if (g) return spot(g); } // drawn on the proposal
      const f = $('partsFrame'), w = f.contentWindow;
      const p = place.part && w.partPoint && w.partPoint(place.part);
      return p ? out(p, [f]) : spot(w.document.getElementById('cv'), [f]);
    },
    rig: () => spot(place.part && document.querySelector(`#jHold .pv[data-part="${CSS.escape(place.part)}"]`)) || onStage('jHold', place.part) || spot($('jHold')),
    animate: () => onStage('aHold', place.part) || by(document, 'data-layer', place.part) && spot(by(document, 'data-layer', place.part).firstElementChild) || spot(by($('states'), 'data-state', place.state)) || spot($('aStage')),
    generate() {
      const f = $('genFrame'), d = f.contentDocument, cards = [...d.querySelectorAll('.gcard')];
      const card = place.run === 'last' ? cards[0] : place.run ? cards.find((c) => c.dataset.id === place.run) : null;
      return spot(card && (card.querySelector('.gimgs img') || card), [f]) || spot(d.getElementById('base'), [f]) || spot(d.getElementById('gallery'), [f]) || spot(d.body, [f]);
    },
    behavior: () => spot(window.behaviorFocus && window.behaviorFocus()) || spot($('bGraph')),
    scenarios() {
      const f = $('scFrame'), w = f.contentWindow, m = w.document.getElementById('mon');
      let who = null; try { who = w.eval('SEL && (SEL.actor || SEL.id)'); } catch (e) { /* loading */ }
      try { const a = who && m.contentDocument.querySelector(`[data-actor="${CSS.escape(who)}"], [data-overlay="${CSS.escape(who)}"]`); const p = spot(a, [f, m]); if (p) return p; } catch (e) { /* loading */ }
      return spot(m, [f]);
    },
    assets: () => spot($('asGrid')) || spot($('tab-assets')),
    moodboard: () => spot(place.picture && $('mbGrid') && $('mbGrid').querySelector(`[data-id="${CSS.escape(place.picture)}"]`)) || spot($('mbGrid')) || spot($('tab-moodboard')),
    project: () => spot(document.querySelector(place.pane ? `#pjTab-${place.pane}` : '#pjPage')) || spot($('pjPage')),
  };
  const elsewhere = () => (place.character && cur && place.character !== cur.name ? 'character' : place.tab !== tab ? 'tab' : '');
  // What an edit does, in a word or two, from the command it was made with.
  const VERB = {
    parts: { move: 'moving', rotate: 'turning', scale: 'resizing', mirror: 'mirroring', order: 'restacking', paint: 'coloring', palette: 'changing a color', split: 'splitting a piece off', parent: 'attaching', label: 'naming', rename: 'naming', picture: 'putting a picture in', hands: 'making hands', expressions: 'drawing expressions for' },
    animate: { key: 'animating', set: 'posing', unkey: 'taking a key out of', ease: 'smoothing', 'new-state': 'starting', timing: 'timing', 'timing-set': 'timing', pick: 'picking a look in', stopwatch: 'animating' },
  };
  const verb = () => { const v = (VERB[place.tab] || {})[(place.args || [])[0]]; return v || { parts: 'drawing', animate: 'animating' }[place.tab]; };
  const LABELS = {}; // the part names last seen, for while a character loads again
  function words() {
    if (place.words) return `Assistant: ${place.words}`;
    const far = elsewhere(), who = place.character ? charLabel(place.character) : '';
    const L = (D && D.labels) || (LABELS.who === place.character && LABELS.of) || {}, part = place.part && L[place.part] ? L[place.part].label : place.part;
    const state = place.state && !far ? stateLabel(place.state) : place.state;
    const what = {
      parts: `${verb()} ${part || who || 'parts'}`, rig: `setting ${part ? `${part}'s joint` : 'joints'}`,
      animate: `${verb()} ${[state, part].filter(Boolean).join(': ') || who}`, behavior: 'editing the behavior',
      generate: place.making ? `making ${place.making > 1 ? `${place.making} pictures` : 'a picture'}` : 'working on pictures',
      scenarios: 'editing the scenario', assets: 'sorting assets', moodboard: 'collecting pictures', project: 'changing settings',
    }[place.tab] || 'working';
    const name = place.by === 'mcp' || place.agent ? 'Assistant' : place.by === 'cli' ? 'Command' : 'Outside edit';
    return `${name}: ${what}${far === 'character' && !what.includes(who) ? ` (${who})` : ''}`;
  }
  function at() {
    const far = elsewhere();
    if (aim) { try { const p = aim(); if (p) return p; } catch (e) { /* it's gone */ } }
    try {
      if (far === 'character') return spot($('char'));
      if (far === 'tab') return spot(document.querySelector(`nav [data-tab="${place.tab}"]`));
      return (inTab[place.tab] || (() => null))() || spot(document.querySelector(`nav [data-tab="${place.tab}"]`));
    } catch (e) { return null; } // a frame still loading: next time round
  }
  function move() {
    if (veil && (tab !== 'parts' || hands())) uncover();
    if (!place || Date.now() > until || document.querySelector('dialog[open]')) { el.classList.remove('on'); if (!place || Date.now() > until) { clearInterval(timer); timer = 0; place = null; } return; }
    const p = at(); if (!p) return;
    const x = Math.min(innerWidth - 8, Math.max(4, p.x)), y = Math.min(innerHeight - 8, Math.max(4, p.y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.classList.toggle('left', x > innerWidth - 280); el.classList.toggle('up', y > innerHeight - 60);
    el.querySelector('.say').textContent = words();
    el.classList.add('on');
  }
  // ---- playing an edit ---------------------------------------------------------
  const PACES = { slow: 1.8, normal: 1, instant: 0 };
  const pace = () => { try { return localStorage.getItem('rk-agent-pace') || 'normal'; } catch (e) { return 'normal'; } };
  function setPace(v) { try { localStorage.setItem('rk-agent-pace', v); } catch (e) { /* this page only */ } tell(); }
  let aim = null, queue = [], playing = false, was = {}, changedAt = 0, lastPlayed = 0;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const on = () => PACES[pace()] > 0 && !document.hidden;
  // The server hears which edit has been played: the assistant's next one waits for that.
  // (A beacon: it isn't one of the page's own edits.)
  function tell(at) { if (at) lastPlayed = Math.max(lastPlayed, at); try { navigator.sendBeacon(U('/studio/agent/pace'), JSON.stringify({ on: on(), played: lastPlayed })); } catch (e) { /* no server */ } }
  // The character as it stands, kept for the first change to its movements (Animate may not have been opened yet).
  let keeping = false;
  async function keep() {
    if (keeping || !on() || !cur || cur.noConfig || !cur.built || (was.art && was.art.who === cur.dir)) return;
    keeping = true;
    if (!was.beh) try { const r = await fetch(U('/studio/behavior')), d = r.ok ? await r.json() : null; if (d && !was.beh) was.beh = Object.fromEntries(d.files.filter((f) => f.doc).map((f) => [f.id, JSON.stringify(f.doc)])); } catch (e) { /* next time */ }
    try { const c = cur, r = await fetch(U(`/studio/${encodeURIComponent(c.name)}`)), d = r.ok ? await r.json() : null; if (d && d.art && !(was.art && was.art.who === c.dir)) { was.art = { who: c.dir, art: d.art, pivots: d.pivots }; LABELS.who = c.name; LABELS.of = d.labels || {}; } } catch (e) { /* next time */ }
    keeping = false;
  }
  setInterval(() => { if (typeof AGL !== 'undefined') { tell(); keep(); } }, 5000);
  setTimeout(keep, 1500);
  document.addEventListener('visibilitychange', () => tell());
  setTimeout(() => tell(), 500);
  const choice = $('asstPace'); if (choice) { choice.value = pace(); choice.onchange = () => setPace(choice.value); }
  const hands = () => (typeof TOUCHED === 'number' && Date.now() - TOUCHED < 1200) || !!(typeof AGL !== 'undefined' && AGL && AGL.paused);
  // Faster while more edits wait.
  const speed = () => PACES[pace()] * (queue.length > 3 ? 0.25 : queue.length > 1 ? 0.5 : 1);

  // How a character stood before a change came in: Parts' layout, and its drawing with its movements.
  // Kept as it was until the edit has been played, however often the tabs load again meanwhile.
  function remember() {
    try { const w = $('partsFrame').contentWindow, p = !w.MORSHED_WAS && w.partsPose && w.partsPose(); if (p) was.parts = p; } catch (e) { /* not loaded */ }
    if (D && D.labels && cur) { LABELS.who = cur.name; LABELS.of = D.labels; }
    if (D && D.art && cur && !D.preview) was.art = { who: cur.dir, art: D.art, pivots: D.pivots };
    const B = window.BV && BV.data && BV.data.files; if (B) was.beh = Object.fromEntries(B.filter((f) => f.doc).map((f) => [f.id, JSON.stringify(f.doc)]));
  }
  // Rig, Behavior and Scenarios: the change as something that can stand anywhere between how it was (0) and how it is (1).
  // {set(k), end(), spots: where a person would press first, aim}, or null while there is nothing to move.
  function mover() {
    if (place.tab === 'rig') {
      if (!J || J.dirty || !D || !was.art || was.art.who !== cur.dir || !was.art.pivots) return null;
      const old = was.art.pivots, now = D.pivots, far = (n) => old[n] && now[n] && Math.hypot(old[n][0] - now[n][0], old[n][1] - now[n][1]) > 0.01;
      const names = place.part ? [place.part].filter(far) : Object.keys(now).filter(far); if (!names.length) return null;
      const has = (v) => (D.tree[v] || []).some((n) => n.name === names[0]);
      if (!has(J.view)) { const v = D.views.find(has); if (v) rigView(v); }
      const put = (k) => { for (const n of names) { J.pivots[n] = k >= 1 ? now[n].slice() : old[n].map((v, i) => v + (now[n][i] - v) * k); origin(n, J.pivots[n]); } drawHandles(); };
      return { set: put, end: () => { put(1); list(); selPanel(); }, spots: [] };
    }
    if (place.tab === 'behavior') return window.behaviorMover && was.beh ? window.behaviorMover(was.beh) : null;
    if (place.tab === 'scenarios') {
      const f = $('scFrame'), w = f.contentWindow, m = w.scenarioMover && w.scenarioMover(); if (!m) return null;
      const row = () => spot(m.row(), [f]);
      return { ...m, spots: [row], aim: m.stage ? null : row };
    }
    return null;
  }
  function before() {
    const first = Date.now() - changedAt > 3000;
    changedAt = Date.now();
    if (!on()) return;
    if (!playing && !queue.length && first) remember();
    try { const w = $('partsFrame').contentWindow; if (w.MORSHED_READY && !w.MORSHED_WAS) { if (tab === 'parts' && playing !== false && (queue[0] || place || {}).tab === 'parts') cover(w); w.MORSHED_WAS = true; } } catch (e) { /* not loaded */ }
  }
  // Parts loads again after a change: its picture as it was stays over it until the change is made.
  let veil = null;
  function cover(w) {
    try {
      const c = w.document.getElementById('cv'), f = $('partsFrame').getBoundingClientRect(), r = c.getBoundingClientRect();
      const i = document.createElement('canvas'); i.width = c.width; i.height = c.height; i.getContext('2d').drawImage(c, 0, 0);
      if (veil) return; veil = i; i.id = 'agentVeil'; i.setAttribute('aria-hidden', 'true');
      Object.assign(i.style, { position: 'fixed', left: `${f.left + r.left}px`, top: `${f.top + r.top}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: 58, pointerEvents: 'none', transition: 'opacity .25s' });
      document.body.append(i);
      const mine = i; setTimeout(() => { if (veil === mine) uncover(); }, 6000); // never for long
    } catch (e) { /* as it is */ }
  }
  function uncover(soft) { const v = veil; veil = null; if (!v) return; if (!soft) return v.remove(); v.style.opacity = 0; setTimeout(() => v.remove(), 260); }

  const word = (k) => { const a = place.args || [], i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  // When in the animation a key is, 0 to 1: "12" (a frame), "500ms", "0.5s", "0.5t".
  function when() {
    const m = String(word('--at') || '').match(/^([\d.]+)(ms|s|t)?$/); if (!m || !D) return null;
    const st = (D.states || []).find((s) => s.name === place.state); if (!st || !st.frames) return null;
    const v = +m[1], t = m[2] === 't' ? v : m[2] === 'ms' ? (v * 60) / 1000 / st.frames : m[2] === 's' ? (v * 60) / st.frames : v / st.frames;
    return t >= 0 && t <= 1 ? t : null;
  }
  const q = (sel, root = document) => () => spot(root.querySelector(sel));
  // What a person would press on the way, in order: the part in its list, then the control.
  function stops() {
    const a = place.args || [], part = place.part, out = [];
    if (place.tab === 'parts') {
      const f = $('partsFrame'), d = f.contentDocument, inF = (sel) => () => spot(d.querySelector(sel), [f]);
      if (part) out.push(inF(`#layers .ly[data-name="${CSS.escape(part)}"]`));
      if (a[0] === 'paint' || a[0] === 'palette') out.push(inF('#props input[type=color]'), inF('#colorsBtn'));
      if (a[0] === 'split') out.push(inF('#tSplit'));
      if (a[0] === 'hands') out.push(inF('#handsBtn'));
    } else if (place.tab === 'rig' && part) out.push(() => spot([...$('jList').querySelectorAll('.lrow')].find((e) => e.classList.contains('on') || e.title === `id: ${part}`)));
    else if (place.tab === 'animate') {
      if (a[0] === 'new-state') out.push(q('#aNew'));
      if (place.state) out.push(() => spot(by($('states'), 'data-state', place.state)));
      if (part) out.push(() => {
        const row = by($('tlGrid'), 'data-layer', part), t = when(), track = row && row.querySelector('.tltrack');
        if (row && row.scrollIntoView && !spot(row)) row.scrollIntoView({ block: 'nearest' });
        if (t == null || !track) return spot(row && row.firstElementChild);
        const r = track.getBoundingClientRect(), g = $('tlGrid').getBoundingClientRect(); return { x: Math.min(g.right - 6, r.left + t * r.width), y: r.top + r.height / 2 };
      });
    } else if (place.tab === 'behavior' && a[1] === 'add') out.push(q(a[0] === 'edge' ? '#bConnect' : '#bAddNode'));
    return out;
  }
  // Pressed: the part is the one picked there, as if you had clicked it.
  function pick(p) {
    if (!p.part) return;
    try { if (p.tab === 'parts') $('partsFrame').contentWindow.postMessage({ morshed: 'select-part', part: p.part }, location.origin); else if (p.tab === 'rig' && J.sel !== p.part && $('jSave').disabled) select(p.part); } catch (e) { /* not there */ }
  }
  function press() { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); move(); }
  let WAS_N = 0;
  const mx = (m) => new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]);
  // Where a part of the character as it was stood at a moment of this animation: its old drawing, unseen, in the same place.
  function stood(art, part, t) {
    const now = $('aHold').firstElementChild, d = document.createElement('div'), had = new Set(document.querySelectorAll('style'));
    if (!art.meta.states.includes(A.state)) return null;
    d.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;width:${now.style.width}`; $('aHold').append(d);
    try {
      // Under a name of its own, or the new drawing's movements would play on it too.
      const own = (v) => (typeof v === 'string' ? v.replace(new RegExp(`\\brk-${art.meta.name.replace(/[^\w-]/g, '\\$&')}\\b`, 'g'), `rk-was-${art.meta.name}`) : v);
      const p = morshed.puppet(d, { ...art, css: own(art.css), svg: own(art.svg), meta: { ...art.meta, name: `${art.meta.name}#was${++WAS_N}` } }, { blendMs: 0 });
      for (const [k, v] of Object.entries(A.inputs)) if (p.art.meta.inputs[k]) p.set(k, v);
      p.setState(A.state);
      for (const a of p.svg.getAnimations({ subtree: true })) if (a.animationName) { a.pause(); a.currentTime = t * durMs(); }
      const e = d.querySelector(`.p-${CSS.escape(part)}`), r = now.querySelector('svg').getScreenCTM(), q = p.svg.getScreenCTM();
      return e ? mx(r).multiply(mx(q).inverse()).multiply(mx(e.getScreenCTM())) : null;
    } finally { d.remove(); for (const x of document.querySelectorAll('style')) if (!had.has(x)) x.remove(); }
  }
  // The change itself: from how it stood to how it stands. -> how long it takes (0: nothing moved)
  function change(ms) {
    if (place.tab === 'parts') {
      const w = $('partsFrame').contentWindow, n = was.parts && w.playParts ? w.playParts(was.parts, ms) : 0;
      uncover(!n); return n ? ms : 0;
    }
    if (place.tab !== 'animate' || !place.part || !cur || !was.art || was.art.who !== cur.dir || !A.p) return 0;
    const t = when(), e = $('aHold').querySelector(`.p-${CSS.escape(place.part)}`); if (!e) return 0;
    if (t != null) { pause(); seek(t); }
    const then = stood(was.art.art, place.part, A.t); if (!then) return 0;
    const now = mx(e.getScreenCTM()), o = getComputedStyle(e).transformOrigin.split(' ').map(parseFloat);
    const L = new DOMMatrix().translate(-o[0], -o[1]).multiply(now.inverse()).multiply(then).translate(o[0], o[1]);
    if (Math.abs(L.a - 1) + Math.abs(L.b) + Math.abs(L.c) + Math.abs(L.d - 1) + (Math.abs(L.e) + Math.abs(L.f)) / 50 < 0.01) return 0;
    e.animate([{ transform: L.toString() }, { transform: 'matrix(1, 0, 0, 1, 0, 0)' }], { duration: ms, easing: 'ease-in-out', composite: 'add' });
    return ms;
  }
  // A circle around what's meant, or an arrow to it.
  function mark() {
    const old = document.getElementById('agentMark'); if (old) old.remove();
    if (!place.mark) return;
    const p = at(); if (!p) return;
    const R = 46, s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'agentMark'; s.setAttribute('aria-hidden', 'true');
    const d = place.mark === 'circle' ? `M${p.x + R} ${p.y} A${R} ${R * 0.9} 0 1 1 ${p.x + R - 3} ${p.y - 12}` : `M${p.x - 110} ${p.y - 70} Q${p.x - 70} ${p.y - 20} ${p.x - 14} ${p.y - 5} M${p.x - 32} ${p.y - 20} L${p.x - 14} ${p.y - 5} L${p.x - 36} ${p.y + 4}`;
    s.innerHTML = `<path pathLength="1" d="${d}"/>`; document.body.append(s);
    const me = place; setTimeout(() => { if (document.getElementById('agentMark') === s) s.remove(); }, 6000);
    const t = setInterval(() => { if (!s.isConnected) clearInterval(t); else if (place !== me) { s.remove(); clearInterval(t); } }, 300);
  }
  async function act(p) {
    place = p; until = Date.now() + STAY; aim = null;
    const t0 = Date.now(), from = p.seen; let M = null;
    // The change has to be in: its tab loads it again first.
    while (Date.now() - t0 < 2500) {
      let ready = !['parts', 'rig', 'animate'].includes(p.tab) || changedAt >= from - 1500 || Date.now() - t0 > 1400;
      if (ready && p.tab === 'parts') { try { const w = $('partsFrame').contentWindow; ready = !!w.MORSHED_READY && !w.MORSHED_WAS; } catch (e) { ready = false; } if (!ready && Date.now() - t0 > 1400 && changedAt < from - 1500) ready = true; }
      // The studio goes there itself, a moment later; then the tab draws what it shows.
      if (ready && elsewhere() && Date.now() - t0 < 1400) ready = false;
      if (ready && p.tab === 'generate' && p.tab === tab) { try { ready = !cur || $('genFrame').contentWindow.genDir === cur.dir; } catch (e) { ready = false; } } // its pictures are there
      if (ready && p.tab === tab && (tab === 'animate' || tab === 'rig')) ready = !!D && !!(tab === 'rig' ? $('jHold') : $('aHold')).querySelector('svg') && (tab === 'rig' || !!$('tlGrid').querySelector('[data-layer]'));
      if (ready && p.tab === tab && ['rig', 'behavior', 'scenarios'].includes(tab)) { try { M = mover(); } catch (e) { console.warn('playing an edit:', e); } ready = !!M || Date.now() - t0 > 1400; }
      if (ready) break; await wait(60);
    }
    try { await playIt(p, M); } finally { if (M) { el.classList.remove('drag'); try { M.end(); } catch (e) { /* loaded again meanwhile */ } } }
  }
  async function playIt(p, M) {
    if (place !== p || elsewhere() || hands()) return uncover();
    if (M) M.set(0);
    for (const s of [...stops(), ...(M ? M.spots : [])]) {
      if (place !== p || hands() || !speed()) break;
      let there = null; try { there = s(); } catch (e) { /* not on this page */ }
      if (!there) continue;
      aim = s; move(); await wait(480 * speed()); press(); pick(p); await wait(260 * speed());
    }
    if (place !== p) return uncover();
    aim = null; move();
    if (hands() || !speed()) return uncover();
    await wait(420 * speed());
    const ms = M ? 0 : change(Math.max(160, 700 * speed()));
    if (M) {
      aim = M.aim || null; el.classList.add('drag');
      const t0 = Date.now(), len = Math.max(160, 800 * speed());
      for (let k = 0; k < 1 && place === p && !hands() && !document.hidden;) { k = Math.min(1, (Date.now() - t0) / len); M.set(k * k * (3 - 2 * k)); move(); await Promise.race([new Promise((ok) => requestAnimationFrame(ok)), wait(100)]); }
      el.classList.remove('drag'); press();
    } else
    if (ms) { el.classList.add('drag'); const end = Date.now() + ms; while (Date.now() < end && place === p && !hands()) { move(); await new Promise((ok) => requestAnimationFrame(ok)); } el.classList.remove('drag'); } else press();
    mark();
    await wait(260 * speed());
  }
  async function run() {
    if (playing) return; playing = true;
    while (queue.length) {
      // Far behind: straight to the newest, so it never trails what's really there.
      if (queue.length > 8) { const skip = queue.splice(0, queue.length - 2); tell(skip[skip.length - 1].at); }
      const p = queue.shift();
      if (on()) { try { await act(p); } catch (e) { console.warn('playing an edit:', e); uncover(); } } else point(p);
      tell(p.at); remember();
    }
    playing = false;
  }
  // An edit to play. It resolves once the pointer is at the tab the edit is in, before the studio goes there.
  async function play(p) {
    if (!p || !p.tab) return;
    p = { ...p, seen: Date.now() };
    if (!el) make();
    const idle = !playing && !queue.length;
    if (idle && on() && Date.now() - changedAt > 3000) remember();
    if (idle && on()) { point(p); if (elsewhere() && !hands()) await wait(520 * speed()); }
    queue.push(p); run();
  }

  // p: {tab, character?, part?, state?, run?, making?, by, agent?}
  function point(p) {
    if (!p || !p.tab) return;
    if (!el) make();
    place = p; until = Date.now() + (p.making ? 180000 : STAY); // a picture takes a while
    el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
    move();
    if (!timer) timer = setInterval(move, 200); // it keeps to its spot while things load, scroll and move
  }
  // Drawing something new on the stage: the pointer goes over it from one side to the other, and it's there where it has been.
  async function draw(g, ms, p) {
    if (!el) make();
    place = p; until = Date.now() + STAY; if (!timer) timer = setInterval(move, 200);
    const pos = (k) => { const r = g.getBoundingClientRect(), n = Math.max(2, Math.min(7, Math.round(r.width / 45))); return { x: r.left + r.width * k, y: r.top + r.height * (0.5 - 0.42 * Math.cos(k * n * Math.PI)) }; };
    aim = () => pos(0); move(); await wait(Math.min(200, ms / 2)); // over to where it starts
    el.classList.add('drag'); g.style.opacity = '';
    const t0 = Date.now();
    for (let k = 0; k < 1 && g.isConnected && place === p && !document.hidden;) {
      k = Math.min(1, (Date.now() - t0) / ms); aim = () => pos(k); move();
      g.style.clipPath = `inset(-4% ${((1 - k) * 104 - 4).toFixed(1)}% -4% -4%)`;
      await Promise.race([new Promise((ok) => requestAnimationFrame(ok)), wait(100)]);
    }
    g.style.clipPath = ''; el.classList.remove('drag'); aim = null;
  }
  const hide = () => { until = 0; queue = []; uncover(); if (el) move(); };
  return { draw, point, play, before, pace, setPace, hide, get ready() { return !!was.art; }, get playing() { return playing || queue.length > 0; }, get place() { return place; } };
})();
