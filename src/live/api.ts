/* Sign-in and the control channel: one websocket that carries every request, reply and live event. */

import { inPlace } from '../mode.ts';

// MeshCentral's messages are untyped JSON whose shape differs per action, so they are read field by field where they are used.
export type Msg = Record<string, any>;

/** Where the server's own addresses start: behind the dev proxy, or one folder up when served from meshcentral-web/public/next/.
    The drop-in views point <base> at next/, so the document's base counts, not the address bar. */
export const base = new URL(import.meta.env.DEV ? '/mesh/' : '../', inPlace('')).href;
export const wsBase = base.replace(/^http/, 'ws');

/** Servers with "loginKey" set want the key from the page's address on every request. */
const key = new URLSearchParams(location.search).get('key'),
  keyed = (path: string) => path + (key ? `?key=${encodeURIComponent(key)}` : '');
/** The server's reason for turning the last connection away. */
export let refusal = '';
/** `greeted`: the server has said who this connection belongs to. Before that nothing is sent: after a break it may be somebody else's, who signed in through another window. */
let socket: WebSocket | null = null,
  greeted = false,
  left = () => {};
const listeners = new Set<(m: Msg) => void>();
export function listen(f: (m: Msg) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

export class Offline extends Error {}
/** Requests that still wait. When the connection goes they will never be answered, so they fail right away. */
const waiting = new Set<(e: Error) => void>();
const dropAll = () => {
  const all = [...waiting];
  waiting.clear();
  all.forEach(f => f(new Offline('The connection to the server was lost')));
};
export function send(m: Msg) {
  if (socket?.readyState !== WebSocket.OPEN || !greeted) throw new Offline('Not connected to the server');
  socket.send(JSON.stringify(m));
}
/** Sends a request and resolves with the first reply that passes `test`. */
export function ask(m: Msg, test: (r: Msg) => boolean = r => r.action === m.action, ms = 15000): Promise<Msg> {
  return new Promise((done, fail) => {
    const end = (e?: Error, r?: Msg) => {
      clearTimeout(late);
      stop();
      waiting.delete(end);
      if (r) done(r);
      else fail(e);
    };
    const stop = listen(r => {
      if (test(r)) end(undefined, r);
    });
    const late = setTimeout(() => end(new Error('No answer from ' + (m.nodeid ? 'the device' : 'the server'))), ms);
    waiting.add(end);
    try {
      send(m);
    } catch (e) {
      end(e as Error);
    }
  });
}
/** Same, for a message the server passes on to one device's agent. */
export const askAgent = (nodeid: string, type: string, more: Msg = {}, ms?: number) =>
  ask({ action: 'msg', type, nodeid, ...more }, r => r.action === 'msg' && r.type === type && r.nodeid === nodeid, ms);

/** The server ended the connection on purpose, for example because too many windows are open. Trying again by itself would only repeat it. */
export class Halted extends Error {}
/** True when the server took the last connection and dropped it again without a word. */
export let cutShort = false;
/** Resolves false when nobody is signed in. `closed` runs if an open channel drops, with the server's words if it did so on purpose. There is never more than one: this ends the one before. */
export function openChannel(closed: (halted?: Halted) => void): Promise<boolean> {
  closeChannel();
  return new Promise((done, fail) => {
    const ws = new WebSocket(wsBase + keyed('control.ashx'));
    let ready = false,
      cause: string | undefined,
      halted: Halted | undefined;
    cutShort = false;
    greeted = false;
    // A server that takes the connection and then says nothing would keep everybody waiting.
    const late = setTimeout(() => {
      if (socket !== ws) return;
      cutShort = false;
      socket = null;
      ws.close();
      dropAll();
      fail(new Error('The server did not answer'));
    }, 20000);
    socket = ws;
    left = () => {
      clearTimeout(late);
      fail(new Offline('Another connection took over'));
    };
    ws.onmessage = e => {
      if (socket !== ws) return;
      if (typeof e.data !== 'string' || e.data[0] !== '{') return;
      const m = JSON.parse(e.data) as Msg;
      if (m.action === 'close') cause = m.msg || m.cause;
      if (m.action === 'stopped') halted = new Halted(String(m.msg ?? ''));
      cutShort = false;
      if (m.action === 'userinfo' && !ready) {
        ready = greeted = true;
        clearTimeout(late);
        done(true);
      }
      listeners.forEach(f => f(m));
      if (m.action === 'close' && !ready) {
        over();
        ws.close();
      } // the server has given its reason. Its end of the connection only closes about two seconds later
    };
    ws.onopen = () => {
      cutShort = true;
    };
    const over = (ws.onclose = () => {
      clearTimeout(late);
      if (socket !== ws) return;
      socket = null;
      dropAll();
      if (ready) closed(halted);
      else if (halted) fail(halted);
      else if (cause) {
        refusal = cause;
        done(false);
      } else fail(new Error('The server could not be reached'));
    });
  });
}
export function closeChannel() {
  const ws = socket;
  if (!ws) return;
  socket = null;
  ws.close();
  dropAll();
  left();
}

/** Ends the session on the server. False when the server did not say so. */
export const signOut = () =>
  fetch(base + keyed('logout'), { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000) }).then(
    r => r.type === 'opaqueredirect' || r.ok,
    () => false,
  );
