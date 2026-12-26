import {
  AppWindow,
  BatteryLow,
  BrickWall,
  Clock,
  HardDrive,
  LifeBuoy,
  LockOpen,
  PackageOpen,
  RotateCw,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { bytes, dateOnly, dateTime } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import type { Disks } from './api.ts';

export type Kind =
  'help' | 'antivirus' | 'firewall' | 'updates' | 'restart' | 'disk' | 'encryption' | 'battery' | 'gone' | 'agent';
export interface Finding {
  d: Device;
  kind: Kind;
  text: string;
  more?: string;
  bad?: boolean;
}
export interface Silent {
  d: Device;
  why: string;
}
export const LONG = 30,
  FULL = 0.9,
  LOW = 10;
/** `about` says where the information comes from and what it cannot tell. */
export const KINDS: { id: Kind; label: string; icon: LucideIcon; about: string }[] = [
  {
    id: 'help',
    label: 'Help requested',
    icon: LifeBuoy,
    about: 'Somebody at the device asked for help. Known while the device is online.',
  },
  {
    id: 'antivirus',
    label: 'Antivirus',
    icon: ShieldAlert,
    about: 'What Windows reports about the antivirus program. Windows Server only reports Microsoft Defender.',
  },
  {
    id: 'firewall',
    label: 'Firewall off',
    icon: BrickWall,
    about: 'What Windows reports about its firewall. Linux devices report it when they use ufw.',
  },
  {
    id: 'updates',
    label: 'Windows Update',
    icon: AppWindow,
    about:
      'Windows says that its automatic updates are switched off or need a look. It does not say which updates are missing.',
  },
  { id: 'restart', label: 'Restart pending', icon: RotateCw, about: 'Windows has to restart to finish something.' },
  { id: 'disk', label: 'Disk almost full', icon: HardDrive, about: `More than ${FULL * 100}% of a drive is in use.` },
  {
    id: 'encryption',
    label: 'Not encrypted',
    icon: LockOpen,
    about:
      'Windows drives that report no BitLocker, or have its protection switched off. A drive that Windows could not check looks the same here, so look at the device before you change anything. Linux and macOS devices do not report this.',
  },
  {
    id: 'battery',
    label: 'Battery low',
    icon: BatteryLow,
    about: `Under ${LOW}% and not plugged in. Known while the device is online.`,
  },
  {
    id: 'gone',
    label: 'Not seen lately',
    icon: Clock,
    about: `The agent has not connected for more than ${LONG} days.`,
  },
  {
    id: 'agent',
    label: 'Older agent',
    icon: PackageOpen,
    about:
      'Compared with the other devices here that use the same kind of agent. The server does not say which version is the newest.',
  },
];
const reasons: Record<string, string> = {
  'Component Based Servicing': 'parts of Windows were changed',
  'Windows Update': 'updates were installed',
  'File Rename': 'files in use have to be replaced',
  'System Rename': 'the computer gets a new name',
};
const list = (v: unknown) => Object.values((v ?? {}) as Record<string, Msg | null>).filter((x): x is Msg => !!x),
  first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Answer = 'ok' | undefined | Pick<Finding, 'text' | 'more' | 'bad'>;

/** Windows Server has no Security Center: everything there is "UNKNOWN", which says nothing about the device. */
function antivirus(n: Msg, win: boolean): Answer {
  if (!win) return n.lsc?.antiVirus === 'OK' ? 'ok' : undefined;
  const all = list(n.av).filter(x => x.product),
    on = all.filter(x => x.enabled),
    w = n.wsc?.antiVirus,
    guard = n.defender?.RealTimeProtection,
    names = (l: Msg[]) => l.map(x => String(x.product)).join(', ');
  if (on.some(x => x.updated) || w === 'OK') return 'ok';
  if (on.length) return { text: 'Antivirus is out of date', more: names(on) };
  if (all.length || w === 'PROBLEM') return { text: 'Antivirus is off', more: names(all) || undefined, bad: true };
  if (w === 'WARNING') return { text: 'Windows warns about the antivirus' };
  return guard === true
    ? 'ok'
    : guard === false
      ? { text: 'Antivirus is off', more: 'Microsoft Defender does not watch files', bad: true }
      : undefined;
}
function firewall(n: Msg, win: boolean): Answer {
  const w = win ? n.wsc?.firewall : n.lsc?.firewall;
  if (w === 'OK') return 'ok';
  if (w === 'BAD') return { text: 'Firewall is off', more: 'ufw is installed but not active', bad: true };
  return w === 'PROBLEM'
    ? { text: 'Firewall is off', bad: true }
    : w === 'WARNING'
      ? { text: 'Windows warns about the firewall' }
      : undefined;
}
const updates = (n: Msg, win: boolean): Answer => {
  const w = win ? n.wsc?.autoUpdate : undefined;
  return w === 'OK'
    ? 'ok'
    : w === 'PROBLEM' || w === 'WARNING'
      ? { text: 'Windows Update needs attention' }
      : undefined;
};
function restart(n: Msg): Answer {
  const why = [
    ...new Set(
      Object.values((n.pr ?? {}) as Record<string, unknown>)
        .filter(x => typeof x === 'string')
        .map(x => reasons[x as string] ?? (x as string)),
    ),
  ];
  return why.length || n.pendingReboot
    ? { text: 'Restart pending', more: first(why.join(', ')) || undefined }
    : n.pr
      ? 'ok'
      : undefined;
}
/** The agent's program is known by the day it was built: "Nov 30 2026, 1184093245". */
const built = (n: Msg) => {
  const m = /^([A-Z][a-z]{2} \d{1,2} \d{4})\b/.exec(String(n.agent?.core ?? '')),
    t = m ? Date.parse(m[1] + ' 12:00') : NaN;
  return isNaN(t) ? undefined : t;
};
export const lastSeen = (d: Device, n: Msg): number | undefined => (d.online ? undefined : (n.lastconnect ?? d.seenAt));

/** What is wrong with these devices, and which of them do not say. `disks` holds an answer, or the reason why there is none. */
export function look(
  rows: { d: Device; n: Msg }[],
  disks: ReadonlyMap<string, Disks | string>,
): { found: Finding[]; silent: Record<Kind, Silent[]>; mute: Silent[] } {
  const found: Finding[] = [],
    silent = Object.fromEntries(KINDS.map(k => [k.id, []])) as unknown as Record<Kind, Silent[]>,
    mute: Silent[] = [],
    newest = new Map<number, number>(),
    kinds = new Map<number, number>();
  for (const { n } of rows) {
    const t = built(n),
      id = n.agent?.id;
    if (t === undefined) continue;
    newest.set(id, Math.max(t, newest.get(id) ?? 0));
    kinds.set(id, (kinds.get(id) ?? 0) + 1);
  }
  for (const { d, n } of rows) {
    if (n.mtype != null && n.mtype !== 2) {
      mute.push({ d, why: 'There is no agent on this device' });
      continue;
    }
    const win = d.os === 'windows',
      put = (kind: Kind, a: Answer, why: string) => {
        if (!a) silent[kind].push({ d, why });
        else if (a !== 'ok') found.push({ d, kind, ...a });
      };
    for (const [who, h] of Object.entries((n.sessions?.help ?? {}) as Record<string, unknown>))
      found.push({
        d,
        kind: 'help',
        text: 'Help requested',
        more: `${who}: ${typeof h === 'string' ? h : String((h as Msg)?.msg ?? 'asked for help')}`,
        bad: true,
      });
    const what = win
        ? 'The agent does not report it'
        : `${{ linux: 'Linux', mac: 'macOS', android: 'Phones and tablets', windows: '' }[d.os]} ${d.os === 'android' ? 'do' : 'does'} not report it`,
      av = antivirus(n, win),
      fw = firewall(n, win),
      re = restart(n);
    put('antivirus', av, what);
    put('firewall', fw, what);
    put('updates', updates(n, win), what);
    put('restart', re, what);
    if (!av && !fw && !re) mute.push({ d, why: 'Reports nothing about antivirus, firewall or restarts' });
    const level = n.sessions?.battery?.level;
    if (typeof level === 'number' && level >= 0 && level < LOW && n.sessions.battery.state !== 'ac')
      found.push({ d, kind: 'battery', text: `Battery at ${Math.round(level)}%`, more: 'Not plugged in' });
    if (!d.online) {
      const at = lastSeen(d, n),
        days = at === undefined ? 0 : Math.floor((Date.now() - at) / 864e5);
      if (at === undefined) silent.gone.push({ d, why: 'The server does not know when it was last connected' });
      else if (days > LONG)
        found.push({ d, kind: 'gone', text: `Not seen for ${days} days`, more: `Last connected ${dateOnly(at)}` });
    }
    const t = built(n),
      top = newest.get(n.agent?.id) ?? 0;
    if (t === undefined) silent.agent.push({ d, why: 'The agent does not say how old it is' });
    else if ((kinds.get(n.agent.id) ?? 0) < 2)
      silent.agent.push({ d, why: 'No other device here has this kind of agent' });
    else if (t < top)
      found.push({ d, kind: 'agent', text: 'Older agent', more: `Built ${dateOnly(t)}, others here ${dateOnly(top)}` });
    const c = disks.get(d.id);
    if (typeof c === 'object') {
      const when = c.old || !d.online ? `, as of ${dateTime(c.at) || 'an unknown day'}` : '';
      for (const x of c.disks)
        if (x.used > FULL)
          found.push({
            d,
            kind: 'disk',
            text: `${x.name} is ${Math.floor(x.used * 100)}% full`,
            more: `${x.label ? `${x.label}, ` : ''}${bytes(Math.round(x.free))} of ${bytes(Math.round(x.size))} free${when}`,
            bad: x.used > 0.97,
          });
      const open = c.disks.filter(x => x.lock && !x.lock.ok),
        by = new Map<string, string[]>();
      for (const x of open) by.set(x.lock!.text, [...(by.get(x.lock!.text) ?? []), x.name]);
      for (const [text, names] of by)
        found.push({
          d,
          kind: 'encryption',
          text: `${names.join(' and ')} ${names.length > 1 ? text.replace(/^reports/, 'report') : text}`,
          more: when ? first(when.slice(2)) : undefined,
        });
      if (!c.disks.length) silent.disk.push({ d, why: 'The device reports no drives' });
      if (!c.disks.some(x => x.lock)) silent.encryption.push({ d, why: win ? 'The agent does not report it' : what });
    } else {
      const why = c ?? 'Not checked yet';
      silent.disk.push({ d, why });
      silent.encryption.push({ d, why });
    }
  }
  return { found, silent, mute };
}
