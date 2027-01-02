// The project's rules in one list (js/lib/rules.js): for everyone, with a character's
// exceptions, and what editing set; each holds in the build, and in the Project tab.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFile } = require('child_process');
const BIN = path.join(__dirname, '..', 'bin', 'morshed.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-rules-')), env = { ...process.env }; delete env.MORSHED_INSIDE; for (const k of ['CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
const go = (...a) => new Promise((ok, no) => execFile(process.execPath, ['--no-warnings', BIN, ...a], { cwd: dir, env }, (e, o, err) => (e ? no(new Error(err || o)) : ok(o))));
const fails = async (re, ...a) => { let e = null; try { await go(...a); } catch (x) { e = x; } assert(e && re.test(e.message), `${a.join(' ')}: ${e && e.message}`); };
let server, browser;
(async () => {
  await go('init', 'pip'); await go('draw', 'pip');
  await go('anim', 'pip', 'new-state', 'hello', '--view', 'front', '--frames', '60');
  for (const [t, r] of [[0, 0], [0.5, 150], [1, 0]]) await go('anim', 'pip', 'key', 'hello', 'armL', '--at', String(t), '--rot', String(r));
  const C = require('../js/lib/config'), R = require('../js/lib/rules'), S = require('../js/lib/states'), P = require('../js/lib/paint');
  const file = path.join(dir, 'morshed.config.js'), cfg = () => C.load(file), name = cfg().characters[0].name, ch = () => cfg().characters.find((c) => c.name === name);
  const list = () => R.list(cfg(), file), rule = (id) => list().find((r) => r.id === id);
  assert.strictEqual(rule('shade:front').on, false); assert.strictEqual(rule('shade:side').on, true); assert.strictEqual(rule('hands').on, true);
  assert(list().every((r) => !/[{}]|\.json|drawRules/.test(r.words + (r.note || ''))), 'in plain words');

  // ---- the far side: for everyone, then one character's exception
  await go('parts', name, 'far', 'armL'); const shaded = () => JSON.stringify(C.readRig(ch()).views.front) !== JSON.stringify(C.readRig(ch(), { far: false }).views.front);
  assert(!shaded()); await go('rules', 'shade:front', 'on'); assert(shaded());
  await go('rules', `shade:front@${name}`, 'off'); assert(!shaded(), 'its exception wins'); assert.deepStrictEqual(rule('shade:front').except, [name]);
  await go('rules', `shade:front@${name}`, 'remove'); assert(shaded()); await go('rules', 'shade:front', 'off'); assert(!shaded());
  assert.strictEqual((require('../js/lib/project').read(file) || {}).rules, undefined, 'back as it comes: nothing kept');

  // ---- hands: back and palm by themselves, or not
  await go('parts', name, 'hands');
  const look = () => S.resolve(C.readRig(ch()), C.setupFor(cfg(), ch()), {}).states.map((s) => s.looks.handL || s.looks.handR);
  const turning = JSON.stringify(look()); assert(/palm/.test(turning), turning);
  await go('rules', 'hands', 'off'); assert(!/palm/.test(JSON.stringify(look())), 'the back, always');
  await go('rules', `hands@${name}`, 'on'); assert.strictEqual(JSON.stringify(look()), turning); assert.strictEqual(rule('hands').on, false);
  await go('rules', `hands@${name}`, 'remove'); await go('rules', 'hands', 'on'); assert.strictEqual(JSON.stringify(look()), turning);

  // ---- what editing set is listed, and goes away
  const order = () => JSON.stringify(C.readRig(ch()).views.front), drawn = order();
  await go('parts', name, 'order', 'foreL', '--before', 'legR'); const o = list().find((r) => r.id === `order:foreL@${name}`);
  assert(o && /is drawn behind/.test(o.words), JSON.stringify(list().map((r) => r.id)));
  await go('rules', o.id, 'remove'); assert(!rule(o.id)); assert.strictEqual(order(), drawn);
  await go('parts', name, 'parent', 'foreL', 'head'); const m = rule(`parent:foreL@${name}`); assert(m && /moves with/.test(m.words) && !/moves with $/.test(m.words), JSON.stringify(m));
  await go('rules', m.id, 'remove'); assert(!rule(m.id)); assert.strictEqual(order(), drawn);
  await go('project', 'accept', name, '--check', 'gait', '--view', 'side'); const a = list().find((r) => /^accept:/.test(r.id)); assert(a); await go('rules', a.id, 'remove'); assert(!rule(a.id));
  await fails(/no rule/, 'rules', 'nope', 'on'); await fails(/whole project/, 'rules', 'hands', 'remove'); await fails(/no character/, 'rules', 'hands@nobody', 'on');

  // ---- the Project tab: a switch, an exception, and the art follows
  const RD = require('../js/lib/render'), pw = RD.find('playwright-core', path.resolve(__dirname, '..')); if (!pw) return console.log('rules: ok (the studio part is skipped: morshed render --setup)');
  await go('build');
  server = spawn(process.execPath, ['--no-warnings', BIN, 'editor', '--port', '0'], { cwd: dir, env });
  const url = await new Promise((ok, no) => { let b = ''; const f = (d) => { b += d; const u = /http:\/\/[^\s]+/.exec(b); if (u) ok(u[0]); }; server.stdout.on('data', f); server.stderr.on('data', f); setTimeout(() => no(new Error(b)), 15000); });
  ({ browser } = await RD.launch(require(pw).chromium)); const page = await browser.newPage(); page.setDefaultTimeout(15000); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(url); await page.waitForFunction(() => typeof show === 'function' && typeof cur !== 'undefined' && cur); await page.evaluate(() => show('project'));
  // One section at a time; a change saves itself, and the views wait for Save.
  const shown = () => page.evaluate(() => ['#pjNameRow', '#pjViews', '#pjRules', '#pjAI', '#pjControls'].filter((q) => document.querySelector(q).offsetParent));
  await page.waitForSelector('.pjNav [data-pane=overview][aria-selected=true]'); assert.deepStrictEqual(await shown(), ['#pjNameRow']);
  const PJ = () => require('../js/lib/project').read(file) || {};
  await page.fill('#pjName', 'Friends'); await page.press('#pjName', 'Tab'); await page.waitForFunction(() => document.getElementById('projName').textContent === 'Friends'); assert.strictEqual(PJ().name, 'Friends');
  await page.click('.pjNav [data-pane=views]'); assert.deepStrictEqual(await shown(), ['#pjViews']); assert(!(await page.isVisible('.pjBar')));
  const before = JSON.stringify(PJ().views); await page.click('#pjAddView'); await page.waitForSelector('.pjBar', { state: 'visible' }); assert.strictEqual(JSON.stringify(PJ().views), before, 'not saved yet');
  await page.click('.pjBar [data-v=undo]'); await page.waitForFunction(() => document.querySelectorAll('#pjViewRows tbody tr').length === 2); assert.deepStrictEqual(await shown(), ['#pjViews'], 'stays where it was');
  await page.click('.pjNav [data-pane=assistant]'); assert.deepStrictEqual(await shown(), ['#pjAI']);
  await page.check('input[name=pjMode][value=none]'); for (let i = 0; i < 50 && (PJ().ai || {}).mode !== 'none'; i++) await page.waitForTimeout(100); assert.strictEqual(PJ().ai.mode, 'none'); assert.strictEqual(JSON.stringify(PJ().views), before);
  await page.click('.pjNav [data-pane=controls]'); assert.deepStrictEqual(await shown(), ['#pjControls']);
  await page.click('.pjNav [data-pane=rules]'); assert.deepStrictEqual(await shown(), ['#pjRules']);
  await page.waitForSelector('#pjRules [data-rule=hands]:checked');
  const settled = () => page.waitForFunction(() => !document.querySelector('#pjRules[aria-busy]'));
  await page.click('#pjRules [data-rule=hands]'); await page.waitForSelector('#pjRules [data-rule=hands]:not(:checked)'); await settled(); assert.strictEqual(rule('hands').on, false);
  await page.click('#pjRules [data-except=hands]'); await page.click('.menu button, [role=menuitem]'); await page.waitForSelector(`#pjRules [data-rule="hands@${name}"]:checked`); await settled();
  assert.strictEqual(JSON.stringify(look()), turning);
  await page.click(`#pjRules [data-rmrule="hands@${name}"]`); await page.waitForSelector(`#pjRules [data-rule="hands@${name}"]`, { state: 'detached' }); await settled();
  assert.deepStrictEqual(errs, []); console.log('rules: ok');
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { if (browser) await browser.close(); if (server) server.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
