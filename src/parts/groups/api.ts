/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import type { Msg } from '../../live/api.ts';
import { RIGHT } from '../../live/core.ts';
import type { LogEvent } from '../../data/types.ts';
import type { Place } from './links.ts';

/** 1 Intel AMT only, 2 agent, 3 local devices, 4 IP-KVM or power switch. */
export type Kind = 1 | 2 | 3 | 4;
export interface Policy {
  type: number;
  hasPassword?: boolean;
  badpass?: number;
  ccm?: number;
  cirasetup?: number;
}
export interface Invite {
  codes: string[];
  flags: number;
  agents: number;
}
export interface Member {
  id: string;
  name: string;
  group: boolean;
  rights: number;
  me: boolean;
  href?: string;
}
export interface GroupInfo {
  /** `id` is the short one the pages use, `full` the server's own. */
  id: string;
  full: string;
  name: string;
  desc: string;
  kind: Kind;
  /** Short id of the device that reaches this group's devices. */
  relay?: string;
  kvm?: { model: number; host: string; user: string };
  creator?: { name: string; href?: string };
  created?: number;
  /** 1 remove on disconnect, 2 follow the hostname, 4 record sessions, 8 prefer --agentName, 16 a name typed here holds until the next connection. */
  flags: number;
  expireDays: number;
  consent: number;
  invite?: Invite;
  policy?: Policy;
  /** The signed-in account's own settings and rights. */
  notify: number;
  rights: number;
  members: Member[];
}
export interface DeviceAccess {
  id: string;
  name: string;
  rights: number;
  notify: number;
  amt: boolean;
  members: Member[];
}
/** What else counts for somebody in a list of people with access. `off` are the limits their account has everywhere, `also` the rights they get in other ways. For a user group: who is in it, and whether that includes the signed-in account. */
export interface Reach {
  off: number;
  also: { name: string; rights: number }[];
  people?: string[];
  mine?: boolean;
}
/** One device as the summary counts it. `conn` and `power` are the server's numbers. */
export interface Counted {
  id: string;
  conn: number;
  power: number;
  agent?: number;
  version?: string;
  security?: { antivirus: boolean; updates: boolean; firewall: boolean };
}
export interface Contact {
  id: string;
  name: string;
  hint: string;
  group: boolean;
}
export interface Share {
  id: string;
  device: string;
  deviceName: string;
  guest: string;
  what: string;
  when: string;
  notes: string[];
  url?: string;
}
export interface Found {
  host: string;
  name: string;
  version: string;
  active: boolean;
  tls: boolean;
}
export interface NewGroup {
  name: string;
  desc: string;
  kind: Kind;
  relay?: string;
  kvm?: { model: number; host: string; user: string; pass: string };
}
export interface NewAmt {
  name: string;
  host: string;
  user: string;
  pass: string;
  tls: boolean;
}
export type Target = { group: string } | { device: string };

/** What this server and account allow. */
export interface Options {
  wanOnly: boolean;
  lanOnly: boolean;
  cira: boolean;
  mail: boolean;
  acm: boolean;
  inviteCodes: boolean;
  amtManager: boolean;
  kvm: boolean;
  signInFirst: boolean;
  notifyMail: boolean;
  notifyMessage: boolean;
  recording: boolean;
  guestLinks: boolean;
  consent: number;
  expireDays: number;
  acmNames: string[];
  bareMetal?: string;
  newGroups: boolean;
  newDevices: boolean;
  tools: boolean;
  settingsLocked: boolean;
  debug: boolean;
  /** Why this account cannot make a group yet. */
  blocked?: string;
}
export interface GroupsApi {
  info(id: string): GroupInfo | undefined;
  /** By name. */
  list(): GroupInfo[];
  options(): Options;
  place(): Place;
  /** Turns a path from links.ts into something this page can download. Undefined in the sample. */
  download(path: string): string | undefined;
  devices(group: string): Counted[];
  access(device: string): DeviceAccess | undefined;
  /** By the id of the person or user group. */
  reach(on: Target): Record<string, Reach>;
  /** The devices of a group that people were given access to on their own. */
  single(group: string): DeviceAccess[];
  relays(): { id: string; name: string; group: string }[];
  contacts(): Contact[];

  create(g: NewGroup): Promise<string>;
  edit(
    id: string,
    patch: {
      name?: string;
      desc?: string;
      consent?: number;
      flags?: number;
      expireDays?: number;
      relay?: string;
      invite?: Invite | null;
    },
  ): Promise<unknown>;
  setPolicy(id: string, p: Policy & { password?: string | null }): Promise<unknown>;
  remove(id: string): Promise<unknown>;
  /** `ids` are full ids, `names` are typed usernames the server looks up. `was` are the rights an edit started from, so it does not undo somebody else's. */
  give(on: Target, who: { ids: string[]; names: string[]; was?: number }, rights: number): Promise<unknown>;
  take(on: Target, id: string): Promise<unknown>;
  notify(on: Target, bits: number): Promise<unknown>;
  notes(id: string): Promise<string>;
  saveNotes(id: string, text: string): Promise<unknown>;

  shares(id: string): Promise<Share[]>;
  mayEndShare(s: Share, group: string): boolean;
  endShare(s: Share): Promise<unknown>;
  events(id: string): Promise<LogEvent[]>;
  /** Calls back when guest links or events of the group may have changed. */
  watch(id: string, on: (what: 'shares' | 'events') => void): () => void;

  /** Resolves to the address to pass on. */
  invite(id: string, o: { hours: number; agents: number; flags: number }): Promise<string>;
  inviteByMail(
    id: string,
    o: { email: string; name: string; os: number; flags: number; hours: number; message: string },
  ): Promise<unknown>;
  addAmt(id: string, d: NewAmt): Promise<unknown>;
  /** Null when the server cannot scan this range. */
  scan(range: string): Promise<Found[] | null>;
  /** `bulk` hands over the whole file, which needs the right to edit the group. Otherwise each device is added on its own. */
  importAmt(id: string, file: unknown, bulk: boolean): Promise<{ added: number; missing: string[] }>;
  exportAmt(id: string): unknown;
  addLocal(id: string, d: { name: string; host: string; type: number }): Promise<unknown>;
  setupBin(oldPass: string, newPass: string, bareMetal: boolean): Promise<Blob>;
  qr(text: string): Promise<boolean[][]>;
}

export const kindNames: Record<Kind, string> = {
  1: 'Intel AMT only, no agent',
  2: 'Software agent',
  3: 'Local devices, no agent',
  4: 'IP-KVM or power switch',
};
export const kvmModels: Record<number, string> = { 1: 'Raritan Dominion KX III', 2: 'Web Power Switch 7' };
export const kindText = (g: GroupInfo) =>
  g.kind === 3 && g.relay
    ? 'Local devices, reached through an agent'
    : kindNames[g.kind] +
      (g.kind === 4 && g.kvm && kvmModels[g.kvm.model] ? `, ${kvmModels[g.kvm.model]}` : '') +
      (g.kind === 4 && g.relay ? ', reached through an agent' : '');
export const installTypes: [number, string][] = [
  [0, 'Background and interactive'],
  [2, 'Background only'],
  [1, 'Interactive only'],
];
export const inviteAgents: [number, string][] = [
  [0, 'All systems'],
  [1, 'Windows'],
  [2, 'Linux'],
  [4, 'macOS'],
  [8, 'MeshCentral Assistant'],
  [16, 'Android'],
  [32, 'iOS'],
];
export const powerNames = ['', 'On', 'Asleep', 'Asleep', 'Asleep', 'Hibernating', 'Off', 'Present, power unknown'];
export const has = (g: { rights: number } | undefined, right: keyof typeof RIGHT) =>
  !!g && ((g.rights >>> 0) & RIGHT[right]) !== 0;

const agents = [
  'Unknown',
  'Windows 32 bit console',
  'Windows 64 bit console',
  'Windows 32 bit',
  'Windows 64 bit',
  'Linux 32 bit',
  'Linux 64 bit',
  'MIPS',
  'XENx86',
  'Android',
  'Linux ARM',
  'macOS 32 bit',
  'Android x86',
  'PogoPlug ARM',
  'Android',
  'Linux Poky 32 bit',
  'macOS Intel',
  'ChromeOS',
  'Linux Poky 64 bit',
  'Linux 32 bit, no desktop',
  'Linux 64 bit, no desktop',
  'Windows MinCore console',
  'Windows MinCore',
  'NodeJS',
  'ARM-Linaro',
  'ARMv6l / ARMv7l',
  'ARMv8 64 bit',
  'ARMv6l / ARMv7l, no desktop',
  'MIPS24KC (OpenWRT)',
  'Apple silicon',
  'FreeBSD x86-64',
  'Unknown',
  'Linux ARM 64 bit',
  'Alpine Linux 64 bit (MUSL)',
  'Assistant (Windows)',
  'Armada370, ARM32 (libc 2.26)',
  'OpenWRT x86-64',
  'OpenBSD x86-64',
  'Unknown',
  'Unknown',
  'MIPSEL24KC (OpenWRT)',
  'ARMADA, Cortex-A53, MUSL (OpenWRT)',
  'Windows ARM 64 bit console',
  'Windows ARM 64 bit',
  'ARMVIRT32 (OpenWRT)',
  'RISC-V 64 bit',
  'Apple iOS',
];
export const agentName = (id: number, kind: Kind) =>
  (kind === 3 ? ({ 4: 'Windows', 6: 'Linux', 29: 'macOS' } as Record<number, string>)[id] : agents[id]) ?? 'Unknown';

/** The rules MeshCentral has for Intel AMT passwords. */
export const amtPassword = (p: string, max = 16) =>
  p.length >= 8 && p.length <= max && /\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\W/.test(p);
export const amtHint = (max: number) =>
  `8 to ${max} characters with an upper case letter, a lower case letter, a number and a symbol`;
export const amtPasswordHint = amtHint(16);
export const mailOk = (t: string) => /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(t);

/** Reads the three file formats the server knows: a simple list, MeshCommander, and Intel's migration tool. Returns the hosts it will add. */
export function amtHosts(file: unknown): string[] {
  const text = (v: unknown) => (typeof v === 'string' ? v : ''),
    f = file as Msg | null,
    out = new Map<string, string>();
  // The server leaves this computer itself out, except in lists from Intel's tool.
  const add = (host: string, any = false) => {
    if (host && (any || !['127.0.0.1', 'localhost'].includes(host.toLowerCase())) && !out.has(host.toLowerCase()))
      out.set(host.toLowerCase(), host);
  };
  if (Array.isArray(file)) file.forEach(d => add(text(d?.fqdn)));
  else if (f && typeof f === 'object') {
    if (typeof f.webappversion === 'string' && Array.isArray(f.computers))
      f.computers.forEach((d: Msg) => add(text(d?.host)));
    if (
      f.ApplicationData?.Application === 'Intel vPro(R) Manageability Migration Tool' &&
      Array.isArray(f.ManagedSystems?.ManagedSystemsList)
    )
      f.ManagedSystems.ManagedSystemsList.forEach((d: Msg) => add(text(d?.Fqdn) || text(d?.IPv4), true));
  }
  return [...out.values()];
}
/** The devices of a MeshCommander list that can be added one by one: the server wants all four of these. */
export const amtComputers = (file: unknown): Msg[] => {
  const f = file as Msg | null;
  return typeof f?.webappversion === 'string' && Array.isArray(f.computers)
    ? f.computers.filter(
        (c: Msg) => c && [c.name, c.host, c.user, c.pass].every(v => typeof v === 'string') && c.name && c.host,
      )
    : [];
};
