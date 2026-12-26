import { userGroups } from '../../data/seed.ts';
import type { Group, Os } from '../../data/types.ts';
import { RIGHT, touched, FULL } from '../../live/core.ts';
import { get, log, set, updateDevice } from '../../store.ts';
import {
  amtHosts,
  type GroupInfo,
  type GroupsApi,
  type Kind,
  type Member,
  type Reach,
  type Share,
  type Target,
} from './api.ts';
import { allowedBy, rightsOf, textOf } from '../roles/api.ts';
import { inviteLink } from './links.ts';

/* Invented answers for the sample. Everything typed here stays in this browser tab. */
type Extra = Partial<Omit<GroupInfo, 'members'>> & { members?: Record<string, number>; notes?: string };
const support =
  RIGHT.remote |
  RIGHT.wake |
  RIGHT.resetOff |
  RIGHT.commands |
  RIGHT.notes |
  RIGHT.chatNotify |
  RIGHT.guestSharing |
  RIGHT.details;
const day = 864e5,
  start = Date.now(),
  consentBits: Record<string, number> = {
    'Desktop notify': 1,
    'Desktop prompt': 8,
    'Privacy bar': 64,
    'Terminal notify': 2,
    'Terminal prompt': 16,
    'Files notify': 4,
    'Files prompt': 32,
  };
const extra: Record<string, Extra> = {
  g1: {
    notify: 6,
    invite: { codes: ['head-office'], flags: 0, agents: 0 },
    policy: { type: 4, hasPassword: false, badpass: 1, ccm: 1, cirasetup: 2 },
    notes: 'Change windows are on Thursday evenings.',
    created: start - 812 * day,
  },
  g2: { flags: 2 | 8, created: start - 640 * day },
  g3: { flags: 4, expireDays: 90, created: start - 455 * day },
  g4: { notify: 2 | 4 | 32, created: start - 811 * day },
  g5: { created: start - 201 * day },
};
const teamId = (name: string) => `ugrp//${name.toLowerCase().replaceAll(' ', '-')}`;
/** User groups and the limits of accounts belong to parts/people. The sample there keeps this current. */
export const shared: { teams: { id: string; name: string; desc: string }[]; limits: Record<string, number> } = {
  teams: userGroups.map(t => ({
    id: teamId(t.name),
    name: t.name,
    desc: t.role ? `${t.desc}\n\nRole permissions: ${t.role}` : t.desc,
  })),
  limits: { 'user//lena': RIGHT.noTerminal | RIGHT.commands },
};
const teamRights = (id: string) => {
  const a = allowedBy(shared.teams.find(t => t.id === id)?.desc);
  return a ? rightsOf(a) : support;
};
const onDevice: Record<string, { members: Record<string, number>; notify: number }> = {
  n18: { members: { 'user//lena': RIGHT.remote | RIGHT.viewOnly }, notify: 4 },
};
let shares: Share[] = [
  {
    id: 's1',
    device: 'n1',
    deviceName: 'HQ-RECEPTION',
    guest: 'Printer support',
    what: 'Desktop',
    when: 'Until tomorrow, 18:00',
    notes: ['View only', 'Tells the user'],
    url: 'https://mesh.example.com/sharing?c=SAMPLE',
  },
];

const kinds: Record<Group['type'], Kind> = { 'Intel AMT only': 1, Agent: 2, 'Local devices': 3 };
const firstLinks = (g: Group): Record<string, number> =>
  Object.fromEntries([
    ...g.members.map(m => {
      const team = userGroups.find(t => t.role && t.members.includes(m.user));
      return [
        `user//${m.user}`,
        m.user === 'priya' ? FULL : team ? teamRights(teamId(team.name)) : RIGHT.remote | RIGHT.viewOnly,
      ] as const;
    }),
    ...userGroups
      .filter(t => t.devices.includes(g.name))
      .map(t => [teamId(t.name), teamRights(teamId(t.name))] as const),
  ]);
const patch = (id: string, p: Extra) => {
  extra[id] = { ...extra[id], ...p };
  touched();
};
/** Who has access to a device group, for this sample and the one of parts/people. */
export const linksOf = (id: string) => extra[id]?.members ?? firstLinks(get().groups.find(g => g.id === id)!);
export const setLinks = (id: string, members: Record<string, number>) => patch(id, { members });
const members = (links: Record<string, number>): Member[] =>
  Object.entries(links)
    .map(([id, rights]) => {
      const key = id.split('/')[2],
        team = shared.teams.find(t => t.id === id),
        who = get().people.find(p => p.id === key);
      return {
        id,
        name: team?.name ?? who?.name ?? key,
        group: id.startsWith('ugrp'),
        rights,
        me: key === 'priya',
        href: who ? `#user-${key}` : undefined,
      };
    })
    .sort((a, b) => Number(b.group) - Number(a.group) || a.name.localeCompare(b.name));
const wait = <T>(v: T, ms = 250) => new Promise<T>(r => setTimeout(() => r(v), ms));
const info = (id: string): GroupInfo | undefined => {
  const g = get().groups.find(x => x.id === id);
  if (!g) return undefined;
  const { notes: _, members: __, ...more } = extra[id] ?? {};
  return {
    id,
    full: `mesh//SAMPLE${id}`,
    kind: kinds[g.type],
    creator: { name: 'Priya Raman', href: '#user-priya' },
    created: start,
    flags: 0,
    expireDays: 0,
    consent: g.consent.reduce((a, c) => a | (consentBits[c] ?? 0), 0),
    notify: 0,
    rights: FULL,
    ...more,
    name: g.name,
    desc: g.desc,
    members: members(linksOf(id)),
  };
};
const add = (group: string, name: string, ip: string, os: Os, osName: string) =>
  set(s => ({
    devices: [
      ...s.devices,
      {
        id: `n${Date.now()}${s.devices.length}`,
        name,
        group,
        os,
        osName,
        desc: '',
        online: false,
        seen: Infinity,
        users: [],
        ip,
        publicIp: '',
        mac: '',
        tags: [],
        antivirus: 'n/a',
        firewall: 'n/a',
        updates: 'n/a',
        disks: [],
        watchers: [],
      },
    ],
  }));
const change = (on: Target, f: (links: Record<string, number>) => Record<string, number>) => {
  if ('group' in on) patch(on.group, { members: f(linksOf(on.group)) });
  else {
    const old = onDevice[on.device] ?? { members: {}, notify: 0 };
    onDevice[on.device] = { ...old, members: f(old.members) };
    touched();
  }
};

export const sample: GroupsApi = {
  info,
  list: () =>
    get()
      .groups.map(g => info(g.id)!)
      .sort((a, b) => a.name.localeCompare(b.name)),
  options: () => ({
    wanOnly: false,
    lanOnly: false,
    cira: true,
    mail: true,
    acm: true,
    inviteCodes: true,
    amtManager: true,
    kvm: true,
    signInFirst: false,
    notifyMail: true,
    notifyMessage: false,
    recording: true,
    guestLinks: true,
    consent: 0,
    expireDays: 0,
    acmNames: ['example.com'],
    newGroups: true,
    newDevices: true,
    tools: true,
    settingsLocked: false,
    debug: false,
  }),
  place: () => ({
    name: 'mesh.example.com',
    port: 443,
    folder: '/',
    host: 'mesh.example.com',
    lanOnly: false,
    noProxy: false,
    untrusted: false,
    phone: 'mc://mesh.example.com',
    agentHash: 'SAMPLE',
    tlsHash: 'SAMPLE',
  }),
  download: () => undefined,
  devices: group =>
    get()
      .devices.filter(d => d.group === group)
      .map((d, i) => ({
        id: d.id,
        conn: (d.online ? 1 : 0) | (d.amt?.state === 'Activated' ? 4 : 0),
        power: d.online ? 1 : d.amt ? 6 : 0,
        agent:
          info(group)?.kind === 2
            ? { windows: 4, linux: d.osName.startsWith('Raspberry') ? 26 : 6, mac: 29, android: 14 }[d.os]
            : undefined,
        version:
          info(group)?.kind === 2 ? (i % 5 === 3 ? 'Aug 12 2026, 1840021771' : 'Nov 30 2026, 2097115302') : undefined,
        security:
          d.os === 'windows'
            ? { antivirus: d.antivirus === 'ok', updates: d.updates === 'ok', firewall: d.firewall === 'ok' }
            : undefined,
      })),
  access: id => {
    const d = get().devices.find(x => x.id === id);
    return (
      d && {
        id,
        name: d.name,
        rights: FULL,
        notify: onDevice[id]?.notify ?? 0,
        amt: !!d.amt,
        members: members(onDevice[id]?.members ?? {}),
      }
    );
  },
  reach: on => {
    const links = 'group' in on ? linksOf(on.group) : (onDevice[on.device]?.members ?? {}),
      above = 'device' in on ? linksOf(get().devices.find(d => d.id === on.device)!.group) : {};
    return Object.fromEntries(
      Object.keys(links).map((id): [string, Reach] => {
        const team = shared.teams.find(t => t.id === id),
          inside = (t: { name: string }) => get().people.filter(p => p.groups.includes(t.name)),
          part = (l: Record<string, number>, of: string, name: string) => (l[of] ? [{ name, rights: l[of] }] : []);
        if (team)
          return [
            id,
            {
              off: 0,
              also: part(above, id, 'its access to the device group'),
              people: inside(team).map(p => p.name),
              mine: inside(team).some(p => p.id === 'priya'),
            },
          ];
        return [
          id,
          {
            off: shared.limits[id] ?? 0,
            also: [
              ...part(above, id, 'the device group'),
              ...shared.teams
                .filter(t => inside(t).some(p => `user//${p.id}` === id))
                .flatMap(t => [...part(links, t.id, t.name), ...part(above, t.id, t.name)]),
            ],
          },
        ];
      }),
    );
  },
  single: group =>
    get()
      .devices.filter(d => d.group === group && Object.keys(onDevice[d.id]?.members ?? {}).length)
      .map(d => sample.access(d.id)!),
  relays: () =>
    get()
      .devices.filter(d => d.os !== 'android' && info(d.group)?.kind === 2)
      .map(d => ({ id: d.id, name: d.name, group: info(d.group)!.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  contacts: () =>
    [
      ...shared.teams.map(t => ({ id: t.id, name: t.name, hint: textOf(t), group: true })),
      ...get().people.map(p => ({ id: `user//${p.id}`, name: p.name, hint: p.email, group: false })),
    ].sort((a, b) => a.name.localeCompare(b.name)),

  async create(g) {
    const id = 'g' + Date.now();
    extra[id] = {
      kind: g.kind,
      relay: g.relay,
      kvm: g.kvm && { model: g.kvm.model, host: g.kvm.host, user: g.kvm.user },
      members: { 'user//priya': FULL },
    };
    set(s => ({
      groups: [
        ...s.groups,
        {
          id,
          name: g.name,
          desc: g.desc,
          type: g.kind === 2 ? 'Agent' : g.kind === 1 ? 'Intel AMT only' : 'Local devices',
          consent: [],
          members: [{ user: 'priya', rights: 'Full administrator' }],
        },
      ],
    }));
    log('change', `Created device group ${g.name}`);
    return wait(id);
  },
  async edit(id, p) {
    await wait(0);
    const { name, desc, consent, invite, ...more } = p;
    if (
      invite &&
      Object.entries(extra).some(([k, e]) => k !== id && e.invite?.codes.some(c => invite.codes.includes(c)))
    )
      throw new Error('Another group already uses one of these codes.');
    set(s => ({
      groups: s.groups.map(g =>
        g.id === id
          ? {
              ...g,
              name: name ?? g.name,
              desc: desc ?? g.desc,
              consent:
                consent === undefined ? g.consent : Object.keys(consentBits).filter(k => consent & consentBits[k]),
            }
          : g,
      ),
    }));
    patch(id, { ...more, ...(invite !== undefined ? { invite: invite ?? undefined } : {}) });
    log('change', `Changed device group ${info(id)!.name}`);
  },
  setPolicy: async (id, { password, ...p }) => {
    await wait(0);
    patch(id, { policy: { ...p, hasPassword: password === null ? extra[id]?.policy?.hasPassword : !!password } });
  },
  async remove(id) {
    await wait(0);
    log('remove', `Deleted device group ${info(id)!.name}`);
    set(s => ({ groups: s.groups.filter(g => g.id !== id), devices: s.devices.filter(d => d.group !== id) }));
  },
  async give(on, who, rights) {
    await wait(0);
    const ids = who.names.map(n => `user//${n.toLowerCase()}`),
      lost = ids.filter(i => !get().people.some(p => `user//${p.id}` === i));
    if (lost.length) throw new Error(`Unknown user ${lost.map(i => i.split('/')[2]).join(', ')}`);
    change(on, l => ({ ...l, ...Object.fromEntries([...who.ids, ...ids].map(i => [i, rights])) }));
  },
  take: async (on, id) => {
    await wait(0);
    change(on, l => Object.fromEntries(Object.entries(l).filter(([k]) => k !== id)));
  },
  async notify(on, bits) {
    await wait(0);
    if ('group' in on) patch(on.group, { notify: bits });
    else {
      onDevice[on.device] = { members: onDevice[on.device]?.members ?? {}, notify: bits };
      touched();
    }
  },
  notes: id => wait(extra[id]?.notes ?? ''),
  saveNotes: async (id, notes) => {
    await wait(0);
    patch(id, { notes });
  },
  shares: id => wait(shares.filter(s => get().devices.find(d => d.id === s.device)?.group === id)),
  mayEndShare: () => true,
  endShare: async s => {
    await wait(0);
    shares = shares.filter(x => x.id !== s.id);
    touched();
  },
  events: id => wait(get().events.filter(e => get().devices.find(d => d.id === e.device)?.group === id)),
  watch: () => () => {},

  invite: async (_, o) => wait(inviteLink(sample.place(), `SAMPLE${o.hours}-${o.agents}-${o.flags}`)),
  inviteByMail: () => wait(0),
  async addAmt(id, d) {
    await wait(0);
    add(id, d.name, d.host, 'windows', 'Intel AMT');
    const at = get().devices.at(-1)!;
    updateDevice(at.id, { amt: { version: '16.1.30', state: 'Activated' } });
  },
  scan: range =>
    wait(
      /^[\d./ -]+$/.test(range)
        ? [21, 34, 57].map(n => ({
            host: `192.0.2.${n}`,
            name: n === 34 ? 'meeting-b.example.com' : `192.0.2.${n}`,
            version: n === 57 ? '12.0.81' : '16.1.30',
            active: n !== 57,
            tls: n === 34,
          }))
        : null,
      1500,
    ),
  async importAmt(id, file) {
    const hosts = amtHosts(file);
    await wait(0);
    hosts.forEach(h => add(id, h, h, 'windows', 'Intel AMT'));
    return { added: hosts.length, missing: [] };
  },
  exportAmt: id => ({
    webappversion: '0.9.0',
    computers: get()
      .devices.filter(d => d.group === id && d.amt)
      .map(d => ({ name: d.name, host: d.ip, user: 'admin', pass: '', tls: 1, ver: d.amt!.version, pstate: 2 })),
  }),
  addLocal: async (id, d) => {
    await wait(0);
    const [os, osName] = ({ 4: ['windows', 'Windows'], 6: ['linux', 'Linux'], 29: ['mac', 'macOS'] } as const)[
      d.type as 4
    ];
    add(id, d.name, d.host, os, osName);
  },
  setupBin: async () => wait(new Blob(['Sample'])),
  qr: () =>
    wait(
      '8tzx4v 4j04zl 6giijh 6hcgnx 6goj19 4it8ox 8tz2pr zfuo 6cpp3f p7bld 221i4m 79kynl 8poob0 29yyv 31607 w4hhu 7kpqre 3e3oku 5i7itw 1pkaes 4a6ygs 10mxr 8uabmi 4j8sgp 6gfwfq 6hfqqh 6h6of9 4isq62 8uc5z6'
        .split(' ')
        .map(r => [...parseInt(r, 36).toString(2).padStart(29, '0')].map(b => b === '1')),
    ),
};
