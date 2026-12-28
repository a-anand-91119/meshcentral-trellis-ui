/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import type { Rules } from '../door/api.ts';
import type { SignInRecord } from '../account/api.ts';

export type Links = Record<string, { rights: number } | undefined>;

/** An account as the server describes it. `_id` is "user/domain/name". */
export interface Account {
  _id: string;
  name: string;
  realname?: string;
  email?: string;
  emailVerified?: boolean;
  phone?: string;
  msghandle?: string;
  siteadmin?: number;
  removeRights?: number;
  consent?: number;
  quota?: number | null;
  links?: Links;
  /** Bit 1: has a picture. Bit 2: sessions are recorded. */
  flags?: number;
  /** Administrative realms. */
  groups?: string[] | null;
  /** Seconds since 1970. `passchange` is -1 when a new password is asked for at the next sign-in. */
  creation?: number;
  login?: number;
  access?: number;
  passchange?: number;
  otpsecret?: number;
  otphkeys?: number;
  otpekey?: number;
  otpduo?: number;
  otpkeys?: number;
  otpdev?: number;
  webpush?: number;
}
/** `_id` is "ugrp/domain/…". Links hold the members too, but a person who may not manage user groups only gets the names. */
export interface UserGroup {
  _id: string;
  name: string;
  desc?: string;
  consent?: number;
  flags?: number;
  links?: Links;
  membershipType?: string;
}
/** A device group or a device. `conn` is 0 or missing while a device is offline. */
export interface Place {
  _id: string;
  name: string;
  meshid?: string;
  /** Who made this device group. */ creatorid?: string;
  conn?: number;
  links?: Links;
}
export type On = 'group' | 'device';

/** What this server has switched on. */
export interface Options {
  checksEmail: boolean;
  mail: boolean;
  emailIsName: boolean;
  sms: boolean;
  push: boolean;
  hints: boolean;
  /** Bits of the messaging services people can have a name on. */
  messaging: number;
  /** Which of these also count as a second step. */
  smsStep: boolean;
  messagingStep: boolean;
  /** Every domain this account manages. Empty when there is just its own. */
  domains: string[];
  ownDomain: string;
  /** False when the server uses no second steps at all. */
  steps: boolean;
  /** Guest links are allowed. */
  guests: boolean;
  /** Where to read about a service, by its bit, for the services this server has its own address for. */
  help: Partial<Record<number, string>>;
  /** Accounts come from somewhere else, such as a Windows domain. */
  external: boolean;
  tokens: boolean;
  recordPeople: boolean;
  recordGroups: boolean;
  consent: number;
  chats: { index: number; name: string }[];
}
export interface PeopleData {
  users: Account[];
  groups: UserGroup[];
  meshes: Place[];
  nodes: Place[];
  me: Account;
  options: Options;
  /** Browser sessions by full account id. */ online: Record<string, number>;
  /** The server only hands out one page of the devices. */ paged: boolean;
}

export interface NewAccount {
  domain?: string;
  username: string;
  realname?: string;
  email?: string;
  password?: string;
  randomPassword?: boolean;
  resetNextLogin?: boolean;
  emailVerified?: boolean;
  invite?: boolean;
  removeEvents?: boolean;
  /** Left out so the server's own default for new accounts applies. */
  siteadmin?: number;
}
export type AccountPatch = Partial<
  Pick<
    Account,
    | 'realname'
    | 'email'
    | 'emailVerified'
    | 'phone'
    | 'msghandle'
    | 'quota'
    | 'siteadmin'
    | 'removeRights'
    | 'consent'
    | 'flags'
  >
> & { groups?: string[] };
export type GroupPatch = Partial<Pick<UserGroup, 'name' | 'desc' | 'consent' | 'flags'>>;
export type Way = 'screen' | 'push' | 'email' | 'sms' | 'app';
export interface Message {
  text: string;
  subject?: string;
  url?: string;
  /** Seconds. 0 stays until it is dismissed. */ seconds?: number;
}
/** What could be read, and the names of what could not. */
export interface ShareList {
  shares: GuestShare[];
  unread: string[];
}
export interface GuestShare {
  id: string;
  node: string;
  device: string;
  guest: string;
  what: string;
  when: string;
  notes: string[];
}

/** Every change takes the record its dialog was opened with. It is refused when the account is not the same one any more, or when somebody else changed the same thing meanwhile. */
export interface PeopleApi {
  data(): PeopleData;
  picture(u: Account): string | undefined;
  rules(): Promise<Rules>;
  /** The signed-in account's own rights on a device group or device. They are the most it can give. */
  rights(on: On, id: string): number;

  /** Resolves to the account as the server made it, when it shows up. */
  create(a: NewAccount): Promise<Account | undefined>;
  /** `also` are fields that must not have changed either. */
  edit(u: Account, patch: AccountPatch, also?: (keyof Account)[]): Promise<void>;
  remove(u: Account): Promise<void>;
  setPassword(u: Account, o: { password: string; hint: string; reset: boolean; removeSteps: boolean }): Promise<void>;
  setPicture(u: Account, image: string | null): Promise<void>;

  createGroup(g: { name: string; desc: string; domain?: string; clone?: string }): Promise<void>;
  editGroup(g: UserGroup, patch: GroupPatch): Promise<void>;
  removeGroup(g: UserGroup): Promise<void>;
  /** Accounts, or usernames typed by hand. Resolves to how many the server took and how many it did not know. */
  addMembers(g: UserGroup, members: (Account | string)[]): Promise<{ added: number; failed: number }>;
  removeMember(g: UserGroup, user: { _id: string }): Promise<void>;

  /** `was` are the rights before an edit. Without it nobody may have an entry there yet. */
  give(on: On, place: string, who: Account | UserGroup, rights: number, was?: number): Promise<void>;
  take(on: On, place: string, who: Account | UserGroup): Promise<void>;
  /** Devices by name, asked from the server while it only hands out one page of them. */
  findDevices(name: string): Promise<Place[]>;
  /** Reads devices that are linked to an account or a user group but are not on the page the server handed out. */
  readFar(ids: string[]): Promise<void>;

  /** Resolves to what is known about it, in words. */
  tell(u: Account, way: Way, m: Message): Promise<string>;
  /** To everyone signed in, or to the members of one user group. */
  broadcast(m: Message, group?: string): Promise<void>;
  chat(u: Account): void;
  /** Reads what the server does not announce: user groups for some managers, and sign-ins in other domains. */
  recount(): Promise<void>;
  otherChat(u: Account, index: number): void;

  notes(id: string): Promise<string>;
  /** `was` is the text the edit started from. */
  saveNotes(u: Account, text: string, was: string): Promise<void>;
  signIns(id: string): Promise<SignInRecord[]>;
  /** Guest links this account made on devices the signed-in account can see. */
  shares(u: Account): Promise<ShareList>;
  endShare(s: GuestShare): Promise<void>;
  /** Runs when guest links were made or ended somewhere. */
  onShares(f: () => void): () => void;
}

/* Dialogs stay open while other people work. */
export const CHANGED = 'Somebody else changed this in the meantime. Close this and open it again.';
/** The server leaves out what is empty. No limit for files is not the same as a limit of 0. */
const flat = (k: PropertyKey, v: unknown) =>
  Array.isArray(v) ? [...v].sort().join('\n') : v == null || (!v && k !== 'quota') ? '' : String(v);
export const sameValue = (k: PropertyKey, a: unknown, b: unknown) => flat(k, a) === flat(k, b);
/** The current record, if it is still the one a dialog was opened for and none of these fields has changed since. */
export function still<T extends Account | UserGroup>(seen: T, now: T | undefined, fields: (keyof T)[] = []): T {
  const person = seen._id.startsWith('user/');
  if (!now) throw new Error(person ? 'This account no longer exists.' : 'This user group no longer exists.');
  // A deleted username can be used again. That is somebody else.
  if (person && (seen as Account).creation !== (now as Account).creation)
    throw new Error(
      'This account was deleted and made again under the same username. Close this and open the new one.',
    );
  if (fields.some(k => !sameValue(k, seen[k], now[k]))) throw new Error(CHANGED);
  return now;
}

/* Server permissions. The bits are MeshCentral's own. */
export const FULL = 0xffffffff;
export const LOCKED = 32;
export const POWERS: [bit: number, label: string][] = [
  [2, 'Manage accounts'],
  [256, 'Manage user groups'],
  [512, 'Manage recordings'],
  [2048, 'See all events'],
  [8, 'Files on the server'],
  [1, 'Back up the server'],
  [4, 'Restore the server'],
  [16, 'Update the server'],
];
export const BARS: [bit: number, label: string][] = [
  [LOCKED, 'Cannot sign in'],
  [64, 'Cannot make device groups'],
  [4096, 'Cannot add devices'],
  [1024, 'Cannot change their account settings'],
  [128, 'Cannot use the command-line tools'],
];
/** What an account may never do on any device, whatever its groups give it. */
export const RESTRICTIONS: [bit: number, label: string][] = [
  [8, 'No remote control'],
  [65536, 'No desktop'],
  [256, 'Desktop view only'],
  [512, 'No terminal'],
  [1024, 'No files'],
  [4194304, 'No registry'],
  [8388608, 'No software list'],
  [16, 'No agent console'],
  [131072, 'No commands'],
  [64, 'No wake'],
  [262144, 'No restart or power off'],
  [32768, 'No uninstall'],
];
const PRIVILEGED = 1 | 2 | 4 | 16 | 256 | 512 | 2048;
const bits = (n?: number) => (n ?? 0) >>> 0;
/** Not when every bit is set in some other way: the server only knows this one number. */
export const isFull = (u: Account) => u.siteadmin === FULL;
export const isLocked = (u: Account) => !isFull(u) && (bits(u.siteadmin) & LOCKED) !== 0;
/** The permissions as a number to edit. With every bit set in another way than the server's own, the account has every single permission and every limit. */
export const siteBits = (u: Account) => (isFull(u) ? FULL : bits(u.siteadmin) === FULL ? 0x1fff : bits(u.siteadmin));
export const managesPeople = (d: PeopleData) => (bits(d.me.siteadmin) & 2) !== 0;
export const managesGroups = (d: PeopleData) => (bits(d.me.siteadmin) & 256) !== 0;

export const domainOf = (id: string) => id.split('/')[1] ?? '';
export const shortId = (id: string) => id.split('/').slice(2).join('/');
export const nameOf = (u: { _id: string; name?: string; realname?: string }) => u.realname || u.name || shortId(u._id);

/* Addresses. An id may contain anything, so "-" is encoded too: it separates the parts of an address. */
const encode = (id: string) => encodeURIComponent(id).replaceAll('-', '%2D');
export const userRoute = (d: PeopleData, id: string) => encode(d.options.domains.length ? id : shortId(id));
export const groupRoute = (id: string) => encode(id);

/** Whether the signed-in account may change this one. The server has the last word. */
export function mayEdit(d: PeopleData, u: Account): boolean {
  const mine = bits(d.me.siteadmin),
    theirs = bits(u.siteadmin);
  if (!(mine & 2)) return false;
  return isFull(d.me) || (inRealm(d, u) && !isFull(u) && !(theirs & ~mine & PRIVILEGED));
}
/** Passwords, notices and notes stop at the realms of the signed-in account, even for a full administrator. */
export function inRealm(d: PeopleData, u: Account): boolean {
  const realms = d.me.groups ?? [];
  return !realms.length || !!u.groups?.some(g => realms.includes(g));
}
export const mayReadNotes = (d: PeopleData, u: Account) =>
  managesPeople(d) && domainOf(u._id) === d.options.ownDomain && inRealm(d, u) && (isFull(d.me) || !isFull(u));
export const maySetPassword = (d: PeopleData, u: Account) => mayEdit(d, u) && inRealm(d, u) && !d.options.external;
/** The permission bits the signed-in account may change on this account, or on a new one. */
export function siteMask(d: PeopleData, u?: Account): number {
  if (u?._id === d.me._id) return 0;
  const mine = bits(d.me.siteadmin);
  if (isFull(d.me)) return FULL;
  return u ? 2 | 32 | 64 | 128 | (mine & (256 | 512)) : 32 | 64 | 128;
}
/** Realms limit which accounts a manager may administer, so a manager inside one cannot hand them out. */
export const mayRealms = (d: PeopleData, u: Account) =>
  isFull(d.me) || (managesPeople(d) && !d.me.groups?.length && u._id !== d.me._id && !isFull(u));
/** The server ignores changes to user groups of another domain. */
export const mayEditGroup = (d: PeopleData, g: UserGroup) =>
  managesGroups(d) && domainOf(g._id) === d.options.ownDomain;
/** Members of a group that comes from a directory follow that directory. */
export const mayFill = (d: PeopleData, g: UserGroup) => managesGroups(d) && !g.membershipType;
export const membersOf = (d: PeopleData, g: UserGroup) =>
  new Set([
    ...Object.keys(g.links ?? {}).filter(l => l.startsWith('user/')),
    ...d.users.filter(u => u.links?.[g._id]).map(u => u._id),
  ]);
export const mayRemoveGroup = (d: PeopleData, g: UserGroup) =>
  managesGroups(d) && (!g.membershipType || membersOf(d, g).size === 0);
/** Taken from the account, because the groups themselves come without members for some managers. */
export function groupsOf(d: PeopleData, id: string): UserGroup[] {
  // Looked up once: with hundreds of groups this runs for everybody on the page.
  const own = d.users.find(u => u._id === id)?.links;
  return d.groups.filter(g => g.links?.[id] || own?.[g._id]);
}
/** Ids of the device groups an account reaches, itself or through a user group. */
export function reachOf(d: PeopleData, u: Account): string[] {
  const teams = groupsOf(d, u._id),
    holders = [u, ...teams],
    all = new Set(holders.flatMap(h => Object.keys(h.links ?? {}).filter(l => l.startsWith('mesh/'))));
  for (const m of d.meshes) if (holders.some(h => m.links?.[h._id])) all.add(m._id);
  return [...all];
}
export const countLinks = (x: { links?: Links }, kind: 'mesh' | 'node' | 'ugrp') =>
  Object.keys(x.links ?? {}).filter(l => l.startsWith(`${kind}/`)).length;

/** What the account has set up for a second step. */
export function factors(u: Account, o: Options): string[] {
  return [
    u.otpsecret && 'Authenticator app',
    u.otphkeys && 'Security key',
    u.otpdev && 'Phone app',
    u.otpduo && 'Duo',
    u.otpekey && 'Email',
    u.phone && o.smsStep && 'Text message',
    u.msghandle && o.messagingStep && 'Messaging app',
    u.otpkeys && 'Backup codes',
  ].filter((x): x is string => typeof x === 'string');
}
/** Whether the server asks for one of them, by the server's own rule. Undefined for another domain, whose settings are not known here. */
export function asksStep(u: Account, o: Options): boolean | undefined {
  const sure = !!(u.otpsecret || u.otpduo || u.otphkeys),
    here = domainOf(u._id) === o.ownDomain;
  if (!o.steps) return false; // the same for every domain
  if (sure || !(u.otpekey || u.phone || u.msghandle)) return sure;
  return here
    ? !!(
        (u.otpekey && u.email && u.emailVerified && o.mail) ||
        (u.phone && o.smsStep) ||
        (u.msghandle && o.messagingStep)
      )
    : undefined;
}

/** Services that can carry messages, with the prefix the server puts before a name there. */
export interface Service {
  bit: number;
  id: string;
  label: string;
  placeholder: string;
  what?: string;
  help?: [label: string, url: string][];
}
export const SERVICES: Service[] = [
  { bit: 1, id: 'telegram:@', label: 'Telegram', placeholder: 'Username' },
  { bit: 4, id: 'discord:', label: 'Discord', placeholder: 'Username:0000' },
  { bit: 8, id: 'xmpp:', label: 'XMPP', placeholder: 'username@example.com' },
  {
    bit: 16,
    id: 'callmebot:',
    label: 'CallMeBot',
    what: 'CallMeBot address',
    placeholder: 'https://api.callmebot.com/...',
    help: [
      ['Signal', 'https://www.callmebot.com/blog/free-api-signal-send-messages/'],
      ['WhatsApp', 'https://www.callmebot.com/blog/free-api-whatsapp-messages/'],
      ['Facebook', 'https://www.callmebot.com/blog/free-api-facebook-messenger/'],
      ['Telegram', 'https://www.callmebot.com/blog/telegram-text-messages/'],
    ],
  },
  {
    bit: 32,
    id: 'pushover:',
    label: 'Pushover',
    what: 'Pushover user key',
    placeholder: 'User key',
    help: [['About Pushover', 'https://pushover.net/']],
  },
  {
    bit: 64,
    id: 'ntfy:',
    label: 'ntfy',
    what: 'ntfy topic',
    placeholder: 'Topic',
    help: [['About ntfy', 'https://ntfy.sh/']],
  },
  { bit: 128, id: 'zulip:', label: 'Zulip', placeholder: 'username@example.com' },
  {
    bit: 256,
    id: 'slack:',
    label: 'Slack',
    what: 'Slack webhook',
    placeholder: 'https://hooks.slack.com/...',
    help: [['Set up a Slack webhook', 'https://api.slack.com/messaging/webhooks']],
  },
];
/** CallMeBot gives people an address. The server keeps "callmebot:signal|phone|key" and quietly removes everything it cannot read. */
export function callMeBot(address: string): string | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (!url.host.endsWith('.callmebot.com')) return undefined;
  const v = Object.fromEntries(
      url.search
        .slice(1)
        .split('&')
        .flatMap(x => {
          const at = x.indexOf('=');
          return at > 0 ? [[x.slice(0, at), x.slice(at + 1)]] : [];
        }),
    ),
    { phone, apikey, user } = v as Record<string, string | undefined>;
  if ([phone, apikey, user].some(x => x?.includes('|'))) return undefined;
  for (const kind of ['signal', 'whatsapp'])
    if (url.pathname.startsWith(`/${kind}`) && phone && apikey) return `callmebot:${kind}|${phone}|${apikey}`;
  if (url.pathname.startsWith('/facebook') && apikey) return `callmebot:facebook|${apikey}`;
  return url.pathname.startsWith('/text') && user ? `callmebot:telegram|${user}` : undefined;
}
const secret = (t: string) => (t.length > 8 ? `…${t.slice(-4)}` : '…');
const kept = /^callmebot:((signal|whatsapp)\|[^|]+\|[^|]+|(facebook|telegram)\|[^|]+)$/;
/** The messaging name to send, or undefined when it cannot be one. */
export function toHandle(v: string): string | undefined {
  const s = SERVICES.find(x => v.startsWith(x.id));
  if (!s) return v;
  const name = v
    .slice(s.id.length)
    .trim()
    .replace(s.id.endsWith('@') ? /^@+/ : /^$/, '');
  if (s.id === 'callmebot:') return kept.test(s.id + name) ? s.id + name : callMeBot(name);
  return name ? s.id + name : undefined;
}
/** A record of the server without the keys and webhook addresses in it. The server writes the whole account into the event log, and everybody who may read events gets that. */
export function noSecrets<T>(v: T, key = ''): T {
  if (typeof v === 'string')
    return (key === 'msghandle' ? handleWords(v) : v.replace(/(hooks\.slack\.com\/)[^\s"'<>]+/gi, '$1…')) as T;
  if (Array.isArray(v)) return v.map(x => noSecrets(x)) as T;
  return v && typeof v === 'object'
    ? (Object.fromEntries(Object.entries(v).map(([k, x]) => [k, noSecrets(x, k)])) as T)
    : v;
}
/** A messaging name for reading. Keys and webhook addresses let anyone send in that name, so only their end is shown. */
export function handleWords(handle: string): string {
  const s = SERVICES.find(x => handle.startsWith(x.id));
  if (!s) return handle;
  const name = handle.slice(s.id.length);
  if (s.id === 'callmebot:') {
    const [kind, who, key] = name.split('|');
    return `CallMeBot, ${[{ signal: 'Signal', whatsapp: 'WhatsApp', facebook: 'Facebook', telegram: 'Telegram' }[kind] ?? kind, key || kind === 'telegram' ? who : who && secret(who)].filter(Boolean).join(' ')}`;
  }
  return `${s.label}, ${s.id === 'slack:' || s.id === 'pushover:' ? secret(name) : name}`;
}
