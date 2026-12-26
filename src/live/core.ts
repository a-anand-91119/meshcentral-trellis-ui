import { set, useStore } from '../store.ts';
import { ask, type Msg } from './api.ts';
import { meshId, nodeId } from './map.ts';

/* The server's own records, exactly as it sends them, for the parts that need more than the store shows.
   live/backend.ts fills this in and keeps it current. Call `touched()` after changing it by hand. */
export const raw = {
  /** By full id, "node/domain/…". `meshid` is always set. */
  nodes: new Map<string, Msg>(),
  meshes: [] as Msg[],
  /** Empty unless this account may manage people. */
  users: [] as Msg[],
  /** By full id, "ugrp/domain/…". */
  ugroups: {} as Record<string, Msg>,
  /** Browser sessions per full user id. */
  online: {} as Record<string, number>,
  me: {} as Msg,
  /** The "serverinfo" message: name, port, features, features2, features3 and more. */
  server: {} as Msg,
  /** What the server complains about, for full administrators. Undefined until it is known. */
  warnings: undefined as undefined | Msg[],
  /** Set while the server hands out the device list in pages ("maxDeviceView"). Records marked `away` are kept for open pages only. */
  page: null as null | { total: number; skip: number; limit: number; filter: string },
};
export const touched = () => set(s => ({ rev: s.rev + 1 }));
/** Reads from `raw` inside a component and draws again whenever the server's records change. */
export function useRaw<T>(pick: () => T): T {
  useStore(s => s.rev);
  return pick();
}

/** Raw record of a device or group, by the id the pages use. An empty object when unknown. */
export const nodeOf = (id: string): Msg => raw.nodes.get(nodeId(id)) ?? {};
export const meshOf = (id: string): Msg => raw.meshes.find(m => m._id === meshId(id)) ?? {};
/** By full user id. Falls back to the signed-in account's own record. */
export const userOf = (id: string): Msg => raw.users.find(u => u._id === id) ?? (raw.me._id === id ? raw.me : {});

/* What people may do. These bits are MeshCentral's own and must match the server, which has the last word. */
export const FULL = 0xffffffff;
export const RIGHT = {
  editGroup: 1,
  manageUsers: 2,
  manageDevices: 4,
  remote: 8,
  console: 0x10,
  serverFiles: 0x20,
  wake: 0x40,
  notes: 0x80,
  viewOnly: 0x100,
  noTerminal: 0x200,
  noFiles: 0x400,
  noAmt: 0x800,
  limitedInput: 0x1000,
  limitEvents: 0x2000,
  chatNotify: 0x4000,
  uninstall: 0x8000,
  noDesktop: 0x10000,
  commands: 0x20000,
  resetOff: 0x40000,
  guestSharing: 0x80000,
  details: 0x100000,
  relay: 0x200000,
  noRegistry: 0x400000,
  noSoftware: 0x800000,
} as const;
export const SITE = {
  backup: 1,
  users: 2,
  restore: 4,
  files: 8,
  update: 0x10,
  locked: 0x20,
  noNewGroups: 0x40,
  noMeshCmd: 0x80,
  userGroups: 0x100,
  recordings: 0x200,
  lockSettings: 0x400,
  allEvents: 0x800,
  noNewDevices: 0x1000,
} as const;
const bits = (all: number, bit: number) => ((all >>> 0) & bit) >>> 0;

/** The signed-in account's server permissions. The "no…", locked and lockSettings bits are limits: a full administrator has none. */
export function site(right: keyof typeof SITE): boolean {
  const all = (raw.me.siteadmin ?? 0) >>> 0,
    limit = right.startsWith('no') || right.startsWith('lock');
  return all === FULL ? !limit : bits(all, SITE[right]) !== 0;
}
export const fullAdmin = () => (raw.me.siteadmin ?? 0) >>> 0 === FULL;

/** The account's `removeRights` take away from every group and device. */
function trimmed(rights: number): number {
  const off = raw.me.removeRights as number | undefined;
  if (off == null) return rights >>> 0;
  const base =
    rights >>> 0 === FULL ? 1 + 2 + 4 + 8 + 32 + 64 + 128 + 16384 + 32768 + 131072 + 262144 + 524288 + 1048576 : rights;
  const add = off & (0x10000 | 0x100 | 0x200 | 0x400 | 0x400000 | 0x800000),
    take = off & (8 | 0x10 | 0x8000 | 0x20000 | 0x40 | 0x40000);
  return ((base | add) & ~take) >>> 0;
}
/** The signed-in account's rights on a device group, by full id. */
export function groupRights(meshid: string): number {
  const mesh = raw.meshes.find(m => m._id === meshid),
    me = raw.me;
  if (!mesh?.links) return 0;
  if (raw.server.manageAllDeviceGroups && fullAdmin()) return trimmed(FULL);
  let r = 0;
  for (const id of [me._id, ...Object.keys(me.links ?? {}).filter(l => l.startsWith('ugrp/'))]) {
    const link = mesh.links[id];
    if (!link) continue;
    if (link.rights >>> 0 === FULL) return trimmed(FULL);
    r |= link.rights;
  }
  return trimmed(r);
}
/** The same on one device, by the id the pages use. Adds rights given on the device itself. */
export function deviceRights(id: string): number {
  const n = nodeOf(id),
    me = raw.me;
  let r = n.meshid ? groupRights(n.meshid) : 0;
  if (r === FULL) return r;
  for (const k of [me._id, ...Object.keys(me.links ?? {}).filter(l => l.startsWith('ugrp/'))]) {
    const link = n.links?.[k];
    if (link?.rights) {
      if (link.rights >>> 0 === FULL) return trimmed(FULL);
      r |= link.rights;
    }
  }
  return trimmed(r);
}
/** `can(id, 'remote')`. The "no…", viewOnly, limitedInput and limitEvents bits are limits: with full rights there are none. */
export function can(id: string, right: keyof typeof RIGHT): boolean {
  return allows(deviceRights(id), right);
}
export function allows(all: number, right: keyof typeof RIGHT): boolean {
  const limit =
    (right.startsWith('no') && right !== 'notes') ||
    right === 'viewOnly' ||
    right === 'limitedInput' ||
    right === 'limitEvents';
  return all >>> 0 === FULL ? !limit : bits(all, RIGHT[right]) !== 0;
}
/** True when the server set this feature bit. The meanings are listed in getDomainUserFeatures in MeshCentral's webserver.js. */
export const feature = (bit: number, set: 1 | 2 | 3 = 1) =>
  bits(raw.server[set === 1 ? 'features' : `features${set}`] ?? 0, bit) !== 0;

/** Sends a change and waits for the server's own event about it, so "saved" is only said when it is.
    `about` is a device id. `matches` tells this change apart from somebody else's. */
export async function confirmed(m: Msg, event: string, about?: string, matches: (e: Msg) => boolean = () => true) {
  const r = await ask(
    m,
    x =>
      (x.action === 'event' &&
        x.event.action === event &&
        (!about || (x.event.nodeid ?? x.event.node?._id) === about) &&
        matches(x.event)) ||
      (x.action === m.action && typeof x.result === 'string' && x.result.toLowerCase() !== 'ok'),
    6000,
  ).catch(() => {
    throw new Error('The server did not confirm this. You may not have permission.');
  });
  if (r.action !== 'event') throw new Error(String(r.result));
  return r.event as Msg;
}
let count = 0;
/** For actions that take a `responseid`: resolves with the reply to exactly this request, or fails with the server's reason. */
export async function request(m: Msg, ms?: number): Promise<Msg> {
  const responseid = `next-${Date.now().toString(36)}-${count++}`,
    r = await ask({ ...m, responseid }, x => x.responseid === responseid, ms);
  if (typeof r.result === 'string' && r.result.toLowerCase() !== 'ok') throw new Error(r.result);
  return r;
}
