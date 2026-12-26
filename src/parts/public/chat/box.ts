import { useSyncExternalStore } from 'react';
import type { Device } from '../../../data/types.ts';
import { ask, send, wsBase, type Msg } from '../../../live/api.ts';
import { feature, nodeOf, raw } from '../../../live/core.ts';
import { fetchPage, loginKey } from '../../../live/door.ts';
import { nodeId, userKey } from '../../../live/map.ts';
import { LIVE } from '../../../mode.ts';
import { get, set, toast, watch } from '../../../store.ts';
import { forget, onChatNotice, useNotices, type Notice } from '../../../ui/notices.ts';
import { Line, type Entry, type Door } from './line.ts';
import { tell } from './news.ts';
import { canChat, canChatUser, pushes } from './rules.ts';
import { SampleLine } from './sample.ts';

/* The conversations open in the app. `chat` in the store is the one on the screen: a device's id, or a person's as in #user-… */
export interface Talking {
  key: string;
  sid: string;
  line: Line;
  name: string;
  /** Second line of the header. */ sub?: string;
  device?: Device;
  unread: number;
  request(): void;
}
let all: Talking[] = [];
const past = new Map<string, Entry[]>(),
  watching = new Set<() => void>();
const changed = () => {
  all = [...all];
  watching.forEach(f => f());
};
export const useTalking = () =>
  useSyncExternalStore(
    f => {
      watching.add(f);
      return () => watching.delete(f);
    },
    () => all,
  );

const enc = encodeURIComponent,
  person = (key: string) => raw.users.find(u => userKey(u._id) === key);
/** The server's list of helpers for direct connections is only written into its own chat page. */
export const iceFrom = (vars: Record<string, string>): RTCConfiguration | undefined => {
  try {
    const v = vars.webrtcconfig || vars.webrtcconfiguration;
    return v ? (JSON.parse(decodeURIComponent(v)) as RTCConfiguration) : undefined;
  } catch {
    return undefined;
  }
};
export const relayUrl = (sid: string, auth: string) =>
  `${wsBase}meshrelay.ashx?id=${sid}${auth}${loginKey ? `&key=${enc(loginKey)}` : ''}`;
function door(t: () => string): Door {
  let ice: Promise<RTCConfiguration | undefined> | undefined;
  return {
    ice: () => (ice ??= fetchPage(`messenger?id=${t()}`).then(p => iceFrom(p.vars))),
    url: async () => relayUrl(t(), `&auth=${enc((await ask({ action: 'authcookie' })).cookie)}`),
  };
}

/** Opens the chat window. Takes a device or the raw record of an account. */
export const openChat = (who: Device | Msg) =>
  set({ chat: typeof (who as Msg)._id === 'string' ? userKey((who as Msg)._id) : who.id });

function put(t: Omit<Talking, 'line' | 'unread' | 'request'>, ask: Msg | null, push = false) {
  const talk: Talking = {
    ...t,
    unread: 0,
    line: undefined as unknown as Line,
    request: () => {
      if (ask)
        try {
          send(ask);
        } catch {
          toast('Not connected to the server', 'bad');
        }
    },
  };
  const line = (talk.line = LIVE
    ? new Line(
        t.name,
        door(() => talk.sid),
        push,
      )
    : new SampleLine(t.name, t.key === 'n1' ? 0 : 1200));
  line.entries = past.get(t.key) ?? line.entries;
  line.onNews = (what, text) => {
    const seen = get().chat === talk.key;
    if (!seen && what !== 'joined') {
      talk.unread++;
      changed();
    }
    tell(line, what, text, seen, () => set({ chat: talk.key }));
  };
  all.push(talk);
  changed();
  return talk;
}
/** Makes sure there is a conversation behind `key`. Resolves to why not. */
export function begin(key: string): string | undefined {
  const old = all.find(t => t.key === key);
  if (old) {
    if (old.unread) {
      old.unread = 0;
      changed();
    }
    return undefined;
  }
  const d = get().devices.find(x => x.id === key);
  if (d) {
    if (!canChat(d)) return d.online ? 'This account may not chat with this device.' : `${d.name} is offline.`;
    if (LIVE && feature(2)) return 'This server only works on the local network and cannot open a chat on devices.';
    const node = nodeOf(key);
    if (!LIVE && key === 'n1' && !past.has(key)) past.set(key, sampleTalk());
    const t = put(
      {
        key,
        device: d,
        name: d.name,
        sub: d.users.map(u => u.split('\\').pop()).join(', '),
        sid: LIVE ? `meshmessenger/${enc(nodeId(key))}/${enc(raw.me._id)}` : '',
      },
      LIVE ? { action: 'meshmessenger', nodeid: nodeId(key) } : null,
      LIVE && !!pushes(node),
    );
    t.line.start();
    t.request();
    return undefined;
  }
  const waiting = asked.get(key),
    u = LIVE ? person(key) : undefined,
    sample = LIVE ? undefined : get().people.find(p => p.id === key);
  if (waiting) {
    asked.delete(key);
    put(
      { key, name: u ? u.realname || u.name : waiting.name, sid: waiting.sid },
      u ? { action: 'meshmessenger', userid: u._id } : null,
    ).line.start();
    return undefined;
  }
  if (sample) {
    put({ key, name: sample.name, sid: '' }, null).line.start();
    return undefined;
  }
  if (!u) return 'This account was not found.';
  if (!canChatUser(u)) return `${u.realname || u.name} is not signed in at the moment.`;
  const t = put(
    { key, name: u.realname || u.name, sid: `meshmessenger/${enc(u._id)}/${enc(raw.me._id)}` },
    { action: 'meshmessenger', userid: u._id },
  );
  t.line.start();
  t.request();
  return undefined;
}
/** The words stay for the next time. Received files can be 100 MB each, so they go with the chat. */
const light = (e: Entry): Entry => (e.file?.blob ? { ...e, file: { ...e.file, blob: undefined, gone: true } } : e);
export function finish(key: string) {
  const i = all.findIndex(t => t.key === key),
    t = all[i];
  if (!t) return;
  t.line.close();
  past.set(key, t.line.entries.filter(e => !e.held).map(light));
  all.splice(i, 1);
  changed();
  if (get().chat === key) set({ chat: (all[i] ?? all[i - 1])?.key ?? null });
}
const sampleTalk = (): Entry[] =>
  [
    ['them', 'Hi, the badge printer stopped again. It says paused.'],
    ['me', 'Thanks, I can see it. I will connect to your screen, is that all right?'],
    ['them', 'Yes please, go ahead.'],
  ].map(([who, text], i) => ({ key: -9 + i, at: Date.now() - (4 - i) * 60000, who: who as Entry['who'], text }));

/* Requests from other people. The notice carries the whole address: meshmessenger/<who was asked>/<who asks> */
const asked = new Map<string, { sid: string; name: string }>();
export interface Request {
  notice: Notice;
  key: string;
  name: string;
}
function read(n: Notice): (Request & { sid: string }) | null {
  const parts = n.tag?.split('/') ?? [];
  if (parts.length !== 3 || parts[0] !== 'meshmessenger') return null;
  let from = '',
    to = '';
  try {
    to = decodeURIComponent(parts[1]);
    from = decodeURIComponent(parts[2]);
  } catch {
    return null;
  }
  if (!from.startsWith('user/') || from === raw.me._id || to !== raw.me._id) return null;
  return { notice: n, key: userKey(from), name: n.user ?? n.title ?? 'Somebody', sid: n.tag! };
}
export function accept(n: Notice) {
  const r = read(n);
  if (!r) return;
  forget(n.id);
  const open = all.find(t => t.key === r.key);
  // Both asked at the same time: the two of them settle on the same address.
  if (open) {
    if (open.line.state !== 'open' && open.sid !== r.sid) {
      const next = [open.sid, r.sid].sort()[0];
      if (next !== open.sid) {
        const { key, name } = open;
        finish(key);
        asked.set(key, { sid: next, name });
      }
    } else if (open.line.state === 'quiet') open.line.start();
  } else asked.set(r.key, { sid: r.sid, name: r.name });
  begin(r.key);
  set({ chat: r.key });
}
export const decline = (n: Notice) => forget(n.id);
/** Requests nobody has answered yet. One from a person we are already waiting for is taken at once. */
export function useRequests(): Request[] {
  return useNotices()
    .map(read)
    .filter(r => r !== null)
    .filter((r, i, l) => l.findIndex(x => x.key === r.key) === i);
}
export const expecting = (key: string) => all.some(t => t.key === key && t.line.state !== 'open');
onChatNotice(accept);
// Nothing stays open for the next person who signs in here.
watch(() => {
  if (LIVE && get().link === 'out' && (all.length || past.size)) {
    [...all].forEach(t => t.line.close());
    all = [];
    past.clear();
    asked.clear();
    changed();
    if (get().chat) set({ chat: null });
  }
});
/** The same conversation in a window of its own. Both would answer to the same address, so this one ends here. */
export function popOut(t: Talking) {
  const u = new URL(location.pathname, location.origin);
  u.searchParams.set('page', 'messenger');
  u.searchParams.set('id', LIVE ? decodeURIComponent(t.sid) : 'sample');
  u.searchParams.set('title', t.name);
  if (t.line.push) u.searchParams.set('pmt', '1');
  if (loginKey) u.searchParams.set('key', loginKey);
  // Opened empty first: with "noopener" the browser does not tell whether it blocked the window.
  const w = window.open('', '_blank', 'width=460,height=680');
  if (!w) {
    toast('Your browser blocked the new window', 'bad');
    return;
  }
  w.opener = null;
  finish(t.key);
  w.location.replace(u);
}
