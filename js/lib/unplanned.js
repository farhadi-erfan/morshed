// What Morshed's tools couldn't do, kept with the project for the person to go
// through: an agent says what it needed (morshed_unplanned, `morshed unplanned
// add`), and a drawing, setting or movement changed by hand, outside every
// tool, is noticed and listed by itself. The person decides on each: do it by
// hand this once, ask for it to be added to Morshed, or drop it; the agent is
// told with its next call.
//
// entry: {id, need, why, did, character, by: 'agent' | 'command' | 'noticed', state: 'open' | 'once' | 'add' | 'dropped', at, times}
'use strict';
const path = require('path');
const ST = require('./state');
const KEY = 'unplanned', REPO = 'https://github.com/farhadi-erfan/morshed';
const STATES = ['open', 'once', 'add', 'dropped'];

const all = (root) => { const l = ST.get(root, KEY, []); return Array.isArray(l) ? l : []; };
const list = (root, { every = false } = {}) => all(root).filter((e) => every || e.state === 'open').sort((a, b) => b.at - a.at);
const note = (root, e) => require('./actions').record(root, { type: 'unplanned', id: e.id, need: e.need, character: e.character, state: e.state, by: e.by });
const clean = (v, n = 400) => (v == null ? '' : String(v).trim().slice(0, n));

function add(root, { need, why, did, character = null, by = 'agent' } = {}) {
  need = clean(need);
  if (!need) throw new Error('say what was needed, in plain words ("bend a part\u2019s outline along a curve")');
  let e = null;
  ST.change(root, KEY, (l) => {
    l = Array.isArray(l) ? l : [];
    // The same need again: counted, not listed twice.
    const had = l.find((x) => x.state === 'open' && x.character === character && x.need.toLowerCase() === need.toLowerCase());
    if (had) { e = Object.assign(had, { times: (had.times || 1) + 1, at: Date.now(), ...(did ? { did: clean(did) } : {}), ...(why ? { why: clean(why) } : {}) }); return l; }
    const n = l.reduce((m, x) => Math.max(m, +String(x.id).slice(1) || 0), 0) + 1;
    e = { id: `u${n}`, need, why: clean(why), did: clean(did), character: character || null, by, state: 'open', at: Date.now(), times: 1 };
    return [...l, e].slice(-200);
  }, []);
  note(root, e);
  return e;
}

function settle(root, id, state) {
  if (!STATES.includes(state)) throw new Error(`once, add, drop or open`);
  let e = null;
  ST.change(root, KEY, (l) => { e = (l || []).find((x) => x.id === id); if (e) Object.assign(e, { state, told: false, settled: Date.now() }); return l || []; }, []);
  if (!e) throw new Error(`nothing called ${id} in the list`);
  note(root, e);
  return e;
}

// ---- changed by hand, outside the tools --------------------------------------
// Only what a person or an agent writes; drawn parts and builds follow from it.
const SOURCE = [[/(^|\/)draw\.py$/, 'the drawing'], [/(^|\/)edits\/parts\/[^/]+\.svg$/, 'the drawing'], [/(^|\/)edits\/pivots\.json$/, 'the joints'],
  [/(^|\/)(anim[\w-]*\.c?js|edits\/(poses|expressions|inputs|limbs)[\w-]*\.json)$/, 'the animation'], [/(^|\/)behavior\.json$/, 'the behavior'],
  [/(^|\/)edits\/[^/]+\.json$/, 'the parts'], [/^scenarios\/[^/]+\.json$/, 'a scenario'], [/^(morshed|rigkit)\.(config\.js|project\.json)$/, 'the project\u2019s settings']];
const whatOf = (rel) => (SOURCE.find(([re]) => re.test(rel)) || [])[1] || null;
const isSource = (rel) => !!whatOf(rel);

// A command or a studio page at work right now: what changes then is theirs.
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function commandStarts(root) { try { ST.set(root, 'command', { pid: process.pid, at: Date.now() }); } catch (e) { /* read-only */ } }
function byTool(root, since) {
  const c = ST.get(root, 'command'), l = ST.get(root, 'agent.last');
  return !!((c && (alive(c.pid) || c.at > since)) || (l && l.at > since) || require('./actions').since(root).changes.some((x) => x.type === 'show' && x.by !== 'files' && x.at > since)); // ('files': the studio only followed a change)
}
const studioHere = (root) => ST.set(root, 'studio.open', { at: Date.now() });
const studioOpen = (root) => { const s = ST.get(root, 'studio.open'); return !!s && Date.now() - s.at < 25000; };

// files: paths from the project's folder. Listed by character and what it was.
function noticed(root, cfg, files) {
  const groups = new Map();
  for (const rel of files) {
    const what = whatOf(rel); if (!what) continue;
    const c = cfg && cfg.characters.find((x) => { const r = path.relative(path.dirname(x.rig), path.join(root, rel)); return r && !r.startsWith('..') && !path.isAbsolute(r); });
    groups.set(`${c ? c.name : ''}|${what}`, [c ? c.name : null, what]);
  }
  return [...groups.values()].map(([character, what]) => add(root, { need: `Change ${what} by hand`, character, by: 'noticed' }));
}

// For the agent, once each: what was noticed, and what the person decided. null: nothing new.
function tell(root) {
  const news = all(root).filter((e) => !e.told && (e.state !== 'open' || e.by === 'noticed'));
  if (!news.length) return null;
  ST.change(root, KEY, (l) => (l || []).map((e) => (news.some((n) => n.id === e.id) ? { ...e, told: true } : e)), []);
  const of = (e) => `"${e.need}"${e.character ? ` (${e.character})` : ''}`;
  return news.map((e) => (e.state === 'open' ? `Noticed: ${of(e)}, outside Morshed's tools. If that was you, don't go on that way: use the tools, and if none does it, say what was missing with morshed_unplanned and ask the person.`
    : e.state === 'once' ? `The person decided on ${of(e)}: do it by hand, this once.`
      : e.state === 'add' ? `The person decided on ${of(e)}: it's to be added to Morshed. Leave it until then.` : `The person decided on ${of(e)}: drop it.`)).join('\n');
}

// A new issue on Morshed's page, filled in for the person to read, change and send themselves.
function issueUrl(e) {
  const body = `**What was needed**\n${e.need}\n\n${e.why ? `**Why**\n${e.why}\n\n` : ''}**What was done meanwhile**\n${e.did || 'Nothing.'}\n`;
  return `${REPO}/issues/new?labels=unplanned&title=${encodeURIComponent(e.need.slice(0, 120))}&body=${encodeURIComponent(body)}`;
}

const line = (e) => `${e.id.padEnd(5)}${e.state.padEnd(9)}${e.need}${e.character ? ` (${e.character})` : ''}${e.times > 1 ? `, ${e.times} times` : ''}${e.did ? `\n              meanwhile: ${e.did}` : ''}`;
const USAGE = 'morshed unplanned [list [--all]] | add "<what was needed>" [--character NAME] [--why TEXT] [--did TEXT] | once|add-it|drop|open <id>';
function run(root, pos, { json = false, every = false, character, why, did, by = 'command' } = {}) {
  const [what = 'list', x] = pos, SET = { once: 'once', 'add-it': 'add', drop: 'dropped', open: 'open' };
  if (what === 'list') { const l = list(root, { every }); return json ? JSON.stringify(l, null, 2) : l.length ? l.map(line).join('\n') : 'Nothing on the list: every change so far had a tool.'; }
  if (what === 'add') { const e = add(root, { need: x, character, why, did, by }); return json ? JSON.stringify(e) : `listed as ${e.id}: ${e.need}`; }
  if (SET[what]) { const e = settle(root, x, SET[what]); return json ? JSON.stringify(e) : `${e.id}: ${e.state}${e.state === 'add' ? `\n${issueUrl(e)}` : ''}`; }
  throw new Error(USAGE);
}

// The rule itself, for every agent and assistant.
const RULE = 'Work only through Morshed\u2019s tools (its MCP tools and commands): the person can watch, undo and repeat what they do. Never edit a character\u2019s drawing code, edit files, settings or artwork yourself, and never run a script of your own on them. '
  + 'Looking is not changing: open, list and view the files and folders the person names with whatever you have, without asking, then bring in what you need with a tool (pictures: morshed_source import with file). '
  + 'When no tool does what\u2019s needed, stop there: say what is missing with morshed_unplanned, then ask the person (morshed_agent_say with choices, or your answer) whether to do it by hand this once or leave it. Only go on by hand after they say yes, and say what you did in the same entry. ';

module.exports = { list, add, settle, noticed, isSource, commandStarts, byTool, studioHere, studioOpen, tell, issueUrl, run, RULE, USAGE, STATES };
