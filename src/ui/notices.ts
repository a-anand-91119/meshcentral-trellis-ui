import { useSyncExternalStore } from 'react';
import { LIVE } from '../mode.ts';
import { getBrand, brandName, safeUrl } from '../parts/brand/brand.ts';
import { get, go, openDevice, set } from '../store.ts';
import { getPref } from '../live/prefs.ts';

export interface Notice {
  id: number;
  time: number;
  title?: string;
  text: string;
  /** Device id, and its name when it came in. */ device?: string;
  name?: string;
  tag?: string;
  url?: string;
  user?: string;
}
let list: Notice[] = LIVE
  ? []
  : [
      {
        id: 1,
        time: Date.now() - 4 * 60000,
        device: 'n1',
        name: 'RECEPTION-01',
        text: 'Help requested from grace: The label printer does not print',
      },
      { id: 2, time: Date.now() - 38 * 60000, device: 'n5', name: 'WAREHOUSE-02', text: 'Agent disconnected' },
    ];
const watching = new Set<() => void>(),
  shown = new Map<number, Notification>(),
  tell = () => watching.forEach(f => f());
export const useNotices = () =>
  useSyncExternalStore(
    f => {
      watching.add(f);
      return () => watching.delete(f);
    },
    () => list,
  );

let audio: AudioContext | undefined;
/** Two soft notes. Browsers only allow sound after the first click on the page. */
export function chime() {
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime;
    [
      [660, 0],
      [880, 0.14],
    ].forEach(([f, at]) => {
      const o = audio!.createOscillator(),
        g = audio!.createGain();
      o.frequency.value = f;
      o.connect(g).connect(audio!.destination);
      g.gain.setValueAtTime(0, t + at);
      g.gain.linearRampToValueAtTime(0.12, t + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.6);
      o.start(t + at);
      o.stop(t + at + 0.65);
    });
  } catch {
    /* no sound device */
  }
}

let removed: ((id: number) => void) | undefined;
/** live/ tells the person's other windows when a notice is cleared here. */
export const onRemoved = (f: (id: number) => void) => {
  removed = f;
};
export function add(n: Notice, seconds?: number) {
  if (list.some(x => x.id === n.id)) return;
  list = [n, ...list].slice(0, 200);
  tell();
  set(s => ({
    toasts: [
      ...s.toasts.slice(-3),
      { id: n.id, text: [heading(n), n.text].filter(Boolean).join(': '), tone: 'info' as const },
    ],
  }));
  setTimeout(() => set(s => ({ toasts: s.toasts.filter(t => t.id !== n.id) })), 6000);
  if (Number(getPref('notifications', '0')) & 1) chime();
  if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try {
      const icon = getBrand().icon,
        o = new Notification([brandName(), heading(n)].filter(Boolean).join(' - '), {
          body: n.text,
          tag: n.tag ?? String(n.id),
          ...(icon ? { icon } : {}),
        });
      o.onclick = () => {
        window.focus();
        openNotice(n);
        o.close();
      };
      shown.set(n.id, o);
    } catch {
      /* phones only allow these from a service worker */
    }
  }
  if (seconds) setTimeout(() => forget(n.id), seconds * 1000);
}
/** Device name, with its group in front when the person asked for that (setting 16). */
export function heading(n: Notice): string | undefined {
  if (!n.device) return n.title;
  const d = get().devices.find(x => x.id === n.device),
    name = d?.name ?? n.name ?? 'Device';
  const group =
    d && Number(getPref('notifications', '0')) & 16 ? get().groups.find(g => g.id === d.group)?.name : undefined;
  return group ? `${group} / ${name}` : name;
}
export function forget(id: number, quiet?: boolean) {
  if (!list.some(n => n.id === id)) return;
  list = list.filter(n => n.id !== id);
  shown.get(id)?.close();
  shown.delete(id);
  if (!quiet) removed?.(id);
  tell();
}
export function forgetAll() {
  const all = list;
  list = [];
  shown.forEach(o => o.close());
  shown.clear();
  all.forEach(n => removed?.(n.id));
  tell();
}
export const resetNotices = () => {
  list = [];
  shown.forEach(o => o.close());
  shown.clear();
  tell();
};

let chat: ((n: Notice) => void) | undefined;
/** The chat area decides how to open a chat request ("meshmessenger/…"). */
export const onChatNotice = (f: (n: Notice) => void) => {
  chat = f;
};
export function openNotice(n: Notice) {
  if (n.device)
    openDevice(
      n.device,
      (
        { desktop: 'desktop', terminal: 'terminal', files: 'files', intelamt: 'amt', console: 'console' } as Record<
          string,
          string
        >
      )[n.tag ?? ''] ?? 'overview',
    );
  else if (n.tag === 'backupcodes') go('account');
  else if (n.tag?.startsWith('meshmessenger/')) {
    if (chat) chat(n);
  } else {
    const url = safeUrl(n.url);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  }
  if (!n.device) forget(n.id);
}
