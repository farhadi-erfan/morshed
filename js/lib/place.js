// Where in the studio an edit shows: {tab, character?, state?, part?, view?, scenario?}.
// An open studio goes there when the project is edited from outside it (a
// command, an agent's own file edits), unless Follow is off or you're busy in it.
// A command knows exactly where it worked (ofCommand); files tell the character
// or scenario and the tab (ofFiles). Both are noted in the project's change log
// (actions.js) as a 'show', which every open studio hears.
'use strict';
const path = require('path');

const TAB = { parts: 'parts', draw: 'parts', anim: 'animate', rig: 'rig', behavior: 'behavior', scenario: 'scenarios', scenarios: 'scenarios', assets: 'assets', asset: 'assets' };
const RECENT = 4000; // a place noted this recently covers the files that change with it

// args: the command's words after its name. null: it only read, or shows nowhere.
function ofCommand(cmd, args) {
  if (!TAB[cmd] || args.includes('--help') || args.includes('-h') || args.includes('--dry-run')) return null;
  const { isWrite } = require('./agentlive'), { pos, opt } = require('./cli').parseArgs(args);
  const s = (v) => (typeof v === 'string' ? v : null);
  if (cmd === 'scenario' || cmd === 'scenarios') return pos[0] !== 'library' && pos[0] !== 'rm' && pos[1] && isWrite('rigkit_scenario', { args: pos }) ? { tab: 'scenarios', scenario: pos[1] } : null;
  if (cmd === 'assets' || cmd === 'asset') return pos[0] === 'prop' && pos[1] ? { tab: 'parts', character: pos[1] } : ['tag', 'set', 'label', 'kind'].includes(pos[0]) ? { tab: 'assets' } : null;
  if (cmd === 'draw') return pos[0] ? { tab: 'parts', character: pos[0] } : null;
  const rest = pos.slice(1);
  if (!pos[0] || !isWrite(`rigkit_${cmd}`, { args: [...rest, ...(opt.apply ? ['--apply'] : [])] })) return null;
  const at = { tab: TAB[cmd], character: pos[0], view: s(opt.view) };
  if (cmd === 'parts') at.part = rest[1] || null;
  if (cmd === 'rig') { if (rest[0] === 'view') { at.tab = 'parts'; at.view = rest[2] || null; } else at.part = rest[1] || null; }
  if (cmd === 'anim' && !['inputs', 'limbs'].includes(rest[0])) { at.state = rest[1] || null; at.part = rest[2] || null; }
  return at;
}

// files: absolute paths that changed; cfg: the loaded project. The one place that says most, or null.
function ofFiles(cfg, root, files) {
  const spots = [];
  for (const f of files) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    const sc = rel.match(/^scenarios\/([^/_][^/]*)\.json$/);
    if (sc) { spots.push([3, { tab: 'scenarios', scenario: sc[1] }]); continue; }
    const c = cfg.characters.find((x) => f.startsWith(path.dirname(x.rig) + path.sep));
    if (!c) continue;
    const in_ = path.relative(path.dirname(c.rig), f).split(path.sep).join('/');
    if (in_ === 'behavior.json') spots.push([5, { tab: 'behavior', character: c.name }]);
    else if (/^(anim[\w-]*\.js|edits\/(poses|expressions|inputs|limbs)[\w-]*\.json)$/.test(in_)) spots.push([4, { tab: 'animate', character: c.name }]);
    else if (/^edits\/pivots\.json$/.test(in_)) spots.push([4, { tab: 'rig', character: c.name }]);
    else if (in_ === 'draw.py' || /^edits\//.test(in_)) spots.push([3, { tab: 'parts', character: c.name, part: (in_.match(/^edits\/parts\/([\w-]+)\.svg$/) || [])[1] || null }]);
    // parts/ and the rig are written by the drawing code: they follow from it.
  }
  // Several characters at once (an update, a merge): nowhere in particular.
  if (new Set(spots.map(([, s]) => s.character || s.scenario)).size > 1) return null;
  return spots.length ? spots.sort((a, b) => b[0] - a[0])[0][1] : null;
}

function note(root, at, by) { return require('./actions').record(root, { type: 'show', ...at, by }); }
// The last place noted after a time (ms), if any.
function last(root, since = 0) { return require('./actions').since(root).changes.filter((c) => c.type === 'show' && c.at > since).pop() || null; }

module.exports = { ofCommand, ofFiles, note, last, RECENT };
