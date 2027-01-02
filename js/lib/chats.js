// The assistant's chats: the one that's open, the ones put aside, and the archived.
//
// The open chat of each area stays where it always was (the whole project's in
// the state database, a character's in its source/chats.json). Starting a new
// one, opening another or archiving moves whole chats in and out of the list
// kept here, so nothing said is lost by any of them.
'use strict';
const ST = require('./state');

const MAX = 300;
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const read = (root) => { const c = ST.get(root, 'chats', null) || {}; return { current: c.current || 'first', list: Array.isArray(c.list) ? c.list : [] }; };
const change = (root, fn) => ST.change(root, 'chats', (c) => { const v = { current: (c && c.current) || 'first', list: (c && c.list) || [] }; fn(v); v.list = v.list.slice(-MAX); return v; }, {});

// What a chat is called: the first thing the person said in it.
function titleOf(messages) {
  const m = (messages || []).find((x) => x && x.role === 'you' && x.text) || (messages || []).find((x) => x && x.text);
  const t = m ? String(m.text).replace(/\s+/g, ' ').trim() : '';
  return t.length > 70 ? `${t.slice(0, 69).trimEnd()}…` : t || 'New chat';
}
const currentId = (root) => read(root).current; // the whole project's open chat
const mine = (c, area, character) => area === 'any' || (c.area === area && (c.character || null) === (character || null));
const row = ({ messages, ...c }) => ({ ...c, count: (messages || []).length });
function list(root, { area = 'any', character = null } = {}) {
  const all = read(root).list.filter((c) => mine(c, area, character)).map(row).sort((a, b) => b.updated - a.updated);
  return { chats: all.filter((c) => !c.archived), archived: all.filter((c) => c.archived) };
}

// `open`: {get, set} for the area's open chat. -> {messages, id, chats, archived}
//   new          put the open chat in the list, start an empty one
//   archive      the same, but archived; with an id, archive that one of the list
//   open <id>    that chat becomes the open one (out of the archive too)
function move(root, { area = 'any', character = null, act, id = null } = {}, open) {
  if (!['new', 'archive', 'open'].includes(act)) throw new Error('act is new, archive or open');
  const was = read(root), pick = id ? was.list.find((c) => c.id === id && mine(c, area, character)) : null;
  if (id && !pick) throw new Error('that chat isn\'t in the list any more');
  if (act === 'open' && !pick) throw new Error('which chat?');
  if (act === 'archive' && pick) { // one of the list: the open one stays
    change(root, (v) => { const c = v.list.find((x) => x.id === id); if (c) c.archived = true; });
    return { messages: open.get(), id: currentId(root), ...list(root, { area, character }) };
  }
  const had = open.get() || [], at = had.map((m) => m && m.at).filter(Boolean);
  const next = pick ? pick.id : newId();
  change(root, (v) => {
    if (pick) v.list = v.list.filter((c) => c.id !== pick.id);
    if (had.length) v.list.push({ id: area === 'any' ? v.current : newId(), area, ...(area === 'any' ? {} : { character }), title: titleOf(had), at: at[0] || Date.now(), updated: at[at.length - 1] || Date.now(), archived: act === 'archive', messages: had });
    if (area === 'any') v.current = next;
  });
  open.set(pick ? pick.messages || [] : []);
  return { messages: open.get(), id: currentId(root), ...list(root, { area, character }) };
}
// Messages a window still had for a chat that isn't the open one any more: they go to that chat.
function addTo(root, id, join) {
  change(root, (v) => { const c = v.list.find((x) => x.id === id); if (c) { c.messages = join(c.messages || []); c.updated = Math.max(c.updated || 0, ...c.messages.map((m) => m.at || 0)); } });
}

// The tabs had chats of their own once: what was said in them is in the list, once each.
// chats: [{character, area, messages}]
function gather(root, chats) {
  const done = new Set(ST.get(root, 'chats.gathered', []) || []), fresh = chats.filter((c) => (c.messages || []).length && !done.has(`${c.character}/${c.area}`));
  if (!fresh.length) return;
  change(root, (v) => { for (const c of fresh) { const at = c.messages.map((m) => m && m.at).filter(Boolean); v.list.push({ id: newId() + v.list.length, area: c.area, character: c.character, title: titleOf(c.messages), at: at[0] || Date.now(), updated: at[at.length - 1] || Date.now(), archived: true, messages: c.messages }); } });
  ST.set(root, 'chats.gathered', [...done, ...fresh.map((c) => `${c.character}/${c.area}`)]);
}

module.exports = { gather, titleOf, currentId, list, move, addTo };
