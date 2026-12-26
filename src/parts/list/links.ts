import { useEffect } from 'react';
import { readNode } from '../../live/backend.ts';
import { feature, raw, touched, useRaw } from '../../live/core.ts';
import { withKey } from '../../live/door.ts';
import { meshId, nodeId, tail, toDevice, userKey } from '../../live/map.ts';
import { onPrefs } from '../../live/prefs.ts';
import { LIVE } from '../../mode.ts';
import { disconnect, get, set, toast, useStore } from '../../store.ts';
import type { SessionKind } from '../../data/types.ts';
import { mustAddStep } from '../account/steps.ts';
import { list } from './index.ts';
import { allowed } from './open.tsx';
import { setFilter, setSearch, useSearch } from './settings.ts';
import { startStars } from './stars.ts';

/* Links made for the stock page open the same thing here, and other pages can embed parts of the interface with "hide". */
const query = new URLSearchParams(location.search),
  arg = (name: string) => query.get(name) ?? undefined;
const mode = Number(arg('viewmode') ?? NaN);
/** The stock page's numbers for its panels. */
const pages: Record<number, string> = {
  1: 'devices',
  2: 'account',
  3: 'events',
  4: 'users',
  5: 'files',
  6: 'server',
  40: 'server-stats',
  41: 'server-trace',
  42: 'server-plugins',
  43: 'server-plugins',
  50: 'users-groups',
  52: 'recordings',
  60: 'reports',
  115: 'server-console',
};
const ofDevice: Record<number, string> = {
  9: 'registry',
  10: 'overview',
  11: 'desktop',
  12: 'terminal',
  13: 'files',
  14: 'amt',
  15: 'console',
  16: 'events',
  17: 'details',
  18: 'software',
  19: 'plugins',
};

/** A node id is written in base64, or as 96 hexadecimal characters. */
export const plainId = (id: string) =>
  /^[0-9a-f]{96}$/i.test(id)
    ? btoa(String.fromCharCode(...id.match(/../g)!.map(x => parseInt(x, 16))))
        .replaceAll('+', '@')
        .replaceAll('/', '$')
    : tail(id) || id;
/** Where the address wants to go. Undefined while that is not loaded or does not exist, null when the address asks for nothing. */
export function target(): string | null | undefined {
  const node = arg('node') ?? arg('gotonode'),
    nodes = [...raw.nodes.values()],
    device = (id: string | undefined) => (id ? `device-${id}-${ofDevice[mode] ?? 'overview'}` : undefined),
    by = (field: string, value: string) => nodes.findLast(n => n[field] === value);
  if (node) {
    const id = plainId(node);
    return raw.nodes.has(nodeId(id)) ? device(id) : undefined;
  }
  for (const [name, field] of [
    ['gotodevicename', 'name'],
    ['gotodevicername', 'rname'],
    ['gotodeviceip', 'ip'],
  ]) {
    const v = arg(name);
    if (v) {
      const n = by(field, v);
      return n && device(tail(n._id));
    }
  }
  const mesh = arg('gotomesh'),
    user = arg('gotouser'),
    people = arg('gotougrp'),
    domain = nodeId('').split('/')[1];
  if (mesh) {
    const id = tail(mesh) || mesh;
    return raw.meshes.some(m => m._id === meshId(id)) ? `group-${id}${mode === 1 ? '' : '-manage'}` : undefined;
  }
  if (user) {
    const id = user.includes('/') ? user : `user/${domain}/${user}`;
    return raw.users.some(u => u._id === id) ? `user-${userKey(id)}${mode === 31 ? '-events' : ''}` : undefined;
  }
  if (people) {
    const id = people.includes('/') ? people : `ugrp/${domain}/${people}`;
    return raw.ugroups[id] ? `usergroup-${encodeURIComponent(id).replaceAll('-', '%2D')}` : undefined;
  }
  return pages[mode] ?? null;
}
const wanted = [
  'node',
  'gotonode',
  'gotodevicename',
  'gotodevicername',
  'gotodeviceip',
  'gotomesh',
  'gotouser',
  'gotougrp',
  'viewmode',
].some(k => query.has(k));
let done = !LIVE || !wanted;
/** With pages, the device may be on another one. */
export async function fetchOne(id: string) {
  const full = nodeId(id),
    hit = await readNode(full);
  if (!hit || raw.nodes.has(full)) return;
  raw.nodes.set(full, { ...hit, away: true });
  touched();
  set(s => ({ devices: [...s.devices, toDevice(hit, {}, raw.me._id)] }));
}
function follow() {
  if (done) return;
  const to = target();
  if (to === undefined) return;
  done = true;
  if (to) location.hash = to;
  // The rest of the address would send people back here with every reload. One device on its own stays.
  if (feature(0x10000000) || query.has('node')) return;
  const left = new URLSearchParams([...query].filter(([k]) => k === 'key' || k === 'hide'));
  history.replaceState(null, '', `${location.pathname}${left.size ? `?${left}` : ''}${location.hash}`);
}

/* 1 header, 2 top bar, 4 footer, 8 titles, 16 menu on the left, 32 ways back. styles in list.css */
const hide = (bits: number) => {
  if (bits) document.body.dataset.hide = [1, 2, 4, 8, 16, 32].filter(b => bits & b).join(' ');
  else delete document.body.dataset.hide;
};
const asked = Number(arg('hide')) || 0;
/** The number of a chat between two accounts. Whoever opens one without being signed in is sent to the first page with it, which may be this interface. */
const chat = arg('meshmessengerid');

/** Shift and Esc: closes dialogs and sessions, clears the search and goes back to the list, from anywhere. */
function reset(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
  e.preventDefault();
  for (const [id, s] of Object.entries(get().sessions))
    for (const kind of Object.keys(s)) disconnect(id, kind as SessionKind);
  set({ dialog: null, finder: false });
  setSearch('');
  setFilter(0);
  location.hash = 'devices';
}
let search = arg('filter');
/** Once, and only when the settings of the person signing in are open: before that they would replace it. */
const searchAsked = () => {
  if (search === undefined || (LIVE && !raw.me._id)) return;
  const f = search;
  search = undefined;
  setSearch(f);
};
/** Called once by the app. Follows the address after signing in and keeps the stars in step.
    True while the address leads to a device and the server does not let this account open devices yet. */
export function useLinks(): boolean {
  const link = useStore(s => s.link),
    rev = useStore(s => (done ? 0 : s.rev));
  useEffect(() => {
    startStars();
    hide(asked);
    const stop = onPrefs(searchAsked);
    addEventListener('keydown', reset);
    return () => {
      stop();
      removeEventListener('keydown', reset);
    };
  }, []);
  useEffect(() => {
    if (LIVE && link === 'in')
      list.extras().then(
        x => hide(asked | x.hide),
        () => undefined,
      );
  }, [link]);
  useEffect(() => {
    if (LIVE && chat && link === 'in') location.replace(withKey(`messenger?id=${encodeURIComponent(chat)}`));
  }, [link]);
  useEffect(() => {
    if (link === 'in') follow();
  }, [link, rev]);
  useEffect(() => {
    if (link !== 'in' || done) return;
    const id = arg('node') ?? arg('gotonode');
    if (id && list.paged() && !raw.nodes.has(nodeId(plainId(id)))) fetchOne(plainId(id)).catch(() => undefined); // the message below says it was not found
    // Everything has long been loaded by then.
    const late = setTimeout(() => {
      if (!done) {
        done = true;
        toast('The device, group or person in this link was not found, or you may not see it', 'bad');
      }
    }, 12000);
    return () => clearTimeout(late);
  }, [link]);
  // The search stays in the address, as on the stock page, so that a link or a reload brings it back.
  const words = useSearch();
  useEffect(() => {
    if (!LIVE || link !== 'in' || search !== undefined || feature(0x10000000)) return;
    const u = new URL(location.href);
    if (words) u.searchParams.set('filter', words);
    else u.searchParams.delete('filter');
    if (u.href !== location.href) history.replaceState(null, '', u);
  }, [words, link]);
  // Already true while things load, or the device page would be there for a moment. A required second step has a page of its own, which comes first.
  const shut = useRaw(() => !mustAddStep() && !!list.blocked()) && location.hash.startsWith('#device-');
  useEffect(() => {
    if (shut && link === 'in') {
      location.hash = 'devices';
      allowed();
    }
  }, [shut, link]);
  return shut;
}
