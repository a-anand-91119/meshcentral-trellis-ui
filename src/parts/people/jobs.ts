import { useSyncExternalStore } from 'react';

/** A value that outlives the page, for work that goes on while the person looks at something else. */
export function shelf<T>(start: T) {
  let now = start;
  const watchers = new Set<() => void>();
  const watch = (f: () => void) => {
    watchers.add(f);
    return () => {
      watchers.delete(f);
    };
  };
  return {
    get: () => now,
    set: (v: T) => {
      now = v;
      watchers.forEach(f => f());
    },
    use: () => useSyncExternalStore(watch, () => now),
  };
}
export interface Failure {
  id: string;
  name: string;
  why: string;
}
/** Work on several rows, one after the other. */
export interface Work {
  progress: string;
  failures: Failure[];
}
export const accountWork = shelf<Work>({ progress: '', failures: [] }),
  teamWork = shelf<Work>({ progress: '', failures: [] });
