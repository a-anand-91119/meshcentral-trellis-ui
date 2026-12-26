import * as seed from '../../data/seed.ts';
import type { Msg } from '../../live/api.ts';
import { touched } from '../../live/core.ts';
import { get, set } from '../../store.ts';
import type { ServerApi } from './api.ts';
import { usualStep } from './scale.ts';

/* A made-up server, so the pages can be seen without one. */
const HOUR = 3600000,
  started = Date.now() - 76 * HOUR - 23 * 60000;
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
let booted = started;
const handlers = new Set<(m: Msg) => void>(),
  printers = new Set<(text: string) => void>();
const emit = (m: Msg) => handlers.forEach(h => h(m));
/** Goes away for a moment and comes back, as a server does that starts again. */
const restart = (then = () => {}) => {
  setTimeout(() => {
    then();
    booted = Date.now();
    closed = frozen = false;
    set({ link: 'lost' });
  }, 900);
  setTimeout(() => set({ link: 'in' }), 3500);
};

const online = seed.devices.filter(d => d.online).length;
const state = () => ({
  AgentSessions: online,
  ConnectedUsers: 3,
  UsersSessions: 4,
  RelaySessions: 2,
  RelayCount: 2,
  ConnectedIntelAMT: 1,
  ConnectedIntelAMTCira: 6,
  UserAccounts: seed.people.length,
  DeviceGroups: seed.groups.length,
});
const stats = (): Msg => ({
  action: 'serverstats',
  cpuavg: [0.42 + Math.random() * 0.08, 0.38, 0.31],
  totalmem: 8 * 2 ** 30,
  freemem: 2.1 * 2 ** 30,
  availablemem: (4.9 + Math.random() * 0.05) * 2 ** 30,
  values: { ServerState: state(), ...(issues.length ? { AgentErrorCounters: { UnknownGroup: 2 } } : {}) },
});
const info = () =>
  JSON.stringify({
    meshVersion: `v${version}`,
    nodeVersion: 'v22.11.0',
    runMode: 'Hybrid (LAN + WAN) mode',
    productionMode: true,
    database: 'MongoDB',
    platform: 'linux',
    arch: 'x64',
    pid: 812,
    plugins: plugins.filter(p => p.status).map(p => p.shortName),
    uptime: (Date.now() - booted) / 1000,
    cpuUsage: { user: 11.2e9, system: 2.1e9 },
    memoryUsage: { rss: 312e6, heapTotal: 180e6, heapUsed: 141e6, external: 38e6 },
    warnings: [],
  });
const config = {
  settings: {
    cert: 'mesh.example.com',
    port: 443,
    redirPort: 80,
    mpsPort: 4433,
    sessionKey: 'only-an-example',
    plugins: { enabled: true },
    desktopMultiplex: true,
    webRTC: true,
    webPush: { email: 'priya@example.com' },
    maxInvalidLogin: { count: 10, time: 10, coolofftime: 10 },
    maxInvalid2fa: { count: 5, time: 10, coolofftime: 10 },
    autoBackup: {
      backupHour: 3,
      keepLastDaysBackup: 14,
      zipPassword: 'only-an-example',
      webdav: { url: 'https://files.example.com', username: 'backup', password: 'only-an-example' },
    },
  },
  domains: {
    '': {
      title: 'Sample',
      siteStyle: 3,
      ssh: true,
      agentInviteCodes: true,
      geoLocation: true,
      autoRemoveInactiveDevices: 90,
      passwordRequirements: { min: 10, numeric: 1 },
      ipkvm: true,
      sessionRecording: {
        onlySelectedDeviceGroups: true,
        onlySelectedUsers: true,
        protocols: [1, 2, 5],
        index: true,
        maxRecordingDays: 90,
        maxRecordingSizeMegabytes: 20000,
      },
      preConfiguredScripts: [{ name: 'Disk space', type: 'sh', cmd: 'df -h' }],
    },
  },
  smtp: {
    host: 'smtp.example.com',
    port: 587,
    from: 'mesh@example.com',
    user: 'mesh@example.com',
    pass: 'only-an-example',
    tls: false,
  },
  messaging: { slack: true, ntfy: true },
};
let closed = false,
  frozen = false;
/** The bits MeshCentral marks its features with. The last one is a feature the configuration asks for but the server could not start. */
const about = (): Msg => ({
  domain: '',
  name: 'mesh.example.com',
  port: 443,
  redirport: 80,
  mpsname: 'mesh.example.com',
  mpsport: 4433,
  certExpire: started + 81 * 24 * HOUR,
  agentCertHash: 'Zx81Qe0mVt4Hn7Lr2Ky9Wd5Bs3Pf6Jc1Ga8Uo4Ti0Rq7Xe2Mv5Nh9Lk3Dw6Sb1Yp',
  features: 0x40 | 0x80 | 0x1000 | 0x8000 | 0x20000 | 0x800000 | 0x01000000 | 0x08000000,
  features2: 1 | 0x80 | 0x200 | 0x4000 | 0x10000 | 0x02000000,
  features3: 0,
  lock2factor: frozen,
  usersSessionRecording: 1,
  devGroupSessionRecording: 1,
  userMsgProviders: 64 | 256,
  autoremoveinactivedevices: 90,
  preConfiguredScripts: [{ name: 'Disk space', type: 3 }],
});

/* Sign-ins, in the words of the server's own console. */
let sessions: [who: string, from: string[]][] = [
  ['priya', ['10.0.0.12']],
  ['marcus', ['10.0.0.31', '192.0.2.77']],
  ['lena', ['10.24.4.8', '10.24.4.8']],
];
let wrong: Record<string, string[]> = {
  badlogins: ['198.51.100.* - Cooloff for 7 minute(s)', '192.0.2.* - 3 attempt(s) until Cooloff ban'],
  bad2fa: [],
};
const console_: Record<string, (words: string[]) => string> = {
  usersessions: () =>
    sessions
      .map(
        ([who, from], i) =>
          `user//${who}, ${from.length} session${from.length > 1 ? 's' : ''}.\r\n${from.map((ip, j) => `    ${ip} --> sample${i}${j}\r\n`).join('')}`,
      )
      .join('') || 'None.',
  closeusersessions: ([id]) => {
    const who = id?.split('/')[2],
      found = sessions.some(s => s[0] === who);
    sessions = sessions.filter(s => s[0] !== who);
    return `Closing user sessions for: ${id}\r\nDisconnected ${found ? 1 : 0} session.`;
  },
  badlogins: ([word]) => {
    if (word === 'reset') {
      wrong.badlogins = [];
      return 'Done.';
    }
    return `Max is 10 bad login(s) in 10 minute(s), 10 minute(s) cooloff.\r\n${wrong.badlogins.join('\r\n') || 'No bad logins.'}`;
  },
  bad2fa: ([word]) => {
    if (word === 'reset') {
      wrong.bad2fa = [];
      return 'Done.';
    }
    return `Max is 5 bad 2FA(s) in 10 minute(s), 10 minute(s) cooloff.\r\n${wrong.bad2fa.join('\r\n') || 'No bad 2FA.'}`;
  },
  '2falock': ([word]) => {
    if (word) {
      frozen = word === 'set';
      touched();
    }
    return `2FA lock is ${frozen ? 'set' : 'cleared'}`;
  },
  maintenance: ([word]) => {
    if (word) closed = word === 'enabled';
    return `Maintenance mode: ${closed ? 'Enabled' : 'Disabled'}`;
  },
  dupagents: () =>
    issues.length
      ? [
          { name: 'MAD-POS-1', group: 'Stores', ip: ['192.0.2.41:50112', '192.0.2.88:61034'], count: 214 },
          { name: 'HQ-LAPTOP-JONAS', group: 'Head office', ip: ['10.21.4.15:49822'], count: 1 },
        ]
          .map(o => JSON.stringify(o))
          .join('\r\n')
      : 'No duplicate agents in log.',
  removeinactivedevices: () => {
    away = away.filter(d => d.days <= d.limit);
    return '';
  },
};
let away = [
  ['WH-SCANNER-08', 93, 90],
  ['HQ-LAPTOP-JONAS', 71, 90],
  ['MAD-POS-1', 12, 90],
].flatMap(([name, days, limit]) => {
  const d = seed.devices.find(x => x.name === name);
  return d
    ? [
        {
          id: d.id,
          name: d.name,
          group: seed.groups.find(g => g.id === d.group)?.name ?? '',
          days: Number(days),
          limit: Number(limit),
        },
      ]
    : [];
});
/** Failed and good sign-ins of the last days, as the server's report has them. */
const signIns = (m: Msg) => {
  const rows: [who: string, ip: string, hours: number, msg: number][] = [
    ['marcus', '192.0.2.77', 0.4, 110],
    ['marcus', '192.0.2.77', 0.39, 107],
    ['admin', '198.51.100.23', 0.1, 110],
    ['admin', '198.51.100.23', 0.09, 110],
    ['administrator', '198.51.100.23', 0.08, 110],
    ['lena', '10.24.4.8', 5, 108],
    ['lena', '10.24.4.8', 4.9, 107],
    ['contractor', '203.0.113.19', 52, 109],
    ['eirik', '10.23.4.40', 130, 110],
  ];
  const groups: Record<string, Msg> = {};
  for (const [who, ip, hours, msg] of rows) {
    const time = Date.now() - hours * HOUR;
    if (time > m.start * 1000) (groups[`user//${who}`] ??= { entries: [] }).entries.push({ time, ip, msg });
  }
  return { data: { groupFormat: 'user', groups } };
};
const traffic = () => ({
  stats: {
    time: booted,
    httpRequestCount: 48210,
    httpIn: 61e6,
    httpOut: 1.9e9,
    AgentCtrlIn: 212e6,
    AgentCtrlOut: 88e6,
    CIRAIn: 3.1e6,
    CIRAOut: 1.2e6,
    LMSIn: 0,
    LMSOut: 0,
    relayCount: { 1: 34, 2: 118, 5: 51 },
    relayIn: { 1: 2.1e6, 2: 9.4e9, 5: 840e6 },
    relayOut: { 1: 1.9e6, 2: 9.3e9, 5: 836e6 },
    localRelayCount: { 204: 4 },
    localRelayIn: { 204: 64e6 },
    localRelayOut: { 204: 61e6 },
    desktopMultiplex: { connections: 40, sessions: 22, in: 1.1e9, out: 2.6e9 },
  },
});

/** The same shape of day a small office has: quiet at night. The server was off for some hours before it last started. */
function timeline(hours: number): Msg[] {
  const now = Date.now(),
    out: Msg[] = [];
  let off = false;
  for (let m = 1; m < hours * 60; m += usualStep(m * 60000) / 60000) {
    const time = now - m * 60000;
    if (time < started && time > started - 9 * HOUR) {
      if (!off) {
        off = true;
        out[out.length - 1].first = true;
      }
      continue;
    }
    const clock = new Date(time).getHours() + new Date(time).getMinutes() / 60,
      busy = Math.max(0, Math.sin(((clock - 7) / 12) * Math.PI)),
      jitter = (n: number) => (Math.sin(m * 1.7 + n) + Math.sin(m / 9 + n * 3)) / 2;
    const day = (n: number) => Math.max(0, Math.round(busy * n + jitter(n) * n * 0.15));
    out.push({
      time,
      conn: { ca: online - 3 + day(4), cu: day(4), us: day(6), rs: day(3), am: 1, amc: 6 },
      mem: {
        external: 34e6 + jitter(1) * 2e6,
        heapUsed: 122e6 + jitter(2) * 14e6,
        heapTotal: 178e6 + jitter(3) * 4e6,
        rss: 296e6 + busy * 40e6 + jitter(4) * 8e6,
      },
      cpu: [Math.max(0.05, 0.14 + busy * 0.4 + jitter(5) * 0.1)],
      traffic: {
        AgentCtrlIn: (2 + busy * 5 + jitter(6)) * 2 ** 20,
        AgentCtrlOut: (1 + busy * 3 + jitter(7) * 0.5) * 2 ** 20,
        CIRAIn: 0,
        CIRAOut: 0,
        LMSIn: 0,
        LMSOut: 0,
        httpIn: (0.4 + busy * 2) * 2 ** 20,
        httpOut: (3 + busy * 22 + jitter(8) * 2) * 2 ** 20,
        relayIn: { 2: busy * 90 * 2 ** 20, 5: day(12) * 2 ** 20 },
        relayOut: { 2: busy * 60 * 2 ** 20, 5: day(8) * 2 ** 20 },
      },
    });
  }
  return out.reverse();
}

let issues: unknown[] = [
  [Date.now() - 5.2 * HOUR, '203.0.113.24:50112', 'meshDoesNotExist'],
  [Date.now() - 5.1 * HOUR, '203.0.113.24:50168', 'meshDoesNotExist'],
];
let errors = `-------- ${new Date(Date.now() - 40 * HOUR).toLocaleString()} ---- 1.3.3 --------\n\nError: read ECONNRESET\n    at TLSWrap.onStreamRead (node:internal/stream_base_commons:216:20)\n`;
let version = '1.3.3';
let sources: string[] = [];
let drive = { action: 'serverBackup', service: 'googleDrive', state: 1 } as Msg;
let ticking = 0;

let plugins: Msg[] = [
  {
    _id: 'p1',
    shortName: 'inventory',
    name: 'Inventory export',
    description: 'Writes a list of all devices to a file every night.',
    version: '1.2.0',
    status: 1,
    hasAdminPanel: true,
    homepage: 'https://example.com/inventory',
    changelogUrl: 'https://example.com/inventory/changes',
    versionHistoryUrl: 'https://example.com/inventory/versions',
  },
  {
    _id: 'p2',
    shortName: 'scripts',
    name: 'Script library',
    description: 'Adds a tab to every device with scripts your team shares.',
    version: '0.9.4',
    status: 1,
    homepage: 'https://example.com/scripts',
    changelogUrl: 'https://example.com/scripts/changes',
    versionHistoryUrl: 'https://example.com/scripts/versions',
  },
  {
    _id: 'p3',
    shortName: 'wakeplan',
    name: 'Wake plan',
    description: 'Wakes devices at the times you choose.',
    version: '2.0.1',
    status: 0,
    homepage: 'https://example.com/wake',
  },
];
const permissions: Record<string, Msg> = {
  scripts: {
    definitions: {
      view: { title: 'See scripts', desc: 'Open the list and read scripts' },
      run: { title: 'Run scripts', desc: 'Start a script on a device' },
      edit: { title: 'Change scripts', desc: 'Add, change and remove scripts' },
    },
    defaults: { view: 'allowed', run: 'inherited', edit: 'denied' },
    permissions: {},
  },
};
const everyone = () => ({
  users: seed.people.map(p => ({ _id: `user//${p.id}`, name: p.name })),
  userGroups: seed.userGroups.map(g => ({ _id: `ugrp//${g.name}`, name: g.name })),
  meshes: seed.groups.map(g => ({ _id: `mesh//${g.id}`, name: g.name })),
  nodes: seed.devices.map(d => ({ _id: `node//${d.id}`, name: d.name })),
});
const put = (id: string, patch: Msg) => {
  plugins = plugins.map(p => (p._id === id ? { ...p, ...patch } : p));
  return { list: plugins };
};

const answers: Record<string, (m: Msg) => Msg | Promise<Msg>> = {
  serverstats: stats,
  servertimelinestats: async m => {
    await wait(150);
    return { events: timeline(m.hours) };
  },
  serverversion: async () => {
    await wait(400);
    return {
      tags: {
        current: version,
        stable: '1.3.4',
        latest: '1.4.0',
        hostNodeVersion: '22.11.0',
        stableUpdateOk: true,
        stableEnginesNode: '>=16.0.0',
        latestUpdateOk: false,
        latestEnginesNode: '>=24.0.0',
      },
    };
  },
  report: signIns,
  trafficstats: traffic,
  serverconfig: () => ({ data: JSON.stringify(config, null, 2) }),
  servererrors: () => ({ data: errors }),
  serveragentissues: () => ({ issues, time: started }),
  serverbackuppassword: () => ({ data: true }),
  serverBackup: m => {
    drive = {
      ...drive,
      state: m.state === 1 ? 2 : m.state === 2 ? 3 : 1,
      url: m.state === 1 ? 'https://example.com/allow' : undefined,
    };
    emit(drive);
    return drive;
  },
  traceinfo: m => {
    sample.send(m);
    return m;
  },
  plugins: () => ({ list: plugins }),
  pluginLatestCheck: async () => {
    await wait(300);
    return {
      list: [
        { id: 'p1', version: '1.2.0', hasUpdate: false, meshCentralCompat: true },
        {
          id: 'p2',
          version: '1.0.0',
          hasUpdate: true,
          meshCentralCompat: true,
          changelogUrl: 'https://example.com/scripts/changes',
        },
      ],
    };
  },
  getpluginversions: m => ({
    info: {
      id: m.id,
      versionList: [
        { name: '0.9.0', zipball_url: 'https://example.com/090.zip' },
        { name: '0.8.2', zipball_url: 'https://example.com/082.zip' },
      ],
    },
  }),
  getpluginpermissions: m => ({
    permissions: permissions[m.plugin] ?? { definitions: {}, defaults: {}, permissions: {} },
  }),
  getpluginpermissionlist: () => ({ list: everyone() }),
  setpluginpermissions: m => {
    permissions[m.plugin] = { ...permissions[m.plugin], ...structuredClone(m.data) };
    return { success: true };
  },
  addplugin: m => {
    plugins = [
      ...plugins,
      {
        _id: `p${Date.now()}`,
        shortName: 'added',
        name: 'New plugin',
        description: `Added from ${m.url}`,
        version: '1.0.0',
        status: 0,
      },
    ];
    return { list: plugins };
  },
  installplugin: m =>
    put(m.id, {
      status: 1,
      version: m.version_only
        ? m.version_only.name
        : m.id === 'p2'
          ? '1.0.0'
          : plugins.find(p => p._id === m.id)?.version,
    }),
  disableplugin: m => put(m.id, { status: 0 }),
  removeplugin: m => {
    plugins = plugins.filter(p => p._id !== m.id);
    return { list: plugins };
  },
  reloadplugin: () => ({ result: { success: true } }),
};

const canned: Record<string, string> = {
  help: 'Available commands: \r\n certexpire, dbcounters, help, info, le, resetserver, showpaths, versions\r\nType help <command> for details.',
  certexpire: '[Default], expires in 78 day(s)',
  le: "Let's Encrypt not in use.",
  showpaths: 'Data:       /opt/meshcentral/meshcentral-data\r\nBackup:     /opt/meshcentral/meshcentral-backups',
  versions: '{\n  "node": "22.11.0",\n  "openssl": "3.0.15"\n}',
};
const lines: Record<string, unknown[]> = {
  web: ['GET /next/index.html 200'],
  webrequest: ['(203.0.113.40) GET /control.ashx'],
  agent: ['Verified agent connection', 'Received agent core message', { type: 'ping' }],
  db: ['Query finished', { ms: 3 }],
  main: ['Server started'],
  relay: ['Relay session opened', { protocol: 2 }],
  authlog: ['Accepted password for demo'],
};

const zip =
  'UEsDBBQAAAAAAAAAIVxz+wlNSAAAAEgAAAAcAAAAbWVzaGNlbnRyYWwtZGF0YS9jb25maWcuanNvbnsibm90ZSI6IlRoaXMgaXMgdGhlIHNhbXBsZSB2ZXJzaW9uLCBzbyB0aGVyZSBpcyBubyBzZXJ2ZXIgdG8gYmFjayB1cC4ifVBLAQIUAxQAAAAAAAAAIVxz+wlNSAAAAEgAAAAcAAAAAAAAAAAAAACAAQAAAABtZXNoY2VudHJhbC1kYXRhL2NvbmZpZy5qc29uUEsFBgAAAAABAAEASgAAAIIAAAAAAA==';

export const sample: ServerApi = {
  async open() {
    /* nothing to read */
  },
  may: () => ({
    page: true,
    backup: true,
    restore: true,
    versions: true,
    selfUpdate: true,
    logs: true,
    config: true,
    console: true,
    trace: true,
    plugins: true,
    drive: true,
    admin: true,
    token: false,
    refuses: false,
  }),
  warnings: () => [],
  listen(h) {
    handlers.add(h);
    setTimeout(() => {
      if (handlers.has(h)) h(drive);
    });
    return () => {
      handlers.delete(h);
    };
  },
  send(m) {
    if (m.action === 'serverclearerrorlog') errors = '';
    if (m.action === 'serverclearagentissues') issues = [];
    if (m.action === 'serverupdate')
      restart(() => {
        version = m.version;
      });
    if (m.action === 'serverstats' && m.interval) {
      clearInterval(ticking);
      setTimeout(() => emit(stats()), 200);
      ticking = window.setInterval(() => emit(stats()), m.interval);
    }
    if (m.action === 'serverstats' && !m.interval) clearInterval(ticking);
    if (m.action !== 'traceinfo') return;
    sources = m.traceSources;
    emit({ action: 'event', event: { action: 'traceinfo', traceSources: sources } });
    sources.forEach((source, i) =>
      setTimeout(
        () => emit({ action: 'trace', source, time: Date.now(), args: lines[source] ?? ['Sample message'] }),
        200 + i * 300,
      ),
    );
  },
  async call(m) {
    if (m.action === 'serverstats') sample.send(m);
    const f = answers[m.action];
    if (!f) throw new Error('The sample server does not know this');
    return f(m);
  },
  command(value, print) {
    let on = true;
    const say = (text: string, ms: number) =>
      setTimeout(() => {
        if (on) print(text);
      }, ms);
    if (value === 'autobackup') {
      say('Starting auto-backup...', 100);
      say('Creating encrypted ZIP', 500);
      say('Auto-backup completed and tested: meshcentral-autobackup.zip, backup-size: 24.6 Mb', 1800);
      say('Entering WebDAV backup.', 1900);
      say('WebDAV upload completed: /MeshCentral-Backups/meshcentral-autobackup.zip', 2600);
    } else if (value === 'resetserver') {
      say('Restarting server...', 60);
      restart();
    } else if (console_[value.split(' ')[0]])
      say(console_[value.split(' ')[0]](value.replaceAll('"', '').split(' ').slice(1)), 60);
    else
      say(
        value === 'info'
          ? info()
          : (canned[value.split(' ')[0]] ??
              `Unknown command "${value.split(' ')[0]}", type "help" for list of available commands.`),
        60,
      );
    return () => {
      on = false;
    };
  },
  answer: value =>
    new Promise(done => {
      sample.command(value, done);
    }),
  type(value) {
    sample.command(value, text => printers.forEach(p => p(text)));
  },
  printed(print) {
    printers.add(print);
    return () => {
      printers.delete(print);
    };
  },
  about,
  traceSources: () => sources,
  async backup(password, own) {
    await wait(900);
    // A ZIP file with one line of text in it.
    const bytes = Uint8Array.from(atob(zip), c => c.charCodeAt(0));
    if (password || own) bytes[6] = bytes[138] = 1; // only marked as protected
    return {
      file: new Blob([bytes], { type: 'application/zip' }),
      name: 'sample-backup.zip',
      made: Date.now(),
      old: false,
    };
  },
  async restore() {
    await wait(900);
    restart();
  },
  alone: work => work(),
  pluginPage: () => undefined,
  devices: () => ({ list: seed.devices.map(d => ({ id: d.id, online: d.online, rights: true })), more: false }),
  me: () => 'user//priya',
  uses: () => ({
    groups: seed.groups.length,
    people: seed.people.length,
    recorded: 2,
    recordedPeople: 1,
    invited: 1,
    removing: 0,
    kvm: 0,
    amt: seed.devices.filter(d => d.amt?.state === 'Activated').length,
    placed: seed.devices.filter(d => d.at).length,
    phones: 2,
    messaging: 3,
    twoStep: 4,
    browsers: 2,
  }),
  usedBy: what =>
    what === 'recording'
      ? { g3: 4, g4: 4 }
      : what === 'invites'
        ? { g5: 1 }
        : Object.fromEntries(seed.groups.map(g => [g.id, 90])),
  removes: () => true,
  idle: async () => {
    await wait(150);
    return { list: away.filter(d => get().devices.some(x => x.id === d.id)), more: false };
  },
};
