import { useSyncExternalStore, type ReactNode } from 'react';
import { backend } from './backend.ts';
import * as seed from './data/seed.ts';
import type { Device, Group, LogEvent, Person, Recording, SessionKind } from './data/types.ts';
import { LIVE, place } from './mode.ts';

/** `state` is "open" once the device answers. Before that, `note` says what it is waiting for. */
export interface Session {
  method: string;
  since: number;
  state: 'opening' | 'open';
  note?: string;
}
export type Theme = 'auto' | 'light' | 'dark';
export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'bad';
}

export interface Me {
  id: string;
  name: string;
  email: string;
}
/** The connection to the server. Sample mode is always "in". */
export type Link = 'starting' | 'out' | 'in' | 'lost';

export interface State {
  link: Link;
  /** Why the last session ended, for the sign-in page. */
  ended?: string;
  /** The server did not answer when this person signed out. */
  unsure?: boolean;
  /** The server ended the connection on purpose, so nothing connects again until somebody asks for it. */
  halted?: { title: string; text: string };
  /** Goes up whenever the server's own records change. See live/core.ts. */
  rev: number;
  me: Me;
  server: { name: string; version: string; facts: [string, string | number][] };
  recordings: Recording[];
  devices: Device[];
  groups: Group[];
  people: Person[];
  events: LogEvent[];
  starred: string[];
  /** Device ids open in the tab strip. Their pages stay mounted, so sessions survive navigation. */
  tabs: string[];
  sessions: Record<string, Partial<Record<SessionKind, Session>>>;
  chat: string | null;
  dialog: ReactNode;
  toasts: Toast[];
  theme: Theme;
  navOpen: boolean;
  navSlim: boolean;
  finder: boolean;
}

/** The names of all we keep in the browser start with "_next". MeshCentral's own page lives at the same address: it uses "theme" for something else, and copies every name without "_" into the account's settings. */
const OWN = '_next-theme',
  FIXED = '_next-theme-fixed:' + place;
const kept = (key: string) => {
  try {
    return localStorage.getItem(key) as Theme | null;
  } catch {
    return null;
  }
};
export const ownTheme = (): Theme => kept(OWN) || 'auto';

let state: State = {
  link: LIVE ? 'starting' : 'in',
  rev: 0,
  me: LIVE ? { id: '', name: '', email: '' } : { ...seed.me, id: 'priya' },
  server: { name: LIVE ? '' : 'Sample data', version: LIVE ? '' : '1.3.3', facts: [] },
  ...(LIVE
    ? { devices: [], groups: [], people: [], events: [], recordings: [], starred: [] }
    : {
        devices: seed.devices,
        groups: seed.groups,
        people: seed.people,
        events: seed.events,
        recordings: seed.recordings,
        starred: ['n18', 'n20'],
      }),
  tabs: [],
  sessions: {},
  chat: null,
  dialog: null,
  toasts: [],
  theme: kept(FIXED) || ownTheme(),
  navOpen: false,
  navSlim: false,
  finder: false,
};
const listeners = new Set<() => void>();

export const get = () => state;
export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  listeners.forEach(l => l());
}
export const watch = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pick(state),
  );
}

let next = 1000;
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = next++;
  set(s => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
  setTimeout(() => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), 4200);
}
export const openDialog = (dialog: ReactNode) => set({ dialog });
export const closeDialog = () => set({ dialog: null });

export const go = (route: string) => {
  location.hash = route;
};
export function openDevice(id: string, view = 'overview') {
  go(`device-${id}-${view}`);
}
export function closeTab(id: string) {
  const { tabs, sessions } = get();
  const at = tabs.indexOf(id);
  const left = tabs.filter(t => t !== id);
  const { [id]: gone, ...rest } = sessions;
  for (const kind of Object.keys(gone ?? {}) as SessionKind[]) backend.close(id, kind);
  set({ tabs: left, sessions: rest });
  if (location.hash.startsWith(`#device-${id}-`)) left.length ? openDevice(left[Math.max(0, at - 1)]) : go('devices');
}

/** Sample mode only. A real server writes its own log and sends it back. */
export function log(kind: LogEvent['kind'], text: string, device?: string) {
  if (LIVE) return;
  set(s => ({ events: [{ id: next++, min: 0, kind, user: 'priya', device, text }, ...s.events] }));
}
export function connect(id: string, kind: SessionKind, method: string) {
  const since = Date.now(),
    asks = !LIVE && /consent/i.test(method);
  set(s => ({
    sessions: {
      ...s.sessions,
      [id]: {
        ...s.sessions[id],
        [kind]: {
          method,
          since,
          state: LIVE || asks ? 'opening' : 'open',
          ...(asks ? { note: 'Waiting for the user to allow access' } : {}),
        },
      },
    },
  }));
  if (asks)
    setTimeout(() => {
      if (get().sessions[id]?.[kind]?.since === since)
        setSession(id, kind, { state: 'open', since: Date.now(), note: undefined });
    }, 2500);
  backend.open(id, kind, method);
  log('relay', `Started ${kind} session`, id);
}
/** What the live side reports about a session. Null ends it. */
export function setSession(id: string, kind: SessionKind, patch: Partial<Session> | null) {
  set(s => {
    const { [kind]: old, ...rest } = s.sessions[id] ?? {};
    return old ? { sessions: { ...s.sessions, [id]: patch ? { ...rest, [kind]: { ...old, ...patch } } : rest } } : {};
  });
}
export function disconnect(id: string, kind: SessionKind) {
  backend.close(id, kind);
  setSession(id, kind, null);
  log('relay', `Ended ${kind} session`, id);
}
export function updateDevice(id: string, patch: Partial<Device>) {
  set(s => ({ devices: s.devices.map(d => (d.id === id ? { ...d, ...patch } : d)) }));
}
let keepStars: ((ids: string[]) => void) | undefined;
/** parts/list/stars.ts keeps the list with the account. */
export const onStars = (f: (ids: string[]) => void) => {
  keepStars = f;
};
export function setStars(starred: string[]) {
  set({ starred });
  keepStars?.(starred);
}
export const toggleStar = (id: string) => {
  const old = get().starred;
  setStars(old.includes(id) ? old.filter(x => x !== id) : [...old, id]);
};
/** For a theme the server sets for everyone. It is remembered apart from the person's own choice, so the next sign-in page has it too. */
export function fixTheme(theme?: Theme) {
  try {
    if (theme) localStorage.setItem(FIXED, theme);
    else localStorage.removeItem(FIXED);
  } catch {
    /* private window */
  }
  if (theme) set({ theme });
}
export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(OWN, theme);
  } catch {
    /* private window */
  }
  set({ theme });
}
