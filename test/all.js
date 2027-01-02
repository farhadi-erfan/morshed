// Every test in package.json's "test", several at once, without stopping at the first failure.
//   node test/all.js [--jobs 4] [name part…]
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2), j = args.indexOf('--jobs'), jobs = j >= 0 ? +args.splice(j, 2)[1] : Math.max(2, Math.min(6, os.cpus().length));
const list = require('../package.json').scripts.test.split(' && ').map((c) => c.replace(/^node /, '')).filter((t) => !args.length || args.some((a) => t.includes(a)));
const failed = []; let at = 0;
const one = () => new Promise((ok) => {
  const t = list[at++];
  if (!t) return ok();
  const t0 = Date.now(), c = spawn(process.execPath, ['--no-warnings', ...(process.platform === 'win32' ? ['--require', path.join(__dirname, 'win-cleanup.js')] : []), t], { cwd: ROOT, env: process.env });
  let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out += d; });
  const timer = setTimeout(() => { out += '\n(stopped: over 4 minutes)'; c.kill('SIGKILL'); }, 240000);
  c.on('close', (code) => { clearTimeout(timer); const bad = code !== 0; console.log(`${bad ? 'FAIL' : 'ok  '} ${t} ${((Date.now() - t0) / 1000).toFixed(0)}s`); if (bad) failed.push({ t, out }); one().then(ok); });
});
Promise.all(Array.from({ length: jobs }, one)).then(() => {
  for (const f of failed) console.log(`\n==== ${f.t}\n${f.out.trim().split('\n').slice(-25).join('\n')}`);
  console.log(`\n${list.length - failed.length} of ${list.length} passed`);
  process.exit(failed.length ? 1 : 0);
});
