import type { Device } from '../../data/types.ts';
import type { Msg } from '../../live/api.ts';
import { touched } from '../../live/core.ts';
import { get, log, updateDevice } from '../../store.ts';
import { sample as store, turnService } from '../../sample/backend.ts';
import type { DeviceApi, How, Line, Outcome, Place, Program, RegEntry, RegistryEditor, Share } from './api.ts';
import { processRows, serviceRows, toBlocks, toInfo } from './info.ts';
import { settingsOf, toolboxSample } from './toolbox-sample.ts';

/* Invented answers. Records have the server's own shape, so the page draws them exactly like real ones. */
const FULL = 0xffffffff,
  day = 86400000,
  now = Date.now();
const later = <T>(v: T, ms = 350) => new Promise<T>(r => setTimeout(() => r(v), ms));
const device = (id: string) => get().devices.find(d => d.id === id);
const extra = new Map<string, Msg>(),
  closed = new Set<string>();
const well = (ids: string[], how: How = 'done', note?: string): Outcome => ({ how, ok: ids, bad: [], note });
const put = (id: string, m: Msg) => {
  extra.set(id, { ...extra.get(id), ...m });
  touched();
};
const each = (ids: string[], text: string, kind: 'manual' | 'command' | 'change' | 'upload' = 'manual') =>
  ids.forEach(id => log(kind, text, id));
const agentIds = { windows: 4, linux: 6, mac: 29, android: 14 },
  serial = (d: Device) => Number(d.id.slice(1));

function node(d: Device): Msg {
  const win = d.os === 'windows',
    n = serial(d),
    laptop = d.battery !== undefined && win;
  return {
    _id: `node//${d.id}`,
    meshid: `mesh//${d.group}`,
    mtype: 2,
    name: d.name,
    rname: win ? d.name : d.name.toLowerCase(),
    host: d.ip,
    ip: d.publicIp,
    desc: d.desc,
    tags: d.tags,
    osdesc: d.osName,
    icon:
      d.os === 'android'
        ? 3
        : laptop || d.tags.includes('laptop')
          ? 2
          : d.name.startsWith('SRV')
            ? 4
            : /Raspberry/.test(d.model ?? '')
              ? 7
              : 1,
    agent: {
      id: agentIds[d.os],
      ver: 0,
      caps: d.os === 'android' ? 13 : 31,
      core: d.os === 'android' ? 'Android 1.0.24' : 'Nov 30 2026, 1.3.3',
      root: true,
    },
    conn: d.online ? (d.amt?.state === 'Activated' ? 5 : 1) : d.amt?.state === 'Activated' ? 4 : 0,
    pwr: d.online ? 1 : d.amt ? 6 : 0,
    users: d.users,
    lusers: n === 2 ? d.users : [],
    idletime: d.users.length && n % 3 === 0 ? 740 : undefined,
    lastconnect: now - d.seen * 60000,
    firstconnect: +new Date(2025, 1, 3, 9, 12),
    lastbootuptime: d.online ? now - (d.uptime ?? 0) * 3600000 : undefined,
    ...(win
      ? {
          wsc: {
            antiVirus: d.antivirus === 'off' ? 'PROBLEM' : 'OK',
            autoUpdate: d.updates === 'ok' ? 'OK' : 'PROBLEM',
            firewall: d.firewall === 'ok' ? 'OK' : 'PROBLEM',
          },
          defender: { RealTimeProtection: d.antivirus !== 'off', TamperProtected: true },
        }
      : {}),
    ...(d.rebootPending ? { pr: ['Windows Update'] } : {}),
    ...(d.amt
      ? {
          intelamt: {
            ver: d.amt.version,
            state: d.amt.state === 'Activated' ? 2 : 0,
            flags: 4,
            tls: 1,
            sku: 8,
            user: 'admin',
          },
        }
      : {}),
    iploc: d.at && `${d.at[1]},${d.at[0]},${Math.round(now / 1000) - 7200}`,
    consent: 0,
    sessions: {
      ...(d.battery !== undefined ? { battery: { level: d.battery, state: 'dc' } } : {}),
      ...(d.help ? { help: { sample: d.help } } : {}),
      ...(n === 7 ? { msg: { m1: { msg: 'The label printer is low on paper' } } } : {}),
      ...Object.fromEntries(
        d.watchers
          .filter(w => !closed.has(`${d.id} ${w.user}`))
          .map(w => [w.kind === 'desktop' ? 'kvm' : w.kind, { [`user//${w.user}`]: 1 }]),
      ),
    },
    ...extra.get(d.id),
  };
}
const around = () => ({
  rights: FULL,
  server: { name: 'mesh.example.com', port: 443, features: 0x408000, features2: 0, consent: 0 },
  me: { _id: 'user//priya', name: 'priya', siteadmin: FULL, notify: { 'node//n18': 6, 'node//n19': 6 } },
  webRelay: true,
  meshes: get().groups.map(g => ({
    _id: `mesh//${g.id}`,
    name: g.name,
    mtype: g.type === 'Agent' ? 2 : g.type === 'Local devices' ? 3 : 1,
    links: {},
  })),
  names: Object.fromEntries(get().people.map(p => [`user//${p.id}`, p.name])),
});
const info: DeviceApi['info'] = id => {
  const d = device(id);
  return d && toInfo(node(d), around());
};

function hardware(d: Device): { hw: Msg; net: Msg } {
  const win = d.os === 'windows',
    n = serial(d),
    ram = d.ram ?? 8,
    disks = d.disks;
  return {
    net: {
      netif2: {
        [win ? 'Ethernet' : d.os === 'android' ? 'wlan0' : 'eth0']: [
          {
            mac: d.mac.toUpperCase(),
            gatewaymac: '00:1B:21:00:00:01',
            family: 'IPv4',
            address: d.ip,
            netmask: '255.255.255.0',
            gateway: d.ip.replace(/\d+$/, '1'),
            status: 'up',
            speed: 1e9,
            desc: win ? 'Intel(R) Ethernet Connection I219-LM' : undefined,
            fqdn: 'example.net',
          },
          {
            mac: d.mac.toUpperCase(),
            family: 'IPv6',
            address: `fe80::21b:21ff:fe${(16 + n).toString(16)}:${(130 + n).toString(16)}`,
            netmask: 'ffff:ffff:ffff:ffff::',
          },
        ],
      },
    },
    hw: {
      time: now - 3 * 3600000,
      agentvers: { compileTime: 'Nov 30 2026, 10:14:02', openssl: '3.0.18' },
      network: { dns: ['10.20.0.10', '10.20.0.11'] },
      identifiers: {
        bios_vendor: d.model?.split(' ')[0] ?? 'American Megatrends',
        bios_version: '1.24.0',
        bios_date: '09/12/2026',
        bios_serial: d.serial,
        bios_mode: 'UEFI',
        board_name: d.model,
        board_vendor: d.model?.split(' ')[0],
        board_serial: `B${d.serial}`,
        product_uuid: `4c4c4544-0042-3510-8054-b7c04f${(5000 + n).toString(16)}33`,
        cpu_name: d.cpu,
        cpu_sockets: ram > 100 ? 2 : 1,
        gpu_name: ['Integrated graphics'],
        chassis_manufacturer: d.model?.split(' ')[0],
        product_name: d.model,
        chassis_serial: d.serial,
        chassis_assettag: `AST-${900 + n}`,
        storage_devices: disks.map((x, i) => ({
          Caption: `Drive ${i + 1}`,
          Model: x.size > 2000 ? 'Sample RAID volume' : 'Sample NVMe SSD',
          Size: String(x.size * 1024 ** 3),
        })),
      },
      ...(win
        ? {
            tpm: {
              SpecVersion: '2.0, 0, 1.59',
              ManufacturerId: 'INTC',
              ManufacturerVersion: '600.18.0.0',
              IsActivated: true,
              IsEnabled: true,
              IsOwned: true,
            },
          }
        : {}),
      ...(d.battery !== undefined
        ? {
            battery: {
              0: {
                DeviceName: 'Main battery',
                BatteryCharge: d.battery,
                Health: 91,
                CycleCount: 212,
                Charging: d.battery > 60,
                Discharging: d.battery <= 60,
                Chemistry: 'Lithium-ion',
                ManufactureName: 'Sample Cells',
                DesignedCapacity: 52000,
                FullChargedCapacity: 47300,
              },
            },
          }
        : {}),
      ...(win
        ? {
            windows: {
              osinfo: {
                Description: d.desc,
                OSArchitecture: '64-bit',
                BuildNumber: '26200',
                PartOfDomain: d.group === 'g1' || d.group === 'g4',
                Domain: d.group === 'g1' || d.group === 'g4' ? 'london.example.net' : 'WORKGROUP',
              },
              memory: ['Slot 1', 'Slot 2'].map(BankLabel => ({
                BankLabel,
                Capacity: (ram / 2) * 1024 ** 3,
                Speed: 5600,
                Manufacturer: 'Sample Memory',
                PartNumber: 'SMPL-DDR5-5600',
              })),
              drives: disks.map(x => ({
                Model: x.size > 2000 ? 'Sample RAID volume' : 'Sample NVMe SSD',
                Status: 'OK',
              })),
              volumes: Object.fromEntries(
                disks.map(x => [
                  x.name[0],
                  {
                    name: x.name === 'C:' ? 'Windows' : 'Data',
                    size: x.size * 1024 ** 3,
                    sizeremaining: x.size * (1 - x.used) * 1024 ** 3,
                    type: 'NTFS',
                    dType: 3,
                    ...(x.encrypted
                      ? {
                          protectionStatus: 1,
                          volumeStatus: 1,
                          encryptionMethod: 7,
                          identifier: `{7F0A21C4-${4100 + n}-4B1D-9C55-SAMPLE}`,
                          recoveryPassword: '000000-111111-222222-333333-444444-555555-666666-777777',
                        }
                      : {}),
                  },
                ]),
              ),
            },
          }
        : d.os === 'mac'
          ? {
              darwin: {
                LastBootUpTime: (now - (d.uptime ?? 0) * 3600000) / 1000,
                volumes: disks.map(x => ({
                  mount_point: x.name,
                  size: `${x.size} GB`,
                  available: `${Math.round(x.size * (1 - x.used))} GB`,
                  type: 'apfs',
                })),
              },
            }
          : {
              linux: {
                kernel_release: d.os === 'android' ? undefined : '6.8.0-49-generic',
                arch: d.os === 'android' ? 'arm64' : 'x86_64',
                LastBootUpTime: now - (d.uptime ?? 0) * 3600000,
                volumes: disks.map(x => ({
                  mount_point: x.name,
                  size: x.size * 1024 ** 2,
                  available: x.size * (1 - x.used) * 1024 ** 2,
                  type: 'ext4',
                })),
              },
            }),
      ...(d.os === 'android'
        ? {
            mobile: {
              brand: 'Zebra',
              model: 'TC58',
              device: 'TC58',
              bootloader: '13-28',
              androidapi: 34,
              androidrelease: '14',
            },
          }
        : {}),
    },
  };
}

const place = (): Place => ({
  webRelay: true,
  shares: true,
  geo: true,
  tools: true,
  serverFiles: true,
  mail: true,
  mqtt: true,
  title: 'Sample data',
  markdown: false,
  powerLine: true,
  chats: [{ index: 0, name: 'Video call' }],
  scripts: [
    { index: 0, name: 'Restart the print spooler', shell: 2 },
    { index: 1, name: 'Clear temporary files', shell: 1 },
    { index: 2, name: 'Restart the web server', shell: 3 },
  ],
});
const shares = new Map<string, Share[]>(),
  hearing = new Map<string, Set<() => void>>();
const sharesOf = (id: string) => {
  if (!shares.has(id))
    shares.set(
      id,
      id === 'n1'
        ? [
            {
              id: 's1',
              guest: 'Printer vendor',
              what: 2,
              viewOnly: true,
              consent: 0x49,
              start: now - 3600000,
              end: now + 7 * day,
              own: false,
              url: 'https://mesh.example.com/sharing?c=SAMPLE-n1',
            },
          ]
        : [],
    );
  return shares.get(id)!;
};
const told = (id: string) => hearing.get(id)?.forEach(f => f());

const programs = (): Program[] =>
  (
    [
      ['Shelf Labels', '6.2.0', 'Sample Labels', '20261104', 'C:\\Program Files\\Shelf Labels'],
      ['Microsoft Edge', '148.0.3967', 'Microsoft', '20261212', 'C:\\Program Files (x86)\\Microsoft\\Edge'],
      ['Microsoft 365 Apps', '16.0.19822', 'Microsoft', '20260309', 'C:\\Program Files\\Microsoft Office'],
      ['7-Zip', '26.01', '7-Zip', '20260817', 'C:\\Program Files\\7-Zip'],
      ['Badge Printer Driver', '4.0.3', 'Sample Hardware', '20250211', ''],
      ['VPN Client', '9.4.1', 'Sample Networks', '20260602', 'C:\\Program Files\\VPN Client'],
    ] as const
  )
    .map(([name, version, publisher, date, location]): Program => ({
      name,
      version,
      publisher,
      date,
      location,
      arch: 'x64',
      store: false,
      remove: 'uninstall.exe',
    }))
    .concat(
      [
        ['Calculator', '11.2511.1', 'Microsoft', 'System, Prov'],
        ['Photos', '2026.11120', 'Microsoft', 'User'],
        ['Whiteboard', '54.21019', 'Microsoft', 'User'],
      ].map(([name, version, publisher, scope]) => ({
        name,
        version,
        publisher,
        scope,
        location: `Microsoft.${name}_${version}_x64`,
        store: true,
        remove: name,
      })),
    );

/** Every device has its own list of programs and its own registry, made when they are first looked at. */
const installed = new Map<string, Program[]>(),
  registries = new Map<string, RegistryEditor>();
const programsOf = (id: string) => {
  if (!installed.has(id)) installed.set(id, programs());
  return installed.get(id)!;
};

interface Key {
  name: string;
  keys: Key[];
  values: RegEntry[];
}
const k = (name: string, keys: Key[] = [], values: RegEntry[] = []): Key => ({ name, keys, values }),
  v = (raw: string, type: string, data: string): RegEntry => ({ name: raw || '(Default)', raw, type, data }),
  sz = (n: string, d: string) => v(n, 'REG_SZ', d),
  dw = (n: string, d: number) => v(n, 'REG_DWORD', String(d));
const tree = () =>
  k('', [
    k('HKEY_LOCAL_MACHINE', [
      k('HARDWARE'),
      k('SOFTWARE', [
        k(
          'Shelf Labels',
          [],
          [
            sz('', 'Shelf Labels 6'),
            sz('Printer', 'Badge printer'),
            dw('Speed', 4),
            dw('RibbonWarning', 1),
            v('Layouts', 'REG_MULTI_SZ', 'badge-v3\nshipping-a6\nvisitor'),
            v('Calibration', 'REG_BINARY', '3c 00 1f a2 00 08 11 fe'),
          ],
        ),
        k('Microsoft', [
          k('Windows', [
            k(
              'CurrentVersion',
              [
                k('Policies'),
                k(
                  'Run',
                  [],
                  [
                    sz('SecurityHealth', '%windir%\\system32\\SecurityHealthSystray.exe'),
                    sz('ShelfLabels', '"C:\\Program Files\\Shelf Labels\\labels.exe" /tray'),
                  ],
                ),
              ],
              [sz('ProgramFilesDir', 'C:\\Program Files'), v('DevicePath', 'REG_EXPAND_SZ', '%SystemRoot%\\inf')],
            ),
          ]),
        ]),
      ]),
      k('SYSTEM', [
        k('CurrentControlSet', [
          k('Services', [
            k('Mesh Agent', [], [dw('Start', 2), sz('ImagePath', '"C:\\Program Files\\Mesh Agent\\MeshAgent.exe"')]),
            k('Spooler', [], [dw('Start', 2)]),
          ]),
        ]),
      ]),
    ]),
    k('HKEY_CURRENT_USER', [
      k('Control Panel', [
        k('Desktop', [], [sz('WallPaper', 'C:\\Windows\\Web\\bloom.jpg'), sz('ScreenSaveActive', '0')]),
      ]),
      k('Environment', [], [v('TEMP', 'REG_EXPAND_SZ', '%USERPROFILE%\\AppData\\Local\\Temp')]),
    ]),
    k('HKEY_USERS'),
    k('HKEY_CLASSES_ROOT'),
    k('HKEY_CURRENT_CONFIG'),
  ]);
function makeRegistry(): RegistryEditor {
  const root = tree(),
    at = (path: string[]) => {
      let n = root;
      for (const p of path) {
        const x = n.keys.find(y => y.name.toLowerCase() === p.toLowerCase());
        if (!x) throw new Error('That key does not exist');
        n = x;
      }
      return n;
    };
  return {
    list: async path => {
      const n = at(path);
      return later({ keys: n.keys.map(x => x.name), values: n.values.map(x => ({ ...x })) }, 80);
    },
    exact: async (_path, v) => v,
    async makeKey(path, name) {
      const n = at(path);
      if (n.keys.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error('That key already exists');
      n.keys.push(k(name));
    },
    async setValue(path, name, type, data) {
      const n = at(path),
        old = n.values.find(x => x.raw === name),
        next = v(name, type, data);
      if (old) Object.assign(old, next);
      else n.values.push(next);
    },
    async rename(i, name) {
      const n = at(i.path);
      if (i.kind === 'key') n.keys.find(x => x.name === i.name)!.name = name;
      else
        Object.assign(
          n.values.find(x => x.raw === i.name)!,
          { raw: name, name },
        );
    },
    async remove(items) {
      for (const i of items) {
        const n = at(i.path);
        if (i.kind === 'key') n.keys = n.keys.filter(x => x.name !== i.name);
        else n.values = n.values.filter(x => x.raw !== i.name);
      }
    },
    async export(path) {
      const out = ['Windows Registry Editor Version 5.00', ''];
      const walk = (n: Key, p: string[]) => {
        out.push(
          `[${p.join('\\')}]`,
          ...n.values.map(
            x =>
              `${x.raw ? `"${x.raw}"` : '@'}=${x.type === 'REG_DWORD' ? `dword:${Number(x.data).toString(16).padStart(8, '0')}` : `"${x.data.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`}`,
          ),
          '',
        );
        n.keys.forEach(c => walk(c, [...p, c.name]));
      };
      walk(at(path), path);
      return out.join('\r\n');
    },
  };
}
const registryOf = (id: string) => {
  if (!registries.has(id)) registries.set(id, makeRegistry());
  return registries.get(id)!;
};
/** Looks enough like a code to judge the layout. It cannot be scanned. */
const fakeCode = (text: string) => {
  let h = 7;
  const size = 29,
    eye = (x: number, y: number) => {
      const f = (a: number, b: number) =>
        a >= 0 && b >= 0 && a < 7 && b < 7 ? Math.max(Math.abs(a - 3), Math.abs(b - 3)) !== 2 : null;
      return f(x, y) ?? f(x - 22, y) ?? f(x, y - 22);
    };
  return Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_x, x) => {
      h = (h * 31 + text.charCodeAt((x + y * size) % text.length)) % 65521;
      return eye(x, y) ?? h % 5 < 2;
    }),
  );
};

export const sample: DeviceApi = {
  ...toolboxSample(device),
  info,
  place,
  prepare: async () => undefined,
  refresh: async () => undefined,
  takes: () => true,
  async change(id, p) {
    const { name, desc, tags, ...rest } = p,
      d = device(id)!;
    updateDevice(id, {
      ...(name !== undefined ? { name } : {}),
      ...(desc !== undefined ? { desc } : {}),
      ...(tags !== undefined
        ? {
            tags: tags
              .split(',')
              .map(t => t.trim())
              .filter(Boolean),
          }
        : {}),
      ...(rest.userloc?.length ? { at: [rest.userloc[1], rest.userloc[0]] as [number, number] } : {}),
    });
    put(id, { ...rest, ...(rest.userloc ? { userloc: rest.userloc.length ? rest.userloc : undefined } : {}) });
    log('change', `Changed the settings of ${d.name}`, id);
  },
  async tag(ids, action, tags) {
    await store.tag(ids, { add: 'Add tags', set: 'Set tags', remove: 'Remove tags' }[action], tags);
    return well(ids);
  },
  async move(ids, group) {
    await store.move(ids, group);
    return well(ids);
  },
  async remove(ids) {
    await store.remove(ids, false);
    return well(ids);
  },
  notes: id => store.notes(id),
  saveNotes: (id, text) => store.saveNotes(id, text),
  week: d => store.week(d),
  async addEvent(ids, text) {
    each(ids, text);
    return well(ids);
  },
  async power(ids, op) {
    if (/^(lock|screen)/.test(op)) {
      each(ids, op === 'lock' ? 'Locked the screen' : 'Switched the screen');
      return well(ids, 'passed');
    }
    if (op === 'safe' || op === 'normal')
      ids.forEach(id => {
        const now = op === 'safe' ? 'network' : 'normal';
        settingsOf(id).boot = { now, next: now };
      });
    await store.power(
      ids,
      op === 'wake' || op.startsWith('amt-on')
        ? 'Wake'
        : op === 'off' || op === 'amt-off'
          ? 'Power off'
          : op === 'safe' || op === 'normal'
            ? 'reset'
            : op === 'hibernate'
              ? 'sleep'
              : op,
    );
    return well(
      ids,
      op === 'wake' ? 'passed' : 'asked',
      op === 'wake' && ids.length === 1 ? '3 nearby devices were asked to send wake packets.' : undefined,
    );
  },
  run(ids, job, on) {
    const saved = place().scripts.find(x => x.index === job.saved),
      ran = saved
        ? { 0: 'Restart-Service Spooler\nGet-Service Spooler', 1: 'del /q %TEMP%\\*', 2: 'systemctl restart nginx' }[
            saved.index
          ]
        : undefined,
      first = saved?.name ?? (job.text ?? job.serverFile ?? '').split('\n')[0],
      console = job.shell === 4;
    const timers = ids.map((id, i) => {
      const d = device(id)!;
      on(id, { state: 'running', text: '' });
      return setTimeout(
        () =>
          on(
            id,
            !d.online
              ? { state: 'failed', text: 'The device is offline' }
              : {
                  state: console ? 'heard' : 'done',
                  ran,
                  text: /spooler/i.test(first)
                    ? 'Status   Name       DisplayName\n------   ----       -----------\nRunning  Spooler    Print Spooler'
                    : `${first}\nok`,
                },
          ),
        500 + i * 250,
      );
    });
    each(ids, saved ? `Ran the script "${saved.name}"` : `Ran command: ${first}`, 'command');
    return () => timers.forEach(clearTimeout);
  },
  notify: async (ids, n) => {
    each(ids, `Sent message: ${n.text}`);
    return well(ids, n.kind === 'toast' || n.kind === 'push' ? 'asked' : 'passed');
  },
  openUrl: async (ids, url) => {
    each(ids, `Opened ${url}`);
    return well(ids);
  },
  uninstallAgent: async ids => {
    await later(0, 900);
    ids.forEach(id => updateDevice(id, { online: false, seen: 0 }));
    each(ids, 'Asked the agent to uninstall itself', 'change');
    return well(ids, 'asked');
  },
  agent: async (ids, a) => {
    each(ids, `Agent action: ${a}`);
    return well(ids, a === 'restart' ? 'passed' : 'asked');
  },
  serverFile: async path => new File(['// a core'], path.split('/').pop()!),
  coreFile: async ids => {
    each(ids, 'Loaded a core from a file');
    return well(ids, 'asked');
  },
  upload: async (ids, files) => {
    await later(0, 900);
    each(ids, `Uploaded ${files.map(f => f.name).join(', ')}`, 'upload');
    return well(ids, 'passed');
  },
  mqtt: async ids => {
    each(ids, 'Sent an MQTT message');
    return well(ids, 'asked');
  },
  mqttLogin: async () => ({
    user: 'MCAuth1:Sample',
    pass: 'SAMPLE-PASSWORD',
    wsUrl: 'wss://mesh.example.com:443/mqtt.ashx',
    mpsUrl: 'mqtts://mesh.example.com:4433/',
  }),
  chat: () => '',
  end: async (id, s) => {
    closed.add(`${id} ${s.user.split('/')[2]}`);
    updateDevice(id, { watchers: device(id)!.watchers.filter(w => w.user !== s.user.split('/')[2]) });
    touched();
  },
  dismissHelp: async id => {
    store.helped(id);
    touched();
  },

  shares: async id => later([...sharesOf(id)], 150),
  async share(id, s) {
    const url = `https://mesh.example.com/sharing?c=SAMPLE-${id}-${sharesOf(id).length + 1}`,
      once = !s.repeat;
    sharesOf(id).push({
      id: `s${Date.now()}`,
      guest: s.guest,
      what: s.what,
      port: s.port,
      viewOnly: s.viewOnly,
      consent: s.consent,
      own: false,
      url,
      start: s.start ?? (s.minutes ? Date.now() : undefined),
      end: once ? (s.end ?? (s.minutes ? Date.now() + s.minutes * 60000 : undefined)) : undefined,
      minutes: once ? undefined : s.minutes,
      repeat: s.repeat,
    });
    told(id);
    log('change', 'Created a guest link', id);
    return url;
  },
  async unshare(id, share) {
    shares.set(
      id,
      sharesOf(id).filter(s => s.id !== share),
    );
    told(id);
  },
  watchShares(id, on) {
    const set = hearing.get(id) ?? new Set();
    set.add(on);
    hearing.set(id, set);
    return () => {
      set.delete(on);
    };
  },
  qr: async text => fakeCode(text),

  webPage: async () => {
    throw new Error('Sample devices have no web page to open');
  },
  router: async () => {
    throw new Error('Sample devices cannot be reached with the router program');
  },
  routerLinks: id =>
    device(id)?.os === 'windows'
      ? [{ label: 'Remote Desktop', protocol: 3, port: 3389 }]
      : [
          { label: 'SSH', protocol: 4, port: 22 },
          { label: 'SCP', protocol: 5, port: 22 },
        ],
  tool: () => undefined,
  kvmPage: () => undefined,

  formatted: async text => text,
  async report(id) {
    const d = device(id);
    if (!d) throw new Error('This device is gone');
    const { hw, net } = hardware(d);
    return later(
      {
        blocks: toBlocks(node(d), hw, net, info(id)!, { addr: `${d.publicIp}:49152`, time: now - d.seen * 60000 }),
        at: hw.time,
        gaps: [],
        raw: { hardware: hw, network: net },
      },
      120,
    );
  },
  refreshReport: () => later(undefined, 600),
  load(id, on) {
    const d = device(id)!;
    let cpu = (d.cpuLoad ?? 10) / 100,
      mem = d.ramUsed ?? 0.4;
    const tick = () => {
      cpu = Math.max(0.02, Math.min(0.98, (d.cpuLoad ?? 10) / 100 + (Math.random() - 0.5) * 0.2));
      mem = Math.max(0.1, Math.min(0.96, mem + (Math.random() - 0.5) * 0.01));
      on({
        cpu,
        memory: mem,
        heat: d.os === 'windows' ? [{ name: 'Processor', degrees: Math.round(42 + cpu * 30) }] : [],
      });
    };
    tick();
    const t = setInterval(tick, 1500);
    return () => clearInterval(t);
  },
  programs: async (id, all) => {
    if (device(id)?.os !== 'windows' && all) return [];
    return later(
      programsOf(id).filter(p => p.store === all),
      250,
    );
  },
  uninstallApp: async (id, p) => {
    await later(0, 900);
    installed.set(
      id,
      programsOf(id).filter(x => x.name !== p.name),
    );
    return { state: 'done', text: p.store ? 'Removed' : 'The uninstaller finished' };
  },
  talk(id, on) {
    const c = store.console(id, text => on({ from: 'agent', text }));
    return {
      greeting: c.greeting,
      stop: c.stop,
      send: (command, through) =>
        through === 'agent' ? c.send(command) : on({ from: through as Line['from'], text: 'The agent received this' }),
    };
  },
  registry: id => registryOf(id),
  process: async (_id, pid) => ({
    rows: [
      ['Process id', String(pid)],
      ...processRows({
        ProcessName: 'spoolsv',
        Path: 'C:\\Windows\\System32\\spoolsv.exe',
        UserName: 'NT AUTHORITY\\SYSTEM',
        SessionId: 1,
        HandleCount: 512,
        PrivateMemorySize: 9.4e6,
        WorkingSet: 2.1e7,
        StartTime: now - 4 * 3600000,
      }),
    ],
  }),
  async service(id, name) {
    const s = (await store.services(id)).find(x => x.id === name) ?? { name, on: true, state: 'Running' };
    return {
      name: s.name,
      state: s.state,
      running: s.on,
      rows: serviceRows({
        name,
        displayName: s.name,
        status: { state: s.on ? 'RUNNING' : 'STOPPED', pid: s.on ? 3388 : 0, isOwnProcess: true },
        startType: 'AUTO_START',
        user: 'LocalSystem',
      }),
    };
  },
  async serviceDo(id, name, action) {
    await later(0, 600);
    turnService(name, action);
    return sample.service(id, name);
  },
};
