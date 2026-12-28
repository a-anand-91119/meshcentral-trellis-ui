import { people, userGroups } from '../../data/seed.ts';
import type { Person } from '../../data/types.ts';
import { RIGHT } from '../../live/core.ts';
import { get, set } from '../../store.ts';
import type { SignInRecord } from '../account/api.ts';
import { linksOf as groupLinks, setLinks as setGroupLinks, shared } from '../groups/sample.ts';
import { allowedBy, capOf, siteOf } from '../roles/api.ts';
import {
  FULL,
  isFull,
  isLocked,
  nameOf,
  shortId,
  still,
  type Account,
  type GuestShare,
  type Links,
  type Options,
  type PeopleApi,
  type PeopleData,
  type UserGroup,
} from './api.ts';

/* Invented accounts for the sample version. Every change stays in this browser tab. */
const wait = () => new Promise(r => setTimeout(r, 300));
const day = 86400,
  now = Math.floor(Date.now() / 1000),
  hour = 3600;
const watchOnly = RIGHT.remote | RIGHT.viewOnly;
const teamId = (name: string) => shared.teams.find(t => t.name === name)!.id;

const more: Record<string, Partial<Account>> = {
  priya: { otpsecret: 1, otphkeys: 1, otpkeys: 1, phone: '+44 20 7946 0110', passchange: now - 41 * day },
  marcus: {
    otpsecret: 1,
    otpkeys: 1,
    phone: '+44 20 7946 0127',
    msghandle: 'telegram:@marcus.sample',
    passchange: now - 12 * day,
  },
  lena: { emailVerified: false, removeRights: 512 | 131072, flags: 2, consent: 8, passchange: -1 },
  eirik: { otphkeys: 1, passchange: now - 200 * day },
  sofia: { quota: 50 * 1024 * 1024, passchange: now - 90 * day },
  contractor: { siteadmin: 32 | 64 | 1024, groups: ['agency'], passchange: now - 160 * day },
};
/** What the group of somebody makes of the account. */
const roleFor = (p: Person): Partial<Account> => {
  const a = p.groups.flatMap(g => allowedBy(shared.teams.find(t => t.name === g)?.desc) ?? [])[0];
  return a ? { siteadmin: siteOf(a), removeRights: capOf(a) } : {};
};
const linksFor = (p: Person): Links => Object.fromEntries(p.groups.map(g => [teamId(g), { rights: 1 }]));
let accounts: Account[] = people.map((p, i) => ({
  _id: `user//${p.id}`,
  name: p.id,
  realname: p.name,
  email: p.email,
  emailVerified: true,
  siteadmin: p.role === 'Full administrator' ? FULL : 0,
  creation: now - (900 - i * 120) * day,
  login: now - p.seen * 60 - hour,
  access: now - p.seen * 60,
  links: linksFor(p),
  ...roleFor(p),
  ...more[p.id],
}));
let groups: UserGroup[] = userGroups.map(g => ({
  _id: teamId(g.name),
  name: g.name,
  desc: shared.teams.find(t => t.name === g.name)?.desc,
  consent: g.name === 'Store leads' ? 8 : 0,
  links: Object.fromEntries(g.members.map(m => [`user//${m}`, { rights: 1 }])),
}));
/** Who may do what on single devices. For device groups the sample of parts/groups knows. */
const onDevice: Record<string, Links> = { 'node//n18': { 'user//lena': { rights: watchOnly } } };
const access = (place: string): Links =>
  place.startsWith('mesh/')
    ? Object.fromEntries(Object.entries(groupLinks(shortId(place))).map(([id, rights]) => [id, { rights }]))
    : (onDevice[place] ?? {});
const setAccess = (place: string, links: Links) => {
  if (place.startsWith('mesh/'))
    setGroupLinks(shortId(place), Object.fromEntries(Object.entries(links).map(([id, l]) => [id, l!.rights])));
  else onDevice[place] = links;
};
const pictures: Record<string, string> = {},
  notes: Record<string, string> = { 'user//contractor': 'Access until the end of the store refit.' };
let shares: (GuestShare & { by: string })[] = [
  {
    by: 'user//marcus',
    id: 's1',
    node: 'node//n1',
    device: 'HQ-RECEPTION',
    guest: 'Printer support',
    what: 'Desktop',
    when: 'Until tomorrow, 18:00',
    notes: ['View only'],
  },
];

const options: Options = {
  checksEmail: true,
  mail: true,
  emailIsName: false,
  sms: true,
  push: true,
  hints: false,
  messaging: 1 | 64 | 256,
  smsStep: true,
  messagingStep: false,
  steps: true,
  guests: true,
  help: {},
  domains: [],
  ownDomain: '',
  external: false,
  tokens: true,
  recordPeople: true,
  recordGroups: true,
  consent: 1,
  chats: [],
};
/** The rest of the sample reads people from the store. */
function publish() {
  shared.teams = groups.map(g => ({ id: g._id, name: g.name, desc: g.desc ?? '' }));
  shared.limits = Object.fromEntries(accounts.map(u => [u._id, u.removeRights ?? 0]));
  set(s => ({
    rev: s.rev + 1,
    people: accounts.map((u): Person => {
      const old = s.people.find(p => `user//${p.id}` === u._id);
      return {
        id: shortId(u._id),
        name: u.realname || u.name,
        email: u.email ?? '',
        role: isFull(u) ? 'Full administrator' : (u.siteadmin ?? 0) & 2 ? 'Manager' : 'User',
        groups: groups.filter(g => g.links?.[u._id]).map(g => g.name),
        online: old?.online ?? false,
        seen: old?.seen ?? Infinity,
        locked: isLocked(u),
      };
    }),
  }));
}
const change = (id: string, patch: Partial<Account>) => {
  accounts = accounts.map(u => (u._id === id ? { ...u, ...patch } : u));
  publish();
};
const without = (links: Links | undefined, id: string): Links =>
  Object.fromEntries(Object.entries(links ?? {}).filter(([k]) => k !== id));
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + accounts.length + groups.length;

function data(): PeopleData {
  const s = get(),
    meshes = s.groups.map(g => ({
      _id: `mesh//${g.id}`,
      name: g.name,
      creatorid: 'user//priya',
      links: access(`mesh//${g.id}`),
    })),
    nodes = s.devices.map(n => ({
      _id: `node//${n.id}`,
      name: n.name,
      meshid: `mesh//${n.group}`,
      conn: n.online ? 1 : 0,
      links: access(`node//${n.id}`),
    }));
  const reach = (id: string): Links =>
    Object.fromEntries([...meshes, ...nodes].flatMap(p => (p.links[id] ? [[p._id, p.links[id]]] : [])));
  return {
    users: accounts.map(u => ({ ...u, links: { ...u.links, ...reach(u._id) } })),
    groups: groups.map(g => ({ ...g, links: { ...g.links, ...reach(g._id) } })),
    meshes,
    nodes,
    me: accounts.find(u => u._id === 'user//priya')!,
    options,
    paged: false,
    online: Object.fromEntries(s.people.filter(p => p.online).map(p => [`user//${p.id}`, p.id === 'priya' ? 2 : 1])),
  };
}
const history = (from: string, start: number): SignInRecord[] => [
  { at: (start - hour) * 1000, ok: true, what: 'Signed in', address: from, browser: 'Chrome', system: 'Windows' },
  {
    at: (start - 26 * hour) * 1000,
    ok: false,
    what: 'Wrong password',
    address: from,
    browser: 'Chrome',
    system: 'Windows',
  },
  { at: (start - 27 * hour) * 1000, ok: true, what: 'Signed in', address: from, browser: 'Safari', system: 'iOS' },
];

const person = (u: Account, fields?: (keyof Account)[]) =>
    still(
      u,
      accounts.find(x => x._id === u._id),
      fields,
    ),
  team = (g: UserGroup, fields?: (keyof UserGroup)[]) =>
    still(
      g,
      groups.find(x => x._id === g._id),
      fields,
    );

export const sample: PeopleApi = {
  data,
  picture: u => pictures[u._id],
  rules: async () => ({ min: 8, upper: 1, numeric: 1 }),
  rights: () => FULL,
  async create(a) {
    await wait();
    const id = `user//${a.username.toLowerCase()}`,
      at = Math.floor(Date.now() / 1000);
    if (accounts.some(u => u._id === id)) throw new Error('There is already an account with this username.');
    const made: Account = {
      _id: id,
      name: a.username,
      realname: a.realname,
      email: a.email,
      emailVerified: a.emailVerified,
      siteadmin: a.siteadmin ?? 0,
      creation: at,
      passchange: a.resetNextLogin ? -1 : at,
      links: {},
    };
    accounts = [...accounts, made];
    publish();
    return made;
  },
  async edit(u, patch, also = []) {
    await wait();
    person(u, [...(Object.keys(patch) as (keyof Account)[]), ...also]);
    change(
      u._id,
      patch.email !== undefined && patch.emailVerified === undefined ? { ...patch, emailVerified: false } : patch,
    );
  },
  async remove(u) {
    await wait();
    person(u);
    accounts = accounts.filter(x => x._id !== u._id);
    for (const m of get().groups) setAccess(`mesh//${m.id}`, without(access(`mesh//${m.id}`), u._id));
    groups = groups.map(g => ({ ...g, links: without(g.links, u._id) }));
    publish();
  },
  async setPassword(u, o) {
    await wait();
    person(u, ['passchange']);
    change(u._id, {
      passchange: o.reset ? -1 : Math.floor(Date.now() / 1000),
      ...(o.removeSteps
        ? { otpsecret: 0, otphkeys: 0, otpekey: 0, otpduo: 0, otpkeys: 0, otpdev: 0, phone: undefined }
        : {}),
    });
  },
  async setPicture(u, image) {
    await wait();
    const flags = person(u).flags ?? 0;
    if (image) pictures[u._id] = image;
    else delete pictures[u._id];
    change(u._id, { flags: image ? flags | 1 : flags & ~1 });
  },

  async createGroup(g) {
    await wait();
    const from = groups.find(x => x._id === g.clone),
      id = `ugrp//${slug(g.name)}`;
    groups = [...groups, { _id: id, name: g.name, desc: g.desc, links: { ...from?.links } }];
    if (from)
      for (const g of get().groups) {
        const links = access(`mesh//${g.id}`);
        if (links[from._id]) setAccess(`mesh//${g.id}`, { ...links, [id]: links[from._id] });
      }
    publish();
  },
  async editGroup(g, patch) {
    await wait();
    team(g, Object.keys(patch) as (keyof UserGroup)[]);
    groups = groups.map(x => (x._id === g._id ? { ...x, ...patch } : x));
    publish();
  },
  async removeGroup(g) {
    await wait();
    team(g);
    groups = groups.filter(x => x._id !== g._id);
    for (const m of get().groups) setAccess(`mesh//${m.id}`, without(access(`mesh//${m.id}`), g._id));
    accounts = accounts.map(u => ({ ...u, links: without(u.links, g._id) }));
    publish();
  },
  async addMembers(g, members) {
    await wait();
    team(g);
    const known = members
      .map(m => (typeof m === 'string' ? `user//${m.toLowerCase()}` : person(m)._id))
      .filter(id => accounts.some(u => u._id === id));
    groups = groups.map(x =>
      x._id === g._id
        ? { ...x, links: { ...x.links, ...Object.fromEntries(known.map(id => [id, { rights: 1 }])) } }
        : x,
    );
    accounts = accounts.map(u => (known.includes(u._id) ? { ...u, links: { ...u.links, [g._id]: { rights: 1 } } } : u));
    publish();
    return { added: known.length, failed: members.length - known.length };
  },
  async removeMember(g, user) {
    await wait();
    team(g);
    groups = groups.map(x => (x._id === g._id ? { ...x, links: without(x.links, user._id) } : x));
    accounts = accounts.map(u => (u._id === user._id ? { ...u, links: without(u.links, g._id) } : u));
    publish();
  },

  async give(_, place, who, rights) {
    await wait();
    setAccess(place, { ...access(place), [who._id]: { rights } });
    publish();
  },
  async take(_, place, who) {
    await wait();
    setAccess(place, without(access(place), who._id));
    publish();
  },
  findDevices: async () => data().nodes,
  readFar: async () => undefined,

  async tell(u, way) {
    await wait();
    return {
      screen: `Shown to ${nameOf(u)}`,
      push: `Passed on as a push notification for ${nameOf(u)}`,
      email: 'Email sent',
      sms: 'Text message sent',
      app: 'Message sent',
    }[way];
  },
  broadcast: async () => {
    await wait();
  },
  chat: u => set({ chat: shortId(u._id) }),
  recount: async () => undefined,
  otherChat: () => undefined,

  notes: async id => {
    await wait();
    return notes[id] ?? '';
  },
  async saveNotes(u, text) {
    await wait();
    notes[u._id] = text;
  },
  async signIns(id) {
    await wait();
    const u = accounts.find(x => x._id === id);
    return u?.login && u.login > 0 ? history('203.0.113.20', u.login) : [];
  },
  async shares(u) {
    await wait();
    return { shares: shares.filter(s => s.by === u._id), unread: [] };
  },
  async endShare(s) {
    await wait();
    shares = shares.filter(x => x.id !== s.id);
  },
  onShares: () => () => undefined,
};
