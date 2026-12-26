/* The services for messages are those of MeshCentral. Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { ask, base, listen, send, type Msg } from '../../live/api.ts';
import { dropPush, refresh, signOut } from '../../live/backend.ts';
import { inPlace } from '../../mode.ts';
import {
  deviceRights,
  feature,
  FULL,
  fullAdmin,
  groupRights,
  raw,
  request,
  site,
  touched,
  useRaw,
} from '../../live/core.ts';
import { canSignOut, fetchPage, isDoor, madeFor, mainVars, withKey } from '../../live/door.ts';
import { getPref, setPref } from '../../live/prefs.ts';
import { tail } from '../../live/map.ts';
import { makeKey } from '../door/passkey.ts';
import { readRules } from '../door/rules.ts';
import type { Rules } from '../door/api.ts';
import type { Account, AccountApi, Code, Key, OwnGroup, SignInRecord, Token } from './api.ts';
import { mustAddStep, singleStep, stepsOn, stepsThatWork, type StepId } from './steps.ts';

const mine = (m: Msg) =>
  m.action === 'event' && m.event?.action === 'accountchange' && m.event.account?._id === raw.me._id
    ? (m.event.account as Msg)
    : undefined;
/** Sends a change and waits until the server reports the account with it. */
async function changed(
  m: Msg,
  done: (me: Msg) => boolean,
  other?: (r: Msg) => string | undefined,
  ms = 9000,
): Promise<void> {
  const r = await ask(
    m,
    x => {
      const me = mine(x);
      return me ? done(me) : !!other?.(x);
    },
    ms,
  ).catch((e: Error) => {
    throw e.message.startsWith('No answer')
      ? new Error('The server did not confirm this. Nothing may have changed.')
      : e;
  });
  const why = other?.(r);
  if (why) throw new Error(why);
}
/** Waits for one of the server's numbered notices about the account. */
const told = (texts: Record<number, string>) => (r: Msg) =>
  r.action === 'msg' && r.type === 'notify' && r.msgid in texts ? texts[r.msgid] : undefined;

const services: [bit: number, label: string, placeholder: string, help?: [string, string][]][] = [
  [1, 'Telegram', 'Username'],
  [4, 'Discord', 'Username:0000'],
  [8, 'XMPP', 'username@example.com'],
  [
    16,
    'CallMeBot',
    'https://api.callmebot.com/...',
    [
      ['Signal', 'https://www.callmebot.com/blog/free-api-signal-send-messages/'],
      ['WhatsApp', 'https://www.callmebot.com/blog/free-api-whatsapp-messages/'],
      ['Facebook', 'https://www.callmebot.com/blog/free-api-facebook-messenger/'],
      ['Telegram', 'https://www.callmebot.com/blog/telegram-text-messages/'],
    ],
  ],
  [32, 'Pushover', 'User key', [['About Pushover', 'https://pushover.net/']]],
  [64, 'ntfy', 'Topic', [['About ntfy', 'https://ntfy.sh/']]],
  [128, 'Zulip', 'username@example.com'],
  [
    256,
    'Slack',
    'https://hooks.slack.com/...',
    [['Set up a Slack webhook', 'https://api.slack.com/messaging/webhooks']],
  ],
];
let pictureRound = Date.now();
listen(m => {
  if (mine(m) && m.event.accountImageChange) pictureRound = Date.now();
});
export const ownPicture = () => ((raw.me.flags ?? 0) & 1 ? withKey(`userimage.ashx?rnd=${pictureRound}`) : undefined);

function read(): Account {
  const me = raw.me,
    s = raw.server,
    name = String(me._id ?? '').split('/')[2] ?? '',
    frozen = s.lock2factor === true,
    byToken = feature(0x100, 2);
  const outside = feature(4)
    ? 'This server has a single account, so there is no password or email address to change.'
    : s.domainauth || feature(0x80000)
      ? 'Your password and email address are managed by your organisation.'
      : name.startsWith('~')
        ? 'You sign in through another site, so your password and email address are managed there.'
        : undefined;
  const offer: [StepId, boolean][] = [
    ['app', !feature(0x20000, 2) || me.otpsecret === 1],
    ['keys', feature(0x20000) || feature(0x4000) || me.otphkeys > 0],
    ['email', feature(0x00800000)],
    ['phone', feature(0x02000000) && feature(0x04000000)],
    ['messaging', feature(0x02000000, 2) && feature(0x04000000, 2)],
    ['push', feature(0x40, 2)],
    ['duo', feature(0x20000000, 2)],
  ];
  const r = readRules(mainVars.passRequirements),
    since = me.passchange as number | undefined;
  return {
    id: me._id ?? '',
    name: me.name ?? '',
    shown: me.realname || me.name || '',
    email: me.email ?? '',
    verified: me.emailVerified === true,
    phone: me.phone ?? undefined,
    handle: me.msghandle ?? undefined,
    picture: ownPicture(),
    admin: fullAdmin(),
    locked: byToken
      ? 'You signed in with a login token. Sign in with your password to change your account.'
      : site('lockSettings')
        ? 'An administrator has locked the settings of this account.'
        : undefined,
    elsewhere: outside,
    passwordSince: since,
    passwordEnds: since && since > 0 && r.reset ? since + r.reset * 86400 : undefined,
    hints: feature(0x10000),
    emailIsName: feature(0x200000),
    checksEmail: s.emailcheck === true,
    on: stepsOn(),
    works: stepsThatWork(),
    single: singleStep(),
    canSignOut: canSignOut(),
    offered: offer.filter(o => o[1]).map(o => o[0]),
    steps: {
      here: !feature(4) && s.domainauth === false && feature(0x1000),
      required: feature(0x40000),
      frozen,
      warnSingle: !feature(0x80000, 2),
    },
    keys: {
      count: me.otphkeys ?? 0,
      max: typeof s.maxfidokeys === 'number' ? s.maxfidokeys : undefined,
      passkeys: feature(0x20000),
      yubikeys: feature(0x4000),
    },
    codes: { offered: !feature(0x40000, 2), left: me.otpkeys > 0 },
    sms: feature(0x02000000),
    messaging: feature(0x02000000, 2)
      ? services
          .filter(x => (s.userMsgProviders ?? 0) & x[0])
          .map(([service, label, placeholder, help]) => ({
            service,
            label,
            placeholder,
            help:
              service === 4 && s.discordUrl
                ? [{ label: 'Join this Discord server to get messages', url: s.discordUrl }]
                : service === 64 && s.userMsgNftyUrl
                  ? [{ label: 'About ntfy', url: s.userMsgNftyUrl }]
                  : help?.map(([l, url]) => ({ label: l, url })),
          }))
      : undefined,
    tokens: feature(0x80, 2),
    languages: s.languages ?? [],
    language: me.lang ?? undefined,
    push: { server: feature(8, 2) && typeof s.vapidpublickey === 'string', count: me.webpush ?? 0 },
  };
}
const keyList = async (more: Msg = { action: 'otp-hkey-get' }) =>
  (((await ask(more, r => r.action === 'otp-hkey-get')).keys as Msg[]) ?? []).map((k): Key => ({
    i: k.i,
    name: k.name,
    otp: k.type === 2,
  }));
const tokenOf = (t: Msg): Token => ({ name: t.name, user: t.tokenUser, created: t.created, expires: t.expire ?? 0 });
const words: Record<number, string> = {
  107: 'Signed in',
  108: 'Wrong second step',
  109: 'Account locked',
  110: 'Wrong password',
  155: 'Refused',
};
const wrongCode = 'That code is not right. Try again.';
const relayable = () =>
  [...raw.nodes.values()].filter(n => n.mtype === 2 && n.agent != null && deviceRights(tail(n._id)) === FULL);

/** The code is checked slowly on purpose. A wrong one is answered with the same question again. */
const confirmCode = (action: string, again: string, field: string, code: string, cookie: string) =>
  changed(
    { action, code, cookie },
    me => me[field] != null,
    r => (r.action === again ? wrongCode : undefined),
    15000,
  );
async function askCode(m: Msg, failed: string): Promise<string> {
  const r = await ask(m, x => x.action === m.action, 20000);
  if (r.success !== true || !r.cookie) throw new Error(failed);
  return r.cookie;
}

export const live: AccountApi = {
  use: () => useRaw(read),
  useGroups: () =>
    useRaw(() =>
      raw.meshes
        .map((m): OwnGroup => {
          const r = groupRights(m._id);
          return {
            id: tail(m._id),
            name: m.name,
            desc: m.desc ?? '',
            rights: r === FULL ? 'Full administrator' : r === 0 ? 'No rights' : 'Partial rights',
            devices: [...raw.nodes.values()].filter(n => n.meshid === m._id).length,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    ),
  async rules(): Promise<Rules> {
    if (!('passRequirements' in mainVars)) await fetchPage('').catch(() => undefined);
    touched();
    return readRules(mainVars.passRequirements);
  },
  setEmail: email =>
    changed(
      { action: 'changeemail', email },
      me => String(me.email).toLowerCase() === email.toLowerCase(),
      told({
        4: 'That email address is not valid.',
        13: 'Another account already uses this address.',
        30: 'The server does not allow addresses of this kind.',
      }),
    ),
  async checkEmail() {
    send({ action: 'verifyemail', email: raw.me.email });
  },
  setPicture: image =>
    changed(
      { action: 'updateUserImage', userid: raw.me._id, image: image ?? 0 },
      me => ((me.flags ?? 0) & 1) === (image ? 1 : 0),
    ),
  async setPassword(oldpass, newpass, hint) {
    const texts = {
      17: 'You used this password before. Choose a different one.',
      18: 'This password is too common. Choose a different one.',
      19: 'The password was not changed.',
      20: '',
      21: 'The current password is not right.',
    };
    const r = await ask(
      { action: 'changepassword', oldpass, newpass, ...(feature(0x10000) ? { hint } : {}) },
      x => x.action === 'msg' && x.type === 'notify' && x.msgid in texts,
      15000,
    ).catch(() => {
      throw new Error('The server did not accept the new password. It may not follow the rules.');
    });
    const why = texts[r.msgid as keyof typeof texts];
    if (why) throw new Error(why);
    raw.me = { ...raw.me, passchange: Math.floor(Date.now() / 1000) };
    touched(); // the server only tells administrators
  },
  sendPhoneCode: phone =>
    askCode({ action: 'verifyPhone', phone }, 'The text message could not be sent. Check the number.'),
  confirmPhone: (code, cookie) => confirmCode('confirmPhone', 'verifyPhone', 'phone', code, cookie),
  removePhone: () => changed({ action: 'removePhone' }, me => me.phone == null),
  sendHandleCode: (service, handle) =>
    askCode({ action: 'verifyMessaging', service, handle }, 'The message could not be sent. Check the name.'),
  confirmHandle: (code, cookie) => confirmCode('confirmMessaging', 'verifyMessaging', 'msghandle', code, cookie),
  removeHandle: () => changed({ action: 'removeMessaging' }, me => me.msghandle == null),
  setEmailStep: enabled => changed({ action: 'otpemail', enabled }, me => (me.otpekey === 1) === enabled),
  async appSecret() {
    const why = [
      '',
      'Second steps are locked on this server.',
      'Backup codes are locked on this server.',
      'You signed in with a login token.',
      'Authenticator apps are switched off on this server.',
      'This account is locked.',
      'The server cannot make codes. Its administrator has to install a missing part.',
    ];
    const r = await ask({ action: 'otpauth-request' });
    if (!r.secret) throw new Error(why[r.err] ?? 'The server refused this.');
    return { secret: r.secret, url: r.url };
  },
  async addApp(secret, token) {
    if ((await ask({ action: 'otpauth-setup', secret, token })).success !== true)
      throw new Error('That code is not right. Check that the clock of your phone is right and type the newest code.');
  },
  async removeApp() {
    if ((await ask({ action: 'otpauth-clear' })).success !== true)
      throw new Error('The server did not remove the authenticator app.');
  },
  addDuo() {
    const win = window.open(
      withKey(`add-duo?rurl=${encodeURIComponent(withKey('terms'))}`),
      'mesh-duo',
      'popup,width=520,height=720',
    );
    if (!win)
      return Promise.reject(
        new Error('The browser blocked the window for Duo. Allow pop-ups for this address and try again.'),
      );
    return new Promise((done, fail) => {
      const t = setInterval(() => {
        let back = false;
        try {
          back =
            win.location.href !== 'about:blank' &&
            win.location.origin === new URL(base).origin &&
            !/auth-duo|add-duo/.test(win.location.pathname);
        } catch {
          /* still at Duo */
        }
        if (raw.me.otpduo === 1) {
          clearInterval(t);
          win.close();
          done();
        } else if (win.closed || back) {
          clearInterval(t);
          win.close();
          setTimeout(() => (raw.me.otpduo === 1 ? done() : fail(new Error('Duo was not set up.'))), 1200);
        }
      }, 400);
    });
  },
  removeDuo: () => changed({ action: 'otpduo', enabled: false }, me => me.otpduo !== 1),
  pushDevices: () =>
    [...raw.nodes.values()]
      .filter(n => (n.agent?.id === 14 || n.agent?.id === 46) && n.pmt === 1 && deviceRights(tail(n._id)) === FULL)
      .map(n => ({ id: n._id, name: n.name })),
  addPush: nodeid => changed({ action: 'otpdev-set', nodeid }, me => me.otpdev === 1, undefined, 70000),
  removePush: () => changed({ action: 'otpdev-clear' }, me => me.otpdev !== 1),
  keys: () => keyList(),
  async addKey(name) {
    const { request: r } = await ask({ action: 'webauthn-startregister', name }).catch(() => {
      throw new Error('The server does not allow another security key.');
    });
    if (
      (
        await ask(
          { action: 'webauthn-endregister', response: await makeKey(r) },
          x => x.action === 'otp-hkey-setup-response',
        )
      ).result !== true
    )
      throw new Error(
        "The server did not accept this security key. Security keys only work on the server's own address.",
      );
  },
  async addYubiKey(name, otp) {
    if (!(await ask({ action: 'otp-hkey-yubikey-add', name, otp }, undefined, 20000)).result)
      throw new Error('The server could not check this YubiKey.');
  },
  async removeKey(k) {
    send({ action: 'otp-hkey-remove', index: k.i });
    if ((await keyList()).some(x => x.i === k.i && x.name === k.name))
      throw new Error('The security key was not removed.');
  },
  async codes(what) {
    const r = await ask({ action: 'otpauth-getpasswords', subaction: { show: 0, new: 1, clear: 2 }[what] });
    return Object.values((r.passwords ?? {}) as Record<string, { p: number; u: boolean }>).map((c): Code => ({
      text: String(c.p).padStart(8, '0'),
      left: c.u === true,
    }));
  },
  tokens: async () => (((await ask({ action: 'loginTokens' })).loginTokens as Msg[]) ?? []).map(tokenOf),
  async addToken(name, expire) {
    let stop = () => {};
    const no = new Promise<never>((_, fail) => {
      const responseid = `token-${Date.now()}`;
      stop = listen(r => {
        if (r.action === 'createLoginToken' && r.responseid === responseid && r.result) fail(new Error(r.result));
      });
      send({ action: 'createLoginToken', name, expire, responseid });
    });
    const r = await Promise.race([
      no,
      new Promise<Msg>((done, fail) => {
        const off = listen(x => {
            if (x.action === 'createLoginToken' && x.tokenPass) {
              off();
              clearTimeout(t);
              done(x);
            }
          }),
          t = setTimeout(() => {
            off();
            fail(new Error('No answer from the server'));
          }, 15000);
      }),
    ]).finally(() => stop());
    return { ...tokenOf(r), password: r.tokenPass };
  },
  notes: async () => {
    const id = `p${raw.me._id}`,
      r = await ask({ action: 'getNotes', id }, x => x.action === 'getNotes' && x.id === id);
    return r.notes ? decodeURIComponent(r.notes) : '';
  },
  async saveNotes(text, was) {
    if ((await live.notes()) !== was)
      throw new Error('These notes were changed in another window. Copy your text, then open them again.');
    send({ action: 'setNotes', id: `p${raw.me._id}`, notes: encodeURIComponent(text) });
    if ((await live.notes()) !== text) throw new Error('The server did not save these notes.');
  },
  async removeToken(t) {
    const left = (await ask({ action: 'loginTokens', remove: [t.user] })).loginTokens as Msg[];
    if (left.some(x => x.tokenUser === t.user)) throw new Error('The token was not removed.');
  },
  watchTokens: f =>
    listen(m => {
      if (
        m.action === 'event' &&
        (m.event?.action === 'loginTokenAdded' || m.event?.action === 'loginTokenChanged') &&
        (!m.event.userid || m.event.userid === raw.me._id)
      )
        f();
    }),
  signIns: async () =>
    (
      ((await ask({ action: 'previousLogins' }, r => r.action === 'previousLogins' && !r.userid)).events as Msg[]) ?? []
    ).map((e): SignInRecord => ({
      at: +new Date(e.t),
      ok: e.m === 107,
      what: e.m === 107 && e.tn ? `Signed in with the token "${e.tn}"` : (words[e.m] ?? 'Unknown'),
      address: e.a?.[0] ?? '',
      browser: e.a?.[1] ?? '',
      system: e.a?.[2] ?? '',
    })),
  setLanguage: lang => changed({ action: 'changelang', lang: lang ?? '*' }, me => (me.lang ?? null) === lang),
  async subscribe() {
    const publicKey = raw.server.vapidpublickey as string,
      reg = await navigator.serviceWorker.register(inPlace('push-worker.js'));
    await navigator.serviceWorker.ready;
    const pad = publicKey + '='.repeat((4 - (publicKey.length % 4)) % 4),
      applicationServerKey = Uint8Array.from(atob(pad.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    // The browser has one subscription for this address. One that was made for another account is given up, so its messages do not come here.
    const old = await reg.pushManager.getSubscription(),
      known = old && getPref('_push') === old.endpoint;
    if (known && (raw.me.webpush ?? 0) > 0) return;
    if (old && !known) await old.unsubscribe();
    const sub = await reg.pushManager.subscribe({ applicationServerKey, userVisibleOnly: true }).catch(() => {
      throw new Error('This browser could not sign up for messages from the server. It may need internet access.');
    });
    // The server keeps five and drops the oldest, so the number alone does not always change. It answers only when this one is new.
    await changed({ action: 'webpush', sub: sub.toJSON() }, me => me.webpush > 0);
    setPref('_push', sub.endpoint);
  },
  async unsubscribe() {
    if (!(await dropPush()))
      throw new Error(
        "This browser did not cancel the messages. Turn off notifications for this address in the browser's settings.",
      );
    setPref('_push', 'off');
  },
  subscribed: async () => {
    const s = await (await navigator.serviceWorker?.getRegistration(inPlace('')))?.pushManager.getSubscription();
    return !!s && getPref('_push') === s.endpoint;
  },
  async remove(password) {
    // Through its own address, not through the sign-in form.
    // The page works on whoever is signed in to this browser now, which another window may have changed.
    const now = await fetchPage('');
    if (!('webState' in now.vars) || madeFor(now.vars, raw.me) !== true)
      throw new Error('Another window of this browser signed in or out. Load the page again.');
    const r = await fetchPage('deleteaccount', {
      method: 'POST',
      body: new URLSearchParams({ apassword1: password, apassword2: password, urlargs: '' }),
    }).catch(() => undefined); // it may lead to another site afterwards
    const after = r && isDoor(r.vars) ? r : await fetchPage('');
    if ('webState' in after.vars) throw new Error('The account was not deleted. Check the password.');
    if (!isDoor(after.vars))
      throw new Error('The server did not say whether the account was deleted. Load the page again.');
    await signOut('Your account was deleted.');
  },
  noGroups() {
    if (site('noNewGroups')) return 'This account may not create device groups.';
    if (raw.me.emailVerified !== true && raw.server.emailcheck === true && !fullAdmin())
      return 'Confirm your email address first. You need it to get back in if you forget your password.';
    if (mustAddStep()) return 'Add a second step first. This server requires one.';
  },
  groupTypes() {
    const relay = !feature(2) && relayable().length > 0,
      local = !feature(1);
    return [
      { type: 2, label: 'Devices with an agent', hint: 'You install a small program on each device' },
      { type: 1, label: 'Intel AMT only', hint: 'No program on the device. Works through its Intel AMT hardware' },
      ...(local
        ? [{ type: 3, label: 'Local devices without an agent', hint: 'The server reaches them over its own network' }]
        : []),
      ...(relay
        ? [
            {
              type: 103,
              label: 'Devices without an agent, through a relay',
              hint: 'One of your devices passes the traffic on',
            },
          ]
        : []),
      ...(feature(0x10000, 2)
        ? [
            ...(local
              ? [{ type: 4, label: 'KVM switch or power switch', hint: 'The ports of the switch become devices' }]
              : []),
            ...(relay
              ? [
                  {
                    type: 104,
                    label: 'KVM switch or power switch, through a relay',
                    hint: 'One of your devices passes the traffic on',
                  },
                ]
              : []),
          ]
        : []),
    ];
  },
  relays: () =>
    relayable()
      .map(n => ({ id: n._id, name: `${n.name} (${raw.meshes.find(m => m._id === n.meshid)?.name ?? 'no group'})` }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  async addGroup(g) {
    const r = await request({
      action: 'createmesh',
      meshname: g.name,
      meshtype: g.type % 100,
      desc: g.desc,
      ...(g.type > 100 ? { relayid: g.relay } : {}),
      ...(g.kvm ? { kvmmodel: g.kvm.model, kvmhost: g.kvm.host, kvmuser: g.kvm.user, kvmpass: g.kvm.password } : {}),
    });
    await refresh('meshes');
    if (!raw.meshes.some(m => m._id === r.meshid)) throw new Error('The server did not create the device group.');
  },
};
