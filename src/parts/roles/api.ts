import {
  domainOf,
  FULL,
  groupsOf,
  isFull,
  managesGroups,
  managesPeople,
  mayEditGroup,
  mayFill,
  membersOf,
  type Account,
  type PeopleData,
  type Place,
  type UserGroup,
} from '../people/api.ts';

/*
 * A group says what its members may do. MeshCentral has no permissions on a user group, only rights: some on the account, some on
 * every link to a device group. So the permissions are written into the last line of the description, where every administrator and
 * every other interface sees them too. This interface turns that line into rights for the people in the group. Nothing is added to
 * the server, and user groups without such a line are left alone: their rights are set by hand on each device group.
 *
 * In the code a user group with that line is a "role". On the pages it is just a group.
 *
 * Somebody has one role. The server adds up the rights of all groups of a person, and the limits too, so in two of them each would
 * take away what the other one allows.
 */

/** One thing a group can allow, and what stands for it on the server. */
export interface Permission {
  id: string;
  label: string;
  hint?: string;
  part: 'devices' | 'manage' | 'server';
  /** A right on a device group. */
  give?: number;
  /** A limit on a device group, set while this is not allowed. */
  no?: number;
  /** Only counts together with remote control. */
  remote?: boolean;
  /** Limit on the account, so it also counts in device groups the person makes. */
  cap?: number;
  /** A server permission. */
  power?: number;
  /** A server limit, set while this is not allowed. */
  bar?: number;
  /** Means nothing without this one. */
  needs?: string;
}
export const PERMISSIONS: Permission[] = [
  { id: 'desktop', label: 'Desktop', part: 'devices', no: 0x10000, cap: 0x10000, remote: true },
  {
    id: 'control',
    label: 'Mouse and keyboard',
    hint: 'Off: they only watch the desktop',
    part: 'devices',
    no: 0x100,
    cap: 0x100,
    needs: 'desktop',
  },
  { id: 'terminal', label: 'Terminal', part: 'devices', no: 0x200, cap: 0x200, remote: true },
  { id: 'files', label: 'Files', part: 'devices', no: 0x400, cap: 0x400, remote: true },
  { id: 'registry', label: 'Registry', part: 'devices', no: 0x400000, cap: 0x400000, remote: true },
  { id: 'software', label: 'Installed programs', part: 'devices', no: 0x800000, cap: 0x800000, remote: true },
  { id: 'commands', label: 'Run commands', part: 'devices', give: 0x20000, cap: 0x20000 },
  { id: 'console', label: 'Agent console', part: 'devices', give: 0x10, cap: 0x10, remote: true },
  { id: 'wake', label: 'Wake', part: 'devices', give: 0x40, cap: 0x40 },
  { id: 'power', label: 'Restart, sleep and turn off', part: 'devices', give: 0x40000, cap: 0x40000 },
  { id: 'details', label: 'Details', hint: 'The overview is always there', part: 'devices', give: 0x100000 },
  { id: 'events', label: 'Events of everybody', hint: 'Off: only their own', part: 'devices', no: 0x2000 },
  { id: 'messages', label: 'Messages and chat', hint: 'With the user of a device', part: 'devices', give: 0x4000 },
  { id: 'notes', label: 'Write notes', part: 'devices', give: 0x80 },
  { id: 'guests', label: 'Guest links', part: 'devices', give: 0x80000, needs: 'desktop' },
  { id: 'relay', label: 'Relay to other addresses', part: 'devices', give: 0x200000 },
  { id: 'amt', label: 'Intel AMT', part: 'devices', no: 0x800, remote: true },
  { id: 'uninstall', label: 'Uninstall the agent', part: 'devices', give: 0x8000, cap: 0x8000 },

  { id: 'create', label: 'Create device groups', part: 'manage', bar: 64 },
  { id: 'devices', label: 'Add and move devices', hint: 'Invite, rename, move', part: 'manage', give: 4, bar: 4096 },
  { id: 'share', label: 'Give others access', hint: 'At most what they have', part: 'manage', give: 2 },
  { id: 'settings', label: 'Change device groups', hint: 'Name, consent, policies', part: 'manage', give: 1 },
  { id: 'group-files', label: 'Files of device groups', part: 'manage', give: 32 },

  { id: 'account', label: 'Their own account settings', part: 'server', bar: 1024 },
  { id: 'tools', label: 'Command-line tools', hint: 'Sign in with MeshCtrl', part: 'server', bar: 128 },
  { id: 'users', label: 'Manage accounts', part: 'server', power: 2 },
  { id: 'user-groups', label: 'Manage user groups', part: 'server', power: 256 },
  { id: 'recordings', label: 'Manage recordings', part: 'server', power: 512 },
  { id: 'all-events', label: 'See all events', part: 'server', power: 2048 },
  { id: 'server-files', label: 'Files on the server', part: 'server', power: 8 },
  { id: 'backup', label: 'Back up the server', part: 'server', power: 1 },
  { id: 'restore', label: 'Restore the server', part: 'server', power: 4 },
  { id: 'update', label: 'Update the server', part: 'server', power: 16 },
];
const REMOTE = 8,
  NO_CONSOLE = 0x10,
  POWERS = PERMISSIONS.reduce((a, p) => a | (p.power ?? 0), 0),
  BARS = PERMISSIONS.reduce((a, p) => a | (p.bar ?? 0), 0);

/** What a role allows. `all` is a full administrator, who has no limits. `every`: on every device group, for everybody in it. */
export interface Allowed {
  all: boolean;
  every: boolean;
  may: string[];
}
export interface Role extends Allowed {
  g: UserGroup;
  name: string;
  /** The description without the line that holds the permissions. */
  text: string;
}

const LINE = /^Role permissions: *(.*)$/m,
  EVERY = 'on all device groups';
/** The line as it stands in the description. Words from a newer version of this interface are kept. */
export const lineOf = (a: Allowed) =>
  `Role permissions: ${a.all ? 'everything' : a.may.join(', ') || 'none'}${a.every && !a.all ? `; ${EVERY}` : ''}`;
export const textOf = (g: { desc?: string }) => (g.desc ?? '').replace(LINE, '').trim();
export const descWith = (text: string, a: Allowed) => [text.trim(), lineOf(a)].filter(Boolean).join('\n\n');
export function allowedBy(desc?: string): Allowed | undefined {
  const line = LINE.exec(desc ?? '')?.[1];
  if (line === undefined) return undefined;
  const [list, ...more] = line.split(';').map(t => t.trim()),
    all = list === 'everything';
  return {
    all,
    every: all || more.includes(EVERY),
    may: all
      ? []
      : [
          ...new Set(
            list
              .split(',')
              .map(t => t.trim())
              .filter(t => t && t !== 'none'),
          ),
        ],
  };
}
/** Only what has an effect: "mouse and keyboard" means nothing without the desktop. */
const working = (a: Allowed) => {
  const on = new Set(a.may);
  for (const p of PERMISSIONS) if (p.needs && !on.has(p.needs)) on.delete(p.id);
  return on;
};
export const isOn = (a: Allowed, id: string) => a.all || working(a).has(id);

/** The rights for every link to a device group. */
export function rightsOf(a: Allowed): number {
  if (a.all) return FULL;
  const on = working(a),
    remote = PERMISSIONS.some(p => p.remote && on.has(p.id));
  let r = remote ? REMOTE : 0;
  for (const p of PERMISSIONS) {
    const yes = on.has(p.id);
    if (p.give && yes) r |= p.give;
    if (p.no && !yes && (p.id === 'events' || (remote && (!p.needs || on.has(p.needs))))) r |= p.no;
  }
  return r >>> 0;
}
/** The limits for the account, which count on every device. */
export function capOf(a: Allowed): number {
  if (a.all) return 0;
  const on = working(a),
    remote = PERMISSIONS.some(p => p.remote && on.has(p.id));
  let r = remote ? 0 : REMOTE | NO_CONSOLE;
  for (const p of PERMISSIONS)
    if (p.cap && !on.has(p.id) && (p.give || (remote && (!p.needs || on.has(p.needs))))) r |= p.cap;
  return r >>> 0;
}
/** The server permissions for the account. Whether it is locked, and bits this interface does not know, stay as they were. */
export function siteOf(a: Allowed, was = 0): number {
  if (a.all) return FULL;
  const on = working(a);
  let r = was >>> 0 === FULL ? 0 : was & ~(POWERS | BARS);
  for (const p of PERMISSIONS) {
    if (p.power && on.has(p.id)) r |= p.power;
    if (p.bar && !on.has(p.id)) r |= p.bar;
  }
  return r >>> 0;
}
/** Without a role nobody keeps power over the server. What limited the account stays, so leaving a role never opens anything. */
export const siteWithout = (was = 0) => (was >>> 0 === FULL ? 0 : (was & ~POWERS) >>> 0);

/** The nearest permissions for rights that were set by hand, to start from. */
export function allowedFrom(rights: number, site = 0): Allowed {
  if (site >>> 0 === FULL) return { all: true, every: true, may: [] };
  const full = rights >>> 0 === FULL,
    r = full ? ~PERMISSIONS.reduce((a, p) => a | (p.no ?? 0), 0) : rights;
  return {
    all: false,
    every: false,
    may: PERMISSIONS.filter(p => {
      if ((p.remote || p.needs) && !(r & REMOTE)) return false;
      if (p.bar && site & p.bar) return false;
      if (p.power) return !!(site & p.power);
      if (p.id === 'create') return false; // usually nobody ever decided this, so it is not taken over
      return p.give ? !!(r & p.give) : p.no ? !(r & p.no) : true;
    }).map(p => p.id),
  };
}

const usual = ['desktop', 'control', 'details', 'account'];
/** Places to start from. Names and permissions can be changed freely. */
export const STARTS: { id: string; name: string; text: string; all?: boolean; may: string[] }[] = [
  {
    id: 'admin',
    name: 'Full administrator',
    text: 'Everything, on every device group and on this server',
    all: true,
    may: [],
  },
  {
    id: 'owner',
    name: 'Device group owner',
    text: 'Looks after their device groups and adds new ones',
    may: [...usual, 'events', 'messages', 'notes', 'wake', 'power', 'create', 'devices', 'share', 'settings'],
  },
  {
    id: 'support',
    name: 'Support',
    text: 'Works on devices, but manages nothing',
    may: [
      ...usual,
      ...['terminal', 'files', 'registry', 'software', 'commands', 'wake', 'power', 'events', 'messages', 'notes'],
      ...['guests', 'tools'],
    ],
  },
  { id: 'desktop', name: 'Desktop only', text: 'Uses the desktop of their devices and nothing else', may: usual },
  {
    id: 'viewer',
    name: 'View only',
    text: 'Watches the desktop without touching it',
    may: ['desktop', 'details', 'account'],
  },
  { id: 'none', name: 'Nothing yet', text: 'Switch on what they need yourself', may: [] },
];

/** The first label as it is, the others in small letters. */
const sentence = (labels: string[]) =>
  labels.map((l, i) => (i ? l[0].toLowerCase() + l.slice(1) : l).replace(/^intel/, 'Intel')).join(', ');

/** In a sentence: "Desktop, mouse and keyboard, details". What nearly everybody has goes without saying. */
export function mayWords(a: Allowed, part?: Permission['part']): string {
  if (a.all) return 'Everything';
  const on = working(a);
  return sentence(
    PERMISSIONS.filter(p => on.has(p.id) && (part ? p.part === part : p.id !== 'account')).map(p => p.label),
  );
}
/** For a table: the first two, and how many more there are. "Desktop, terminal +12". */
export function shortWords(a: Allowed): string {
  if (a.all) return 'Everything';
  const on = working(a),
    list = PERMISSIONS.filter(p => on.has(p.id) && p.id !== 'account' && p.id !== 'control').map(p =>
      p.id === 'desktop' && !on.has('control') ? 'Desktop (view only)' : p.label,
    );
  return sentence(list.slice(0, 2)) + (list.length > 2 ? ` +${list.length - 2}` : '');
}
/** Single permissions mean nothing for a full administrator, so they are not compared there. */
export const samePermissions = (a: Allowed, b: Allowed) =>
  a.all === b.all && (a.all || (a.every === b.every && [...a.may].sort().join() === [...b.may].sort().join()));
/** What changes between two sets, in labels. */
export const changesOf = (a: Allowed, b: Allowed) =>
  PERMISSIONS.filter(p => a.may.includes(p.id) !== b.may.includes(p.id));

/* Groups with permissions, and the people in them. */
export function roleOfGroup(g: UserGroup): Role | undefined {
  const a = allowedBy(g.desc);
  // Members of a group from a directory follow that directory, so nobody could give or take that role here.
  return a && !g.membershipType ? { ...a, g, name: g.name, text: textOf(g) } : undefined;
}
export const rolesIn = (d: PeopleData): Role[] =>
  d.groups
    .flatMap(g => roleOfGroup(g) ?? [])
    .sort((a, b) => Number(b.all) - Number(a.all) || a.name.localeCompare(b.name, undefined, { numeric: true }));
/** Somebody has one role. More than one only happens when user groups are changed elsewhere. */
export const rolesFor = (d: PeopleData, u: { _id: string }): Role[] =>
  groupsOf(d, u._id)
    .flatMap(g => roleOfGroup(g) ?? [])
    .sort((a, b) => a.name.localeCompare(b.name));
export const peopleIn = (d: PeopleData, r: Role): Account[] => {
  const ids = membersOf(d, r.g);
  return d.users.filter(u => ids.has(u._id));
};
/** Changing roles needs every right there is, because a role can hold every right there is. */
export const mayManage = (d: PeopleData) => isFull(d.me) && managesPeople(d) && managesGroups(d);
export const mayChange = (d: PeopleData, r: Role) => mayManage(d) && mayEditGroup(d, r.g) && mayFill(d, r.g);
/** The server lets nobody change their own rights. Joining is still possible when there is nothing to change. */
export const mayAssign = (d: PeopleData, u: Account, to?: Role) =>
  mayManage(d) &&
  domainOf(u._id) === d.options.ownDomain &&
  (u._id !== d.me._id || (!!to?.all && isFull(u) && !u.removeRights));

/** Somebody who makes a device group has full rights there. The limits of the account still count. */
export const madeIt = (p: Place, u: { _id: string }) =>
  p.creatorid === u._id && (p.links?.[u._id]?.rights ?? 0) >>> 0 === FULL;
/** Device groups of the role itself, which everybody in it has. */
export const placesOf = (d: PeopleData, who: { _id: string }) => d.meshes.filter(m => m.links?.[who._id]);
/** Whether a group allows this. Where rights are set by hand, one device group with it is enough. */
export function allowsIn(d: PeopleData, g: UserGroup, id: string): boolean {
  const r = roleOfGroup(g),
    p = PERMISSIONS.find(x => x.id === id);
  if (r) return isOn(r, id);
  return !!p && (!!p.give || !!p.no) && placesOf(d, g).some(m => isOn(allowedFrom(m.links![g._id]!.rights >>> 0), id));
}

/** Something on the server that is not as the role says. */
export type Gap =
  | { kind: 'site'; want: number }
  | { kind: 'cap'; want: number }
  | { kind: 'rights'; place: Place; want: number; was: number }
  | { kind: 'missing'; place: Place; want: number }
  | { kind: 'other'; role: Role };
export function gapsOf(d: PeopleData, u: Account, r: Role): Gap[] {
  const want = rightsOf(r),
    site = siteOf(r, u.siteadmin),
    cap = capOf(r);
  return [
    // Every bit set in another way is not what the server takes for a full administrator, so this is compared as it is.
    ...((u.siteadmin ?? 0) !== site ? [{ kind: 'site' as const, want: site }] : []),
    ...((u.removeRights ?? 0) >>> 0 !== cap ? [{ kind: 'cap' as const, want: cap }] : []),
    // Nothing a full administrator has on one device group could be less than what the role gives.
    ...(r.all
      ? []
      : placesOf(d, u).flatMap(place => {
          const was = place.links![u._id]!.rights >>> 0;
          return was === want || madeIt(place, u) ? [] : [{ kind: 'rights' as const, place, want, was }];
        })),
    ...rolesFor(d, u).flatMap(x => (x.g._id === r.g._id ? [] : [{ kind: 'other' as const, role: x }])),
  ];
}
export const domainPlaces = (d: PeopleData, r: Role) => d.meshes.filter(m => domainOf(m._id) === domainOf(r.g._id));
/** The same for the device groups everybody in the role has. */
export function groupGaps(d: PeopleData, r: Role): Gap[] {
  const want = rightsOf(r);
  return domainPlaces(d, r).flatMap((place): Gap[] => {
    const was = place.links?.[r.g._id]?.rights;
    if (was === undefined) return r.every ? [{ kind: 'missing', place, want }] : [];
    return was >>> 0 === want ? [] : [{ kind: 'rights', place, want, was: was >>> 0 }];
  });
}
