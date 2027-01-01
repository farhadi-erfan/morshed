// morshed mocap: the motion library.
'use strict';
const path = require('path');
const { parseArgs, checkFlags, knownFlags, out } = require('./common');

// The motion library: clips that ship with morshed, CMU's catalog (fetched on
// first use) and folders of BVH files.
function mocapCmd(argv, root = process.cwd()) {
  const { pos, opt } = parseArgs(argv);
  checkFlags(opt, knownFlags(mocapCmd), 'mocap');
  const L = require('../mocaplib');
  const sub = pos[0] || 'list';
  const dirs = opt.folder && opt.folder !== true ? [path.resolve(opt.folder)] : [];
  const use = 'morshed anim <character> from-mocap <clip> --state <state> --apply';
  const line = (c) => `  ${String(c.id).padEnd(20)} ${c.title}${c.loop ? ' (loop' + (c.seconds ? `, ${c.seconds}s` : '') + ')' : c.seconds ? ` (${c.seconds}s)` : ''}  ${c.source}${c.where && c.where !== 'embedded' ? `  [${c.where}]` : ''}`;
  if (sub === 'list' || sub === 'search') {
    const q = sub === 'search' ? pos.slice(1).join(' ') : '';
    if (sub === 'search' && !q) throw new Error('mocap search <words> (e.g. "drunk walk", "jump", "dance")');
    const r = L.search(q, { dirs, limit: opt.all ? 1e9 : opt.limit ? +opt.limit : sub === 'list' ? 1e9 : 40 });
    return out(r, opt.json, () => [
      ...r.clips.map(line),
      r.total > r.clips.length ? `  ... ${r.total - r.clips.length} more (--all)` : '',
      `${r.total} clip${r.total === 1 ? '' : 's'}${sub === 'list' ? ' ship with morshed (search also looks through CMU’s 2,435 clips)' : ''}. Use one: ${use}`,
      'Credits: morshed mocap credits',
    ].filter(Boolean).join('\n'));
  }
  if (sub === 'get') {
    const r = L.resolve(pos[1], root, { say: (m) => console.error(m) });
    return out({ file: r.file, clip: r.clip }, opt.json, () => r.file);
  }
  if (sub === 'credits') return out(L.credits(), opt.json, () => Object.entries(L.credits()).map(([k, v]) => `${k}: ${v}`).join('\n'));
  // For morshed's own library: measure each shipped clip's side/front view into mocap/index.json.
  if (sub === 'measure') { const n = L.measure({ say: (m) => console.error(m) }); return out({ measured: n }, opt.json, () => `measured the view of ${n} clips into mocap/index.json`); }
  throw new Error(`mocap: unknown command "${sub}" (list, search <words>, get <clip>, credits, measure)`);
}

module.exports = { mocapCmd };
