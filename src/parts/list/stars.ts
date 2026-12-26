import { raw } from '../../live/core.ts';
import { nodeId, tail } from '../../live/map.ts';
import { getPref, getPrefJson, setPref } from '../../live/prefs.ts';
import { LIVE } from '../../mode.ts';
import { get, onStars, set, toast, watch } from '../../store.ts';

/* Stars are kept with the account as {"node//id":1}, the same setting the stock page uses. The server drops the whole list
   when it reaches 2048 characters, which is about 26 devices. What does not fit stays in this browser. */
const SERVER = 'stars',
  HERE = '_stars',
  LIMIT = 2048;
const read = (name: string) =>
  Object.entries(getPrefJson<Record<string, number>>(name, {}) ?? {})
    .filter(([, v]) => v === 1)
    .map(([id]) => id);

function write(ids: string[]) {
  const full = ids.map(nodeId).filter(id => raw.page || raw.nodes.has(id)),
    kept: Record<string, 1> = {},
    rest: Record<string, 1> = {};
  let size = 2;
  for (const id of full) {
    size += JSON.stringify(id).length + 3;
    if (size < LIMIT) kept[id] = 1;
    else rest[id] = 1;
  }
  if (Object.keys(rest).length && !read(HERE).length)
    toast('The server only keeps the first stars. This one and later ones stay in this browser.');
  setPref(SERVER, JSON.stringify(kept));
  setPref(HERE, Object.keys(rest).length ? JSON.stringify(rest) : null);
}
let last = '';
/** Takes over changes, also those made in another window or on the stock page. */
export function startStars() {
  if (!LIVE) return;
  onStars(write);
  const look = () => {
    const now = getPref(SERVER) + getPref(HERE);
    if (now === last) return;
    last = now;
    const ids = [...new Set([...read(SERVER), ...read(HERE)])].map(tail);
    if (ids.join() !== get().starred.join()) set({ starred: ids });
  };
  look();
  watch(look);
}
