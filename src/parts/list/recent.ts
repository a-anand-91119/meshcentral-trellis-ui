import { raw } from '../../live/core.ts';
import { getPrefJson, setPref } from '../../live/prefs.ts';
import { LIVE } from '../../mode.ts';
import { closeTab, get, set } from '../../store.ts';

/* The strip of devices at the top: the last eight that were opened, in the order they are in. It is kept in this browser, apart for every account,
   and holds only ids. Several windows share the kept list, so each change is made to what is kept now and not to what this window remembers. */
export const MOST = 8;
type Kept = [id: string, used: number, view: string];
const NAME = '_recent';
const read = () => {
  const all = getPrefJson<unknown>(NAME, []);
  return Array.isArray(all)
    ? all.filter(
        (x): x is Kept =>
          Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'number' && typeof x[2] === 'string',
      )
    : [];
};
const write = (list: Kept[]) => setPref(NAME, list.length ? JSON.stringify(list) : null);
const busy = (id: string) => Object.keys(get().sessions[id] ?? {}).length > 0;
/** Leaves out the ones that were not opened for the longest time. */
function trim<T>(list: T[], id: (x: T) => string, used: (id: string) => number, stays: (id: string) => boolean): T[] {
  while (list.length > MOST) {
    const old = list.filter(x => !stays(id(x))).sort((a, b) => used(id(a)) - used(id(b)))[0];
    if (old === undefined) break;
    list = list.filter(x => x !== old);
  }
  return list;
}

/** The page of a device last looked at. */
export const lastView = (id: string) => read().find(x => x[0] === id)?.[2];
/** Called for every page of a device that is opened. A ninth device takes the place of the one not opened for the longest time, unless a session is open there. */
export function opened(id: string, view: string) {
  const list = read(),
    had = list.find(x => x[0] === id),
    now: Kept = [id, Date.now(), view],
    all = had ? list.map(x => (x === had ? now : x)) : [...list, now],
    when = new Map(all.map(x => [x[0], x[1]])),
    used = (x: string) => when.get(x) ?? 0;
  write(
    trim(
      all,
      x => x[0],
      used,
      x => x === id,
    ),
  );
  const tabs = trim(
    get().tabs.includes(id) ? get().tabs : [...get().tabs, id],
    x => x,
    used,
    x => x === id || busy(x),
  );
  if (tabs.join() !== get().tabs.join()) set({ tabs });
}
export function forget(id: string) {
  write(read().filter(x => x[0] !== id));
  closeTab(id);
}
/** Empties the strip. Devices with an open session stay, and so does the one on the screen. */
export function forgetAll(current: string) {
  const stay = get().tabs.filter(id => id === current || busy(id));
  write(read().filter(x => stay.includes(x[0])));
  set({ tabs: stay });
}
/** Moves a device to the place of another one. */
export function move(id: string, to: number) {
  const tabs = get().tabs.filter(x => x !== id);
  tabs.splice(Math.max(0, Math.min(tabs.length, to)), 0, id);
  set({ tabs });
}
/** Keeps the order of this window. What only another window has goes last. */
export function keepOrder() {
  const at = new Map(get().tabs.map((id, i) => [id, i])),
    place = (x: Kept) => at.get(x[0]) ?? MOST * 2;
  write([...read()].sort((a, b) => place(a) - place(b)));
}

let whose = '';
/** Once after signing in. `fetchOne` gets a device that is not on the current page of a very long list. */
export async function restore(fetchOne: (id: string) => Promise<unknown>) {
  const me = LIVE ? String(raw.me._id ?? '') : 'sample';
  if (!me || whose === me) return;
  whose = me;
  const list = read(),
    here = (id: string) => get().devices.some(d => d.id === id),
    missing = list.filter(x => !here(x[0]));
  const add = () =>
    set(s => {
      const old = list.map(x => x[0]).filter(here);
      return { tabs: [...old, ...s.tabs.filter(id => !old.includes(id))] };
    });
  add();
  if (raw.page && missing.length) {
    await Promise.allSettled(missing.map(x => fetchOne(x[0])));
    if (whose === me) add();
  } else if (LIVE && missing.length) write(read().filter(x => here(x[0]))); // deleted, or no longer allowed to be seen
}
