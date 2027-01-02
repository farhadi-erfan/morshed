// Where in the studio an edit shows: {tab, character?, state?, part?, view?, scenario?}.
// An open studio goes there when the project is edited from outside it (a
// command, an agent's own file edits), unless you're busy in it.
// A command knows exactly where it worked (ofCommand); files tell the character
// or scenario and the tab (ofFiles). Both are noted in the project's change log
// (actions.js) as a 'show', which every open studio hears.
'use strict';
const path = require('path');

const TAB = { parts: 'parts', draw: 'parts', anim: 'animate', rig: 'rig', behavior: 'behavior', scenario: 'scenarios', scenarios: 'scenarios', assets: 'assets', asset: 'assets', moodboard: 'moodboard' };
const RECENT = 4000; // a place noted this recently covers the files that change with it

// Where in the studio a thing with a name lives (label, rekey).
const KIND_TAB = { character: 'parts', part: 'parts', shape: 'parts', expression: 'parts', option: 'parts', state: 'animate', scenario: 'scenarios', actor: 'scenarios', node: 'behavior', input: 'project', action: 'project', event: 'project', var: 'project' };
function ofLabel(kind, key, where = {}) {
  const tab = KIND_TAB[kind]; if (!tab) return null;
  if (tab === 'project') return { tab };
  if (tab === 'scenarios') return { tab, scenario: kind === 'scenario' ? key : where.scenario };
  return { tab, character: kind === 'character' ? key : where.character || null, ...(kind === 'part' ? { part: key } : {}), ...(kind === 'state' ? { state: key } : {}) };
}

// Pictures (the Generate tab). dir: the character's folder, as given to `morshed source`.
function ofSource(step, dir, id, view) {
  const character = dir ? path.basename(path.resolve(dir)) : null;
  if (!character || !['import', 'frame', 'generate', 'record', 'mark', 'choose', 'use'].includes(step)) return null;
  if (step === 'use') return { tab: 'parts', character, view: view || 'front' };
  // The run to show: the newest, or the one named. A chosen image shows as itself.
  return { tab: 'generate', character, ...(step === 'generate' || step === 'record' ? { run: 'last' } : step === 'mark' ? { run: id } : {}) };
}

// A command that only knows where it worked once it's done says so here.
let SAID = null;
const say = (at) => { SAID = at; };
const said = () => SAID;

// args: the command's words after its name. null: it only read, or shows nowhere.
function ofCommand(cmd, args) {
  if (args.includes('--help') || args.includes('-h') || args.includes('--dry-run')) return null;
  if (cmd === 'source') { const { pos, opt } = require('./cli').parseArgs(args); return ofSource(pos[0], pos[1], pos[2], typeof opt.view === 'string' ? opt.view : null); }
  if (cmd === 'project') return ['set', 'remove', 'accept', 'unaccept'].includes(args[0]) ? { tab: 'project' } : args[0] === 'start' && args[1] ? { tab: 'parts', character: args[1] } : null;
  if (cmd === 'ask') return args.includes('--apply') && ['parts', 'animate', 'behavior'].includes(args[0]) && args[1] ? { tab: args[0], character: args[1] } : null;
  if (!TAB[cmd]) return null;
  const { isWrite } = require('./agentlive'), { pos, opt } = require('./cli').parseArgs(args);
  const s = (v) => (typeof v === 'string' ? v : null);
  if (cmd === 'scenario' || cmd === 'scenarios') return pos[0] !== 'library' && pos[0] !== 'rm' && pos[1] && isWrite('morshed_scenario', { args: pos }) ? { tab: 'scenarios', scenario: pos[1] } : null;
  if (cmd === 'assets' || cmd === 'asset') return pos[0] === 'prop' && pos[1] ? { tab: 'parts', character: pos[1] } : ['tag', 'set', 'label', 'kind'].includes(pos[0]) ? { tab: 'assets' } : null;
  if (cmd === 'moodboard') return pos[0] && pos[0] !== 'list' ? { tab: 'moodboard' } : null;
  if (cmd === 'draw') return pos[0] ? { tab: 'parts', character: pos[0] } : null;
  const rest = pos.slice(1);
  if (!pos[0] || !isWrite(`morshed_${cmd}`, { args: [...rest, ...(opt.apply ? ['--apply'] : [])] })) return null;
  const at = { tab: TAB[cmd], character: pos[0], view: s(opt.view) };
  if (cmd === 'parts') at.part = rest[0] === 'expressions' ? null : rest[1] || null;
  if (cmd === 'rig') { if (rest[0] === 'view') { at.tab = 'parts'; at.view = rest[2] || null; } else at.part = rest[1] || null; }
  if (cmd === 'anim' && !['inputs', 'limbs'].includes(rest[0])) { at.state = rest[1] || null; at.part = rest[2] || null; }
  at.args = [...rest, ...Object.entries(opt).flatMap(([k, v]) => (k === 'config' ? [] : v === true ? [`--${k}`] : [`--${k}`, String(v)]))].slice(0, 14).map((x) => String(x).slice(0, 80));
  return at;
}

// files: absolute paths that changed; cfg: the loaded project. The one place that says most, or null.
function ofFiles(cfg, root, files) {
  const spots = [];
  for (const f of files) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    if (/^(morshed|rigkit)\.project\.json$/.test(rel)) { spots.push([1, { tab: 'project' }]); continue; }
    const sc = rel.match(/^scenarios\/([^/_][^/]*)\.json$/);
    if (sc) { spots.push([3, { tab: 'scenarios', scenario: sc[1] }]); continue; }
    const c = cfg.characters.find((x) => { const r = path.relative(path.dirname(x.rig), f); return r && !r.startsWith('..') && !path.isAbsolute(r); });
    if (!c) continue;
    const in_ = path.relative(path.dirname(c.rig), f).split(path.sep).join('/');
    if (in_ === 'behavior.json') spots.push([5, { tab: 'behavior', character: c.name }]);
    else if (/^(anim[\w-]*\.js|edits\/(poses|expressions|inputs|limbs)[\w-]*\.json)$/.test(in_)) spots.push([4, { tab: 'animate', character: c.name }]);
    else if (/^edits\/pivots\.json$/.test(in_)) spots.push([4, { tab: 'rig', character: c.name }]);
    else if (in_ === 'draw.py' || /^edits\//.test(in_)) spots.push([3, { tab: 'parts', character: c.name, part: (in_.match(/^edits\/parts\/([\w-]+)\.svg$/) || [])[1] || null }]);
    else if (/^source\//.test(in_)) spots.push([2, { tab: 'generate', character: c.name }]);
    // parts/ and the rig are written by the drawing code: they follow from it.
  }
  // Several characters at once (an update, a merge): nowhere in particular.
  if (new Set(spots.map(([, s]) => s.character || s.scenario)).size > 1) return null;
  return spots.length ? spots.sort((a, b) => b[0] - a[0])[0][1] : null;
}

// agent: a coding agent ran the command, so the studio's pointer can say so.
const byAgent = () => !!(process.env.CLAUDECODE || process.env.CODEX_THREAD_ID || process.env.CODEX_SANDBOX || process.env.AI_AGENT);
function note(root, at, by) { return require('./actions').record(root, { type: 'show', ...at, by, ...(by === 'cli' && byAgent() ? { agent: true } : {}) }); }
// The last place noted after a time (ms), if any.
function last(root, since = 0) { return require('./actions').since(root).changes.filter((c) => c.type === 'show' && c.at > since).pop() || null; }

// A command that changes the project, wherever it shows (an agent's waits while the person works).
const edits = (cmd, args) => !!ofCommand(cmd, args) || (!args.includes('--help') && ((cmd === 'files' && args[0] === 'save') || ['label', 'rekey', 'replace'].includes(cmd) || (cmd === 'history' && ['undo', 'back'].includes(args[0])) || (cmd === 'versions' && args.includes('restore'))));
module.exports = { edits, byAgent, say, said, ofLabel, ofCommand, ofFiles, note, last, RECENT };
