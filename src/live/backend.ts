import type { Backend, Proc, Service } from '../backend.ts';
import type { SessionKind } from '../data/types.ts';
import { inPlace } from '../mode.ts';
import { get, set, setSession, toast, updateDevice } from '../store.ts';
import {
  Halted,
  Offline,
  ask,
  askAgent,
  base,
  closeChannel,
  cutShort,
  listen,
  openChannel,
  refusal,
  send,
  signOut as leave,
  type Msg,
} from './api.ts';
import { confirmed, fullAdmin, nodeOf as node, raw, request, touched } from './core.ts';
import { fetchPage, forgetMain, isDoor, lookAhead, madeFor, noteIn, wasIn, withKey } from './door.ts';
import { FilesLink } from './files.ts';
import { nodeId, setDomain, tail, toDetails, toDevice, toEvent, toGroup, toPerson, userKey } from './map.ts';
import { at, dropAll, links, open } from './links.ts';
import { may } from './may.ts';
import { backupCodesHint, tellOthers, watchNotices } from './notices.ts';
import { holdPrefs, loadPrefs, onStranger, openPrefs, watchPrefs } from './prefs.ts';
import { onRemoved, resetNotices } from '../ui/notices.ts';
import { mustAddStep } from '../parts/account/steps.ts';
import { leaving } from '../ui/leave.ts';
import { whyEnded, whyHalted } from '../parts/door/ended.ts';

/* Keeps the store in step with the server, and answers the pages through the contract in backend.ts. */
const { nodes } = raw;
let retry = 0,
  round = 0,
  wired = false,
  held = false,
  cut = false;
const names = () => Object.fromEntries(raw.users.map(u => [u._id, u.realname || u.name]));
const own = () => (raw.users.length ? raw.users : raw.me._id ? [raw.me] : []);
const groupNames = () => Object.fromEntries(Object.entries(raw.ugroups).map(([k, v]) => [k, v.name]));

function drawDevices(only?: string) {
  touched();
  const n = names(),
    me = raw.me;
  if (only) {
    const raw = nodes.get(only);
    if (raw) set(s => ({ devices: s.devices.map(d => (d.id === tail(only) ? toDevice(raw, n, me._id, d) : d)) }));
    return;
  }
  const old = new Map(get().devices.map(d => [d.id, d]));
  const devices = [...nodes.values()].map(x => toDevice(x, n, me._id, old.get(tail(x._id)))),
    here = new Set(devices.map(d => d.id));
  // A device that is gone, or that this account may not see any more, takes its open sessions along.
  for (const [k, l] of links) {
    const [id, kind] = k.split(' ');
    if (here.has(id)) continue;
    links.delete(k);
    l.close();
    setSession(id, kind as SessionKind, null);
  }
  set(s => ({ devices, ...(s.tabs.every(t => here.has(t)) ? {} : { tabs: s.tabs.filter(t => here.has(t)) }) }));
}
/** The server sends some events about devices this account has no access to, for example to the group a device was moved out of. */
const visible = (nodeid: string, n: Msg) =>
  raw.meshes.some(m => m._id === n.meshid) ||
  !!raw.me.links?.[nodeid] ||
  Object.keys(raw.me.links ?? {}).some(l => l.startsWith('ugrp/') && n.links?.[l]);
/** Updates in the background: tried again when the server does not answer, and said when the lists stay behind. */
function follow(job: () => Promise<unknown>, left = 2) {
  const turn = round;
  job().catch((e: Error) => {
    if (turn !== round || e instanceof Offline) return;
    if (left)
      setTimeout(() => {
        if (turn === round) follow(job, left - 1);
      }, 5000);
    else toast('Some changes could not be read from the server. Load the page again to see them.', 'bad');
  });
}
const drawGroups = () => {
  touched();
  set({ groups: raw.meshes.map(m => toGroup(m, groupNames())).sort((a, b) => a.name.localeCompare(b.name)) });
};
const drawPeople = () => {
  touched();
  set({
    people: own()
      .map(u => toPerson(u, raw.online, groupNames()))
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
};

function onEvent(e: Msg) {
  const id = e.nodeid ?? e.node?._id,
    old = id && nodes.get(id);
  switch (e.action) {
    case 'nodeconnect':
      if (old) {
        nodes.set(id, {
          ...old,
          conn: e.conn,
          pwr: e.pwr,
          lastconnect: Date.now(),
          ...(e.conn & 1 ? {} : { sessions: undefined, sessionNames: undefined }),
        });
        drawDevices(id);
      }
      break;
    case 'devicesessions':
      if (old) {
        const sessions = Object.fromEntries(
            Object.entries(e.sessions ?? {}).filter(([, v]) => Object.keys(v ?? {}).length),
          ),
          some = Object.keys(sessions).length > 0;
        nodes.set(id, {
          ...old,
          sessions: some ? sessions : undefined,
          sessionNames: some ? e.sessionNames : undefined,
        });
        drawDevices(id);
      }
      break;
    case 'changenode':
      if (old) {
        nodes.set(id, {
          ...e.node,
          meshid: e.node.meshid ?? old.meshid,
          conn: e.node.conn ?? old.conn,
          pwr: e.node.pwr ?? old.pwr,
          sessions: e.node.sessions ?? old.sessions,
          sessionNames: e.node.sessionNames ?? old.sessionNames,
          ...(old.away ? { away: true } : {}),
        });
        drawDevices(id);
      }
      break;
    case 'nodemeshchange':
    case 'addnode':
      if (e.node) {
        const n: Msg = { ...old, ...e.node, meshid: e.newMeshId ?? e.node.meshid ?? e.meshid };
        if (visible(e.node._id, n)) nodes.set(e.node._id, n);
        else if (!old) break;
        else {
          nodes.delete(e.node._id);
          forgetSeen();
        }
        drawDevices();
      }
      break;
    case 'removenode':
      nodes.delete(e.nodeid);
      drawDevices();
      break;
    case 'deletemesh':
      for (const [k, n] of nodes) if (n.meshid === e.meshid) nodes.delete(k);
      raw.meshes = raw.meshes.filter(m => m._id !== e.meshid);
      drawDevices();
      follow(regroup);
      break;
    case 'createmesh':
    case 'meshchange':
      follow(regroup);
      break;
    case 'serverinfochange':
      if (typeof e.lock2factor === 'boolean') raw.server = { ...raw.server, lock2factor: e.lock2factor };
      touched();
      break;
    case 'accountcreate':
    case 'accountchange':
    case 'accountremove':
      if (e.account && e.account._id === raw.me._id) {
        const was = raw.me;
        raw.me = e.account;
        newRights(was);
        drawMe();
        if (held && !mustAddStep()) follow(load);
        else held = mustAddStep();
      }
      if (!held) {
        follow(() => refresh('users'));
        if (e.nodeListChange === raw.me._id) follow(() => regroup(true));
      }
      break;
    case 'createusergroup':
    case 'usergroupchange':
    case 'deleteusergroup':
      follow(() => refresh('ugroups'));
      if (e.action !== 'createusergroup') follow(() => regroup(true));
      break;
    case 'wssessioncount':
      if (e.userid) {
        raw.online = { ...raw.online, [e.userid]: e.count };
        drawPeople();
      }
      break;
    case 'login':
      raw.users = raw.users.map(u =>
        u._id === e.userid
          ? {
              ...u,
              login: Math.floor(Date.parse(e.time ?? new Date().toISOString()) / 1000),
              ...(e.account ? { access: e.account.access ?? u.access } : {}),
            }
          : u,
      );
      drawPeople();
      break;
    // Somebody signed this account out, perhaps in another window of this browser, on the server's own page.
    case 'logout':
      if (e.userid === raw.me._id)
        follow(async () => {
          const turn = round;
          if (!(await stillMine(raw.me)) && turn === round) leavePage(elsewhere);
        });
      break;
  }
  const line = e.nolog ? null : toEvent({ time: new Date().toISOString(), ...e });
  if (line) set(s => ({ events: [line, ...s.events].slice(0, 2000) }));
}
const drawMe = () => {
  const me = raw.me;
  touched();
  set({ me: { id: userKey(me._id), name: me.realname || me.name, email: me.email ?? '' } });
};
const running = new Map<string, Promise<void>>(),
  queued = new Map<string, Promise<void>>();
let serial = 0;
const tagged = (action: string, more: Msg = {}) => {
  const tag = `next-${++serial}`;
  return ask({ action, ...more, tag }, r => r.action === action && r.tag === tag);
};
async function read(what: 'meshes' | 'users' | 'ugroups') {
  if (what === 'ugroups') {
    raw.ugroups = (await tagged('usergroups')).ugroups ?? {};
    drawGroups();
    drawPeople();
  } else if (what === 'meshes') {
    const was = raw.meshes;
    raw.meshes = ((await tagged('meshes')).meshes ?? []).filter((m: Msg) => !m.deleted);
    if (was.some(w => !raw.meshes.some(m => m._id === w._id))) forgetSeen();
    drawGroups();
  } else if (manager()) {
    const users = (await tagged('users')).users ?? [];
    if (manager()) {
      raw.users = users;
      drawPeople();
    }
  }
}
/** Reads one of the lists again. A change that arrives while the answer is on its way asks once more afterwards, however many there were. */
export function refresh(what: 'meshes' | 'users' | 'ugroups'): Promise<void> {
  const now = running.get(what);
  if (!now) {
    const p = read(what).finally(() => running.delete(what));
    running.set(what, p);
    return p;
  }
  let then = queued.get(what);
  if (!then) {
    then = now
      .catch(() => undefined)
      .then(() => {
        queued.delete(what);
        return refresh(what);
      });
    queued.set(what, then);
  }
  return then;
}
const manager = () => ((raw.me.siteadmin ?? 0) & 2) !== 0;
const readOnline = () =>
  ask({ action: 'wssessioncount' }).then(r => {
    raw.online = r.wssessions ?? {};
    drawPeople();
  });
/** For an account without access to anything the server does not answer at all. */
const readEvents = async () => {
  if (!raw.me.links) set({ events: [] });
  else
    await tagged('events', { limit: 500 }).then(r =>
      set({ events: (r.events as Msg[]).map(toEvent).filter(e => e !== null) }),
    );
};
/** A group or a shared device was taken away from this account: events and an open dialog may be about it. */
const forgetSeen = () => {
  set({ events: [], dialog: null });
  if (!mustAddStep()) follow(readEvents);
};
/** What this account may read has changed: what it may not read any more goes at once, with any open dialog. True when that is so. */
function dropRead(was: Msg) {
  if (Object.keys(was.links ?? {}).some(k => /^(node|ugrp)\//.test(k) && !raw.me.links?.[k])) forgetSeen();
  const all = (u: Msg) => [u.siteadmin ?? 0, u.removeRights ?? 0, ...(u.groups ?? [])].join();
  if (all(was) === all(raw.me)) return false;
  raw.users = [];
  raw.online = {};
  raw.warnings = undefined;
  raw.ugroups = Object.fromEntries(Object.entries(raw.ugroups).map(([k, v]) => [k, { name: v.name }]));
  set({ events: [], dialog: null, finder: false });
  drawPeople();
  return true;
}
/** The same while connected: the rest is asked for again. */
function newRights(was: Msg) {
  if (!dropRead(was) || held || mustAddStep()) return;
  follow(readEvents);
  follow(readOnline);
  follow(() => refresh('ugroups'));
  if (was.siteadmin !== raw.me.siteadmin || was.removeRights !== raw.me.removeRights) follow(() => regroup(true));
}

/* The server remembers the page and the search for this connection, so every request says which ones are meant. */
const wish = { skip: 0, filter: '' };
let reading = 0,
  unproven = false;
type Reply = Msg & { nodes: Record<string, Msg[]> };
const spread = (r: Reply) =>
  Object.entries(r.nodes ?? {}).flatMap(([meshid, list]) =>
    list.map((n): [string, Msg] => [n._id, { ...n, name: n.name ?? '', meshid }]),
  );
/** Reads the devices. A server with "maxDeviceView" answers with one page of them, chosen by `skip` and a name `filter`.
    When requests overlap only the last one counts. `prove` asks about open devices that are not on the page, for when rights may have changed. */
export function loadNodes(want: { skip?: number; filter?: string } = {}, prove = false): Promise<void> {
  Object.assign(wish, want);
  unproven ||= prove;
  const turn = ++reading;
  return inLine(async () => {
    if (turn === reading) await readNodes(turn);
  });
}
/* With pages the server only sends events about the devices of its last answer, so these requests go one after another and the page is always the last of them. */
let line: Promise<unknown> = Promise.resolve();
const inLine = <T>(job: () => Promise<T>): Promise<T> => {
  const mine = line.then(job);
  line = mine.catch(() => undefined);
  return mine;
};
const single = async (id: string) =>
  spread((await request({ action: 'nodes', id, skip: 0, filter: '' }, 30000)) as Reply).find(([x]) => x === id)?.[1];
/** Reads one device by its full id, wherever it is in the list. Undefined when it is gone or not for this account. */
export async function readNode(id: string): Promise<Msg | undefined> {
  const n = await inLine(() => single(id));
  if (raw.page) await loadNodes();
  return n;
}
async function readNodes(turn: number) {
  const page = () => request({ action: 'nodes', ...wish }, 30000) as Promise<Reply>;
  let r = await page();
  if (turn !== reading) return;
  const { tabs, sessions } = get(),
    paged = () => typeof r.limit === 'number' && (r.totalcount != null || !!r.filter),
    here = new Set(spread(r).map(([id]) => id));
  const kept = new Map(
    paged()
      ? [...nodes].filter(
          ([id]) => !here.has(id) && (tabs.includes(tail(id)) || Object.keys(sessions[tail(id)] ?? {}).length),
        )
      : [],
  );
  if (unproven && kept.size) {
    for (const id of [...kept.keys()]) {
      const one = await single(id).catch(e => {
        if (e instanceof Offline) throw e;
        return undefined;
      });
      if (turn !== reading) return;
      if (one) kept.set(id, one);
      else kept.delete(id);
    }
    r = await page();
    if (turn !== reading) return;
  }
  unproven = false;
  raw.page = paged()
    ? { total: r.totalcount ?? here.size, skip: r.skip ?? 0, limit: r.limit, filter: r.filter ?? '' }
    : null;
  if (raw.page) wish.skip = raw.page.skip;
  nodes.clear();
  for (const [id, n] of spread(r)) nodes.set(id, n);
  for (const [id, n] of kept) if (!nodes.has(id)) nodes.set(id, { ...n, away: true });
  drawDevices();
}
/** Rights may have changed: reads the groups, and the devices when the groups are not the same ones any more. */
async function regroup(force = false) {
  const ids = () =>
      raw.meshes
        .map(m => m._id)
        .sort()
        .join(),
    before = ids();
  await refresh('meshes');
  if (force || ids() !== before) await loadNodes({}, true);
}

async function load() {
  holdPrefs();
  // Until a required second step is set up the server answers nothing but the account's own settings.
  held = mustAddStep();
  if (held) {
    set({ link: 'in' });
    return loadPrefs();
  }
  await refresh('meshes');
  if (fullAdmin()) raw.warnings ??= []; // They come before the first answer, or not at all.
  await loadNodes({}, true);
  drawPeople();
  set({ link: 'in' });
  // The rest fills in as it arrives, and some of it only administrators may read.
  await Promise.allSettled([
    loadPrefs(),
    refresh('ugroups'),
    readOnline(),
    refresh('users'),
    readEvents(),
    ...((raw.me.siteadmin ?? 0) & 16
      ? [
          ask({ action: 'serverversion' }).then(r =>
            set(s => ({ server: { ...s.server, version: r.tags?.current ?? '' } })),
          ),
        ]
      : []),
    ...((raw.me.siteadmin ?? 0) & 21 ? [Promise.resolve(send({ action: 'serverstats', interval: 10000 }))] : []),
  ]);
  drawPeople();
  drawDevices();
  backupCodesHint();
}
const statNames: Record<string, string> = {
  AgentSessions: 'Connected agents',
  ConnectedUsers: 'Signed-in people',
  UsersSessions: 'Browser sessions',
  RelaySessions: 'Relay sessions',
  ConnectedIntelAMT: 'Intel AMT connections',
  UserAccounts: 'Accounts',
  DeviceGroups: 'Device groups',
};
function onMessage(m: Msg) {
  if (m.action === 'event') onEvent(m.event);
  else if (m.action === 'serverinfo') {
    raw.server = m.serverinfo;
    setDomain(m.serverinfo.domain ?? '');
    set(s => ({ server: { ...s.server, name: m.serverinfo.name } }));
  } else if (m.action === 'userinfo') {
    if (raw.me._id && raw.me._id !== m.userinfo._id) return leavePage();
    const was = raw.me;
    raw.me = m.userinfo;
    raw.warnings = undefined;
    if (was._id) dropRead(was);
    tell({ in: raw.me._id });
    openPrefs(raw.me._id);
    noteIn(true);
    drawMe();
  } else if (m.action === 'serverwarnings') {
    raw.warnings = m.warnings ?? [];
    touched();
  } else if (m.action === 'serverstats' && m.values)
    set(s => ({
      server: {
        ...s.server,
        facts: Object.entries(statNames).flatMap(([k, label]): [string, number][] => {
          const v = m.values.ServerState?.[k] ?? m.values[k];
          return typeof v === 'number' ? [[label, v]] : [];
        }),
      },
    }));
}

/* All windows of a browser share one sign-in. When it ends or changes in one of them, the others must not go on showing what the last person saw.
   Signing out takes a moment. Until the server has done it the session still works, so the other windows clear themselves at once and wait instead of connecting again. */
type Word = {
  /** Signed in. */ in?: string;
  /** Signing out now. */ leaving?: string;
  /** Signed out. */ out?: string;
  /** The server did not answer. */ unsure?: string;
};
const windows = new BroadcastChannel(`mesh-next ${base}`),
  elsewhere = 'You signed out in another window.';
let parked: Msg | undefined;
const tell = (m: Word) => {
  try {
    windows.postMessage(m);
  } catch {
    /* the page is closing */
  }
};
windows.onmessage = e => {
  const m = e.data as Word,
    me = (raw.me._id ?? parked?._id ?? (get().unsure ? leaver._id : undefined)) as string | undefined;
  if (!me) return;
  if (m.out === me) leavePage(elsewhere);
  else if (m.in && (m.in !== me || get().unsure)) leavePage();
  else if (m.leaving === me && raw.me._id) park();
  else if (m.unsure === me && parked && !raw.me._id) {
    leaver = parked;
    round++;
    set({ link: 'out', unsure: true });
  }
};
/** Another window is signing out. It says how that went, but it may also be closed meanwhile or go to another site, so the server is asked as well. */
function park() {
  parked = raw.me;
  const turn = ++round,
    me = parked;
  closeChannel();
  empty();
  set({ link: 'starting', halted: undefined });
  const look = async (left: number) => {
    if (turn !== round) return;
    const still = await stillMine(me).catch(() => undefined);
    if (turn !== round) return;
    if (still === false) leavePage(elsewhere);
    else if (left) setTimeout(() => void look(left - 1), 4000);
    else if (still) leavePage();
    else {
      leaver = me;
      set({ link: 'out', unsure: true });
    }
  };
  setTimeout(() => void look(6), 4000);
}
/** Who this browser is signed in as on the server. "Nobody" may also mean that the session is only good at another address of this computer.
    Fails when the server cannot be asked or does not say. */
async function whose(me: Msg): Promise<'mine' | 'other' | 'nobody'> {
  const { ok, vars } = await fetchPage('', { signal: AbortSignal.timeout(6000) });
  if (!ok) throw new Error('The server could not be asked');
  if (isDoor(vars)) return 'nobody';
  const mine = 'webState' in vars ? madeFor(vars, me) : undefined;
  if (mine === undefined) throw new Error('The server did not say');
  return mine ? 'mine' : 'other';
}
const stillMine = async (me: Msg) => (await whose(me)) === 'mine';

/** The connection and the server's page belong to two different people. Loading again sorts that out, once: it must not turn into a loop. If it does not help, the settings stay unread. */
function startOver() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('stranger') ?? 0) < 60000) return;
    sessionStorage.setItem('stranger', String(Date.now()));
  } catch {
    return;
  }
  leavePage();
}

/** Connects and loads. Shows the sign-in page when nobody is signed in. */
export async function boot(): Promise<void> {
  if (!wired) {
    wired = true;
    watchNotices();
    onRemoved(tellOthers);
    listen(onMessage);
    watchPrefs();
    onStranger(startOver);
  }
  const turn = ++round,
    again = (ms: number) => {
      clearTimeout(retry);
      if (turn === round) retry = window.setTimeout(boot, ms);
    };
  clearTimeout(retry);
  // The first time, the sign-in page is asked for as well, unless somebody was signed in at the last visit. It answers sooner than the connection does.
  if (turn === 1 && !wasIn())
    lookAhead().then(
      p => {
        if (turn === round && get().link === 'starting' && isDoor(p.vars))
          set(s => ({ link: 'out', ended: forgetWhy() || s.ended }));
      },
      () => undefined,
    );
  const halt = (h: { title: string; text: string }) => {
    cut = false;
    closeChannel();
    dropAll();
    set(s => ({ halted: h, link: s.link === 'out' ? 'out' : 'lost' }));
  };
  try {
    // MeshCentral 1.3.3 does not take login tokens of more than 24 days in a browser. A session with a token that was cut off right away may be one, so it does not try again by itself.
    if (cut) {
      const { vars } = await fetchPage('');
      if (turn !== round) return;
      if (Number(vars.features2) & 0x100) return halt(whyHalted('token'));
    }
    if (
      await openChannel(halted => {
        if (turn !== round) return;
        if (halted) return halt(whyHalted(halted.message));
        cut = get().link !== 'in';
        set({ link: 'lost' });
        dropAll();
        again(2000);
      })
    ) {
      if (turn === round) {
        await load();
        if (turn === round) {
          cut = false;
          forgetWhy();
        }
      }
    } else if (turn === round) {
      noteIn(false);
      const why = whyEnded(refusal, get().link === 'lost');
      if (raw.me._id) leavePage(why);
      else set(s => ({ link: 'out', ended: why ?? (forgetWhy() || s.ended) }));
    }
  } catch (e) {
    if (turn !== round) return;
    if (e instanceof Halted) return halt(whyHalted(e.message));
    closeChannel();
    cut ||= cutShort;
    set(s => ({ link: s.link === 'out' ? 'out' : 'lost' }));
    again(4000);
  }
}
/** For the button on the page that says why the server ended the connection. */
export function connectAgain() {
  set({ halted: undefined, link: raw.me._id ? 'lost' : 'starting' });
  void boot();
}
/** The reason for leaving is shown after the page has loaded again. Reading it takes it away. */
const WHY = 'ended';
const forgetWhy = () => {
  try {
    const t = sessionStorage.getItem(WHY) ?? undefined;
    sessionStorage.removeItem(WHY);
    return t;
  } catch {
    return undefined;
  }
};
/** Everything the last person could see goes with the page: records, settings, open sessions and what any part of the interface remembers. */
function leavePage(why?: string, to?: string) {
  round++;
  closeChannel();
  empty();
  set({ link: 'starting', halted: undefined });
  try {
    if (why) sessionStorage.setItem(WHY, why);
    else sessionStorage.removeItem(WHY);
  } catch {
    /* it is only not explained then */
  }
  const u = new URL(location.href);
  if (u.searchParams.has('filter')) {
    u.searchParams.delete('filter');
    history.replaceState(null, '', u);
  } // what one person looked for is not for the next
  leaving();
  if (to) location.href = to;
  else location.reload();
}
/** Forgets everything the last person could see. */
function empty() {
  clearTimeout(retry);
  noteIn(false);
  dropAll();
  resetNotices();
  openPrefs('');
  forgetMain();
  nodes.clear();
  Object.assign(raw, {
    meshes: [],
    users: [],
    ugroups: {},
    online: {},
    me: {},
    server: {},
    warnings: undefined,
    page: null,
  });
  set({
    devices: [],
    groups: [],
    people: [],
    events: [],
    tabs: [],
    sessions: {},
    recordings: [],
    starred: [],
    dialog: null,
    chat: null,
    toasts: [],
    finder: false,
    navOpen: false,
    me: { id: '', name: '', email: '' },
    server: { name: '', version: '', facts: [] },
  });
}
/** Who signed out here last, for trying again. */
let leaver: Msg = {};
/** `why` is shown on the sign-in page. */
export async function signOut(why?: string) {
  if (raw.me._id) leaver = raw.me;
  // People who came through another site may have to leave there too. The server sends them on, which only works as a page visit.
  const me = leaver,
    away = String(me._id ?? '')
      .split('/')[2]
      ?.startsWith('~');
  round++;
  closeChannel();
  empty();
  set({ link: 'starting', unsure: false, halted: undefined });
  if (me._id) tell({ leaving: me._id });
  // The server ends whatever session this browser has now. If somebody else signed in through another window since, that one is not ours to end.
  // When that cannot be found out it is ended all the same: signing out must not fail quietly on a shared computer.
  const [was] = await Promise.all([
    whose(me).catch(() => 'mine'),
    Promise.race([dropPush(), new Promise(r => setTimeout(r, 1500))]),
  ]);
  const done = () => {
    if (me._id) tell({ out: me._id });
  };
  if (was === 'other') {
    done();
    return leavePage(why);
  }
  if (away) return leavePage(why, withKey('logout'));
  // A proxy with a sign-in of its own may have answered instead, so the server is asked once more.
  if ((await leave()) && (await whose(me).catch(() => 'nobody')) !== 'mine') {
    done();
    leavePage(why);
  } else {
    if (me._id) tell({ unsure: me._id });
    set({ link: 'out', unsure: true, ended: why });
  }
}
/** Messages for this account no longer come to this browser. False when the browser did not cancel them. */
export const dropPush = async () => {
  try {
    const old = await (await navigator.serviceWorker?.getRegistration(inPlace('')))?.pushManager.getSubscription();
    return !old || (await old.unsubscribe());
  } catch {
    return false;
  }
};

export const live: Backend = {
  files: id => (get().sessions[id]?.files?.state === 'open' ? (links.get(at(id, 'files')) as FilesLink) : null),
  open,
  close(id, kind) {
    const k = at(id, kind),
      l = links.get(k);
    links.delete(k);
    l?.close();
  },
  async clipboard(id) {
    if (!may(id).clipIn) throw new Error('You may not read the clipboard of this device.');
    return String((await askAgent(nodeId(id), 'getclip', { tag: 1 })).data ?? '');
  },
  async setClipboard(id, data) {
    if (!may(id).clipOut) throw new Error('You may not put text on the clipboard of this device.');
    const r = await askAgent(nodeId(id), 'setclip', { data }, 8000).catch(() => undefined);
    if (r?.success !== true) throw new Error('The device did not confirm it. Try again in a moment.');
  },

  addEvent: (id, text) =>
    confirmed({ action: 'setDeviceEvent', nodeid: nodeId(id), msg: encodeURIComponent(text) }, 'manual', nodeId(id)),
  async details(id) {
    const nodeid = nodeId(id),
      get1 = (action: string) =>
        ask({ action, nodeid }, r => r.action === action && (!r.nodeid || r.nodeid === nodeid)).catch(
          () => ({}) as Msg,
        );
    const [hw, net, last] = await Promise.all([get1('getsysinfo'), get1('getnetworkinfo'), get1('lastconnect')]);
    const { sections, patch } = toDetails(node(id), hw.hardware ?? {}, net, last.addr);
    updateDevice(id, {
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      ...(last.time && !get().devices.find(d => d.id === id)?.online ? { seenAt: last.time } : {}),
    });
    return sections;
  },
  processes: async id =>
    Object.entries(JSON.parse((await askAgent(nodeId(id), 'ps')).value) as Record<string, Msg>)
      .map(([key, p]): Proc => ({ pid: Number(p.pid ?? key), name: String(p.cmd ?? ''), user: p.user }))
      .filter(p => p.pid > 0 && p.name),
  async endProcess(id, p) {
    send({ action: 'msg', type: 'pskill', nodeid: nodeId(id), value: `${p.pid}|${p.name}` });
  },
  services: async id =>
    (JSON.parse((await askAgent(nodeId(id), 'services')).value || '[]') as Msg[])
      .filter(Boolean)
      .map((s): Service => {
        const state = String(s.status?.state ?? '');
        return {
          id: s.name,
          name: s.displayName || s.name,
          on: state === 'RUNNING',
          state: state ? state[0] + state.slice(1).toLowerCase().replace(/_/g, ' ') : '',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
};
