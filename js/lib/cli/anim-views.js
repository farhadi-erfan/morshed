// morshed anim view / start-view: the view an animation plays on in the app or
// game, and the first keys of a view it has no movement for yet.
'use strict';
const E = require('../edits');
const VK = require('../viewkinds');
const S = require('../states');
const { readRig } = require('../config');
const { out } = require('./common');

// view -> the parts drawn in it.
function homes(rig) {
  const home = {};
  for (const [v, root] of Object.entries(rig.views)) {
    const walk = (n) => { if (n.kind !== 'part') return; home[n.name] = v; n.children.forEach(walk); };
    walk(root);
  }
  return home;
}
// The views a state has keys for: its own parts', and the parts that take another's keys (alias).
function movesIn(home, state) {
  const has = (p) => { const e = state.entry.parts[p]; return !!e && Object.keys(e).length > 0; };
  const on = new Set();
  for (const p of Object.keys(state.entry.parts)) if (home[p] && has(p)) on.add(home[p]);
  for (const [p, from] of Object.entries(state.alias || {})) if (home[p] && has(from)) on.add(home[p]);
  return [...new Set(Object.values(home))].filter((v) => on.has(v));
}
// The same part in the side view for one the project added: footL -> sFootF, string-hand-r -> s-string-hand-n.
function sideNames(part) {
  const near = (s) => s.replace(/R$/, 'N').replace(/L$/, 'F').replace(/-r$/, '-n').replace(/-l$/, '-f');
  const put = (s) => (s.includes('-') ? `s-${s}` : `s${s[0].toUpperCase()}${s.slice(1)}`);
  return [put(near(part)), put(part)];
}
function counterpart(part, from, to, naming, parts) {
  const known = VK.translate(part, to, naming, parts);
  if (known && known !== part) return known;
  const a = naming[from], b = naming[to];
  if (!a || !b) return null;
  const plain = (p, n) => (n.prefix && p.startsWith(n.prefix) ? p.slice(n.prefix.length) : p);
  if (b.side && !a.side) return sideNames(plain(part, a)).find((n) => parts[n]) || null;
  if (a.side && !b.side) return Object.keys(parts).find((p) => p.startsWith(b.prefix) && sideNames(plain(p, b)).find((n) => parts[n]) === part) || null;
  return !a.side && !b.side && parts[b.prefix + plain(part, a)] ? b.prefix + plain(part, a) : null;
}

function stateView({ ch, edits, opt, pos, say, setup, sub, table }) {
  const [, , st, to] = pos, e = table[st];
  if (!e) throw new Error(`no state "${st}" (morshed anim ${ch.name} states)`);
  const rig = readRig(ch), views = Object.keys(rig.views), home = homes(rig);
  const R = S.resolve(rig, setup, ch.options || {}).states.find((x) => x.name === st);
  const moves = movesIn(home, R);
  if (sub === 'view' && !to) return out({ state: st, plays: R.view, moves }, opt.json, () => `${st}: plays on ${R.view}; moves in ${moves.join(', ') || 'no view'}`);
  if (!views.includes(to)) throw new Error(`${ch.name} has no view "${to}" (${views.join(', ')})`);
  const poses = JSON.parse(JSON.stringify(edits));
  if (sub === 'view') {
    poses[st] = { ...(poses[st] || {}), view: to };
    E.write(ch, 'poses', poses);
    return say(`${st} plays on ${to}${moves.length && !moves.includes(to) ? `\nnote: ${st} has no movement in ${to} (it moves in ${moves.join(', ')}), so it stands still there` : ''}`);
  }
  // start-view
  const from = opt.from || (moves.includes(R.view) ? R.view : moves[0]);
  if (!from || !moves.includes(from)) throw new Error(`${st} has no movement${opt.from ? ` in ${opt.from}` : ''} to start from`);
  if (moves.includes(to)) throw new Error(`${st} moves in ${to} already`);
  const parts = S.partsOf(rig), naming = VK.namingOf(rig), keys = {}, left = [];
  for (const [p, chs] of Object.entries(e.parts)) {
    if (home[p] !== from || !Object.keys(chs).length) continue;
    const t = counterpart(p, from, to, naming, parts);
    if (t) keys[t] = JSON.parse(JSON.stringify(chs)); else left.push(p);
  }
  if (!Object.keys(keys).length) throw new Error(`none of ${st}'s moving parts in ${from} has a match in ${to}`);
  if (!opt.keys) {
    poses[st] = { ...(poses[st] || {}) };
    poses[st].parts = { ...(poses[st].parts || {}), ...keys };
    E.write(ch, 'poses', poses);
  }
  return out({ state: st, from, to, keys, left }, opt.json, () => `${st}: ${to} starts from ${from} (${Object.keys(keys).length} parts)${left.length ? `; no match in ${to} for ${left.join(', ')}` : ''}${opt.keys ? '' : ". It's a start: look at it and adjust"}`);
}
module.exports = { stateView, movesIn, homes, counterpart };
