import { account } from '../account/index.ts';
import type { SignInRecord } from '../account/api.ts';
import { ask, listen, Offline, send, type Msg } from '../../live/api.ts';
import { loadNodes, readNode, refresh } from '../../live/backend.ts';
import { deviceRights, feature, groupRights, raw, request, touched } from '../../live/core.ts';
import { mainVars, withKey } from '../../live/door.ts';
import { userKey } from '../../live/map.ts';
import { dateTime } from '../../format.ts';
import { set } from '../../store.ts';
import { rightsWords } from '../../ui/rights.tsx';
import {
  CHANGED,
  domainOf,
  inRealm,
  managesGroups,
  managesPeople,
  mayEdit,
  nameOf,
  sameValue,
  shortId,
  siteMask,
  still,
  type Account,
  type AccountPatch,
  type GuestShare,
  type On,
  type Options,
  type PeopleApi,
  type PeopleData,
  type Place,
  type ShareList,
  type UserGroup,
} from './api.ts';
import { explain } from './words.ts';

const fail = (text: string): never => {
  throw new Error(text);
};
const LOST =
  'The connection was lost before the server confirmed this. Check here whether it was saved before you try again.';
/** Asks the server and turns its short refusal into a sentence. */
const lost = (): never => {
  throw new Offline(LOST);
};
const call = (m: Msg) => request(m).catch((e: Error) => (e instanceof Offline ? lost() : fail(explain(e.message))));
/** For requests the server only answers when it did them. */
const silent = (text: string) => (e: Error) => (e instanceof Offline ? lost() : fail(text));
/** No answer at all is how the server refuses some requests. Reasons it does give are passed on. */
const unless = (text: string) => (e: Error) => {
  throw e.message.startsWith('No answer') ? new Error(text) : e;
};
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
/** The server says "ok" to some changes it only partly made, so the record itself is checked. It arrives as an event just before or after the answer. If it does not, the list is read again once. */
async function settled(done: () => boolean, list: 'users' | 'meshes'): Promise<boolean> {
  for (let i = 0; i < 25; i++) {
    if (done()) return true;
    await pause(100);
  }
  await refresh(list).catch(silent('The server did not say whether this was saved.'));
  return done();
}
const userOf = (id: string) => raw.users.find(u => u._id === id) as Account | undefined;
const teamOf = (id: string) => (raw.ugroups[id] ? ({ ...raw.ugroups[id], _id: id } as UserGroup) : undefined);
/** The current record of an account or user group, if it is the one a dialog was opened for. People the signed-in account cannot see are only known by their id. */
async function same<T extends Account | UserGroup | { _id: string }>(x: T, fields: string[] = []): Promise<T> {
  // Changes to user groups are not announced to everybody who manages them.
  if (x._id.startsWith('ugrp/')) {
    await refresh('ugroups');
    return still(x as UserGroup, teamOf(x._id), fields as (keyof UserGroup)[]) as T;
  }
  return 'creation' in x ? (still(x as Account, userOf(x._id), fields as (keyof Account)[]) as T) : x;
}
/** What to say when the server left one of these as it was. */
const refused: Record<keyof AccountPatch, string> = {
  realname: 'The server did not accept this name.',
  email: 'The server did not accept this email address.',
  emailVerified: 'The server did not change whether the email address is confirmed.',
  phone: 'The server did not accept this phone number.',
  msghandle: 'The server did not accept this messaging name.',
  quota: 'The server did not accept this limit for files.',
  siteadmin: 'The server did not accept these permissions.',
  removeRights: 'The server did not accept these limits.',
  consent: 'The server did not change what users are asked.',
  flags: 'The server did not change the recording setting.',
  groups: 'The server did not accept these realms.',
};
const STEPS = ['otpsecret', 'otphkeys', 'otpekey', 'otpduo', 'otpkeys', 'otpdev', 'phone'] as const;

const web = (url: unknown) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '');
const options = (): Options => {
  const s = raw.server,
    external = !!s.domainauth || feature(0x80000) || feature(4),
    discord = web(s.discordUrl),
    ntfy = web(s.userMsgNftyUrl);
  return {
    // The server says no to people who sign in through another site, but only about their own address.
    checksEmail: !!s.emailcheck || (feature(0x40) && !external),
    mail: feature(0x40),
    emailIsName: feature(0x200000),
    sms: feature(0x2000000),
    smsStep: feature(0x4000000),
    push: feature(8, 2),
    hints: feature(0x10000),
    messaging: feature(0x2000000, 2) ? (s.userMsgProviders ?? 0) : 0,
    messagingStep: feature(0x4000000, 2),
    steps: feature(0x20000),
    guests: s.guestdevicesharing !== false,
    help: { ...(discord && { 4: discord }), ...(ntfy && { 64: ntfy }) },
    domains: Array.isArray(s.crossDomain) && s.crossDomain.length > 1 ? s.crossDomain : [],
    ownDomain: domainOf(raw.me._id ?? ''),
    external,
    tokens: feature(0x80, 2),
    recordPeople: s.usersSessionRecording === 1,
    recordGroups: s.userGroupsSessionRecording === 1,
    consent: s.consent ?? 0,
    chats: ((s.altmessenging ?? []) as Msg[]).flatMap((c, index) =>
      !c.type || c.type === 'user' ? [{ index, name: String(c.name) }] : [],
    ),
  };
};
/** Devices that are linked to an account but not on the page the server handed out. Nothing keeps them current, so they are read again before and after every change. */
const far = new Map<string, Msg>();
const isFar = (id: string) => raw.page !== null && !raw.nodes.has(id);
async function readFar(id: string): Promise<void> {
  const n = await readNode(id);
  if (n) far.set(id, n);
  else far.delete(id);
  touched();
}
const data = (): PeopleData => ({
  users: raw.users as Account[],
  groups: Object.keys(raw.ugroups).map(id => teamOf(id)!),
  meshes: raw.meshes as Place[],
  nodes: [...raw.nodes.values(), ...(raw.page ? [...far.values()].filter(n => !raw.nodes.has(n._id)) : [])] as Place[],
  me: raw.me as Account,
  options: options(),
  online: raw.online,
  paged: raw.page !== null,
});

let pictureRound = Date.now();
listen(m => {
  if (m.action === 'event' && m.event?.accountImageChange) pictureRound = Date.now();
});

const placeOf = (on: On, id: string) =>
  (on === 'group' ? raw.meshes.find(m => m._id === id) : (raw.nodes.get(id) ?? far.get(id))) as Place | undefined;
function rights(on: On, id: string): number {
  if (on === 'group') return groupRights(id);
  const n = far.get(id);
  if (raw.nodes.has(id) || !n) return deviceRights(shortId(id));
  raw.nodes.set(id, n);
  try {
    return deviceRights(shortId(id));
  } finally {
    raw.nodes.delete(id);
  } // counted like any other device
}
/** Waits until a link is as wanted. Devices on other pages have no events, so they are read again. */
async function linked(on: On, id: string, done: () => boolean): Promise<boolean> {
  if (on === 'group' || !isFar(id)) return settled(done, 'meshes');
  for (let i = 0; i < 4; i++) {
    await readFar(id);
    if (done()) return true;
    await pause(250);
  }
  return false;
}
const sessionsNow = async () => ((await ask({ action: 'wssessioncount' })).wssessions as Record<string, number>) ?? {};

/** Text messages, email and messaging apps: the server answers with a notice about the result. */
async function sent(m: Msg, good: number, bad: number[]): Promise<void> {
  const r = await ask(
    m,
    x =>
      x.action === 'msg' &&
      x.type === 'notify' &&
      x.userid === raw.me._id &&
      (x.msgid === good || bad.includes(x.msgid) || (x.msgid == null && x.title == null)),
    20000,
  ).catch(silent('The server did not say whether this was sent.'));
  if (r.msgid !== good) fail(explain(r.args?.[0] ? `It was not sent: ${r.args[0]}` : (r.value ?? 'It was not sent.')));
}

const signInWords: Record<number, string> = {
  107: 'Signed in',
  108: 'Wrong second step',
  109: 'Account locked',
  110: 'Wrong password',
  155: 'Refused',
};
const signIn = (e: Msg): SignInRecord => ({
  at: +new Date(e.t),
  ok: e.m === 107,
  what: e.m === 107 && e.tn ? `Signed in with the token "${e.tn}"` : (signInWords[e.m] ?? 'Sign-in failed'),
  address: e.a?.[0] ?? '',
  browser: e.a?.[1] ?? '',
  system: e.a?.[2] ?? '',
});

const span = (minutes: number) => (minutes % 60 ? `${minutes} min` : `${minutes / 60} h`);
function toShare(s: Msg): GuestShare {
  const what = [
    s.p & 2 && 'Desktop',
    s.p & 1 && 'Terminal',
    s.p & 4 && 'Files',
    s.p & 8 && `HTTP on port ${s.port ?? 80}`,
    s.p & 16 && `HTTPS on port ${s.port ?? 443}`,
  ]
    .filter(Boolean)
    .join(', ');
  const when =
    s.startTime && s.recurring
      ? `${s.recurring === 1 ? 'Every day' : 'Every week'} from ${dateTime(s.startTime)}, ${span(s.duration)}`
      : s.startTime && s.expireTime
        ? `${dateTime(s.startTime)} to ${dateTime(s.expireTime)}`
        : s.expireTime
          ? `Until ${dateTime(s.expireTime)}`
          : 'No end';
  return {
    id: s.publicid,
    node: s.nodeid,
    device: placeOf('device', s.nodeid)?.name ?? 'Unknown device',
    guest: s.guestName || 'Guest',
    what,
    when,
    notes: s.p & 2 && s.viewOnly ? ['View only'] : [],
  };
}

/** The server answers with the list and without the tag of the request, or with the tag and a reason. */
let tags = 0;
async function shareList(what: { meshid: string } | { nodeid: string }): Promise<Msg[]> {
  const responseid = `people-${Date.now()}-${tags++}`,
    action = 'meshid' in what ? 'deviceMeshShares' : 'deviceShares',
    [[key, id]] = Object.entries(what);
  const r = await ask(
    { action, ...what, responseid },
    x => x.responseid === responseid || (x.action === action && x[key] === id && Array.isArray(x.deviceShares)),
  );
  if (!Array.isArray(r.deviceShares)) fail(explain(String(r.result ?? 'No answer')));
  return (r.deviceShares as Msg[]).map(s => ({ nodeid: id, ...s }));
}

/** Fills the placeholders of another chat service the way the stock page does: {0} username, {1} full id, {2} and {3} real name. */
function chatLink(template: string, u: Account): string {
  const name = shortId(u._id),
    full = u._id.split('/').join('-'),
    real = u.realname?.split(' ');
  const values = [name, full, real ? real.join('') : name, real ? real.join('-') : full];
  const link = new URL(template.replace(/\{([0-3])\}/g, (_, n: string) => encodeURIComponent(values[Number(n)])));
  if (link.protocol !== 'https:' && link.protocol !== 'http:')
    fail('This chat service has an address the browser cannot open.');
  return link.href;
}

/** What the server has as the picture of an account, as it was sent. */
async function storedPicture(u: Account): Promise<string | undefined> {
  const r = await fetch(withKey(`userimage.ashx?id=${encodeURIComponent(shortId(u._id))}&rnd=${Date.now()}`), {
    cache: 'no-store',
  });
  if (!r.ok) return undefined;
  const b = await r.blob();
  return new Promise((done, bad) => {
    const f = new FileReader();
    f.onload = () => done(String(f.result).split(',')[1]);
    f.onerror = bad;
    f.readAsDataURL(b);
  });
}

export const live: PeopleApi = {
  data,
  // The server only hands out pictures of its own domain.
  picture: u =>
    (u.flags ?? 0) & 1 && domainOf(u._id) === domainOf(raw.me._id ?? '')
      ? withKey(`userimage.ashx?id=${encodeURIComponent(shortId(u._id))}&rnd=${pictureRound}`)
      : undefined,
  rules: async () => {
    const rules = await account.rules();
    if (!('passRequirements' in mainVars)) fail('The rules for passwords could not be read.');
    return rules;
  },
  rights,

  async create(a) {
    if ((a.siteadmin ?? 0) & ~siteMask(data())) fail('You cannot give these permissions.');
    await call({
      action: 'adduser',
      username: a.username,
      realname: a.realname || undefined,
      email: a.email || undefined,
      pass: a.randomPassword ? undefined : a.password,
      randomPassword: !!a.randomPassword,
      resetNextLogin: !!a.resetNextLogin,
      emailVerified: !!a.emailVerified,
      emailInvitation: !!a.invite,
      removeEvents: !!a.removeEvents,
      ...(a.domain === undefined ? {} : { domain: a.domain }),
      ...(a.siteadmin === undefined ? {} : { siteadmin: a.siteadmin }),
    });
    const id = `user/${a.domain ?? options().ownDomain}/${a.username.toLowerCase()}`;
    await settled(() => !!userOf(id), 'users').catch(() => false);
    return userOf(id);
  },
  async edit(seen, change, also = []) {
    // A new address that nobody confirmed must not inherit that the old one was. The server would let it.
    const patch: AccountPatch =
      change.email !== undefined && change.emailVerified === undefined ? { ...change, emailVerified: false } : change;
    const d = data(),
      u = await same(seen, [...Object.keys(change), ...also]),
      id = u._id;
    if (!mayEdit(d, u)) fail('You do not have permission to change this account.');
    if (patch.siteadmin !== undefined && (patch.siteadmin ^ (u.siteadmin ?? 0)) & ~siteMask(d, u))
      fail('You cannot change these permissions.');
    // Leaving the quota out would remove it.
    await call({ action: 'edituser', id, quota: u.quota ?? null, ...patch });
    const want: AccountPatch = {
      ...patch,
      ...(patch.email !== undefined && { email: patch.email.toLowerCase() }),
      ...(patch.groups && { groups: [...new Set(patch.groups.map(g => g.trim().toLowerCase()).filter(Boolean))] }),
    };
    const left = () => {
      const now = userOf(id);
      return (Object.keys(want) as (keyof AccountPatch)[]).filter(k => !now || !sameValue(k, now[k], want[k]));
    };
    if (!(await settled(() => !left().length, 'users')))
      fail(
        left()
          .map(k => refused[k])
          .join(' '),
      );
  },
  async remove(u) {
    if (u._id === raw.me._id) fail('You cannot delete your own account here.');
    await same(u);
    await call({ action: 'deleteuser', userid: u._id });
  },
  async setPassword(seen, o) {
    const u = await same(seen, ['passchange', ...(o.removeSteps ? STEPS : [])]),
      d = data();
    if (!mayEdit(d, u) || !inRealm(d, u)) fail('You do not have permission to change how this person signs in.');
    const r = await ask(
      {
        action: 'changeuserpass',
        userid: u._id,
        pass: o.password,
        ...(o.password && feature(0x10000) ? { hint: o.hint } : {}),
        resetNextLogin: o.reset,
        removeMultiFactor: o.removeSteps,
      },
      x =>
        x.action === 'event' &&
        x.event?.action === 'accountchange' &&
        x.event.msgid === 75 &&
        x.event.userid === raw.me._id &&
        x.event.account?._id === u._id,
      9000,
    ).catch(
      silent('The server did not confirm this. The password may not follow the rules, or may have been used before.'),
    );
    const now = r.event.account as Account;
    if ((now.passchange === -1) !== o.reset || (o.removeSteps && STEPS.some(k => now[k])))
      fail('The server only made part of this change. Open the account again to see how it is now.');
  },
  async setPicture(seen, image) {
    // Without the right to manage accounts the server would change the picture of whoever asks.
    const u = await same(seen),
      d = data(),
      has = () => ((userOf(u._id)?.flags ?? 0) & 1) !== 0;
    if (!managesPeople(d) || !mayEdit(d, u)) fail('You do not have permission to change this picture.');
    const no = 'The server did not accept this picture.';
    await ask(
      { action: 'updateUserImage', userid: u._id, image: image ?? 0 },
      r => r.action === 'event' && r.event?.accountImageChange === 1 && r.event.account?._id === u._id,
      9000,
    ).catch(silent(no));
    if (
      !(await settled(() => has() === !!image, 'users')) ||
      (image && (await storedPicture(u).catch(() => undefined)) !== image.split(',')[1])
    )
      fail(no);
  },

  async createGroup(g) {
    await call({
      action: 'createusergroup',
      name: g.name,
      desc: g.desc,
      ...(g.domain === undefined ? {} : { domain: g.domain }),
      ...(g.clone ? { clone: g.clone } : {}),
    });
    await refresh('ugroups');
  },
  async editGroup(seen, patch) {
    const old = await same(seen, Object.keys(patch)),
      id = seen._id;
    // The server stays silent when nothing changes.
    const has = (g: Msg) => Object.entries(patch).every(([k, v]) => sameValue(k, g[k], v));
    if (has(old)) return;
    await ask(
      { action: 'editusergroup', ugrpid: id, ...patch },
      r => r.action === 'event' && r.event?.action === 'usergroupchange' && r.event.ugrpid === id && has(r.event),
      9000,
    ).catch(silent('The server did not confirm this. You may not have permission.'));
    // What comes next, such as the rights of its members, must start from the new version.
    await refresh('ugroups');
  },
  async removeGroup(g) {
    await same(g);
    await call({ action: 'deleteusergroup', ugrpid: g._id });
    await refresh('ugroups');
  },
  async addMembers(g, members) {
    await same(g);
    const names: string[] = [];
    for (const m of members) names.push(typeof m === 'string' ? m : shortId((await same(m))._id));
    const r = await call({ action: 'addusertousergroup', ugrpid: g._id, usernames: names });
    // The server also says "ok" about a user group that is gone, but then it has nothing to count.
    if (typeof r.added !== 'number') fail('This user group no longer exists.');
    await refresh('ugroups');
    return { added: r.added, failed: r.failed ?? 0 };
  },
  async removeMember(g, user) {
    await same(g);
    await same(user);
    await call({ action: 'removeuserfromusergroup', ugrpid: g._id, userid: user._id });
    await refresh('ugroups');
  },

  async give(on, place, who, chosen, was) {
    await same(who);
    if (on === 'device' && isFar(place)) await readFar(place);
    const wanted = chosen >>> 0,
      saved = () => placeOf(on, place)?.links?.[who._id]?.rights,
      now = saved();
    if (!placeOf(on, place))
      fail(on === 'group' ? 'This device group is not here any more.' : 'This device is not here any more.');
    if (was === undefined ? now !== undefined : (now ?? 0) >>> 0 !== was >>> 0) fail(CHANGED);
    if (on === 'group') {
      const responseid = `people-${Date.now()}-${tags++}`,
        r = await ask(
          { action: 'addmeshuser', meshid: place, userids: [who._id], meshadmin: wanted, responseid },
          x => x.action === 'addmeshuser' && x.responseid === responseid,
        ).catch(silent('The server did not answer. You may not have permission to give access to this device group.'));
      if (!r.success && r.result) fail(explain(r.result));
    } else
      await call({ action: 'adddeviceuser', nodeid: place, userids: [who._id], rights: wanted }).catch(
        unless('You do not have permission to give access to this device.'),
      );
    if (!(await linked(on, place, () => saved() !== undefined && saved()! >>> 0 === wanted)))
      fail(
        saved() === undefined
          ? 'The server did not accept these rights.'
          : `The server stored other rights than you chose: ${rightsWords(saved()!, on)}.`,
      );
  },
  async take(on, place, who) {
    await same(who);
    const id = who._id;
    await call(
      on === 'group'
        ? { action: 'removemeshuser', meshid: place, userid: id }
        : { action: 'adddeviceuser', nodeid: place, userids: [id], rights: 0, remove: true },
    ).catch(unless('You do not have permission to remove this access.'));
    if (!(await linked(on, place, () => !placeOf(on, place)?.links?.[id])))
      fail('The server did not remove this access.');
  },
  async findDevices(name) {
    if (raw.page && name.trim()) {
      const r = await request({ action: 'nodes', skip: 0, filter: name.trim() }, 30000).finally(() => {
        loadNodes().catch(() => undefined);
      }); // the list goes back to its own page
      for (const [meshid, list] of Object.entries((r.nodes ?? {}) as Record<string, Msg[]>))
        for (const n of list) far.set(n._id, { ...n, meshid });
      touched();
    }
    return data().nodes;
  },
  async readFar(ids) {
    if (raw.page) await Promise.all(ids.filter(isFar).map(readFar));
  },

  async tell(seen, way, m) {
    const u = await same(
        seen,
        { screen: [], push: [], email: ['email', 'emailVerified'], sms: ['phone'], app: ['msghandle'] }[way],
      ),
      name = nameOf(u);
    if (way === 'email') await sent({ action: 'emailuser', userid: u._id, subject: m.subject, msg: m.text }, 14, []);
    if (way === 'sms') await sent({ action: 'smsuser', userid: u._id, msg: m.text }, 27, [28, 29]);
    if (way === 'app') await sent({ action: 'msguser', userid: u._id, msg: m.text }, 32, [33, 34]);
    if (way !== 'screen' && way !== 'push') return ''; // the server's own notice is already on the screen
    if (!inRealm(data(), u)) fail('This account is outside the realms you manage.');
    if (way === 'screen' && !(await sessionsNow())[u._id])
      fail(`${name} is not signed in any more, so nothing was sent.`);
    send({
      action: 'notifyuser',
      userid: u._id,
      msg: m.text,
      ...(m.seconds ? { maxtime: m.seconds } : {}),
      ...(m.url ? { url: m.url } : {}),
    });
    // There is no answer to this. Messages are handled in order, so the count tells who could have seen it.
    const here = (await sessionsNow().catch(silent('The server did not say whether this was sent.')))[u._id] > 0;
    if (way === 'screen' && !here) fail(`${name} signed out just now and has probably not seen this.`);
    return here ? `Shown to ${name}` : `Passed on as a push notification for ${name}`;
  },
  async broadcast(m, group) {
    await call({
      action: 'userbroadcast',
      msg: m.text,
      ...(m.seconds ? { maxtime: m.seconds } : {}),
      ...(group ? { target: group } : {}),
    });
  },
  chat: u => set({ chat: userKey(u._id) }),
  async recount() {
    const d = data(),
      all = d.options.domains.length > 0;
    await Promise.all([
      managesGroups(d) || managesPeople(d) ? refresh('ugroups') : undefined,
      all
        ? sessionsNow().then(online => {
            raw.online = online;
            touched();
          })
        : undefined,
    ]);
  },
  otherChat(u, index) {
    const service = raw.server.altmessenging?.[index] as Msg | undefined;
    if (!service) return;
    const url = chatLink(String(service.url), u);
    window.open(url, '_blank', 'noopener,noreferrer');
    send({ action: 'notifyuser', userid: u._id, msg: service.name, msgid: 11, url });
  },

  notes: async id => (await ask({ action: 'getNotes', id }, r => r.action === 'getNotes' && r.id === id)).notes ?? '',
  async saveNotes(seen, text, was) {
    const id = (await same(seen))._id;
    if ((await live.notes(id)) !== was) fail(CHANGED);
    send({ action: 'setNotes', id, notes: text });
    if ((await live.notes(id)) !== text) fail('The server did not save these notes.');
  },
  signIns: async id =>
    (
      ((
        await ask(
          { action: 'previousLogins', userid: id },
          r => r.action === 'previousLogins' && (r.userid ?? raw.me._id) === id,
        )
      ).events as Msg[]) ?? []
    ).map(signIn),
  async shares(u): Promise<ShareList> {
    const unread: string[] = [],
      found = new Map<string, GuestShare>();
    const read = (name: string, list: Promise<Msg[]>) =>
      list.then(
        all => {
          for (const s of all) if (s.userid === u._id) found.set(`${s.nodeid} ${s.publicid}`, toShare(s));
        },
        (e: Error) => {
          if (e instanceof Offline) throw e;
          unread.push(name);
        },
      );
    // The server lists them by device group. Devices this account reaches directly, outside a group it can read, are asked for one by one.
    const open = raw.meshes.filter(m => groupRights(m._id)),
      teams = Object.keys(raw.me.links ?? {}).filter(l => l.startsWith('ugrp/'));
    const direct = [
      ...new Set(
        [raw.me.links, ...teams.map(t => raw.ugroups[t]?.links)].flatMap(l =>
          Object.keys(l ?? {}).filter(k => k.startsWith('node/')),
        ),
      ),
    ];
    await Promise.all(direct.filter(id => isFar(id) && !far.has(id)).map(readFar));
    const alone = [...new Set([...raw.nodes.keys(), ...direct])]
      .flatMap(id => placeOf('device', id) ?? [])
      .filter(n => !open.some(m => m._id === n.meshid));
    await Promise.all([
      ...open.map(m => read(m.name, shareList({ meshid: m._id }))),
      ...alone.map(n => read(n.name, shareList({ nodeid: n._id }))),
    ]);
    return { shares: [...found.values()], unread };
  },
  async endShare(s) {
    const r = await call({ action: 'removeDeviceShare', nodeid: s.node, publicid: s.id });
    if (r.removed?.publicid !== s.id) fail('This link had already ended.');
  },
  onShares: f =>
    listen(m => {
      if (m.action === 'event' && /DeviceShare/i.test(String(m.event?.action))) f();
    }),
};
