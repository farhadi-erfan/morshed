// One turn of the person's own Codex, as a chat their Codex app lists.
//
// `codex exec` makes chats the app hides. Its app-server (what the app itself
// talks to) makes ordinary ones, so this speaks to that: start a chat, or go on
// with an earlier one, name it, send the message, and wait for the turn to end.
'use strict';

// Resolves to {thread, said}; rejects with why it stopped. `onThread` hears the chat's id as soon as it has one.
function turn(p, { cwd, text, thread = null, name = null, onThread = () => {}, version = '0' }) {
  return new Promise((ok, fail) => {
    let buf = '', n = 0, err = '', said = '', id = thread, over = false;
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
        if (t.status === 'completed') end(ok, { thread: id, said }); else end(fail, new Error((t.error && t.error.message) || err || 'it was stopped'));
      }
    };
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch (e) { continue; } hear(m); } });
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {});
    p.on('error', (e) => end(fail, e));
    p.on('close', () => end(fail, new Error(err.trim() || 'it ended before it answered')));
    (async () => {
      await ask('initialize', { clientInfo: { name: 'morshed', title: 'Morshed', version } });
      send({ method: 'initialized' });
      const how = { cwd, sandbox: 'read-only', approvalPolicy: 'never' };
      let r = null;
      if (thread) try { r = await ask('thread/resume', { threadId: thread, ...how }); } catch (e) { /* deleted or archived there: a new one */ }
      if (!r) r = await ask('thread/start', how);
      const fresh = id !== r.thread.id;
      id = r.thread.id; onThread(id);
      await ask('turn/start', { threadId: id, input: [{ type: 'text', text, text_elements: [] }] });
      if (fresh && name) ask('thread/name/set', { threadId: id, name }).catch(() => {});
    })().catch((e) => end(fail, e));
  });
}

module.exports = { turn };
