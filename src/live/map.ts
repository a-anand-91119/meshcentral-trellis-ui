import { dateTime, weekday } from '../format.ts';
import { eventText } from '../parts/library/messages.ts';
import type { Device, EventKind, Group, LogEvent, Os, Person } from '../data/types.ts';
import type { PowerCell, PowerDay, PowerPart, Section } from '../backend.ts';
import type { Msg } from './api.ts';

/* Turns MeshCentral's records into the shapes the pages use. Ids look like "node//Ab3$…". The last part is unique
   and safe in an address, so that is what the pages see; `domain` puts the full id back together. */
let domain = '';
export const setDomain = (d: string) => {
  domain = d;
};
export const tail = (id: string) => id.split('/').slice(2).join('/');
export const nodeId = (id: string) => `node/${domain}/${id}`;
export const meshId = (id: string) => `mesh/${domain}/${id}`;
/** Usernames can hold characters that do not belong in an address. People of another domain keep their full id: the same name can exist in both. */
export const userKey = (id: string) =>
  encodeURIComponent(id.split('/')[1] === domain ? tail(id) : id).replaceAll('-', '%2D');

const consentBits: [number, string][] = [
  [1, 'Desktop notify'],
  [8, 'Desktop prompt'],
  [64, 'Privacy bar'],
  [2, 'Terminal notify'],
  [16, 'Terminal prompt'],
  [4, 'Files notify'],
  [32, 'Files prompt'],
];
export const consentNames = (bits = 0) => consentBits.filter(([b]) => bits & b).map(([, n]) => n);

const windowsAgents = [1, 2, 3, 4, 21, 22, 34, 42, 43],
  macAgents = [16, 29, 10005],
  androidAgent = 14;
const osOf = (n: Msg): Os => {
  const a = n.agent?.id,
    s = String(n.osdesc ?? '');
  return windowsAgents.includes(a) || /windows/i.test(s)
    ? 'windows'
    : macAgents.includes(a) || /mac ?os/i.test(s)
      ? 'mac'
      : a === androidAgent || /android/i.test(s)
        ? 'android'
        : 'linux';
};
const place = (n: Msg): Device['at'] => {
  const raw = n.userloc ?? n.gpsloc ?? n.wifiloc ?? n.iploc,
    p = (Array.isArray(raw) ? raw : String(raw ?? '').split(',')).map(Number);
  return p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p[0] || p[1]) ? [p[1], p[0]] : undefined;
};
const kinds = { kvm: 'desktop', terminal: 'terminal', files: 'files', registry: 'registry' } as const;

/** Windows Server has no Security Center, so it answers "UNKNOWN". That says nothing about the device. */
const says = (v: unknown) => !!v && v !== 'UNKNOWN';
/** `old` keeps what other requests already filled in, such as hardware. */
export function toDevice(n: Msg, users: Record<string, string>, me: string, old?: Device): Device {
  const os = osOf(n),
    win = os === 'windows',
    online = !!((n.conn ?? 0) & 1),
    wsc = n.wsc ?? {},
    av = (Array.isArray(n.av) ? n.av : []).filter((x: Msg | null) => x?.product);
  const good = av.some((x: Msg) => x.enabled && x.updated),
    help = Object.values(n.sessions?.help ?? {})[0];
  const seenAt = n.lastconnect ?? old?.seenAt ?? n.agct,
    at = place(n);
  return {
    ...old,
    id: tail(n._id),
    name: n.name,
    group: tail(n.meshid ?? ''),
    os,
    osName: n.osdesc ?? { windows: 'Windows', linux: 'Linux', mac: 'macOS', android: 'Android' }[os],
    desc: n.desc ?? '',
    online,
    seen: online ? 0 : Infinity,
    seenAt: online ? undefined : seenAt,
    uptime: online && n.lastbootuptime ? Math.floor((Date.now() - n.lastbootuptime) / 36e5) : undefined,
    users: n.users ?? [],
    ip: n.defaultRouteIp ?? old?.ip ?? '',
    publicIp: n.ip ?? '',
    mac: old?.mac ?? '',
    tags: n.tags ?? [],
    amt: n.intelamt
      ? { version: String(n.intelamt.ver ?? ''), state: n.intelamt.state === 2 ? 'Activated' : 'Not activated' }
      : undefined,
    antivirus: !win
      ? 'n/a'
      : good || wsc.antiVirus === 'OK'
        ? 'ok'
        : av.length
          ? av.some((x: Msg) => x.enabled)
            ? 'out of date'
            : 'off'
          : says(wsc.antiVirus)
            ? 'off'
            : 'n/a',
    firewall: !win || !says(wsc.firewall) ? 'n/a' : wsc.firewall === 'OK' ? 'ok' : 'off',
    updates: !win || !says(wsc.autoUpdate) ? 'n/a' : wsc.autoUpdate === 'OK' ? 'ok' : 'pending',
    rebootPending: !!n.pendingReboot || Object.keys(n.pr ?? {}).length > 0,
    help:
      help === undefined ? undefined : typeof help === 'string' ? help : String((help as Msg)?.msg ?? 'Asked for help'),
    battery: typeof n.sessions?.battery?.level === 'number' ? n.sessions.battery.level : undefined,
    disks: old?.disks ?? [],
    watchers: Object.entries(kinds).flatMap(([k, kind]) =>
      Object.keys(n.sessions?.[k] ?? {})
        .filter(u => u !== me && !u.startsWith(me + '/'))
        .map(u => ({ user: users[u.split('/').slice(0, 3).join('/')] ?? tail(u), kind })),
    ),
    at,
    city: at && `${at[1].toFixed(1)}, ${at[0].toFixed(1)}`,
  };
}

const rightsText = (r: number) =>
  r === 0xffffffff
    ? 'Full administrator'
    : [
        [8, 'Remote control'],
        [1, 'Edit group'],
        [4, 'Edit devices'],
        [64, 'Wake'],
        [262144, 'Power'],
        [131072, 'Run commands'],
        [256, 'View only'],
      ]
        .filter(([b]) => r & Number(b))
        .map(([, n]) => n)
        .join(', ') || 'Listed only';
export const toGroup = (m: Msg, userGroups: Record<string, string>): Group => ({
  id: tail(m._id),
  name: m.name,
  desc: m.desc ?? '',
  type: m.mtype === 1 ? 'Intel AMT only' : m.mtype === 3 ? 'Local devices' : 'Agent',
  consent: consentNames(m.consent),
  members: Object.entries((m.links ?? {}) as Record<string, Msg>).map(([id, l]) => ({
    user: id.startsWith('user/') ? userKey(id) : (userGroups[id] ?? l.name ?? tail(id)),
    rights: rightsText(l.rights >>> 0),
  })),
});
export const toPerson = (u: Msg, sessions: Record<string, number>, userGroups: Record<string, string>): Person => ({
  id: userKey(u._id),
  name: u.realname || u.name,
  email: u.email ?? '',
  role: u.siteadmin === 0xffffffff ? 'Full administrator' : (u.siteadmin ?? 0) & 2 ? 'Manager' : 'User',
  groups: Object.keys(u.links ?? {})
    .filter(l => l.startsWith('ugrp/'))
    .map(l => userGroups[l] ?? tail(l)),
  online: !!sessions[u._id],
  seen: Infinity,
  seenAt: u.access ? u.access * 1000 : undefined,
  locked: !!((u.siteadmin ?? 0) & 32) && u.siteadmin !== 0xffffffff,
});

const kindOf = (e: Msg): EventKind => {
  const a = String(e.action ?? '');
  return a === 'manual'
    ? 'manual'
    : a === 'relaylog' || e.etype === 'relay'
      ? 'relay'
      : a === 'runcommands' || (a === 'agentlog' && /command/i.test(e.msg ?? ''))
        ? 'command'
        : /upload|batchupload/i.test(a) || (a === 'agentlog' && /^(up|down)load:/i.test(e.msg ?? ''))
          ? 'upload'
          : /^(remove|delete)/.test(a)
            ? 'remove'
            : e.etype === 'user' || e.etype === 'ugrp'
              ? 'account'
              : /^(add|create|change|mesh)/.test(a)
                ? 'change'
                : 'agent';
};
let serial = 0;
export const toEvent = (e: Msg): LogEvent | null =>
  (!e.msg && e.msgid == null) || !e.time
    ? null
    : {
        id: --serial,
        min: 0,
        at: Date.parse(e.time),
        kind: kindOf(e),
        user: e.userid ? userKey(e.userid) : e.username,
        device: e.nodeid ? tail(e.nodeid) : undefined,
        text: eventText(e),
      };

/** MeshCentral packs power history as state, start time, state, length, state, length… with times in seconds. */
export function toWeek(line: number[], known = 0): PowerDay[] {
  const spans: [number, number, number][] = [],
    now = Date.now();
  if (line.length > 1) {
    let t = line[1] * 1000;
    spans.push([0, t, line[0]]);
    for (let i = 2; i < line.length; i += 2) {
      const end = i + 1 < line.length ? t + line[i + 1] * 1000 : now;
      spans.push([t, end, line[i]]);
      t = end;
    }
  }
  const word = (p?: number): PowerCell =>
    p === 1 || p === 7 ? 'on' : p && p >= 2 && p <= 5 ? 'sleep' : p === 6 ? 'off' : 'off';
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - 6 + i);
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    const start = +day,
      long = +next - start,
      parts: PowerPart[] = [];
    // Nothing for what is still to come, or was before the server first met this device.
    for (const [a, b, p] of spans) {
      const from = Math.max(a, start, known),
        to = Math.min(b, +next, now),
        state = word(p),
        last = parts.at(-1);
      if (to <= from) continue;
      if (last?.state === state && last.to === from) {
        last.to = to;
        last.size = (to - last.from) / long;
      } else parts.push({ state, from, to, at: (from - start) / long, size: (to - from) / long });
    }
    return { name: weekday(day), parts };
  });
}

const gigabytes = (b: unknown) => (Number(b) ? `${Math.round(Number(b) / 2 ** 30)} GB` : undefined);
const date = (v: unknown) => dateTime(typeof v === 'string' || typeof v === 'number' ? v : undefined) || undefined;
const units = ['', 'K', 'M', 'G', 'T', 'P', 'E'];
/** The size of a volume in bytes. Linux gives plain numbers in KB. A Mac gives what "df" prints, such as "494G", in steps of 1000. */
export const volumeSize = (v: unknown) => {
  const m = /^([\d.]+)\s*([KMGTPE]?)i?B?$/i.exec(String(v ?? '').trim());
  return m ? Number(m[1]) * (m[2] ? 1000 ** units.indexOf(m[2].toUpperCase()) : 1024) : NaN;
};
const yes = (v: unknown) => (v === undefined || v === null ? undefined : v ? 'Yes' : 'No');

/** Facts the agent collected about the hardware, as panels, and as fields for the device itself. */
export function toDetails(
  n: Msg,
  hw: Msg,
  net: Msg | undefined,
  addr?: string,
): { sections: Section[]; patch: Partial<Device> } {
  const id: Msg = hw.identifiers ?? {},
    win: Msg | undefined = hw.windows,
    lin: Msg | undefined = hw.linux,
    mac: Msg | undefined = hw.darwin,
    tpm: Msg | undefined = hw.tpm,
    os: Msg = win?.osinfo ?? {};
  const sticks: Msg[] = (win?.memory ?? lin?.memory?.Memory_Device ?? mac?.memory ?? []).filter(
    (m: Msg) => m && m.Size !== 'No Module Installed',
  );
  const boot = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/.exec(os.LastBootUpTime ?? ''),
    clean = (s?: string) =>
      s
        ?.replace(/\((R|TM)\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
  const cpu = id.cpu_name === '-' ? undefined : clean(id.cpu_name),
    model =
      [
        id.chassis_manufacturer && !String(id.product_name).includes(id.chassis_manufacturer)
          ? id.chassis_manufacturer
          : '',
        id.product_name,
      ]
        .filter(Boolean)
        .join(' ') || id.board_name;
  const ram = win
    ? sticks.reduce((s, m) => s + Number(m.Capacity || 0), 0) / 2 ** 30
    : sticks.reduce((s, m) => {
        const v = /([\d.]+)\s*(MB|GB)/i.exec(m.Size ?? '');
        return s + (v ? Number(v[1]) / (/mb/i.test(v[2]) ? 1024 : 1) : 0);
      }, 0);
  const winDisks = Object.entries((win?.volumes ?? {}) as Record<string, Msg>)
    .filter(([, v]) => v.size && !v.cdrom)
    .map(([k, v]) => ({
      name: k + ':',
      ...(v.name ? { label: String(v.name) } : {}),
      size: v.size / 2 ** 30,
      used: 1 - (v.sizeremaining ?? 0) / v.size,
      encrypted: v.volumeStatus === 1 || v.volumeStatus === 'FullyEncrypted',
    }));
  const unixDisks = ((lin?.volumes ?? mac?.volumes ?? []) as Msg[])
    .filter(v => volumeSize(v.size) > 1e9 && (!mac || !/^\/System\/Volumes\/(?!Data$)/.test(v.mount_point)))
    .map(v => ({
      name: String(v.mount_point),
      size: volumeSize(v.size) / 2 ** 30,
      used: mac ? 1 - volumeSize(v.available) / volumeSize(v.size) : volumeSize(v.used) / volumeSize(v.size),
      encrypted: false,
    })); // the volumes of a Mac share their space
  const disks = winDisks.length
    ? winDisks
    : unixDisks.filter((v, i, all) => all.findIndex(x => x.name === v.name) === i).slice(0, 6);
  const cards = Object.entries((net?.netif2 ?? {}) as Record<string, Msg[]>).filter(
      ([k]) => k !== 'lo' && !/loopback/i.test(k),
    ),
    up = cards.find(([, a]) => a.some(x => x.gateway)) ?? cards[0];
  const battery: Msg[] = (Array.isArray(hw.battery) ? hw.battery : []).filter(Boolean);
  const all: Section[] = [
    {
      title: 'Operating system',
      rows: [
        ['Name', n.rname],
        ['Version', n.osdesc],
        ['Build', os.BuildRevision],
        ['Architecture', os.OSArchitecture ?? lin?.arch],
        ['Kernel', lin?.kernel_release],
        [
          'Started',
          boot
            ? `${boot[3]}/${boot[2]}/${boot[1]}, ${boot[4]}:${boot[5]}`
            : (date(lin?.LastBootUpTime) ?? (mac?.LastBootUpTime ? date(mac.LastBootUpTime * 1000) : undefined)),
        ],
        [os.PartOfDomain ? 'Domain' : 'Workgroup', os.Domain],
        ['Restart pending', n.pendingReboot ? 'Yes' : win ? 'No' : undefined],
      ],
    },
    {
      title: 'Mesh agent',
      rows: [
        ['Core', n.agent?.core],
        ['Compiled', hw.agentvers?.compileTime],
        ['First connected', date(n.firstconnect)],
        ['Last connected', date(n.agct)],
        ['Last address', addr],
        ['Runs as administrator', yes(n.agent?.root)],
      ],
    },
    {
      title: 'Processor and board',
      rows: [
        ['Processor', cpu],
        ['Sockets', id.cpu_sockets],
        ['Graphics', (Array.isArray(id.gpu_name) ? id.gpu_name.filter(Boolean).map(clean) : [id.gpu_name]).join(', ')],
        ['Board', [id.board_vendor, id.board_name].filter(Boolean).join(' ')],
        ['Board serial', id.board_serial],
      ],
    },
    {
      title: 'System and firmware',
      rows: [
        ['Model', model],
        ['Serial number', id.chassis_serial || id.bios_serial],
        ['Asset tag', id.chassis_assettag],
        ['Firmware', [id.bios_vendor, id.bios_version].filter(Boolean).join(' ')],
        ['Boot mode', id.bios_mode],
        [
          'TPM',
          tpm?.SpecVersion && `${parseFloat(tpm.SpecVersion).toFixed(1)}, ${tpm.IsEnabled ? 'enabled' : 'not enabled'}`,
        ],
      ],
    },
    {
      title: 'Memory',
      rows: sticks.map((m, i) => [
        m.BankLabel || m.DeviceLocator || m.Locator || `Slot ${i + 1}`,
        [
          win ? gigabytes(m.Capacity) : m.Size,
          m.Speed && (typeof m.Speed === 'number' || /^\d+$/.test(m.Speed) ? `${m.Speed} MHz` : m.Speed),
          m.PartNumber?.trim(),
        ]
          .filter(Boolean)
          .join(', '),
      ]),
    },
    {
      title: 'Storage',
      rows: [
        ...((id.storage_devices ?? []) as Msg[])
          .filter(s => s?.Size)
          .map((s): [string, string] => [
            s.Caption ?? s.Model,
            /^\d+$/.test(String(s.Size)) ? (gigabytes(s.Size) ?? '') : String(s.Size),
          ]),
        ...disks.map((v): [string, string] => [
          `Volume ${v.name}`,
          `${Math.round(v.size * v.used)} of ${Math.round(v.size)} GB used${win ? (v.encrypted ? ', encrypted' : ', reports no encryption') : ''}`,
        ]),
      ],
    },
    ...cards.map(([k, a]): Section => ({
      title: `Network, ${k}`,
      rows: [
        [
          'Address',
          a
            .filter(x => x.family === 'IPv4')
            .map(x => x.address)
            .join(', '),
        ],
        [
          'IPv6',
          a
            .filter(x => x.family === 'IPv6')
            .map(x => x.address)
            .join(', '),
        ],
        ['Gateway', a.find(x => x.gateway)?.gateway],
        ['MAC address', a[0]?.mac],
        ['Speed', a[0]?.speed ? `${a[0].speed / 1e9} Gbit/s` : undefined],
        ['State', a[0]?.status],
        [
          'DNS',
          a.find(x => x.dnsServers)?.dnsServers?.join?.(', ') ??
            (k === up?.[0] ? hw.network?.dns?.join(', ') : undefined),
        ],
      ],
    })),
    {
      title: 'Battery',
      rows: battery.flatMap((b): [string, string | number | undefined][] => [
        ['Charge', b.BatteryCharge && `${b.BatteryCharge}%`],
        ['Health', b.Health && `${b.Health}%`],
        ['Cycles', b.CycleCount],
        ['Charging', yes(b.Charging)],
      ]),
    },
  ];
  const v4 = up?.[1].find(x => x.family === 'IPv4');
  return {
    sections: all
      .map(s => ({ ...s, rows: s.rows.filter(r => r[1] !== undefined && r[1] !== null && r[1] !== '') }))
      .filter(s => s.rows.length),
    patch: {
      model,
      serial: id.chassis_serial || id.bios_serial || undefined,
      cpu,
      ...(ram ? { ram: Math.round(ram) } : {}),
      disks,
      ...(v4 ? { ip: v4.address, mac: v4.mac } : {}),
    },
  };
}
