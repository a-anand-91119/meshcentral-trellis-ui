import { useSyncExternalStore } from 'react';
import type { ITerminalAddon, Terminal } from '@xterm/xterm';
import { base } from './api.ts';
import { terminalOf } from './links.ts';
import type { TerminalLink } from './terminal.ts';

const none = () => () => undefined;
/** Re-renders when the session's delay or recording state change. */
export function useTerminal(id: string): TerminalLink | undefined {
  const link = terminalOf(id);
  useSyncExternalStore(link?.subscribe ?? none, () => link?.version ?? 0);
  return link;
}
let loading: Promise<void> | undefined;
/** Pictures inside the terminal, with the add-on the server already has. Without it the terminal works the same, only without pictures. */
export async function images(t: Terminal): Promise<void> {
  loading ??= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = `${base}scripts/xterm-addon-image.js`;
    s.onload = () => done();
    s.onerror = () => fail(new Error());
    document.head.append(s);
  });
  try {
    await loading;
    const Addon = (window as { ImageAddon?: { ImageAddon: new () => ITerminalAddon } }).ImageAddon?.ImageAddon;
    if (Addon) t.loadAddon(new Addon());
  } catch {
    /* text only */
  }
}
