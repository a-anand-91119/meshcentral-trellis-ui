import { LIVE } from '../mode.ts';
import { ask, listen, send, type Msg } from './api.ts';
import { fetchPage, madeFor } from './door.ts';
import { raw, touched, useRaw } from './core.ts';

/* Settings the server keeps for each person ("user web state"). The stock page reads and writes the same ones, so a change in
   one interface shows up in the other. Values are always strings. Names starting with "_" stay in this browser.
   The server drops every name it does not know: use the stock names (acceptableUserWebStateStrings in webserver.js, plus stars,
   desktopsettings, deskKeyShortcuts, deskKeyShortcutsMac, deskStrings and runopt), and a "_" name for anything of our own. */
let state: Record<string, string> = {},
  ready = false,
  timer = 0,
  owner = '';
/** Changed here and not confirmed yet. Reading the server's copy must not undo these. `sent` are the ones on their way, with the value they had. */
const unsent = new Set<string>(),
  sent = new Map<string, string | null>();
const opened = new Set<() => void>();
let stranger = () => {};
/** Runs once the settings of an account are open, and again for every other account. */
export const onPrefs = (f: () => void) => {
  opened.add(f);
  if (owner) f();
  return () => {
    opened.delete(f);
  };
};
/** Runs when the server hands out somebody else's settings, because another window signed in as that person. */
export const onStranger = (f: () => void) => {
  stranger = f;
};
const slot = () => `_next-prefs:${owner}`,
  local = ([k]: [string, string]) => k[0] === '_',
  mine = () => Object.entries(state).filter(e => local(e) || unsent.has(e[0]));
/** Commands and texts for typing may hold passwords, so this browser keeps no copy of them. */
const never = ['runopt', 'deskStrings'];
const keep = (which: (e: [string, string]) => boolean = ([k]) => !never.includes(k)) => {
  if (owner)
    try {
      localStorage.setItem(slot(), JSON.stringify(Object.fromEntries(Object.entries(state).filter(which))));
    } catch {
      /* private window */
    }
};
const show = (theirs: Record<string, unknown>) => {
  state = Object.fromEntries([
    ...Object.entries(theirs ?? {})
      .filter(([k]) => !unsent.has(k))
      .map(([k, x]) => [k, String(x)]),
    ...mine(),
  ]);
  keep();
  touched();
};

/** Whose settings these are: a full account id, or a word for pages without an account. Nobody sees or sends what another account left behind.
    After signing out only what the server does not have stays in this browser. */
export function openPrefs(who: string) {
  if (who === owner) return;
  if (!who) keep(local);
  clearTimeout(timer);
  unsent.clear();
  sent.clear();
  ready = false;
  owner = who;
  state = {};
  if (who)
    try {
      const s = JSON.parse(localStorage.getItem(slot()) ?? '{}');
      if (s && typeof s === 'object') state = s;
    } catch {
      /* first visit, or blocked */
    }
  touched();
  if (who) opened.forEach(f => f());
}
if (!LIVE) openPrefs('sample');

/** After a break the settings may have changed elsewhere. Until they are read again nothing is sent, or the old ones would come back. */
export const holdPrefs = () => {
  ready = false;
  clearTimeout(timer);
};
/** Reads the settings after signing in. The server only hands them out inside its own page. */
export async function loadPrefs(): Promise<void> {
  const who = owner;
  ready = false;
  clearTimeout(timer);
  try {
    const { vars } = await fetchPage('');
    if (who !== owner) return;
    if (!('webState' in vars)) throw new Error('not the main page');
    const right = madeFor(vars, raw.me);
    if (right === undefined) throw new Error('no name on the page');
    if (!right) return stranger();
    show(vars.webState ? JSON.parse(decodeURIComponent(vars.webState)) : {});
    ready = true;
    if (unsent.size) push();
  } catch {
    // The copy in this browser is used, and nothing is written back until the server's copy was read.
    if (who && who === owner) timer = window.setTimeout(() => void loadPrefs(), 20000);
  }
}
export const getPref = (name: string, otherwise = '') => state[name] ?? otherwise;
export const usePref = (name: string, otherwise = '') => useRaw(() => getPref(name, otherwise));
export function getPrefJson<T>(name: string, otherwise: T): T {
  try {
    return state[name] ? (JSON.parse(state[name]) as T) : otherwise;
  } catch {
    return otherwise;
  }
}
/** The server puts "desktopsettings" in its own order and leaves out what it does not know, so that one is compared by content: every field must be back, except those. */
const known = new Set(
  'encoding showfocus showmouse quality scaling framerate agentencoding swapmouse rmw remotekeymap autoclipboard autolock localkeymap kvmrmw rdpsize rdpsmb rdprmw rdpautoclipboard rdpflags'.split(
    ' ',
  ),
);
function same(theirs: unknown, ours: string | null): boolean {
  if (theirs == null || ours === null) return theirs == null && ours === null;
  if (String(theirs) === ours) return true;
  try {
    const a = JSON.parse(String(theirs)),
      b = JSON.parse(ours);
    return (
      !!a &&
      !!b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a) &&
      !Array.isArray(b) &&
      Object.entries(a).every(([k, v]) => b[k] === v) &&
      Object.keys(b).every(k => k in a || !known.has(k) || b[k] == null)
    );
  } catch {
    return false;
  }
}
const message = () => {
  sent.clear();
  unsent.forEach(k => sent.set(k, state[k] ?? null));
  return {
    action: 'userWebState',
    state: JSON.stringify(Object.fromEntries(Object.entries(state).filter(e => !local(e)))),
  };
};
function push() {
  clearTimeout(timer);
  try {
    send(message());
  } catch {
    /* sent after reconnecting */
  }
}
if (LIVE)
  addEventListener('pagehide', () => {
    if (ready && unsent.size) push();
  });
/** Null removes the setting. The server replaces the whole set each time, so everything it sent is sent back with the change. */
export function setPref(name: string, value: string | null) {
  if ((state[name] ?? null) === value) return;
  const { [name]: _, ...rest } = state;
  state = value === null ? rest : { ...rest, [name]: value };
  keep();
  touched();
  if (!LIVE || !owner.startsWith('user/') || name[0] === '_') return;
  unsent.add(name);
  sent.delete(name);
  if (ready) {
    clearTimeout(timer);
    timer = window.setTimeout(push, 250);
  }
}
/** For a "Save" button: fails unless the server says it has them. */
export async function savePrefs(change: Record<string, string | null>) {
  for (const [k, v] of Object.entries(change)) setPref(k, v);
  if (!Object.keys(change).some(k => unsent.has(k))) return;
  if (!ready)
    throw new Error('The server cannot be reached right now. Your choice is kept in this browser and sent later.');
  clearTimeout(timer);
  const has = (s: Record<string, unknown>) => Object.entries(change).every(([k, v]) => k[0] === '_' || same(s[k], v));
  await ask(
    message(),
    m => {
      try {
        return m.action === 'event' && m.event?.action === 'userWebState' && has(JSON.parse(m.event.state));
      } catch {
        return false;
      }
    },
    8000,
  ).catch(() => {
    throw new Error('The server did not save this. An administrator may have locked your settings.');
  });
}
/** Takes over changes made in another window. The server's answer to a change of ours arrives here too: a change counts as saved once its own value comes back. */
export const watchPrefs = () =>
  listen((m: Msg) => {
    if (m.action !== 'event' || m.event?.action !== 'userWebState') return;
    try {
      const s = JSON.parse(m.event.state);
      for (const [k, v] of sent)
        if (same(s[k], v)) {
          unsent.delete(k);
          sent.delete(k);
        }
      show(s);
    } catch {
      /* not ours to repair */
    }
  });
