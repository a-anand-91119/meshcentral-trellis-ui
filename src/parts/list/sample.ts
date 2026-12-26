import type { Msg } from '../../live/api.ts';
import type { Device } from '../../data/types.ts';
import { csvCell } from '../../format.ts';
import { get, updateDevice } from '../../store.ts';
import type { Extras, ListApi, Paging } from './api.ts';
import { guestOf } from './words.ts';

/* Invented devices in the shape a server would send them, so the list, the search and the menus behave the same. */
const wait = (ms = 350) => new Promise<void>(r => setTimeout(r, ms));
const agents: Record<Device['os'], number> = { windows: 4, linux: 6, mac: 29, android: 14 };
const kinds = { desktop: 'kvm', terminal: 'terminal', files: 'files', registry: 'registry' } as const;
const made = new WeakMap<Device, Msg>(),
  places = new Map<string, string>(),
  started = Date.now();
const full = (id: string) => `node//${id}`,
  hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const extra: Record<string, Msg> = {
  n2: { guest: true },
  n8: { msg: { 1: { msg: 'The firewall was turned off by a local administrator.', icon: 3 } } },
  n19: { msg: { 1: { msg: 'Disk D: is almost full.', icon: 3 } } },
};

function record(d: Device): Msg {
  const known = made.get(d);
  if (known) return known;
  const h = hash(d.id),
    win = d.os === 'windows',
    sessions: Msg = {},
    more = extra[d.id] ?? {};
  for (const w of d.watchers) (sessions[kinds[w.kind]] ??= {})[`user//${w.user}`] = 1;
  if (more.guest) (sessions.terminal ??= {})[`user//marcus/guest:${btoa('Printer vendor')}`] = 1;
  if (more.msg) sessions.msg = more.msg;
  if (d.help) sessions.help = { [d.users[0]?.split('\\').pop() ?? 'user']: d.help };
  if (d.battery !== undefined) sessions.battery = { level: d.battery, state: h % 3 ? 'dc' : 'ac' };
  const n: Msg = {
    _id: full(d.id),
    name: d.name,
    rname: d.name.toLowerCase(),
    meshid: `mesh//${d.group}`,
    mtype: 2,
    icon: d.os === 'android' ? 3 : /Server|Ubuntu/.test(d.osName) ? 4 : d.tags.includes('laptop') ? 2 : 1,
    conn: d.online ? (d.amt?.state === 'Activated' ? 5 : 1) : 0,
    pwr: d.online ? 1 : d.battery !== undefined ? 6 : 0,
    agent: {
      id: agents[d.os],
      ver: 0,
      caps: d.os === 'android' ? 13 : d.os === 'linux' && !d.tags.includes('signage') ? 30 : 31,
      core: 'Nov 2 2026, 1184093245',
    },
    osdesc: d.osName,
    desc: d.desc,
    tags: d.tags.length ? d.tags : undefined,
    users: d.users,
    ip: d.publicIp,
    defaultRouteIp: d.ip,
    lastbootuptime: d.uptime === undefined ? undefined : Math.floor(started / 6e4) * 6e4 - d.uptime * 36e5,
    lastconnect: d.online ? started - (d.uptime ?? 1) * 36e5 : started - d.seen * 6e4,
    idletime: d.online && d.users.length ? h % 5400 : undefined,
    intelamt: d.amt && {
      ver: d.amt.version,
      state: d.amt.state === 'Activated' ? 2 : 0,
      flags: 4,
      host: d.ip,
      user: 'admin',
      tls: 1,
    },
    wsc: win
      ? {
          antiVirus: d.antivirus === 'ok' ? 'OK' : 'PROBLEM',
          autoUpdate: d.updates === 'ok' ? 'OK' : 'PROBLEM',
          firewall: d.firewall === 'ok' ? 'OK' : 'PROBLEM',
        }
      : undefined,
    sessions: Object.keys(sessions).length ? sessions : undefined,
    [places.has(d.id) ? 'userloc' : 'iploc']: places.get(d.id) ?? (d.at && `${d.at[1]},${d.at[0]}`),
    state: 0,
  };
  made.set(d, n);
  return n;
}
const extras: Extras = { buttons: {}, onDevice: {}, dialogs: {}, folded: false, hide: 0, relayPort: 0, relayHost: '' };
const none = async () => {
  await wait();
  throw new Error('This opens another program or page in the live version.');
};
export const sample: ListApi = {
  input: () => true,
  record,
  mesh: id => {
    const g = get().groups.find(x => `mesh//${x.id}` === id);
    return g && { _id: id, name: g.name, mtype: g.type === 'Agent' ? 2 : g.type === 'Intel AMT only' ? 1 : 3 };
  },
  rights: () => 0xffffffff,
  myId: () => 'user//priya',
  flags: () => ({
    bothNames: false,
    groupNames: false,
    longUsers: false,
    toTop: false,
    geo: true,
    noConnectAll: false,
    webRdp: true,
    webVnc: true,
    webSsh: true,
    newGroups: true,
    newDevices: true,
    fixedAddress: false,
  }),
  person(k) {
    const id = k.split('/')[2],
      guest = guestOf(k),
      name = get().people.find(p => p.id === id)?.name ?? id;
    return guest ? `${name}, guest ${guest}` : name;
  },
  extras: async () => extras,
  blocked: () => undefined,
  async endSession(d, kind, k) {
    await wait();
    if (extra[d.id]?.guest && k.includes('/guest:')) delete extra[d.id].guest;
    updateDevice(d.id, {
      watchers: k.includes('/guest:')
        ? [...d.watchers]
        : d.watchers.filter(w => !(kinds[w.kind] === kind && k === `user//${w.user}`)),
    });
  },
  async dismissHelp(d) {
    await wait();
    updateDevice(d.id, { help: undefined });
  },
  async details(ids, type) {
    await wait(700);
    const list = get().devices.filter(d => ids.includes(d.id));
    if (type === 'json')
      return JSON.stringify(
        list.map(d => ({
          node: record(d),
          sys: { hardware: { identifiers: { cpu_name: d.cpu, product_name: d.model, board_serial: d.serial } } },
        })),
        null,
        2,
      );
    return (
      [
        'id,name,osdesc,ip,cpu,model,serial,memory',
        ...list.map(d =>
          [record(d)._id, d.name, d.osName, d.publicIp, d.cpu, d.model, d.serial, d.ram && `${d.ram} GB`]
            .map(csvCell)
            .join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  },
  async place(id, at) {
    await wait();
    if (at) places.set(id, `${at.lat},${at.lon},${Math.floor(Date.now() / 1000)}`);
    else places.delete(id);
    updateDevice(id, {});
  },
  lastConnects: async () => undefined,
  page: (): Paging | null => null,
  paged: () => false,
  load: async () => undefined,
  webTool: none,
  webPage: none,
  router: none,
  routerLinks: () => undefined,
  customEvent: () => undefined,
  routerApp: none,
};
