// Windows only (test/all.js loads it into each test): a test's own temporary folder
// that's still in use when the test ends is left for the system to clear, instead of
// failing the test. Anything else that can't be removed still fails.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const rm = fs.rmSync, top = (p) => path.dirname(path.resolve(p)).toLowerCase() === fs.realpathSync(os.tmpdir()).toLowerCase() || path.dirname(path.resolve(p)).toLowerCase() === path.resolve(os.tmpdir()).toLowerCase();
fs.rmSync = (p, o) => { try { return rm(p, o); } catch (e) { if (!/^(EPERM|EBUSY|ENOTEMPTY)$/.test(e.code) || !top(String(p))) throw e; } };
