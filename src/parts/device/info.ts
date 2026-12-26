/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { dateOnly, dateTime } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import type { Block, Check, Info, May, Row, Spot, Tab } from './api.ts';
/** Windows writes 20171016000000.000000+000, firmware itself writes 10/16/2017. */
const firmwareDate = (v: unknown) => {
  const t = String(v ?? ''),
    w = /^(\d{4})(\d\d)(\d\d)\d{6}\./.exec(t),
    f = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(t),
    [y, m, d] = w ? [w[1], w[2], w[3]] : f ? [f[3], f[1], f[2]] : [];
  return y ? dateOnly(new Date(Number(y), Number(m) - 1, Number(d))) : v;
};

/* Turns the server's records into what the device page shows. No requests and no interface code here, so the sample
   build uses it with invented records and both look the same. */

const FULL = 0xffffffff;
const agents = [
  'Unknown',
  'Windows 32-bit console',
  'Windows 64-bit console',
  'Windows 32-bit service',
  'Windows 64-bit service',
  'Linux 32-bit',
  'Linux 64-bit',
  'MIPS',
  'XENx86',
  'Android',
  'Linux ARM',
  'macOS x86 32-bit',
  'Android x86',
  'PogoPlug ARM',
  'Android',
  'Linux Poky x86 32-bit',
  'macOS x86 64-bit',
  'ChromeOS',
  'Linux Poky x86 64-bit',
  'Linux x86 32-bit without desktop',
  'Linux x86 64-bit without desktop',
  'Windows MinCore console',
  'Windows MinCore service',
  'NodeJS',
  'ARM Linaro',
  'ARMv6 or ARMv7',
  'ARMv8 64-bit',
  'ARMv6 or ARMv7 without desktop',
  'MIPS24KC (OpenWRT)',
  'Apple silicon',
  'FreeBSD x86-64',
  'Unknown',
  'Linux ARM 64-bit',
  'Alpine Linux x86 64-bit (MUSL)',
  'Assistant (Windows)',
  'Armada370 ARM32/HF',
  'OpenWRT x86-64',
  'OpenBSD x86-64',
  'Unknown',
  'Unknown',
  'MIPSEL24KC (OpenWRT)',
  'ARMADA/CORTEX-A53/MUSL (OpenWRT)',
  'Windows ARM 64-bit console',
  'Windows ARM 64-bit service',
  'ARMVIRT32 (OpenWRT)',
  'RISC-V 64-bit',
  'Apple iOS',
];
const localKinds: Record<number, string> = { 4: 'Windows', 6: 'Linux', 29: 'macOS' };
export const isWindows = (n: Msg) => [1, 2, 3, 4, 21, 22, 34, 42, 43].includes(n.agent?.id);
/* The server sorts agents differently for each job. These lists are the ones in meshuser.js (runcommands) and webserver.js (uploadfilebatch.ashx).
   Windows agents that are only missing in the first list are offered no shell at all: the server refuses the Windows ones, the agent the other. */
const runsWindows = [1, 2, 3, 4, 42, 43],
  uploadsWindows = [1, 2, 3, 4, 34];
const powers = [
  '',
  'On',
  'Asleep',
  'Asleep',
  'Deep sleep',
  'Hibernating',
  'Off',
  'Present, power state unknown',
  'Off',
];

export interface Around {
  rights: number;
  /** The "serverinfo" message, the signed-in account, all device groups, and names by full user id. */
  server: Msg;
  me: Msg;
  meshes: Msg[];
  names: Record<string, string>;
  webRelay: boolean;
}
const kinds: [key: string, label: string][] = [
  ['kvm', 'Desktop'],
  ['multidesk', 'Desktop'],
  ['terminal', 'Terminal'],
  ['files', 'Files'],
  ['registry', 'Registry'],
  ['tcp', 'TCP routing'],
  ['udp', 'UDP routing'],
];
const spotKinds: [key: string, from: Spot['from'], label: string][] = [
  ['userloc', 'typed', 'Set by hand'],
  ['gpsloc', 'gps', 'GPS'],
  ['wifiloc', 'wifi', 'Wi-Fi'],
  ['iploc', 'address', 'Public address'],
];
const wait = (s: number) =>
  s < 60
    ? `${Math.floor(s)} s`
    : s < 3600
      ? `${Math.floor(s / 60)} min`
      : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
export { wait };
const guestName = (part?: string) => {
  if (!part?.startsWith('guest:')) return '';
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(part.slice(6)), c => c.charCodeAt(0)));
  } catch {
    return 'guest';
  }
};

export function toInfo(n: Msg, a: Around): Info {
  const r = a.rights >>> 0,
    all = r === FULL,
    has = (bit: number) => (r & bit) >>> 0 !== 0,
    not = (bit: number) => all || !has(bit);
  const f1 = (bit: number) => ((a.server.features ?? 0) & bit) >>> 0 !== 0,
    f2 = (bit: number) => ((a.server.features2 ?? 0) & bit) >>> 0 !== 0,
    f3 = (bit: number) => ((a.server.features3 ?? 0) & bit) >>> 0 !== 0;
  const mesh = a.meshes.find(m => m._id === n.meshid) ?? {},
    kind = (n.mtype ?? mesh.mtype ?? 2) as Info['kind'],
    conn = Number(n.conn ?? 0),
    up = (conn & 1) !== 0,
    win = isWindows(n),
    ag: Msg | undefined = n.agent,
    id = ag?.id as number | undefined;
  const phone = id === 14 || id === 46,
    assistant = id === 34,
    caps = kind === 3 && ag && id! > 4 && f2(0x200) ? 6 : (ag?.caps as number | undefined),
    able = (bit: number) => !!ag && (caps == null || (caps & bit) !== 0);
  const amt: Msg | undefined = n.intelamt,
    amtOn = amt?.state === 2,
    siteAll = (a.me.siteadmin ?? 0) >>> 0 === FULL,
    tools = siteAll || !((a.me.siteadmin ?? 0) & 128),
    remote = has(8),
    reachable = up || kind === 3,
    push = n.pmt === 1;

  const reach: Info['reach'] = [];
  if (up)
    reach.push(
      kind === 4
        ? { label: n.porttype === 'PDU' ? 'Switch port connected' : 'IP-KVM port connected', hint: '' }
        : { label: 'Agent', hint: 'The agent is connected and ready' },
    );
  if (conn & 2)
    reach.push({ label: 'Intel AMT, dialled in', hint: 'Intel AMT keeps its own connection to the server (CIRA)' });
  else if (conn & 4) reach.push({ label: 'Intel AMT on the network', hint: 'The server can reach Intel AMT directly' });
  if (conn & 8) reach.push({ label: 'Through another agent', hint: 'Reached with another agent as relay' });
  if (conn & 16) reach.push({ label: 'MQTT', hint: 'The MQTT connection is open' });

  const checks: Check[] = [],
    ok = (label: string, v: unknown, good: string, bad: string) => {
      if (v != null && v !== 'UNKNOWN')
        checks.push(v === 'OK' || v === true ? { label, text: good, tone: 'ok' } : { label, text: bad, tone: 'bad' });
    };
  for (const w of [n.wsc, n.lsc] as (Msg | undefined)[])
    if (w) {
      ok('Antivirus', w.antiVirus, 'On', 'Needs attention');
      ok('Updates', w.autoUpdate, 'On', 'Needs attention');
      ok('Firewall', w.firewall, 'On', 'Off');
    }
  if (n.defender) {
    ok('Defender real-time protection', n.defender.RealTimeProtection, 'On', 'Off');
    ok('Defender tamper protection', n.defender.TamperProtected, 'On', 'Off');
    if (n.defender.AntivirusSignatureVersion != null)
      checks.push({ label: 'Defender signatures', text: String(n.defender.AntivirusSignatureVersion), tone: 'ok' });
  }
  for (const v of Object.values((n.av ?? {}) as Record<string, Msg | null>))
    if (v?.product)
      checks.push({
        label: String(v.product),
        text: v.enabled !== true ? 'Off' : v.updated !== true ? 'Out of date' : 'On, up to date',
        tone: v.enabled !== true ? 'bad' : v.updated !== true ? 'warn' : 'ok',
      });

  const open = kinds.flatMap(([k, label]) =>
    k === 'kvm' && n.sessions?.multidesk != null
      ? []
      : Object.entries((n.sessions?.[k] ?? {}) as Record<string, number>).map(([who, count]) => {
          const parts = who.split('/'),
            user = parts.slice(0, 3).join('/'),
            guest = guestName(parts[3]),
            known = who.startsWith('user/');
          return {
            kind: k,
            label,
            user: who,
            name: !known ? 'Device is busy' : (a.names[user] ?? parts[2]) + (guest ? `, guest ${guest}` : ''),
            count: Number(count) || 1,
            mayEnd: known && k !== 'registry' && (all || who === a.me._id),
          };
        }),
  );
  const spots = spotKinds.flatMap(([k, from, label]): Spot[] => {
    const v = (Array.isArray(n[k]) ? n[k] : String(n[k] ?? '').split(',')).map(Number),
      [lat, lon, t] = v;
    return v.length >= 2 && Math.abs(lat) < 90 && Math.abs(lon) < 180 && (lat || lon)
      ? [{ from, label, lat, lon, at: t ? t * 1000 : undefined }]
      : [];
  });

  const bits = (a.me.notify?.[n._id] ?? 0) as number,
    notify = [
      bits & 2 && 'Connects',
      bits & 4 && 'Disconnects',
      amt && bits & 8 && 'Intel AMT',
      f2(0x4000) && a.me.emailVerified && bits & 112 && 'By email',
      a.me.msghandle && f2(0x2000000) && bits & 896 && 'By message',
    ].filter(Boolean) as string[];
  const talk = up && has(0x4000) && (remote || has(0x100)),
    control = remote && not(0x100),
    notPhone = !phone && !assistant;
  const may: May = {
    full: all,
    edit: has(4),
    rename: has(4) && (!mesh.flags || !(mesh.flags & 2) || !!(mesh.flags & 16)),
    consent: has(4) && !phone && kind !== 3 && !!ag,
    move: has(1) && kind !== 4,
    remove: has(0x8000),
    uninstall: has(0x8000) && up && kind === 2,
    wake: has(0x40) && kind < 3 && !assistant,
    reset: has(0x40000) && conn !== 0 && kind < 3 && !assistant,
    amtPower: !!amt && amtOn && (conn & 6) !== 0 && not(0x800) && kind < 3,
    amtRecover: all && parseInt(amt?.ver ?? '0') >= 15,
    phone: phone && up && all,
    run: kind === 2 && up && has(0x20000) && (!win || runsWindows.includes(id!)),
    shellConsole: kind === 2 && up && (r & 24) === 24,
    message: kind !== 4 && talk,
    push: kind !== 4 && push && f2(2) && has(0x4000),
    chat: kind !== 4 && ((talk && remote) || (push && f2(2))),
    openUrl: kind === 2 && up && control,
    notes: has(0x80),
    event: r !== 0,
    control,
    onlyView: !all && has(0x100),
    noDesktop: !not(0x10000),
    noTerminal: !not(0x200),
    noFiles: !not(0x400),
    share:
      kind !== 4 && a.server.guestdevicesharing !== false && able(3) && up && remote && has(0x80000) && not(0x1000),
    console: has(16) && remote && able(8) && kind === 2,
    core: has(16) && kind === 2 && !!ag && (caps == null || (caps & 16) !== 0),
    coreFile: all && !a.server.domain,
    upload: kind === 2 && up && remote && not(0x400) && able(4),
    uninstallApps: all,
    details: has(0x100000) && kind < 3,
    location: f1(0x8000),
    relay: a.webRelay && reachable && !!ag && remote && notPhone,
    router: reachable && !!ag && remote && notPhone,
    meshCmd: tools && not(0x200) && remote && !!ag && notPhone,
    mqtt: (conn & 16) !== 0 && r !== 0,
    mqttLogin: all && f1(0x400000) && notPhone && kind < 3,
    pushConsole: push && f2(4) && all,
    kvm: kind === 4 && up && n.porttype !== 'PDU' && remote,
    portOn: kind === 4 && up && n.porttype === 'PDU' && n.pwr === 8 && has(0x40),
    portOff: kind === 4 && up && n.porttype === 'PDU' && n.pwr === 1 && has(0x40000),
  };
  const amtDesk = !!amt && (typeof amt.sku !== 'number' || (amt.sku & 8) !== 0),
    tabs: Tab[] = [];
  if (
    not(0x10000) &&
    (remote || has(0x100)) &&
    ((!ag && amtDesk) || (ag && kind !== 3 && ((caps ?? 1) & 1 || amtOn)) || (kind === 3 && !!ag))
  )
    tabs.push('desktop');
  if (not(0x200) && remote && ((ag && ((caps ?? 2) & 2 || amtOn)) || (!ag && amtDesk)) && !(kind === 3 && win))
    tabs.push('terminal');
  if (not(0x400) && remote && ag && (caps ?? 4) & 4 && !(kind === 3 && win)) tabs.push('files');
  if (kind === 2 && win && remote && not(0x400000)) tabs.push('registry');
  if (kind === 2 && ag && id !== 46 && remote && not(0x800000)) tabs.push('software');
  if (may.console && !phone && !assistant) tabs.push('tools');
  if (may.details) tabs.push('details');
  if (amt && (amtOn || conn & 2) && remote && not(0x800)) tabs.push('amt');
  if (may.console) tabs.push('console');

  const amtState =
    amt &&
    (amt.state === 2
      ? `Active${amt.flags & 2 ? ', client control' : amt.flags & 4 ? ', admin control' : ''}`
      : amt.state === 0 || amt.state === 1
        ? 'Not active'
        : 'State unknown');
  const noLogin =
    amtOn &&
    (!amt!.user
      ? 'No sign-in stored'
      : f2(1) && amt!.warn & 8
        ? 'Trying the sign-in'
        : f2(1) && amt!.warn & 1
          ? 'The stored sign-in is wrong'
          : undefined);
  const battery = n.sessions?.battery,
    upn = f3(2),
    pr = n.pr
      ? Object.values(n.pr as Record<string, unknown>)
          .map(String)
          .filter(Boolean)
          .join(', ')
      : '';
  return {
    id: String(n._id).split('/').slice(2).join('/'),
    full: n._id,
    name: n.name,
    kind,
    windows: win,
    shells: win ? (runsWindows.includes(id!) ? [1, 2, 4] : [4]) : [3, 4],
    winUpload: uploadsWindows.includes(id!),
    can: {
      desktop: !!ag && ((caps ?? 0) & 1) !== 0,
      terminal: !!ag && ((caps ?? 0) & 2) !== 0,
      files: !!ag && ((caps ?? 0) & 4) !== 0,
    },
    conn,
    reach,
    tabs,
    may,
    checks,
    open,
    spots,
    notify,
    agent:
      ag && id != null
        ? {
            id,
            type:
              kind === 3
                ? (localKinds[id] ?? 'Unknown')
                : phone
                  ? String(ag.core ?? agents[id])
                  : (agents[id] ?? agents[0]) + (ag.ver ? ` v${ag.ver}` : ''),
            core: phone || kind === 3 ? undefined : ag.core,
            restricted: ag.root === false && up,
            tag: ag.tag,
          }
        : undefined,
    power: n.pwr ? (powers[n.pwr] ?? '') : '',
    group: String(n.meshid ?? '')
      .split('/')
      .slice(2)
      .join('/'),
    rname: n.rname && n.rname !== n.name ? n.rname : undefined,
    host: (!f1(1) && kind !== 4) || kind === 3 ? (n.host ?? '') : undefined,
    desc: n.desc ?? '',
    icon: Number(n.icon) || 1,
    tags: n.tags ?? [],
    port: kind === 4 ? { number: n.portnum?.toString(), type: n.porttype } : undefined,
    amt: amt
      ? {
          name:
            typeof amt.sku === 'number'
              ? amt.sku & 8
                ? 'Intel AMT'
                : amt.sku & 16
                  ? 'Intel Standard Manageability'
                  : 'Intel ME'
              : 'Intel AMT',
          text: [amtState, amt.ver && `version ${amt.ver}`].filter(Boolean).join(', '),
          tls: amt.tls === 1,
          warn: noLogin || undefined,
          tag: ag?.tag == null ? amt.tag : undefined,
        }
      : undefined,
    os: n.osdesc,
    reboot: pr || undefined,
    users: ((n.users ?? []) as string[]).map((u, i) => {
      const other = n.upnusers?.[i];
      return {
        name: upn && other ? other : u,
        other: other && other !== u ? (upn ? u : other) : undefined,
        locked: (n.lusers ?? []).includes(u),
      };
    }),
    idle: n.idletime && n.idletime !== -1 ? n.idletime : undefined,
    consent: n.consent ?? 0,
    consentAll: (a.server.consent ?? 0) | (mesh.consent ?? 0),
    consentApplies: !!ag && !phone && kind !== 3,
    web: { http: n.httpport ?? 80, https: n.httpsport ?? 443 },
    relayFor: a.meshes
      .filter(m => m.relayid === n._id)
      .map(m => ({ id: String(m._id).split('/').slice(2).join('/'), name: m.name })),
    lastSeen: conn ? undefined : n.lastconnect,
    firstSeen: n.firstconnect,
    battery:
      typeof battery?.level === 'number' && battery.level >= 0 && battery.level <= 100
        ? { level: battery.level, plugged: battery.state === 'ac' }
        : undefined,
    help: Object.entries((n.sessions?.help ?? {}) as Record<string, unknown>).map(([app, text]) => ({
      app,
      text: typeof text === 'string' ? text : String((text as Msg)?.msg ?? ''),
    })),
    messages: Object.entries((n.sessions?.msg ?? {}) as Record<string, Msg>).map(([k, m]) => ({
      text: typeof m?.msg === 'string' ? m.msg : k,
      tone: 'info' as const,
    })),
  };
}

/* The Details tab */
const when = (v: unknown) => dateTime(typeof v === 'number' || typeof v === 'string' ? v : undefined) || undefined;
const sized = (n: unknown, step = 0) => {
  const u = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let v = Number(n),
    i = step;
  if (!Number.isFinite(v)) return n == null ? undefined : String(n);
  while (Math.abs(v) >= 1024 && i < 5) {
    v /= 1024;
    i++;
  }
  return `${v % 1 && v < 100 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
};
const speed = (b: number) =>
  b < 1e6
    ? `${Math.round(b / 1e3)} Kbit/s`
    : b < 1e9
      ? `${Math.round(b / 1e6)} Mbit/s`
      : `${+(b / 1e9).toFixed(1)} Gbit/s`;
const yes = (v: unknown) => (v == null ? undefined : v ? 'Yes' : 'No');
const tidy = (v: unknown) =>
  v == null
    ? undefined
    : String(v)
        .replace(/\((R|TM)\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
const domains = ['', 'Azure AD', 'On-premises AD', 'Hybrid AD', 'Microsoft account'];
const ciphers = [
  '',
  'AES-128 with diffuser',
  'AES-256 with diffuser',
  'AES-128',
  'AES-256',
  'hardware encryption',
  'XTS-AES-128',
  'XTS-AES-256',
];
const drives = ['Unknown', 'No root folder', 'Removable disk', 'Local disk', 'Network drive', 'Disc', 'RAM disk'];
const locks = ['', 'Fully encrypted', 'Encrypting', 'Decrypting', 'Encryption paused', 'Decryption paused'];
type Loose = [label: string, value: unknown, extra?: Partial<Row>];
const byText = (k: string) => (x: Msg, y: Msg) =>
  String(x[k] ?? '').localeCompare(String(y[k] ?? ''), undefined, { numeric: true });

export function toBlocks(n: Msg, hw: Msg, net: Msg, info: Info, last?: { addr?: string; time?: number }): Block[] {
  const out: Block[] = [],
    rows = (list: Loose[]): Row[] =>
      list
        .filter(r => r[1] !== undefined && r[1] !== null && r[1] !== '')
        .map(([label, value, extra]) => ({ label, value: String(value), ...extra }));
  const add = (title: string, ...parts: { name?: string; rows: Loose[] }[]) => {
    const p = parts.map(x => ({ name: x.name, rows: rows(x.rows) })).filter(x => x.rows.length || x.name);
    if (p.length) out.push({ title, parts: p });
  };
  const w: Msg = hw.windows ?? {},
    l: Msg = hw.linux ?? {},
    m: Msg = hw.darwin ?? {},
    os: Msg = w.osinfo ?? {},
    id: Msg = hw.identifiers ?? {},
    boot = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/.exec(String(os.LastBootUpTime ?? ''));
  const arch = os.OSArchitecture ?? l.arch,
    up = (info.conn & 1) !== 0,
    addr = String(last?.addr ?? n.lastaddr ?? '').replace(/^\[?(.*?)\]?:\d+$/, '$1');
  add('Operating system', {
    rows: [
      ['Name', n.rname],
      ['Description', os.Description],
      ['Version', n.osdesc],
      ['Build', os.BuildRevision ?? os.BuildNumber],
      ['Architecture', /^64|x86_64|amd64/.test(arch) ? '64-bit' : /^32|^i[56]86$|^x86$/.test(arch) ? '32-bit' : arch],
      [
        'Last started',
        boot
          ? when(+new Date(+boot[1], +boot[2] - 1, +boot[3], +boot[4], +boot[5]))
          : (when(l.LastBootUpTime) ?? (m.LastBootUpTime ? when(m.LastBootUpTime * 1000) : when(n.lastbootuptime))),
      ],
      [os.PartOfDomain ? 'Domain' : 'Workgroup', os.Domain],
      ['Domain state', os.DomainState > 0 ? (domains[os.DomainState] ?? 'Unknown') : undefined],
      ['Kernel release', l.kernel_release],
      ['Kernel build', l.kernel_build],
      ['Restart pending', info.reboot],
    ],
  });
  if (info.agent)
    add('Agent', {
      rows: [
        ['Type', info.agent.type],
        ['Core', info.agent.core],
        ['Device id', info.id],
        ['First connected', when(n.firstconnect)],
        ['Last connected', up ? 'Connected now' : when(last?.time ?? n.lastconnect)],
        ['Last address', addr],
        ['Compiled', when(hw.agentvers?.compileTime) ?? hw.agentvers?.compileTime],
        ['OpenSSL', hw.agentvers?.openssl],
        ['Details last changed', when(hw.time)],
      ],
    });
  const mob: Msg = hw.mobile ?? {};
  add('Mobile device', {
    rows: [
      ['Model', mob.brand && mob.model ? `${mob.brand}, ${mob.model}` : undefined],
      ['Device', mob.device],
      ['Bootloader', mob.bootloader],
      ['Identifier', mob.id],
      ['Hostname', mob.host],
      [
        'Android version',
        mob.androidapi && mob.androidrelease ? `${mob.androidrelease}, API level ${mob.androidapi}` : undefined,
      ],
    ],
  });

  const cards: { name?: string; rows: Loose[] }[] = [];
  if (net.netif) {
    const macs = new Map<string, Msg[]>();
    for (const c of Object.values(net.netif as Record<string, Msg>))
      if (typeof c?.mac === 'string') macs.set(c.mac, [...(macs.get(c.mac) ?? []), c]);
    for (const [mac, list] of macs)
      cards.push({
        name: [list[0].name, list[0].dnssuffix].filter(Boolean).join(', '),
        rows: [
          ['Description', tidy(list[0].desc)],
          ['MAC address', mac],
          ['Gateway MAC', list[0].gatewaymac],
          ...list.flatMap((c): Loose[] => [
            ['IPv4 address', c.v4addr],
            ['Mask', c.v4mask],
            ['Gateway', c.v4gateway],
          ]),
        ],
      });
  }
  for (const [name, list] of Object.entries((net.netif2 ?? {}) as Record<string, Msg[]>)) {
    if (!Array.isArray(list) || !list[0] || String(list[0].mac ?? '').startsWith('00:00:00:00')) continue;
    const c = list[0];
    cards.push({
      name: [name, c.fqdn].filter(Boolean).join(', '),
      rows: [
        ['Description', tidy(c.desc)],
        ['MAC address', c.mac],
        ['Gateway MAC', c.gatewaymac],
        ['Speed', typeof c.speed === 'number' && c.speed > 0 && c.speed < 9e18 ? speed(c.speed) : undefined],
        ['State', c.status],
        ...list.filter(Boolean).flatMap((x): Loose[] => [
          [`${x.family ?? 'IP'} address`, x.address],
          ['Mask', x.netmask],
          ['Gateway', x.gateway],
        ]),
      ],
    });
  }
  if (Array.isArray(hw.network?.dns)) cards.push({ rows: [['DNS servers', hw.network.dns.join(', ')]] });
  add('Network', ...cards);

  const amt: Msg | undefined = n.intelamt;
  if (amt)
    add(info.amt?.name ?? 'Intel AMT', {
      rows: [
        ['Version', amt.ver ?? 'Unknown'],
        [
          'State',
          ({ 0: 'Not active', 1: 'Ready to activate', 2: 'Active' } as Record<number, string>)[amt.state] ?? 'Unknown',
        ],
        [
          'Mode',
          amt.state === 2
            ? amt.flags & 2
              ? 'Client control (CCM)'
              : amt.flags & 4
                ? 'Admin control (ACM)'
                : undefined
            : undefined,
        ],
        ['Security', amt.tls === 1 ? 'TLS is on' : 'TLS is off'],
        ['Sign-in', !amt.user || (amt.warn ?? 0) & 9 ? 'Not known to the server' : 'Known to the server'],
      ],
    });
  add('Firmware', {
    rows: [
      ['Vendor', id.bios_vendor],
      ['Version', id.bios_version],
      ['Date', firmwareDate(id.bios_date)],
      ['Serial number', id.bios_serial],
      ['Mode', id.bios_mode],
    ],
  });
  add('Board and processor', {
    rows: [
      ['Vendor', id.board_vendor],
      ['Name', id.board_name],
      ['Serial number', id.board_serial],
      ['Version', id.board_version],
      ['Identifier', id.product_uuid],
      ['Processor', id.cpu_name === '-' ? undefined : tidy(id.cpu_name)],
      ['Sockets', id.cpu_sockets],
      ...(Array.isArray(id.gpu_name) ? id.gpu_name : [id.gpu_name])
        .filter(Boolean)
        .map((g: unknown): Loose => ['Graphics', tidy(g)]),
    ],
  });
  add('System', {
    rows: [
      ['Manufacturer', id.chassis_manufacturer],
      ['Product', id.product_name],
      ['Serial number', id.chassis_serial],
      ['Asset tag', id.chassis_assettag],
    ],
  });
  const tpm: Msg = hw.tpm ?? {};
  add('Security chip (TPM)', {
    rows: [
      ['Specification', tpm.SpecVersion && parseFloat(tpm.SpecVersion).toFixed(1)],
      ['Manufacturer id', tpm.ManufacturerId],
      ['Manufacturer version', tpm.ManufacturerVersion],
      ['Activated', yes(tpm.IsActivated)],
      ['Enabled', yes(tpm.IsEnabled)],
      ['Owned', yes(tpm.IsOwned)],
    ],
  });
  add(
    'Battery',
    ...(Object.values(hw.battery ?? {}) as Msg[]).filter(Boolean).map(b => ({
      name: b.DeviceName ?? 'Battery',
      rows: [
        ['Charge', b.BatteryCharge && `${b.BatteryCharge}%`],
        ['Health', b.Health && `${b.Health}%`],
        ['Cycles', b.CycleCount],
        ['Charging', yes(b.Charging)],
        ['Discharging', yes(b.Discharging)],
        ['Time left', b.EstimatedRuntime && `${Math.floor(b.EstimatedRuntime / 60)} min`],
        ['Remaining', b.RemainingCapacity && `${b.RemainingCapacity} mWh`],
        ['Full charge', b.FullChargedCapacity && `${b.FullChargedCapacity} mWh`],
        ['Designed for', b.DesignedCapacity && `${b.DesignedCapacity} mWh`],
        ['Charge rate', b.ChargeRate && `${b.ChargeRate} mW`],
        ['Discharge rate', b.DischargeRate && `${b.DischargeRate} mW`],
        ['Voltage', b.Voltage && `${b.Voltage / 1000} V`],
        ['Chemistry', b.Chemistry],
        ['Manufacturer', b.ManufactureName],
        ['Made on', b.ManufactureDate],
        ['Serial number', b.SerialNumber],
      ] as Loose[],
    })),
  );

  const maker = (x: Msg, bad: string) =>
    [x.Manufacturer && x.Manufacturer !== bad ? String(x.Manufacturer).trim() : '', String(x.PartNumber ?? '').trim()]
      .filter(Boolean)
      .join(', ');
  const sticks = [
    ...((w.memory ?? []) as Msg[])
      .filter(Boolean)
      .sort(byText('BankLabel'))
      .map(x => ({
        name: x.BankLabel || x.DeviceLocator || 'Slot',
        rows: [
          ['Size', x.Capacity && sized(x.Capacity)],
          ['Speed', x.Speed && `${x.Speed} MHz`],
          ['Part', maker(x, 'Undefined')],
        ] as Loose[],
      })),
    ...[
      ...((l.memory?.Memory_Device ?? []) as Msg[]).filter(Boolean).sort(byText('Locator')),
      ...((m.memory ?? []) as Msg[]),
    ]
      .filter(x => x?.Size && x.Size !== 'No Module Installed')
      .map(x => ({
        name: x.Locator ?? x.DeviceLocator ?? 'Slot',
        rows: [
          ['Size', x.Size],
          ['Speed', x.Speed],
          ['Part', maker(x, 'Undefined')],
        ] as Loose[],
      })),
  ];
  add('Memory', ...sticks);
  add(
    'Storage',
    ...((id.storage_devices ?? []) as (Msg | null)[])
      .filter((x): x is Msg => !!x?.Size)
      .sort(byText('Caption'))
      .map(x => ({
        name: x.Caption ?? x.Model,
        rows: [
          ['Model', x.Model !== x.Caption ? x.Model : undefined],
          ['Size', /^\d+$/.test(String(x.Size)) ? sized(x.Size) : x.Size],
          ['Status', ((w.drives ?? []) as Msg[]).find?.(y => y?.Model === x.Model)?.Status],
        ] as Loose[],
      })),
  );

  const kindOf = (v: Msg) =>
    [v.dType != null ? (drives[v.dType] ?? 'Unknown') : v.removable ? 'Removable' : v.cdrom ? 'Disc' : '', v.type]
      .filter(Boolean)
      .join(', ');
  const vols: { name?: string; rows: Loose[] }[] = Object.entries((w.volumes ?? {}) as Record<string, Msg>).map(
    ([k, v]) => {
      const key =
        v.recoveryPassword ||
        (v.identifier && w.bitlocker?.[v.identifier]?.rp) ||
        (v.lastKnownIdentifier === v.identifier && v.lastKnownRecoveryPassword) ||
        '';
      const lock =
        v.protectionStatus || v.volumeStatus
          ? [
              typeof v.volumeStatus === 'string'
                ? v.volumeStatus
                    .replace(/([a-z])([A-Z])/g, '$1 $2')
                    .toLowerCase()
                    .replace(/^./, c => c.toUpperCase())
                : v.protectionStatus === 2
                  ? 'Locked'
                  : locks[v.volumeStatus] || 'Unknown',
              ciphers[v.encryptionMethod],
            ]
              .filter(Boolean)
              .join(', ')
          : undefined;
      return {
        name: `${k}:${v.name ? ` ${v.name}` : ''}`,
        rows: [
          ['Size', v.size && sized(v.size)],
          ['Free', v.sizeremaining && sized(v.sizeremaining)],
          ['File system', kindOf(v)],
          ['BitLocker', lock],
          ['BitLocker identifier', lock && v.identifier],
          [
            'Recovery password',
            lock && v.identifier
              ? key
                ? 'Stored on the server'
                : 'Not stored, a PIN, key or file is used'
              : undefined,
            key ? { secret: key } : undefined,
          ],
        ],
      };
    },
  );
  for (const v of (l.volumes ?? []) as Msg[])
    if (v?.mount_point && !String(v.mount_point).startsWith('/var/lib/docker/overlay2'))
      vols.push({
        name: v.mount_point,
        rows: [
          ['Size', v.size && sized(v.size, 1)],
          ['Free', v.available && sized(v.available, 1)],
          ['File system', kindOf(v)],
        ],
      });
  for (const v of (m.volumes ?? []) as Msg[])
    if (v?.mount_point && !String(v.mount_point).startsWith('/var/lib/docker/overlay2'))
      vols.push({
        name: v.mount_point,
        rows: [
          ['Size', v.size],
          ['Free', v.available],
          ['File system', kindOf(v)],
        ],
      });
  add('Volumes', ...vols);
  return out;
}

/* Process and service details, for the dialogs the desktop tools share. */
const camel = (o: Msg): Msg =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k[0].toLowerCase() + k.slice(1), v]));
export function processRows(value: unknown): [string, string][] {
  if (!value || typeof value !== 'object') return [];
  const p = camel(value as Msg),
    [dom, user] = String(p.userName ?? '').includes('\\') ? String(p.userName).split('\\') : ['', p.userName],
    sec = (v: unknown) => v && `${v} s`,
    mem = (v: unknown) => v && sized(v);
  return (
    [
      ['Name', p.processName],
      ['Computer', p.machineName],
      ['Command line', p.cmd ?? p.path],
      ['Window title', p.mainWindowTitle],
      ['User', p.processUser ?? user],
      ['Domain', p.processDomain ?? dom],
      ['Started', p.startTime && (when(p.startTime) ?? p.startTime)],
      ['Priority boost', p.priorityBoostEnabled && 'On'],
      ['Session', p.sessionId],
      ['Handles', p.handleCount],
      ['Processor time, system', sec(p.privilegedProcessorTime)],
      ['Processor time, total', sec(p.totalProcessorTime)],
      ['Processor time, user', sec(p.userProcessorTime)],
      ['Non-paged memory', mem(p.nonpagedSystemMemorySize)],
      ['Paged memory', mem(p.pagedMemorySize)],
      ['Private memory', mem(p.privateMemorySize)],
      ['Virtual memory', mem(p.virtualMemorySize)],
      ['Working set', mem(p.workingSet)],
      ['Peak working set', mem(p.peakWorkingSet)],
      ['Peak paged memory', mem(p.peakPagedMemorySize)],
      ['Peak virtual memory', mem(p.peakVirtualMemorySize)],
    ] as [string, unknown][]
  )
    .filter(r => r[1] !== undefined && r[1] !== '' && r[1] !== null && r[1] !== 0 && r[1] !== false)
    .map(([a, b]) => [a, String(b)]);
}
const word = (s: unknown) => {
  const t = String(s ?? '')
    .toLowerCase()
    .replace(/_/g, ' ');
  return t && t[0].toUpperCase() + t.slice(1);
};
export function serviceRows(s: Msg): [string, string][] {
  const st: Msg = s.status && typeof s.status === 'object' ? s.status : {},
    f: Msg = s.failureActions && typeof s.failureActions === 'object' ? s.failureActions : {},
    days = Math.floor((f.resetPeriod ?? 0) / 86400);
  const types = [
    st.isFileSystemDriver && 'file system driver',
    st.isInteractive && 'interactive',
    st.isKernelDriver && 'kernel driver',
    st.isOwnProcess && 'own process',
    st.isSharedProcess && 'shared process',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    [
      ['Name', s.name],
      ['Shown as', s.displayName],
      ['State', word(st.state)],
      ['Process id', st.pid],
      ['Type', word(types)],
      ['Starts', word(s.startType)],
      ['Runs as', s.user],
      ['Installed by', String(s.installedBy ?? '').trim()],
      ['Installed on', s.installedDate && when(s.installedDate)],
      ['Failure count resets after', f.resetPeriod && `${days} ${days === 1 ? 'day' : 'days'}`],
      ['First failure', word(f.actions?.[0]?.type)],
      ['Second failure', word(f.actions?.[1]?.type)],
      ['Later failures', word(f.actions?.[2]?.type)],
    ] as [string, unknown][]
  )
    .filter(r => r[1])
    .map(([a, b]) => [a, String(b)]);
}
export const serviceState = (s: Msg) => word(s.status?.state);
