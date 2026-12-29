import { useEffect } from 'react';
import type { Device } from '../../data/types.ts';
import { touched, useRaw } from '../../live/core.ts';

export interface Kept {
  at?: number;
  data?: unknown;
  bad?: string;
  busy?: boolean;
}
/** Every question is written into the events of the device and can take a minute, so an answer is kept until someone asks again. Only in memory. */
export const kept = new Map<string, Kept>();
/** After a restart nothing of this has to be true any more. */
export function forget(ids: string[]) {
  for (const k of kept.keys()) if (ids.includes(k.split(' ')[0])) kept.delete(k);
  touched();
}

export function useAsked<T>(d: Device, what: string, get: () => Promise<T>, byItself = true) {
  const k = `${d.id} ${what}`,
    now = useRaw(() => kept.get(k)) as (Kept & { data?: T }) | undefined,
    put = (v: Kept) => {
      kept.set(k, v);
      touched();
    };
  const ask = () => {
    const old = kept.get(k);
    if (old?.busy) return Promise.resolve();
    put({ ...old, busy: true, bad: undefined });
    return get().then(
      data => put({ at: Date.now(), data }),
      (e: Error) => put({ ...old, busy: false, bad: e.message }),
    );
  };
  useEffect(() => {
    if (byItself && d.online && !kept.has(k)) void ask();
  }, [k, d.online]);
  return { ...now, ask, put };
}
