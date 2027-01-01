// The studio page as one text: studio.html with its own styles and scripts
// (editor/studio/) put back where they load, for tests that read the page.
'use strict';
const fs = require('fs');
const path = require('path');
const ED = path.join(__dirname, '..', 'editor');
const own = (f) => fs.readFileSync(path.join(ED, 'studio', f), 'utf8');
module.exports = () => fs.readFileSync(path.join(ED, 'studio.html'), 'utf8')
  .replace(/<link rel="stylesheet" href="\/morshed\/editor\/studio\/([\w-]+\.css)">/g, (m, f) => `<style>\n${own(f)}</style>`)
  .replace(/<script src="\/morshed\/editor\/studio\/([\w-]+\.js)"><\/script>/g, (m, f) => `<script>\n${own(f)}</script>`);
// The same page as a running studio serves it: every script of its own must load.
module.exports.served = async (base) => {
  const get = async (p) => { const r = await fetch(base + p); if (r.status !== 200) throw new Error(`${p}: ${r.status}`); return r.text(); };
  const html = await get('/');
  const own = [...html.matchAll(/<script src="(\/morshed\/editor\/studio\/[\w-]+\.js)">/g)].map((m) => m[1]);
  if (!own.length) throw new Error('the studio page loads none of its scripts');
  return [html, ...await Promise.all(own.map(get))].join('\n');
};
