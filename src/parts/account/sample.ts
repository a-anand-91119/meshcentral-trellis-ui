import { useSyncExternalStore } from 'react';
import * as seed from '../../data/seed.ts';
import { get, set, useStore } from '../../store.ts';
import type { Account, AccountApi, Code, Key, OwnGroup, Token } from './api.ts';
import type { StepId } from './steps.ts';

/* A made-up account for the sample version. It remembers changes until the page is loaded again. Any code of six digits works. */
const day = 86400,
  now = Math.floor(Date.now() / 1000),
  wait = () => new Promise(r => setTimeout(r, 350));
let me: Account = {
  id: 'user//priya',
  name: 'priya',
  shown: seed.me.name,
  email: seed.me.email,
  verified: true,
  admin: true,
  passwordSince: now - 41 * day,
  hints: true,
  emailIsName: false,
  checksEmail: true,
  on: ['app', 'keys'],
  works: ['app', 'keys'],
  single: false,
  canSignOut: true,
  offered: ['app', 'keys', 'email', 'phone', 'messaging', 'push'],
  steps: { here: true, required: false, frozen: false, warnSingle: true },
  keys: { count: 1, passkeys: true, yubikeys: true },
  codes: { offered: true, left: true },
  sms: true,
  messaging: [
    { service: 1, label: 'Telegram', placeholder: 'Username' },
    { service: 64, label: 'ntfy', placeholder: 'Topic', help: [{ label: 'About ntfy', url: 'https://ntfy.sh/' }] },
    { service: 256, label: 'Slack', placeholder: 'https://hooks.slack.com/...' },
  ],
  tokens: true,
  languages: ['en', 'da', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'pt-br', 'sv', 'zh-chs'],
  push: { server: false, count: 0 },
};
let keys: Key[] = [{ i: 1, name: 'YubiKey 5', otp: false }],
  count = 2;
let notes = 'Badge printer codes are on the inside of the cabinet door.';
let codes: Code[] = Array.from({ length: 10 }, (_, i) => ({
  text: String(10203040 + i * 7654321).slice(0, 8),
  left: i > 2,
}));
let tokens: Token[] = [
  { name: 'Router on laptop', user: '~t:sampleRouter01', created: Date.now() - 30 * day * 1000, expires: 0 },
  {
    name: 'Nightly script',
    user: '~t:sampleScript02',
    created: Date.now() - 18 * day * 1000,
    expires: Date.now() + 12 * day * 1000,
  },
];
const watching = new Set<() => void>(),
  put = (p: Partial<Account>) => {
    me = { ...me, ...p };
    watching.forEach(f => f());
  };
const step = (id: StepId, on: boolean) => {
  const all = me.on.filter(x => x !== id);
  if (on) all.push(id);
  const works = all.filter(x => x !== 'push' && (x !== 'email' || me.verified));
  put({ on: all, works, single: works.length === 1 && !(works[0] === 'keys' && me.keys.count > 1) });
};
const check = async (code: string) => {
  await wait();
  if (!/^\d{6}$/.test(code)) throw new Error('That code is not right. Any six digits work here.');
};

export const sample: AccountApi = {
  use: () =>
    useSyncExternalStore(
      f => {
        watching.add(f);
        return () => watching.delete(f);
      },
      () => me,
    ),
  useGroups: () => {
    const { groups, devices } = useStore(s => s);
    return groups.map((g, i): OwnGroup => ({
      id: g.id,
      name: g.name,
      desc: g.desc,
      rights: i % 4 === 3 ? 'Partial rights' : 'Full administrator',
      devices: devices.filter(d => d.group === g.id).length,
    }));
  },
  rules: async () => ({ min: 8, numeric: 1, hint: true }),
  async setEmail(email) {
    await wait();
    put({ email, verified: false });
  },
  async checkEmail() {
    await wait();
  },
  async setPicture(picture) {
    await wait();
    put({ picture: picture ?? undefined });
  },
  async setPassword(old) {
    await wait();
    if (old === 'wrong') throw new Error('The current password is not right.');
    put({ passwordSince: Math.floor(Date.now() / 1000) });
  },
  async sendPhoneCode(phone) {
    await wait();
    return phone;
  },
  async confirmPhone(code, phone) {
    await check(code);
    put({ phone });
    step('phone', true);
  },
  async removePhone() {
    await wait();
    put({ phone: undefined });
    step('phone', false);
  },
  async sendHandleCode(service, handle) {
    await wait();
    return ({ 1: 'telegram:@', 64: 'ntfy:', 256: 'slack:' }[service] ?? '') + handle;
  },
  async confirmHandle(code, handle) {
    await check(code);
    put({ handle });
    step('messaging', true);
  },
  async removeHandle() {
    await wait();
    put({ handle: undefined });
    step('messaging', false);
  },
  async setEmailStep(on) {
    await wait();
    step('email', on);
  },
  async appSecret() {
    await wait();
    return { secret: 'SAMPLESAMPLESAMPLESAMPLESAMPLE22', url: 'otpauth://totp/sample' };
  },
  async addApp(_, code) {
    await check(code);
    step('app', true);
  },
  async removeApp() {
    await wait();
    step('app', false);
  },
  async addDuo() {
    await wait();
    step('duo', true);
  },
  async removeDuo() {
    await wait();
    step('duo', false);
  },
  pushDevices: () =>
    get()
      .devices.filter(d => d.os === 'android')
      .map(d => ({ id: d.id, name: d.name })),
  async addPush() {
    await wait();
    await wait();
    step('push', true);
  },
  async removePush() {
    await wait();
    step('push', false);
  },
  async keys() {
    await wait();
    return keys;
  },
  async addKey(name) {
    await wait();
    keys = [...keys, { i: count++, name, otp: false }];
    put({ keys: { ...me.keys, count: keys.length } });
    step('keys', true);
  },
  async addYubiKey(name) {
    await wait();
    keys = [...keys, { i: count++, name, otp: true }];
    put({ keys: { ...me.keys, count: keys.length } });
    step('keys', true);
  },
  async removeKey(k) {
    await wait();
    keys = keys.filter(x => x.i !== k.i);
    put({ keys: { ...me.keys, count: keys.length } });
    if (!keys.length) step('keys', false);
  },
  async codes(what) {
    await wait();
    if (what === 'new')
      codes = Array.from({ length: 10 }, () => ({
        text: String(Math.floor(10000000 + Math.random() * 89999999)),
        left: true,
      }));
    if (what === 'clear') codes = [];
    put({ codes: { ...me.codes, left: codes.some(c => c.left) } });
    return codes;
  },
  notes: async () => {
    await wait();
    return notes;
  },
  async saveNotes(t) {
    await wait();
    notes = t;
  },
  async tokens() {
    await wait();
    return tokens;
  },
  watchTokens: () => () => {},
  async removeToken(t) {
    await wait();
    tokens = tokens.filter(x => x.user !== t.user);
  },
  async addToken(name, minutes) {
    await wait();
    const t = {
      name,
      user: `~t:sampleToken${count++}`,
      created: Date.now(),
      expires: minutes ? Date.now() + minutes * 60000 : 0,
    };
    tokens = [...tokens, t];
    return { ...t, password: 'sampleTokenPassword' };
  },
  async signIns() {
    await wait();
    return [
      [0.2, true, 'Signed in', '203.0.113.20', 'Chrome', 'macOS'],
      [25, true, 'Signed in', '203.0.113.20', 'Safari', 'iOS'],
      [26, false, 'Wrong password', '198.51.100.7', 'Firefox', 'Windows'],
      [49, true, 'Signed in with the token "Nightly script"', '203.0.113.21', '', 'Linux'],
    ].map(x => ({
      at: Date.now() - (x[0] as number) * 3600000,
      ok: x[1] as boolean,
      what: x[2] as string,
      address: x[3] as string,
      browser: x[4] as string,
      system: x[5] as string,
    }));
  },
  async setLanguage(language) {
    await wait();
    put({ language: language ?? undefined });
  },
  async subscribe() {
    await wait();
  },
  subscribed: async () => false,
  async unsubscribe() {
    await wait();
  },
  async remove() {
    await wait();
    throw new Error('The sample account cannot be deleted.');
  },
  noGroups: () => undefined,
  relays: () =>
    get()
      .devices.slice(0, 5)
      .map(d => ({ id: d.id, name: d.name })),
  groupTypes: () => [
    { type: 2, label: 'Devices with an agent', hint: 'You install a small program on each device' },
    { type: 1, label: 'Intel AMT only', hint: 'No program on the device. Works through its Intel AMT hardware' },
    { type: 3, label: 'Local devices without an agent', hint: 'The server reaches them over its own network' },
    {
      type: 103,
      label: 'Devices without an agent, through a relay',
      hint: 'One of your devices passes the traffic on',
    },
  ],
  async addGroup(g) {
    await wait();
    set(s => ({
      groups: [
        ...s.groups,
        {
          id: `g${count++}`,
          name: g.name,
          desc: g.desc,
          type: g.type === 1 ? 'Intel AMT only' : g.type === 2 ? 'Agent' : 'Local devices',
          consent: [],
          members: [{ user: 'priya', rights: 'Full administrator' }],
        },
      ],
    }));
  },
};
