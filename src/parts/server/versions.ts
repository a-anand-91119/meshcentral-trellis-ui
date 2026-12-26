import { useEffect, useSyncExternalStore } from 'react';
import type { Msg } from '../../live/api.ts';
import { place } from '../../mode.ts';
import { server } from './index.ts';

/* Asking for versions makes the server run npm, so the answer is kept for a few hours in this browser tab. */
const KEEP = 6 * 3600000,
  slot = `server-versions ${place}`;
interface Checked {
  tags?: Msg;
  at: number;
  failed: string;
}
const fresh = (c: Checked) => Date.now() - c.at < KEEP;
function saved(): Checked {
  try {
    const c = JSON.parse(sessionStorage.getItem(slot) ?? '') as Checked;
    if (fresh(c)) return c;
  } catch {
    /* nothing kept */
  }
  return { at: 0, failed: '' };
}
let checked = saved(),
  asking: Promise<void> | undefined;
const watching = new Set<() => void>();
function put(c: Checked) {
  checked = c;
  try {
    sessionStorage.setItem(slot, JSON.stringify(c));
  } catch {
    /* private window */
  }
  watching.forEach(f => f());
}

export function checkVersions(again = false): Promise<void> {
  if (!again && checked.tags && fresh(checked)) return Promise.resolve();
  asking ??= server
    .call({ action: 'serverversion' }, 'serverversion', { ms: 60000 })
    .then(
      r => {
        const tags = (r.tags ?? {}) as Msg,
          reached = ['stable', 'latest'].some(k => tags[k] && tags[k] !== 'Unknown');
        // Without a list the current version is still true.
        put({
          tags: reached || tags.current ? tags : undefined,
          at: Date.now(),
          failed: reached ? '' : 'The server could not reach the place it gets updates from.',
        });
      },
      (e: Error) => put({ at: Date.now(), failed: e.message }),
    )
    .finally(() => {
      asking = undefined;
    });
  return asking;
}
/** `visit` changes when the connection comes back. The server may run another version by then. */
export function useVersions(may: boolean, visit: number): Checked {
  const now = useSyncExternalStore(
      f => {
        watching.add(f);
        return () => {
          watching.delete(f);
        };
      },
      () => checked,
    ),
    old = now.at > 0 && !fresh(now);
  useEffect(() => {
    if (may && visit > 0) void checkVersions(visit > 1);
  }, [may, visit]);
  // The page is drawn again every few seconds, so this notices when the answer has become too old.
  useEffect(() => {
    if (may && old) void checkVersions();
  }, [may, old]);
  return old ? { at: 0, failed: '' } : now;
}
