import { ago, dateTime, plural } from '../../format.ts';
import {
  asksStep,
  BARS,
  domainOf,
  factors,
  isFull,
  isLocked,
  POWERS,
  RESTRICTIONS,
  shortId,
  type Account,
  type Options,
  type PeopleData,
} from './api.ts';

/* How the pages say what the server stores as numbers. */
const labels = (list: [number, string][], bits: number) => list.filter(([b]) => bits & b).map(([, l]) => l);
const has = (u: Account, bit: number) => ((u.siteadmin ?? 0) & bit) !== 0;

export const powerWords = (u: Account) =>
  isFull(u) ? ['Everything on this server'] : labels(POWERS, u.siteadmin ?? 0);
export const barWords = (u: Account) => (isFull(u) ? [] : labels(BARS, u.siteadmin ?? 0));
/** One or two words for a list. */
export function roleOf(u: Account): string {
  if (isFull(u)) return 'Full administrator';
  if (has(u, 2)) return 'Manager';
  const powers = powerWords(u);
  return !powers.length ? 'User' : powers.length === 1 ? powers[0] : 'Some permissions';
}
/** Limits that say nothing on their own are left out: without remote control there is no desktop either. */
export function restrictionWords(r = 0): string[] {
  let bits = r;
  if (bits & 8) bits &= ~(65536 | 256 | 512 | 1024 | 4194304 | 8388608);
  if (bits & 65536) bits &= ~256;
  return labels(RESTRICTIONS, bits);
}

export const listWords = (list: string[]) =>
  list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : (list[0] ?? '');
/** "Ann, Ben, Cleo and 12 more", so nobody confirms a number without knowing who is behind it. */
export const someOf = (names: string[], most = 5) =>
  listWords(names.length > most + 1 ? [...names.slice(0, most), `${names.length - most} more`] : names);

/** What a new account got without anybody choosing it here: the server can give rights and user groups to every new account. */
export function givenWords(d: PeopleData, u: Account): string {
  const teams = Object.keys(u.links ?? {})
    .filter(l => l.startsWith('ugrp/'))
    .map(id => d.groups.find(g => g._id === id)?.name ?? 'a user group');
  return [...powerWords(u), ...barWords(u).map(w => w.toLowerCase()), ...teams.map(t => `member of ${t}`)].join(', ');
}

/** The second step as the server sees it. What is set up can still count for nothing, and that is worth saying. */
export function stepWords(u: Account, o: Options): string {
  const list = factors(u, o),
    on = asksStep(u, o);
  if (on) return list.join(', ');
  if (on === undefined)
    return `Set up: ${listWords([u.otpekey && 'email', u.phone && 'phone number', u.msghandle && 'messaging app'].filter((x): x is string => !!x))}. Whether it is asked for depends on the settings of ${domainName(domainOf(u._id))}.`;
  if (!o.steps) return 'Switched off on this server';
  return list.length
    ? `Set up, but not asked for at sign-in: ${list.join(', ')}`
    : 'Not set up. Only the password protects this account.';
}

const minutes = (seconds: number) => Math.max(0, (Date.now() / 1000 - seconds) / 60);
/** "3 d ago" in a sentence. */
const since = (seconds: number) => ago(minutes(seconds)).replace(/^now$/, 'just now');
export const date = (seconds?: number) => (seconds && seconds > 0 ? dateTime(seconds * 1000) : 'Never');
/** "Last here 3 d ago". The later of the last sign-in and the last visit. */
export const lastHere = (u: Account) => Math.max(u.access ?? 0, u.login ?? 0);
export const seenWords = (u: Account) => (lastHere(u) ? `Last here ${since(lastHere(u))}` : 'Never signed in');
/** For the list, where the column is called "Signed in". */
export const whenWords = (u: Account) => (lastHere(u) ? since(lastHere(u)).replace(/^just/, 'Just') : 'Never');
export const stateWords = (u: Account, sessions = 0) =>
  sessions > 1
    ? `Signed in, ${plural(sessions, 'session')}`
    : sessions
      ? 'Signed in'
      : isLocked(u)
        ? 'Locked'
        : seenWords(u);
export function passwordWords(u: Account): string {
  if (u.passchange === -1) return 'Must be changed at the next sign-in';
  return u.passchange ? `Changed ${since(u.passchange)}` : 'Never changed';
}

/** All of the consent bits in a line or two. Asking includes telling. */
export function consentWords(bits: number): string {
  const kinds: [name: string, ask: number, tell: number][] = [
    ['desktop', 8, 1],
    ['terminal', 0x10, 2],
    ['files', 0x20, 4],
  ];
  const ask = kinds.filter(([, a]) => bits & a).map(([n]) => n),
    tell = kinds.filter(([, a, t]) => bits & t && !(bits & a)).map(([n]) => n);
  return (
    [
      ask.length && `Ask before ${listWords(ask)} sessions`,
      tell.length && `Tell about ${listWords(tell)} sessions`,
      bits & 0x40 && 'Show a privacy bar on the desktop',
    ]
      .filter(Boolean)
      .join('. ') || 'As the device group says'
  );
}

const providers: Record<string, string> = {
  twitter: 'Twitter',
  google: 'Google',
  github: 'GitHub',
  azure: 'Microsoft Azure',
  oidc: 'OpenID Connect',
  jumpcloud: 'JumpCloud',
  intel: 'Intel',
  saml: 'SAML',
};
/** Where the person signs in, for accounts that have no password here. */
export function providerOf(u: Account): string | undefined {
  const m = /^~([^:]*):/.exec(shortId(u._id));
  return m ? (providers[m[1]] ?? 'Another sign-in service') : undefined;
}
export const membershipWords: Record<string, string> = {
  ldap: 'LDAP',
  sspi: 'Windows',
  oidc: 'OpenID Connect',
  saml: 'SAML',
  azure: 'Microsoft Azure',
};
export const directoryOf = (type?: string) => (type ? (membershipWords[type.toLowerCase()] ?? type) : undefined);
export const domainName = (domain: string) => domain || 'Default domain';

/** The server's own short answers, in words that say what to do. */
const reasons: Record<string, string> = {
  'permission denied': 'You do not have permission to do this.',
  'access denied': 'You do not have permission to see this.',
  'invalid username': 'This username cannot be used. Leave out spaces, quotes and slashes.',
  'invalid password': 'The server did not accept this password. It may not follow the rules.',
  'invalid email': 'This is not a valid email address.',
  'invalid domain': 'This is only possible in your own domain.',
  'user already exists': 'There is already an account with this username.',
  maxusersexceed: 'This server has reached its largest number of accounts.',
  'email address already in use': 'Another account already uses this email address.',
  "can't change self": 'You cannot change your own access.',
  'invalid group': 'This account is outside the realms you manage.',
  'invalid user group': 'This account is outside the realms you manage.',
  'user does not exists': 'This account no longer exists.',
  'unknown group': 'This group no longer exists.',
  'unknown device group': 'This group no longer exists.',
  "can't remove self": 'You cannot remove your own access.',
  'user not in group': 'This access is already gone.',
  'mismatch domains': 'The account and the device group are in different domains.',
  "can't change rights of device group administrator":
    'Only somebody with full rights can change somebody else with full rights.',
  "can't remove restricted rights": 'Only somebody with full rights can remove access that has limits.',
  "can't set device group administrator, if not administrator":
    'You can only give full rights when you have them yourself.',
  'no validated email address for this user': 'This account has no confirmed email address.',
  'message is too long': 'This message is too long.',
  'messaging error': 'The messaging service did not take this message. Check the name of the person there.',
  'sms error': 'The text message service did not take this message. Check the phone number.',
  'email server not enabled': 'This server is not set up to send email.',
  'sms gateway not enabled': 'This server is not set up to send text messages.',
  'messaging server not enabled': 'This server is not set up to send to messaging apps.',
};
export const explain = (reason: string) => reasons[reason.trim().toLowerCase().replace(/\.$/, '')] ?? reason;
