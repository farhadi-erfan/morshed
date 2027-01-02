// One turn of the person's own Codex, as a chat their Codex app lists.
//
// `codex exec` makes chats the app hides. Its app-server (what the app itself
// talks to) makes ordinary ones, so this speaks to that: start a chat, or go on
// with an earlier one, name it, send the message, and wait for the turn to end.
//
// A chat that's open in the Codex app is the app's: nobody else may write to it.
// Then the message is queued there, and the app runs it, live, in that same chat
// (`inApp`: its own setup has Morshed's tools). When it can't, the work goes on
// in a copy of the chat, which remembers all of it: never in an empty one.
'use strict';

// Resolves to {thread, said, copied?, inApp?}; rejects with why it stopped. `onThread` hears the chat's id as soon as it has one.
function turn(p, { cwd, text, thread = null, name = null, inApp = false, every = 2000, patience = 40000, onThread = () => {}, version = '0' }) {
  return new Promise((ok, fail) => {
    let buf = '', n = 0, err = '', said = '', id = thread, over = false, how2 = {};
    const waiting = new Map();
    const send = (m) => { try { p.stdin.write(JSON.stringify(m) + '\n'); } catch (e) { /* it ended: 'close' says so */ } };
    const ask = (method, params) => new Promise((yes, no) => { const k = ++n; waiting.set(k, { yes, no }); send({ id: k, method, params }); });
    const end = (fn, v) => { if (over) return; over = true; fn(v); try { p.kill(); } catch (e) { /* gone already */ } };
    const hear = (m) => {
      if (m.method && m.id != null) { // it asks for something: nobody is at a window to say yes
        if (/requestApproval$/.test(m.method)) return send({ id: m.id, result: { decision: 'decline' } });
        if (/elicitation\/request$/.test(m.method)) return send({ id: m.id, result: { action: 'decline', content: null } });
        return send({ id: m.id, error: { code: -32601, message: 'not available here' } });
      }
      if (m.id != null) { const w = waiting.get(m.id); waiting.delete(m.id); if (w) m.error ? w.no(new Error(m.error.message)) : w.yes(m.result); return; }
      const a = m.params || {};
      if (a.threadId && id && a.threadId !== id) return;
      if (m.method === 'item/completed' && a.item && a.item.type === 'agentMessage') said = a.item.text || said;
      if (m.method === 'error' && a.error && !a.willRetry) err = a.error.message || err;
      if (m.method === 'turn/completed') {
        const t = a.turn || {};
        if (t.status === 'completed') end(ok, { thread: id, said, ...how2 }); else end(fail, new Error((t.error && t.error.message) || err || 'it was stopped'));
      }
    };
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch (e) { continue; } hear(m); } });
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {});
    p.on('error', (e) => end(fail, e));
    p.on('close', () => end(fail, new Error(err.trim() || 'it ended before it answered')));
    (async () => {
      await ask('initialize', { clientInfo: { name: 'morshed', title: 'Morshed', version }, capabilities: { experimentalApi: true } });
      send({ method: 'initialized' });
      const how = { cwd, sandbox: 'read-only', approvalPolicy: 'never' };
      const input = [{ type: 'text', text, text_elements: [] }];
      let r = null, open = false;
      const resume = async () => { try { r = await ask('thread/resume', { threadId: thread, ...how }); open = false; } catch (e) { open = /active writer/i.test(e.message); } }; // else: deleted or archived there: a new one
      if (thread) await resume();
      if (open && inApp) {
        if (await viaApp(ask, { thread, input, every, patience, resume, over: () => over })) return end(ok, { thread, said: '', inApp: true });
      }
      if (open) try { r = await ask('thread/fork', { threadId: thread, ...how }); how2 = { copied: true }; } catch (e) { /* a new one */ }
      if (!r) r = await ask('thread/start', how);
      const fresh = id !== r.thread.id;
      id = r.thread.id; onThread(id);
      await ask('turn/start', { threadId: id, input });
      if (fresh && name) ask('thread/name/set', { threadId: id, name }).catch(() => {});
    })().catch((e) => end(fail, e));
  });
}

// Queue it for the app that has the chat open. True when the app ran it (and it has ended); false when
// it didn't take it, and the message is out of the queue again.
async function viaApp(ask, { thread, input, every, patience, resume, over }) {
  const rest = () => new Promise((ok) => setTimeout(ok, every));
  const latest = async () => ((await ask('thread/turns/list', { threadId: thread, limit: 1, sortDirection: 'desc' })).data || [])[0] || null;
  let mine, before;
  try { before = await latest(); mine = (await ask('thread/queue/add', { threadId: thread, input, clientUserMessageId: require('crypto').randomUUID() })).queuedSubmission.id; } catch (e) { return false; } // an older Codex
  const queued = async () => ((await ask('thread/queue/list', { threadId: thread })).data || []).some((x) => (x.id || (x.queuedSubmission || {}).id) === mine);
  for (const t0 = Date.now(); await queued();) {
    if (over()) return false;
    if (Date.now() - t0 > patience) {
      try { await ask('thread/queue/delete', { threadId: thread, queuedSubmissionId: mine }); } catch (e) { if (!(await queued())) break; } // taken at the last moment
      await resume(); // closed there since: it's ours to go on with
      return false;
    }
    await rest();
  }
  for (const t0 = Date.now(); !over() && Date.now() - t0 < 60 * 60000; await rest()) {
    const t = await latest();
    if (t && (!before || t.id !== before.id) && t.status !== 'inProgress') { if (t.status === 'failed') throw new Error((t.error && t.error.message) || 'it was stopped'); return true; }
    if (!t || (before && t.id === before.id)) { if (Date.now() - t0 > 60000) return true; } // taken, and nothing came of it
  }
  return true;
}

module.exports = { turn };
