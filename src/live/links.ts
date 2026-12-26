import type { SessionKind } from '../data/types.ts';
import { get, setSession, toast } from '../store.ts';
import { DesktopLink } from './desktop.ts';
import { FilesLink } from './files.ts';
import { RegistryLink } from './registry.ts';
import { may } from './may.ts';
import { guests } from './relay.ts';
import { TerminalLink } from './terminal.ts';

/* Sessions. The connection objects live here; the store only holds what the pages show about them. */
export type AnyLink = DesktopLink | TerminalLink | FilesLink | RegistryLink;
export const links = new Map<string, AnyLink>();
export const at = (id: string, kind: SessionKind) => `${id} ${kind}`;
/** Why the last session ended, when nobody here ended it. */
const endings = new Map<string, string>();
export const endedWhy = (id: string, kind: SessionKind) => endings.get(at(id, kind));
export const noteEnd = (id: string, kind: SessionKind, why?: string) => {
  if (why) endings.set(at(id, kind), why);
  else endings.delete(at(id, kind));
};
export const desktopOf = (id: string) => links.get(at(id, 'desktop')) as DesktopLink | undefined;
export const terminalOf = (id: string) => links.get(at(id, 'terminal')) as TerminalLink | undefined;
export const registryOf = (id: string) =>
  get().sessions[id]?.registry?.state === 'open' ? (links.get(at(id, 'registry')) as RegistryLink) : null;
export function dropAll() {
  for (const [k, l] of links) {
    l.close();
    const [id, kind] = k.split(' ');
    setSession(id, kind as SessionKind, null);
  }
  links.clear();
}

const word = { desktop: 'desktop', terminal: 'terminal', files: 'files', registry: 'registry' };
export function open(id: string, kind: SessionKind, method: string) {
  const d = get().devices.find(x => x.id === id),
    win = d?.os === 'windows',
    k = at(id, kind);
  let link: AnyLink;
  if (!may(id)[kind]) {
    links.get(k)?.close();
    links.delete(k);
    endings.set(k, 'The device or your permissions do not allow this.');
    setSession(id, kind, null);
    return;
  }
  /* What the device says is either about now ("waiting for the user"), or the reason a session is about to end. Only the last kind is kept, until it is taken back or runs out. */
  let reason = '',
    asking = false,
    fade = 0;
  const mine = () => links.get(k) === link,
    running = () => get().sessions[id]?.[kind]?.state === 'open';
  const on = {
    ready: () => {
      if (mine())
        setSession(id, kind, {
          state: 'open',
          note: undefined,
          since: running() ? get().sessions[id]![kind]!.since : Date.now(),
        });
    },
    note: (t: string, ms?: number, waiting?: boolean) => {
      if (!mine()) return;
      clearTimeout(fade);
      reason = waiting ? '' : t;
      asking = !!t && !!waiting;
      if (running()) {
        if (t) toast(t);
      } else setSession(id, kind, { note: t || undefined });
      if (t && ms)
        fade = window.setTimeout(() => {
          reason = '';
          asking = false;
          if (mine() && !running()) setSession(id, kind, { note: undefined });
        }, ms);
    },
    closed: () => {
      if (!mine()) return;
      clearTimeout(fade);
      links.delete(k);
      const why = reason || (asking ? 'It closed before anyone at the device answered' : '');
      endings.set(k, why || 'The connection was closed');
      setSession(id, kind, null);
      toast(why ? `The ${word[kind]} session ended: ${why}` : `The ${word[kind]} session ended`, 'bad');
    },
  };
  endings.delete(k);
  links.get(k)?.close();
  const consent = (method.includes('consent') ? 8 : 0) | (method.includes('privacy bar') ? 64 : 0),
    tsid = /session (\d+)/.exec(method)?.[1];
  let start: () => Promise<void>;
  if (kind === 'desktop') {
    const l = new DesktopLink(
      id,
      { windows: win, mac: d?.os === 'mac', android: d?.os === 'android' },
      method.includes('view only') || !!guests.get(id)?.viewOnly,
      on,
      method.includes('small picture') ? { quality: 20, scaling: 128, framerate: 1000 } : undefined,
    );
    link = l;
    start = () => l.start(consent, tsid === undefined ? undefined : Number(tsid));
  } else if (kind === 'terminal') {
    const l = new TerminalLink(id, win, on);
    link = l;
    start = () => l.start(method);
  } else if (kind === 'files') {
    const l = new FilesLink(id, win ? 'windows' : d?.os === 'mac' ? 'mac' : undefined, on);
    link = l;
    start = () => l.start(method.includes('consent'));
  } else {
    const l = new RegistryLink(id, on);
    link = l;
    start = () => l.start();
  }
  links.set(k, link);
  start().catch((e: Error) => {
    if (!mine()) return;
    links.delete(k);
    link.close();
    endings.set(k, e.message);
    setSession(id, kind, null);
    toast(e.message, 'bad');
  });
}
