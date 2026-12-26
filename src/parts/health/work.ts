import { useSyncExternalStore } from 'react';
import type { Program } from '../device/api.ts';
import { onPrefs } from '../../live/prefs.ts';
import type { Disks } from './api.ts';
import { health } from './index.ts';

/* Questions to many devices. They go on while another page is open and their answers stay until the page is closed, so they are kept outside the components. */
function box<T extends object>(first: () => T) {
  let now = first();
  const ears = new Set<() => void>(),
    put = (v: Partial<T>) => {
      now = { ...now, ...v };
      ears.forEach(f => f());
    };
  onPrefs(() => {
    now = first();
    ears.forEach(f => f());
  }); // nothing is left for the next person who signs in
  return {
    get: () => now,
    put,
    use: () =>
      useSyncExternalStore(
        f => {
          ears.add(f);
          return () => {
            ears.delete(f);
          };
        },
        () => now,
      ),
  };
}
/** Works through a list, a few at a time. */
export async function few<T>(
  all: readonly T[],
  at: number,
  job: (x: T) => Promise<unknown>,
  going: () => boolean = () => true,
) {
  const left = [...all];
  await Promise.all(
    Array.from({ length: at }, async () => {
      while (left.length && going()) await job(left.shift()!);
    }),
  );
}
const AT_ONCE = 4;

export interface Check {
  run: number;
  running: boolean;
  done: number;
  total: number;
  /** An answer, or why there is none. */ got: ReadonlyMap<string, Disks | string>;
}
export const check = box<Check>(() => ({ run: 0, running: false, done: 0, total: 0, got: new Map() }));
export async function checkDisks(ids: string[]) {
  const run = check.get().run + 1,
    mine = () => check.get().run === run && check.get().running;
  check.put({ run, running: true, done: 0, total: ids.length });
  await few(
    ids,
    AT_ONCE,
    async id => {
      const r = await health.disks(id).catch((e: Error) => e.message);
      if (check.get().run !== run) return;
      const s = check.get();
      check.put({ done: s.done + 1, got: new Map(s.got).set(id, r) });
    },
    mine,
  );
  if (mine()) check.put({ running: false });
}
export const stopCheck = () => check.put({ running: false });

/** `without` and `has` are decided by the page, from the name that is searched. */
export interface Asked {
  id: string;
  name: string;
  group: string;
  state: 'waiting' | 'asking' | 'done' | 'failed' | 'offline' | 'stopped';
  why?: string;
  at?: number;
  programs: Program[];
}
export interface Search {
  run: number;
  q: string;
  where: string;
  store: boolean;
  running: boolean;
  all: Asked[];
}
export const search = box<Search>(() => ({ run: 0, q: '', where: '', store: false, running: false, all: [] }));
export const FRESH = 10 * 60000;
/** Asks the devices for their programs. A list read a moment ago is used again unless `anew`, so looking for a second name takes no time. */
export async function find(q: string, where: string, store: boolean, asked: Asked[], anew = false) {
  const old = new Map(
      search.get().store === store && !anew
        ? search
            .get()
            .all.filter(a => a.state === 'done' && Date.now() - (a.at ?? 0) < FRESH)
            .map(a => [a.id, a])
        : [],
    ),
    run = search.get().run + 1,
    mine = () => search.get().run === run && search.get().running;
  search.put({
    run,
    q,
    where,
    store,
    running: true,
    all: asked.map(a => (a.state === 'waiting' ? (old.get(a.id) ?? a) : a)),
  });
  const set = (id: string, v: Partial<Asked>) => {
    if (search.get().run === run) search.put({ all: search.get().all.map(a => (a.id === id ? { ...a, ...v } : a)) });
  };
  await few(
    search.get().all.filter(a => a.state === 'waiting'),
    AT_ONCE,
    async a => {
      set(a.id, { state: 'asking' });
      try {
        const list = await health.programs(a.id, false),
          more = store ? await health.programs(a.id, true) : [];
        set(a.id, { state: 'done', at: Date.now(), programs: [...list, ...more] });
      } catch (e) {
        const why = (e as Error).message;
        set(a.id, { state: 'failed', why: /^not supported/i.test(why) ? 'The agent there cannot list programs' : why });
      }
    },
    mine,
  );
  if (mine()) search.put({ running: false });
}
/** What was already asked may still answer and is taken. Nobody else is asked. */
export const stopFind = () =>
  search.put({
    running: false,
    all: search
      .get()
      .all.map(a => (a.state === 'waiting' ? { ...a, state: 'stopped', why: 'Not asked, the search was stopped' } : a)),
  });
