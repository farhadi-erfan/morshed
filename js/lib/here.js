// Is the project still where it was opened? A folder moved, renamed or deleted while a
// studio or an agent's server has it open must not come back half-made at its old place,
// so they stop writing. here(dir) -> gone(): true once it isn't that folder any more.
'use strict';
const fs = require('fs');
const id = (d) => { try { const s = fs.statSync(d, { bigint: true }); return s.isDirectory() ? `${s.dev}:${s.ino}` : null; } catch (e) { return null; } };
function here(dir) {
  const was = id(dir);
  return () => !!was && id(dir) !== was;
}
const SAYS = 'This project\u2019s folder was moved, renamed or deleted while it was open. Open it from where it is now. Everything saved is in it.';
module.exports = { here, SAYS };
