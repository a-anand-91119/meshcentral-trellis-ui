import { ask, type Msg } from '../../live/api.ts';
import { readNode } from '../../live/backend.ts';
import { deviceRights, nodeOf, raw, request, touched } from '../../live/core.ts';
import { nodeId, toDevice } from '../../live/map.ts';
import { get, set, updateDevice } from '../../store.ts';
import type { How, Miss, Outcome } from './api.ts';

/* When the server hands out the device list in pages, it sends no events about devices on other pages. The records of open tabs
   (`away`) then slowly go out of date, so they are read again before anything is done with them. */
const DETAILS = 0x100000;
const names = () =>
  Object.fromEntries([raw.me, ...raw.users].filter(u => u._id).map(u => [u._id, String(u.realname || u.name)]));
export const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Messages for an agent. The server says whether it could pass them on. */
export const toAgent = (id: string, type: string, more: Msg = {}) =>
  request({ action: 'msg', type, nodeid: nodeId(id), ...more }, 10000).catch((e: Error) => {
    throw new Error(
      e.message === 'Unable to route' ? 'The device could not be reached, or your account may not do this' : e.message,
    );
  });

/** The record as the "nodes" message would give it: this answer comes straight from the database, with secrets the page has no use for. */
function tidy({ ssh, rdp, pmt, ...n }: Msg, old: Msg): Msg {
  const amt: Msg | undefined = n.intelamt && {
    ...n.intelamt,
    ...(n.intelamt.pass != null && { pass: 1 }),
    ...(n.intelamt.mpspass != null && { mpspass: 1 }),
  };
  return {
    ...n,
    ...(amt && { intelamt: amt }),
    ssh: old.ssh,
    rdp: old.rdp,
    pmt: pmt != null ? 1 : undefined,
    sessions: (n.conn ?? 0) & 1 ? old.sessions : undefined,
  };
}
async function read(id: string, old: Msg): Promise<Msg | undefined> {
  const nodeid = nodeId(id);
  if (deviceRights(id) & DETAILS) {
    const tag = `next-${crypto.randomUUID()}`,
      r = await ask(
        { action: 'getsysinfo', nodeid, nodeinfo: true, tag },
        m => m.action === 'getsysinfo' && m.tag === tag,
      );
    if (r.node) return tidy(r.node as Msg, old);
  }
  return readNode(nodeid); // no hardware list yet, or this account may not read it
}
export function drop(id: string) {
  raw.nodes.delete(nodeId(id));
  set(s => ({ devices: s.devices.filter(d => d.id !== id) }));
  touched();
}
let turn: Promise<unknown> = Promise.resolve();
/** False when the device is gone. One at a time, because of the page. */
export function reread(id: string): Promise<boolean> {
  const go = async () => {
    const old = nodeOf(id),
      n = await read(id, old);
    if (!n) {
      drop(id);
      return false;
    }
    const now: Msg = { ...n, away: true };
    raw.nodes.set(nodeId(id), now);
    const d = get().devices.find(x => x.id === id);
    if (d) updateDevice(id, toDevice(now, names(), raw.me._id, d));
    touched();
    return true;
  };
  const mine = turn.then(go);
  turn = mine.catch(() => undefined);
  return mine;
}
/** Fails when a device is not the one the page showed any more. The new state is on the page then, and the next try goes ahead. */
export async function current(id: string) {
  const old = nodeOf(id);
  if (!old._id) throw new Error('This device is gone, or you may no longer see it');
  if (!old.away) return;
  const state = () => [nodeOf(id).meshid, deviceRights(id), (nodeOf(id).conn ?? 0) & 1],
    before = state();
  if (!(await reread(id))) throw new Error('This device is gone, or you may no longer see it');
  const [group, rights, up] = state();
  if (group !== before[0]) throw new Error('This device is in another group now. Check it and try again');
  if (rights !== before[1]) throw new Error('Your rights on this device have changed. Check it and try again');
  if (up !== before[2])
    throw new Error(up ? 'This device came online just now. Try again' : 'This device went offline');
}

/** Does something with each device on its own, a few at a time, and keeps every outcome. `one` may say how sure its result is. */
export async function tally(
  ids: string[],
  how: How,
  one: (id: string) => Promise<How | void>,
  atOnce = 12,
): Promise<Outcome> {
  const ok: string[] = [],
    bad: Miss[] = [],
    left = [...ids],
    order: How[] = ['asked', 'passed', 'done'];
  let least: How | undefined;
  const work = async () => {
    for (let id = left.shift(); id !== undefined; id = left.shift()) {
      const name = nodeOf(id).name ?? 'This device',
        away = nodeOf(id).away === true;
      try {
        await current(id);
        const h = (await one(id)) ?? how;
        if (!least || order.indexOf(h) < order.indexOf(least)) least = h;
        ok.push(id);
        if (away && nodeOf(id)._id) await reread(id).catch(() => undefined);
      } catch (e) {
        bad.push({ id, name, why: (e as Error).message });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, ids.length) }, work));
  return { how: least ?? how, ok, bad };
}
/** For one message about several devices: leaves out those that are not what the page showed. */
export async function together(ids: string[], how: How, go: (ids: string[]) => unknown): Promise<Outcome> {
  const r = await tally(ids, how, async () => undefined);
  if (r.ok.length) await go(r.ok);
  return r;
}
