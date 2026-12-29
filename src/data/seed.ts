import type { Device, Group, LogEvent, Os, Person, Recording } from './types.ts';

// Everything in this file is invented sample data. IP addresses use private and documentation ranges.

const places: Record<string, [number, number]> = {
  London: [-0.12, 51.5],
  Rotterdam: [4.48, 51.92],
  Oslo: [10.75, 59.91],
  Copenhagen: [12.57, 55.68],
  Madrid: [-3.7, 40.42],
  Frankfurt: [8.68, 50.11],
  Dublin: [-6.26, 53.35],
  Milan: [9.19, 45.46],
};

const models: Record<Os, [string, string, number]> = {
  windows: ['Dell OptiPlex 7020', 'Intel Core i5-14500', 16],
  linux: ['Supermicro SYS-111E', 'AMD EPYC 9124', 64],
  mac: ['Mac mini (M4)', 'Apple M4', 16],
  android: ['Zebra TC58', 'Qualcomm QCM6490', 8],
};

let n = 0;
function device(
  name: string,
  group: string,
  os: Os,
  osName: string,
  city: string,
  desc: string,
  more: Partial<Device> = {},
): Device {
  n++;
  const [model, cpu, ram] = models[os];
  const win = os === 'windows';
  const online = more.online ?? true;
  return {
    id: 'n' + n,
    name,
    group,
    os,
    osName,
    desc,
    city,
    online,
    seen: online ? 0 : 60 * n,
    uptime: 11 + ((n * 37) % 400),
    users: [],
    ip: `10.${20 + Number(group.slice(1))}.4.${10 + n}`,
    publicIp: `203.0.113.${8 + Number(group.slice(1))}`,
    mac: `00:1b:21:${(16 + n).toString(16)}:${(60 + n * 3).toString(16)}:${(130 + n).toString(16)}`,
    tags: [],
    antivirus: win ? 'ok' : 'n/a',
    firewall: win || os === 'mac' ? 'ok' : 'n/a',
    updates: win ? 'ok' : 'n/a',
    model,
    cpu,
    ram,
    serial: `SMPL-${4100 + n * 17}`,
    cpuLoad: 4 + ((n * 23) % 58),
    ramUsed: 0.3 + ((n * 13) % 45) / 100,
    disks: [{ name: win ? 'C:' : '/', size: win ? 512 : 960, used: 0.25 + ((n * 19) % 60) / 100, encrypted: win }],
    watchers: [],
    at: places[city],
    ...more,
  };
}

const w11 = 'Windows 11 Pro 25H2',
  srv = 'Windows Server 2025',
  ubuntu = 'Ubuntu 24.04 LTS';
const amt = { version: '16.1.30', state: 'Activated' as const };

export const devices: Device[] = [
  device('HQ-RECEPTION', 'g1', 'windows', w11, 'London', 'Front desk', {
    users: ['LONDON\\grace'],
    amt,
    tags: ['front-desk'],
    help: 'The badge printer stopped again, can someone look?',
  }),
  device('HQ-FINANCE-02', 'g1', 'windows', w11, 'London', 'Finance, second floor', {
    users: ['LONDON\\tomas'],
    amt,
    tags: ['finance'],
    watchers: [{ user: 'priya', kind: 'desktop' }],
  }),
  device('HQ-FINANCE-03', 'g1', 'windows', w11, 'London', 'Finance, second floor', {
    amt,
    tags: ['finance'],
    updates: 'pending',
    rebootPending: true,
    antivirus: 'out of date',
  }),
  device('HQ-DESIGN-01', 'g1', 'mac', 'macOS 26.2 Tahoe', 'London', 'Design studio', {
    users: ['noor'],
    tags: ['design'],
    disks: [{ name: '/', size: 1000, used: 0.71, encrypted: true }],
  }),
  device('HQ-MEETING-A', 'g1', 'windows', w11, 'London', 'Meeting room display', {
    tags: ['room'],
    amt: { version: '15.0.45', state: 'Not activated' },
  }),
  device('HQ-LAPTOP-JONAS', 'g1', 'windows', w11, 'London', 'Pool laptop', {
    online: false,
    seen: 190,
    battery: 34,
    model: 'Lenovo ThinkPad T14 G5',
    tags: ['laptop'],
  }),
  device('WH-PACK-01', 'g2', 'windows', 'Windows 10 IoT Enterprise', 'Rotterdam', 'Packing line 1', {
    users: ['pack'],
    tags: ['kiosk'],
    amt,
  }),
  device('WH-PACK-02', 'g2', 'windows', 'Windows 10 IoT Enterprise', 'Rotterdam', 'Packing line 2', {
    users: ['pack'],
    tags: ['kiosk'],
    amt,
    firewall: 'off',
  }),
  device('WH-LABELS', 'g2', 'linux', 'Raspberry Pi OS 13', 'Rotterdam', 'Label print server', {
    tags: ['print'],
    model: 'Raspberry Pi 5',
    cpu: 'Broadcom BCM2712',
    ram: 8,
  }),
  device('WH-SCANNER-07', 'g2', 'android', 'Android 14', 'Rotterdam', 'Handheld scanner', {
    battery: 82,
    tags: ['handheld'],
  }),
  device('WH-SCANNER-08', 'g2', 'android', 'Android 14', 'Rotterdam', 'Handheld scanner', {
    online: false,
    seen: 2900,
    battery: 3,
    tags: ['handheld'],
  }),
  device('OSL-POS-1', 'g3', 'windows', w11, 'Oslo', 'Till 1', { users: ['till'], tags: ['pos'], amt }),
  device('OSL-POS-2', 'g3', 'windows', w11, 'Oslo', 'Till 2', {
    users: ['till'],
    tags: ['pos'],
    amt,
    watchers: [{ user: 'marcus', kind: 'terminal' }],
  }),
  device('CPH-POS-1', 'g3', 'windows', w11, 'Copenhagen', 'Till 1', { users: ['till'], tags: ['pos'], amt }),
  device('CPH-SIGNAGE', 'g3', 'linux', 'Debian 13', 'Copenhagen', 'Window display', {
    tags: ['signage'],
    model: 'Intel NUC 13',
    cpu: 'Intel Core i3-1315U',
    ram: 8,
  }),
  device('MAD-POS-1', 'g3', 'windows', w11, 'Madrid', 'Till 1', { online: false, seen: 720, tags: ['pos'], amt }),
  device('MIL-POS-1', 'g3', 'windows', w11, 'Milan', 'Till 1', { users: ['till'], tags: ['pos'], antivirus: 'off' }),
  device('SRV-DC01', 'g4', 'windows', srv, 'Frankfurt', 'Domain controller', {
    users: ['LONDON\\grace', 'LONDON\\tomas'],
    watchers: [{ user: 'marcus', kind: 'desktop' }],
    tags: ['critical'],
    model: 'Dell PowerEdge R660',
    cpu: 'Intel Xeon Silver 4510',
    ram: 128,
    uptime: 1310,
  }),
  device('SRV-FILES', 'g4', 'windows', srv, 'Frankfurt', 'File server', {
    users: ['LONDON\\grace', 'LONDON\\tomas', 'LONDON\\noor'],
    tags: ['critical'],
    model: 'Dell PowerEdge R760',
    cpu: 'Intel Xeon Silver 4514Y',
    ram: 128,
    uptime: 1310,
    disks: [
      { name: 'C:', size: 480, used: 0.38, encrypted: true },
      { name: 'D:', size: 14000, used: 0.91, encrypted: true },
    ],
  }),
  device('SRV-WEB-01', 'g4', 'linux', ubuntu, 'Frankfurt', 'Web front end', {
    tags: ['web', 'critical'],
    uptime: 2204,
  }),
  device('SRV-WEB-02', 'g4', 'linux', ubuntu, 'Frankfurt', 'Web front end', {
    tags: ['web', 'critical'],
    uptime: 2204,
    cpuLoad: 87,
  }),
  device('SRV-BACKUP', 'g4', 'linux', ubuntu, 'Dublin', 'Offsite backup', {
    tags: ['backup'],
    uptime: 5120,
    disks: [
      { name: '/', size: 960, used: 0.22, encrypted: false },
      { name: '/vault', size: 48000, used: 0.64, encrypted: true },
    ],
  }),
  device('FIELD-01', 'g5', 'windows', w11, 'Dublin', 'Field engineer', {
    users: ['FIELD\\aoife'],
    battery: 61,
    model: 'Panasonic Toughbook 40',
    tags: ['laptop'],
  }),
  device('FIELD-02', 'g5', 'windows', w11, 'Milan', 'Field engineer', {
    online: false,
    seen: 38,
    battery: 18,
    model: 'Panasonic Toughbook 40',
    tags: ['laptop'],
    updates: 'pending',
  }),
  device('FIELD-MAC-01', 'g5', 'mac', 'macOS 26.2 Tahoe', 'Madrid', 'Regional manager', {
    users: ['ines'],
    battery: 93,
    model: 'MacBook Air (M4)',
    tags: ['laptop'],
  }),
];

const members = [{ user: 'priya', rights: 'Full administrator' }];
export const groups: Group[] = [
  {
    id: 'g1',
    name: 'Head office',
    desc: 'London workstations and rooms',
    type: 'Agent',
    consent: ['Desktop notify', 'Privacy bar'],
    members,
  },
  {
    id: 'g2',
    name: 'Warehouse',
    desc: 'Packing lines and handhelds',
    type: 'Agent',
    consent: ['Desktop notify'],
    members: [
      ...members,
      { user: 'lena', rights: 'View only desktop' },
      { user: 'sofia', rights: 'View only desktop' },
    ],
  },
  {
    id: 'g3',
    name: 'Stores',
    desc: 'Tills and window displays',
    type: 'Agent',
    consent: ['Desktop prompt', 'Terminal notify', 'Files notify'],
    members: [
      ...members,
      { user: 'eirik', rights: 'View only desktop' },
      { user: 'sofia', rights: 'View only desktop' },
    ],
  },
  {
    id: 'g4',
    name: 'Servers',
    desc: 'Data centre and backup',
    type: 'Agent',
    consent: [],
    members,
  },
  { id: 'g5', name: 'Field devices', desc: 'Laptops on the road', type: 'Agent', consent: ['Desktop prompt'], members },
];

export const people: Person[] = [
  {
    id: 'priya',
    name: 'Priya Raman',
    email: 'priya@example.com',
    role: 'Full administrator',
    groups: ['Platform team'],
    online: true,
    seen: 0,
  },
  {
    id: 'marcus',
    name: 'Marcus Holt',
    email: 'marcus@example.com',
    role: 'Manager',
    groups: ['Service desk'],
    online: true,
    seen: 0,
  },
  {
    id: 'lena',
    name: 'Lena Vos',
    email: 'lena@example.com',
    role: 'User',
    groups: ['Warehouse leads'],
    online: true,
    seen: 0,
  },
  {
    id: 'eirik',
    name: 'Eirik Dahl',
    email: 'eirik@example.com',
    role: 'User',
    groups: ['Store leads'],
    online: false,
    seen: 310,
  },
  {
    id: 'sofia',
    name: 'Sofia Marin',
    email: 'sofia@example.com',
    role: 'User',
    groups: ['Store leads'],
    online: false,
    seen: 5800,
  },
  {
    id: 'contractor',
    name: 'Contractor account',
    email: 'contractor@example.com',
    role: 'User',
    groups: [],
    online: false,
    seen: 61000,
    locked: true,
  },
];

/** `role` is the line with the permissions of a group, see parts/roles/api.ts. In the last one rights are set by hand. */
export const userGroups: { name: string; desc: string; role?: string; members: string[]; devices: string[] }[] = [
  {
    name: 'Platform team',
    desc: 'Owns servers and the console',
    role: 'everything',
    members: ['priya'],
    devices: ['Head office', 'Warehouse', 'Stores', 'Servers', 'Field devices'],
  },
  {
    name: 'Service desk',
    desc: 'First line support',
    role: 'desktop, control, terminal, files, registry, software, commands, wake, power, details, events, messages, notes, guests, account, tools, users, user-groups, recordings',
    members: ['marcus'],
    devices: ['Head office', 'Stores', 'Field devices'],
  },
  {
    name: 'Store leads',
    desc: 'Watch the tills of their own stores',
    role: 'desktop, details, account',
    members: ['eirik', 'sofia'],
    devices: [],
  },
  { name: 'Warehouse leads', desc: 'Handheld and packing line support', members: ['lena'], devices: ['Warehouse'] },
];

const raw: [number, LogEvent['kind'], string, string | undefined, string][] = [
  [2, 'relay', 'priya', 'n2', 'Started desktop session'],
  [6, 'relay', 'marcus', 'n13', 'Started terminal session'],
  [9, 'agent', '', 'n1', 'Help requested: badge printer'],
  [14, 'command', 'priya', 'n21', 'Ran command: systemctl restart nginx'],
  [38, 'agent', '', 'n24', 'Agent disconnected'],
  [41, 'upload', 'marcus', 'n8', 'Uploaded labels-2026.zip (4.2 MB)'],
  [66, 'relay', 'marcus', 'n1', 'Ended desktop session after 12:40'],
  [92, 'change', 'priya', 'n3', 'Changed tags to finance'],
  [140, 'manual', 'lena', 'n10', 'Replaced battery'],
  [190, 'agent', '', 'n6', 'Agent disconnected'],
  [205, 'account', 'eirik', undefined, 'Signed in from 203.0.113.44'],
  [260, 'command', 'marcus', 'n12', 'Ran command: gpupdate /force'],
  [410, 'change', 'priya', 'n15', 'Moved from Head office to Stores'],
  [655, 'relay', 'priya', 'n19', 'Ended files session, 3 files downloaded'],
  [720, 'agent', '', 'n16', 'Agent disconnected'],
  [1300, 'account', 'priya', undefined, 'Created user group Warehouse leads'],
  [1490, 'remove', 'priya', undefined, 'Removed device HQ-OLD-PRINT'],
  [1712, 'agent', '', 'n18', 'Agent updated to the current version'],
];
export const events: LogEvent[] = raw.map(([min, kind, user, dev, text], id) => ({
  id,
  min,
  kind,
  user: user || undefined,
  device: dev,
  text,
}));

export const recordings: Recording[] = [
  { id: 'r1', device: 'n1', user: 'marcus', kind: 'desktop', min: 66, length: 760, size: 18.4 },
  { id: 'r2', device: 'n13', user: 'marcus', kind: 'terminal', min: 420, length: 318, size: 0.3 },
  { id: 'r3', device: 'n19', user: 'priya', kind: 'files', min: 655, length: 1240, size: 2.1 },
  { id: 'r4', device: 'n17', user: 'lena', kind: 'desktop', min: 2880, length: 1905, size: 44.7 },
];

export const me = people[0];
