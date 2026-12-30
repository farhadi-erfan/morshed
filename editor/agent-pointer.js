// The assistant's pointer: where an agent (or a command) is working in the
// studio, and on what. It goes to the part, joint, animation, picture or actor
// being edited; when that's in a tab or character you aren't looking at, to that
// tab. It never takes a click. Used by studio.html (its globals: tab, cur, D, $).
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
  const onStage = (hold, part) => (part ? spot(document.querySelector(`#${hold} .p-${CSS.escape(part)}`)) : null);
  const inTab = {
    parts() {
      const f = $('partsFrame'), w = f.contentWindow;
      const p = place.part && w.partPoint && w.partPoint(place.part);
      return p ? out(p, [f]) : spot(w.document.getElementById('cv'), [f]);
    },
    rig: () => onStage('jHold', place.part) || spot($('jHold')),
    animate: () => onStage('aHold', place.part) || by(document, 'data-layer', place.part) && spot(by(document, 'data-layer', place.part).firstElementChild) || spot(by($('states'), 'data-state', place.state)) || spot($('aStage')),
    generate() {
      const f = $('genFrame'), d = f.contentDocument, cards = [...d.querySelectorAll('.gcard')];
      const card = place.run === 'last' ? cards[0] : place.run ? cards.find((c) => c.dataset.id === place.run) : null;
      return spot(card && (card.querySelector('.gimgs img') || card), [f]) || spot(d.getElementById('base'), [f]) || spot(d.getElementById('gallery'), [f]) || spot(d.body, [f]);
    },
    behavior: () => spot($('bGraph')),
    scenarios() {
      const f = $('scFrame'), w = f.contentWindow, m = w.document.getElementById('mon');
      let who = null; try { who = w.eval('SEL && (SEL.actor || SEL.id)'); } catch (e) { /* loading */ }
      try { const a = who && m.contentDocument.querySelector(`[data-actor="${CSS.escape(who)}"], [data-overlay="${CSS.escape(who)}"]`); const p = spot(a, [f, m]); if (p) return p; } catch (e) { /* loading */ }
      return spot(m, [f]);
    },
    assets: () => spot($('asGrid')) || spot($('tab-assets')),
    project: () => spot($('pjPage')),
    build: () => spot($('tab-build')),
  };
  const elsewhere = () => (place.character && cur && place.character !== cur.name ? 'character' : place.tab !== tab ? 'tab' : '');
  function words() {
    const far = elsewhere(), who = place.character ? charLabel(place.character) : '';
    const part = place.part && !far && D && D.labels && D.labels[place.part] ? D.labels[place.part].label : place.part;
    const state = place.state && !far ? stateLabel(place.state) : place.state;
    const what = {
      parts: `drawing ${part || who || 'parts'}`, rig: `setting ${part ? `${part}'s joint` : 'joints'}`,
      animate: `animating ${[state, part].filter(Boolean).join(': ') || who}`, behavior: 'editing the behavior',
      generate: place.making ? `making ${place.making > 1 ? `${place.making} pictures` : 'a picture'}` : 'working on pictures',
      scenarios: 'editing the scenario', assets: 'sorting assets', project: 'changing settings', build: 'building',
    }[place.tab] || 'working';
    const name = place.by === 'mcp' || place.agent ? 'Assistant' : place.by === 'cli' ? 'Command' : 'Outside edit';
    return `${name}: ${what}${far === 'character' && !what.includes(who) ? ` (${who})` : ''}`;
  }
  function at() {
    const far = elsewhere();
    try {
      if (far === 'character') return spot($('char'));
      if (far === 'tab') return spot(document.querySelector(`nav [data-tab="${place.tab}"]`));
      return (inTab[place.tab] || (() => null))() || spot(document.querySelector(`nav [data-tab="${place.tab}"]`));
    } catch (e) { return null; } // a frame still loading: next time round
  }
  function move() {
    if (!place || Date.now() > until || document.querySelector('dialog[open]')) { el.classList.remove('on'); if (!place || Date.now() > until) { clearInterval(timer); timer = 0; place = null; } return; }
    const p = at(); if (!p) return;
    const x = Math.min(innerWidth - 8, Math.max(4, p.x)), y = Math.min(innerHeight - 8, Math.max(4, p.y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.classList.toggle('left', x > innerWidth - 280); el.classList.toggle('up', y > innerHeight - 60);
    el.querySelector('.say').textContent = words();
    el.classList.add('on');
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
  const hide = () => { until = 0; if (el) move(); };
  return { point, hide, get place() { return place; } };
})();
