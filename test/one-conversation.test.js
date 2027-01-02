// One conversation: what's said in the studio, in another window or in the agent's own chat is in
// all of them; a question is answered once, wherever; it stays in view with the chat closed.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const KIT = path.resolve(__dirname, '..'), BIN = path.join(KIT, 'bin/morshed.js'), G = require('../js/lib/golzar'), R = require('../js/lib/render');
(async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'morshed-talk-'))), cf = path.join(tmp, 'morshed.config.js');
  const env = { ...process.env }; for (const k of ['MORSHED_INSIDE', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'AI_AGENT']) delete env[k];
  const go = (...a) => { const r = cp.spawnSync(process.execPath, [BIN, ...a], { cwd: tmp, env, encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr || r.stdout); };
  go('init', 'pip'); go('draw', 'pip'); go('build'); go('project', 'set', '{"description":"A friend"}');
  const M = require('../js/lib/mcp'), c = M.core({ root: tmp, config: cf });
  const call = async (name, args = {}) => { const r = (await M.handle(c, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert(!r.isError, r.content[0].text); return r.content[0].text; };
  const chat = async () => JSON.parse(await call('morshed_agent_chat'));
  // Asked by the agent, answered in its own chat.
  await call('morshed_agent_say', { message: 'Round or pointed shoes?', choices: ['Round', 'Pointed'] });
  assert.strictEqual((await chat()).open, 'Round or pointed shoes?');
  assert(/it answers/.test(await call('morshed_agent_say', { message: 'Pointed', from: 'you' })));
  let t = await chat(); assert.strictEqual(t.open, null); assert.strictEqual(t.messages[0].answered, 'Pointed'); assert.strictEqual(t.messages[1].who, 'the person');
  // A window that hasn't seen everything doesn't wipe it, or undo an answer.
  const all = G.conversation(tmp, 99).messages, stale = { ...all[0] }; delete stale.answered;
  G.saveChats(tmp, null, { coordinator: [stale, { id: 'p1', role: 'you', text: 'hello', at: Date.now() + 5 }] });
  const now = G.conversation(tmp, 99); assert.deepStrictEqual(now.messages.map((m) => m.text), ['Round or pointed shoes?', 'Pointed', 'hello']); assert.strictEqual(now.open, null);
  // The chats: a new one puts this one in the list; what a window still held for it goes there; opened again it's whole.
  const C = require('../js/lib/chats'), one = C.currentId(tmp), said = () => G.conversation(tmp, 99).messages.map((m) => m.text);
  let mv = G.moveChat(tmp, null, { act: 'new' }); assert.deepStrictEqual(said(), []); assert.notStrictEqual(C.currentId(tmp), one);
  assert.strictEqual(mv.chats.length, 1); assert.strictEqual(mv.chats[0].title, 'Pointed'); assert.ok(!mv.chats[0].messages);
  G.saveChats(tmp, null, { chat: one, coordinator: [{ id: 'late', role: 'ai', text: 'late answer', at: Date.now() + 9 }] }); assert.deepStrictEqual(said(), []);
  await call('morshed_agent_say', { message: 'In the new one' });
  mv = G.moveChat(tmp, null, { act: 'archive' }); assert.deepStrictEqual([mv.chats.length, mv.archived.length], [1, 1]); assert.deepStrictEqual(said(), []);
  mv = G.moveChat(tmp, null, { act: 'open', id: one }); assert.deepStrictEqual(said(), ['Round or pointed shoes?', 'Pointed', 'hello', 'late answer']); assert.strictEqual(C.currentId(tmp), one); assert.deepStrictEqual([mv.chats.length, mv.archived.length], [0, 1]);
  assert.throws(() => G.moveChat(tmp, null, { act: 'open', id: 'nope' }), /isn't in the list/);
  // What was said in the tabs' own chats, when there were any, is in the list: once.
  const CH = require('../js/lib/chats'), old = [{ character: 'pip', area: 'parts', messages: [{ role: 'you', text: 'longer ears', at: 5 }] }]; CH.gather(tmp, old); CH.gather(tmp, old);
  const arch = CH.list(tmp, { area: 'any' }).archived.filter((c) => c.title === 'longer ears'); assert.strictEqual(arch.length, 1);
  assert.strictEqual(G.moveChat(tmp, null, { act: 'open', area: 'any', id: arch[0].id }).messages[0].text, 'longer ears'); G.moveChat(tmp, null, { act: 'archive', area: 'any' });
  const pd = path.join(tmp, 'characters/pip'); G.saveChats(tmp, pd, { areas: { parts: [{ role: 'you', text: 'a hat' }], animate: [{ role: 'you', text: 'hop' }] } });
  mv = G.moveChat(tmp, pd, { act: 'archive', area: 'parts', character: 'pip' }); assert.strictEqual(mv.archived[0].title, 'a hat'); assert.deepStrictEqual(Object.keys(G.loadChats(tmp, pd).areas), ['animate']);
  assert.deepStrictEqual(G.moveChat(tmp, pd, { act: 'open', area: 'parts', character: 'pip', id: mv.archived[0].id }).messages[0].text, 'a hat');
  const pw = R.find('playwright-core', KIT);
  if (!pw) { console.log('one conversation: the page part skipped (run `morshed render --setup` to test it)'); fs.rmSync(tmp, { recursive: true, force: true }); return; }
  const ed = cp.spawn(process.execPath, [BIN, 'editor', '--port', '0'], { cwd: tmp, env });
  const url = await new Promise((ok, no) => { let o = ''; for (const s of [ed.stdout, ed.stderr]) s.on('data', (d) => { o += d; const m = o.match(/http:\/\/[\w.:]+\/[^\s]*/); if (m) ok(m[0]); }); ed.on('exit', () => no(new Error(o))); });
  const { browser } = await R.launch(require(pw).chromium);
  try {
    const errs = [], open = async () => { const p = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(url); await p.waitForFunction(() => typeof cur !== 'undefined' && cur && xLoaded); await p.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }); return p; };
    const [a, b] = await Promise.all([open(), open()]);
    await call('morshed_agent_say', { message: 'Shall he wave first?', choices: ['Yes', 'Walk first'] });
    for (const p of [a, b]) { await p.waitForSelector('#askCard', { timeout: 6000 }); assert(/Shall he wave first/.test(await p.textContent('#askCard'))); }
    if (process.env.SHOTS) await a.screenshot({ path: path.join(process.env.SHOTS, 'ask.png') });
    // Answered in one window: closed in the other, and for the agent.
    await a.evaluate(() => { window.askServer = askServer = async () => ({ reply: 'A wave it is.' }); });
    await a.click('#askCard .mpick button:has-text("Yes")');
    await b.waitForFunction(() => !document.querySelector('#askCard') && XCHAT.some((m) => m.text === 'A wave it is.'), null, { timeout: 8000 });
    assert.strictEqual((await chat()).open, null);
    // Answered in the agent's own chat: closed here, and what was said shows.
    await call('morshed_agent_say', { message: 'Anything else?', ask: true }); await a.waitForSelector('#askCard', { timeout: 6000 });
    await call('morshed_agent_say', { message: 'No, that is all', from: 'you' });
    await a.waitForFunction(() => !document.querySelector('#askCard') && XCHAT[XCHAT.length - 1].text === 'No, that is all', null, { timeout: 6000 });
    // With the chat open there is no card: the question is there, then its answer.
    await a.evaluate(() => asstOpen()); await call('morshed_agent_say', { message: 'Blue or green?', choices: ['Blue', 'Green'] });
    await a.waitForFunction(() => /Blue or green/.test(document.querySelector('#xChatLog .asks')?.textContent || ''), null, { timeout: 6000 }); assert(!(await a.$('#askCard')));
    await call('morshed_agent_say', { message: 'Green', from: 'you' }); await a.waitForFunction(() => /Answered: Green/.test(document.querySelector('#xChatLog').textContent), null, { timeout: 6000 });
    if (process.env.SHOTS) await a.screenshot({ path: path.join(process.env.SHOTS, 'chat.png') });
    // New chat in one window: the other moves to it too; the list brings the first back.
    await a.click('#asstChats'); await a.waitForSelector('#chatList .chatrow.on'); if (process.env.SHOTS) await a.screenshot({ path: path.join(process.env.SHOTS, 'chats.png') });
    const many = await a.evaluate(() => XCHAT.length); await a.click('#chatList >> text=New chat');
    await a.waitForFunction(() => XCHAT.length === 0 && document.querySelector('#chatList').hidden && !document.querySelector('.pane[data-pane=any]').hidden); await b.waitForFunction(() => XCHAT.length === 0, null, { timeout: 6000 });
    await a.waitForTimeout(700); assert.strictEqual(G.conversation(tmp, 99).messages.length, 0);
    await a.click('#asstChats'); await a.waitForSelector('#chatList .chatrow:not(.on) .chatopen'); if (process.env.SHOTS) await a.screenshot({ path: path.join(process.env.SHOTS, 'chats2.png') }); await a.click('#chatList > .chatrow:not(.on) .chatopen');
    await a.waitForFunction((n) => XCHAT.length === n, many); await b.waitForFunction((n) => XCHAT.length === n, many, { timeout: 6000 });
    // Said while the live link was down: there when the window is looked at again.
    await b.evaluate(() => { window.onLive = onLive = async () => {}; }); await call('morshed_agent_say', { message: 'Done while you were away' }); await b.waitForTimeout(1300);
    await b.evaluate(() => window.dispatchEvent(new Event('focus'))); await b.waitForFunction(() => XCHAT.some((m) => m.text === 'Done while you were away'), null, { timeout: 4000 });
    assert.deepStrictEqual(errs, []);
    console.log('one conversation: ok');
  } finally { await browser.close(); ed.kill(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(process.exitCode || 0); }, 300); }
})().catch((e) => { console.error(e); process.exit(1); });
