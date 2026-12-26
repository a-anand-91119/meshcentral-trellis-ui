import { ask, base, listen, send, wsBase, type Msg } from '../../live/api.ts';
import { can, feature, fullAdmin, raw, site, touched } from '../../live/core.ts';
import { withKey } from '../../live/door.ts';
import { tail } from '../../live/map.ts';
import type { Idle, ServerApi } from './api.ts';
import { pagePlugins, stockPage } from './stock.ts';

type Handler = (message: Msg) => void;
const handlers = new Set<Handler>();
let sources: string[] | undefined;
/** "serverFeatures" of the server's own page: which parts of the Server section are switched on. */
let switches = 0;
let plugins = false,
  refuses = false,
  tags = 0;

const eventOf = (m: Msg): Msg => (m.action === 'event' ? m.event : m);
function remember(m: Msg) {
  const e = eventOf(m);
  if (e?.action === 'traceinfo') sources = Array.isArray(e.traceSources) ? e.traceSources : [];
}
const newTag = () => `next-server-${Date.now().toString(36)}-${tags++}`,
  TYPED = 'next-console';

/** The state of cloud backups and running traces are only sent when a connection opens, so this opens a second one for a moment. */
function readGreeting() {
  const socket = new WebSocket(withKey(wsBase + 'control.ashx'));
  const late = setTimeout(() => socket.close(), 4000);
  socket.onclose = () => clearTimeout(late);
  socket.onmessage = e => {
    let m: Msg;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    remember(m);
    if (['serverBackup', 'traceinfo'].includes(m.action)) handlers.forEach(h => h(m));
  };
}

/* Most answers do not say which request they belong to. So requests of one kind are sent one after the other. */
const lanes = new Map<string, Promise<unknown>>();
function inTurn<T>(lane: string, work: () => Promise<T>): Promise<T> {
  const mine = (lanes.get(lane) ?? Promise.resolve()).then(work);
  lanes.set(
    lane,
    mine.catch(() => undefined),
  );
  return mine;
}
/** Requests that can end in a "pluginError", which does not say for which plugin. */
const canFail = ['addplugin', 'installplugin', 'getpluginversions'];

let busy = false;
/** Takes back a password the server may still keep for the next backup, whoever starts that one. */
function forgetPassword() {
  if (site('restore'))
    try {
      send({ action: 'serverbackuppassword', check: false, password: '', override: true });
    } catch {
      /* The connection is gone. */
    }
}

/** Days without a connection after which the server removes a device of this group. What the group says goes before what the configuration says. */
function limitOf(mesh: Msg | undefined): number {
  const days = typeof mesh?.expireDevs === 'number' ? mesh.expireDevs : raw.server.autoremoveinactivedevices;
  return days >= 1 && days <= 2000 ? days : 0;
}
const paged = () => !!raw.page && (raw.page.total > raw.page.limit || !!raw.page.filter);

export const live: ServerApi = {
  send,
  listen(handler) {
    const stop = listen(m => {
      remember(m);
      handler(m);
    });
    handlers.add(handler);
    return () => {
      stop();
      handlers.delete(handler);
    };
  },
  call(message, reply = message.action, { ms, match = () => true, event = false } = {}) {
    const fails = canFail.includes(message.action),
      lane = fails || reply === 'updatePluginList' ? 'plugins' : reply;
    return inTurn(lane, async () => {
      const r = await ask(
        message,
        m =>
          (fails && m.action === 'pluginError') ||
          ((event || m.action !== 'event') && eventOf(m)?.action === reply && match(eventOf(m))),
        ms,
      );
      const refused = typeof r.result === 'string' && r.result.toLowerCase() !== 'ok';
      if (r.action === 'pluginError' || r.error || refused) throw new Error(String(r.msg ?? r.error ?? r.result));
      return eventOf(r);
    });
  },

  async open() {
    const { vars, html } = await stockPage();
    switches = Number(vars.serverFeatures);
    plugins = pagePlugins(html) !== undefined;
    refuses = false;
    if (fullAdmin()) readGreeting();
    // The page offers backup and restore, but whether the server lets them through only shows when it answers.
    if ((switches & 1 && site('backup')) || (switches & 2 && site('restore'))) {
      ask(
        { action: 'serverbackuppassword', check: true, dialog: 'probe' },
        m => m.action === 'backuprestore' && m.dialog === 'probe',
        8000,
      ).catch((e: Error) => {
        if (/no answer/i.test(e.message)) {
          refuses = true;
          touched();
        }
      });
    }
  },
  may() {
    const on = (bit: number) => (switches & bit) !== 0,
      admin = fullAdmin(),
      update = site('update'),
      token = feature(0x100, 2),
      open = !refuses;
    return {
      page: on(64) && (site('backup') || site('restore') || update),
      token,
      refuses,
      admin,
      backup: on(1) && site('backup') && open,
      restore: on(2) && site('restore') && open,
      versions: on(4) && update,
      selfUpdate: feature(0x800),
      logs: on(8) && update,
      config: on(128) && update && open,
      console: on(16) && admin && !token,
      trace: on(32) && admin,
      plugins: plugins && admin,
      drive: on(1) && admin && !token && open,
    };
  },
  warnings: () => raw.warnings,

  command(value, print) {
    const tag = newTag(),
      stop = listen(m => {
        if (m.action === 'serverconsole' && m.tag === tag) print(String(m.value));
      });
    try {
      send({ action: 'serverconsole', value, tag });
    } catch (e) {
      stop();
      throw e;
    }
    return stop;
  },
  async answer(value, ms = 8000) {
    const tag = newTag(),
      r = await ask({ action: 'serverconsole', value, tag }, m => m.action === 'serverconsole' && m.tag === tag, ms);
    return String(r.value);
  },
  type: value => send({ action: 'serverconsole', value, tag: TYPED }),
  printed: print =>
    listen(m => {
      if (m.action === 'serverconsole' && (m.tag === TYPED || m.tag == null)) print(String(m.value));
    }),

  about: () => raw.server,
  traceSources: () => sources,
  async backup(password, override) {
    const asked = performance.now();
    try {
      const ready = await live.call(
        { action: 'serverbackuppassword', check: false, prepare: true, password, override },
        'serverbackupready',
        { ms: 31 * 60000 },
      );
      if (!ready.ok) throw new Error(ready.msg ?? 'The server could not make a backup');
      const took = performance.now() - asked,
        r = await fetch(withKey(base + 'backup.zip'), { cache: 'no-store' }),
        type = r.headers.get('content-type') ?? '';
      if (!r.ok || !/zip/i.test(type))
        throw new Error(
          (!r.ok && /text\/plain/.test(type) && (await r.text()).trim().slice(0, 300)) ||
            'The server did not send a backup file',
        );
      // Both times are the server's own, so it does not matter whether the clock here is right.
      const time = (name: string) => Date.parse(r.headers.get(name) ?? '') || undefined,
        made = time('last-modified'),
        now = time('date'),
        old = !!made && !!now && now - made > took + 3000;
      if (old) forgetPassword();
      const named = /filename="?([^";]+)"?/i
        .exec(r.headers.get('content-disposition') ?? '')?.[1]
        .replace(/[^\w.() -]/g, '_');
      return { file: await r.blob(), name: named || 'backup.zip', made, old };
    } catch (e) {
      forgetPassword();
      throw e;
    }
  },
  async restore(file, password, override) {
    send({ action: 'serverbackuppassword', check: false, password, override });
    const body = new FormData();
    body.append('datafile', file);
    let r: Response;
    try {
      r = await fetch(withKey(base + 'restoreserver.ashx'), { method: 'POST', body });
    } catch {
      forgetPassword();
      throw new Error(
        'The connection broke during the upload. If the server restarts now, it had the whole file. Check then that your data is there.',
      );
    }
    if (!r.ok) {
      forgetPassword();
      throw new Error(
        r.status === 401
          ? 'The server refused this backup. Your account may not restore, or your sign-in has ended.'
          : `The server refused this backup (${r.status}).`,
      );
    }
  },
  async alone(work) {
    const taken = () => new Error('Another backup or restore is still running in this browser. Wait until it is done.');
    // Locks reach across windows, but browsers only have them on secure pages.
    if (navigator.locks)
      return navigator.locks.request('server-backup', { ifAvailable: true }, lock => {
        if (!lock) throw taken();
        return work();
      });
    if (busy) throw taken();
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  },
  pluginPage: name => withKey(`${base}pluginadmin.ashx?pin=${encodeURIComponent(name)}`),
  // Devices kept for an open page only are left out: news about them stops, so they may not be online any more.
  devices: () => ({
    more: paged(),
    list: [...raw.nodes.values()]
      .filter(n => !n.away)
      .map(n => {
        const id = String(n._id),
          own = id.split('/').at(-1)!;
        return { id, online: !!(n.conn & 1), rights: can(own, 'remote') || can(own, 'viewOnly') };
      }),
  }),
  me: () => String(raw.me._id ?? ''),
  uses() {
    const meshes = raw.meshes,
      users = raw.users,
      teams = Object.values(raw.ugroups),
      of = (f: (u: Msg) => unknown) => (users.length ? users.filter(f).length : undefined);
    return {
      groups: meshes.length,
      people: users.length || undefined,
      recorded: meshes.filter(m => m.flags & 4).length,
      recordedPeople: of(u => u.flags & 2),
      recordedTeams: teams.length ? teams.filter(g => g.flags & 2).length : undefined,
      invited: meshes.filter(m => m.invite?.codes?.length).length,
      removing: meshes.filter(m => typeof m.expireDevs === 'number' && limitOf(m)).length,
      kvm: meshes.filter(m => m.mtype === 4).length,
      amt: [...raw.nodes.values()].filter(n => n.intelamt?.state === 2).length,
      placed: [...raw.nodes.values()].filter(n => n.userloc || n.gpsloc || n.wifiloc || n.iploc).length,
      phones: of(u => u.phone),
      messaging: of(u => u.msghandle),
      browsers: of(u => u.webpush),
      twoStep: of(u => u.otpsecret || u.otphkeys || u.otpekey || u.otpduo || u.otpdev),
    };
  },
  usedBy: what =>
    Object.fromEntries(
      raw.meshes
        .map(m => [
          tail(m._id),
          what === 'removal' ? limitOf(m) : what === 'recording' ? m.flags & 4 : (m.invite?.codes?.length ?? 0),
        ])
        .filter(([, n]) => n),
    ),
  removes: () => limitOf(undefined) > 0 || raw.meshes.some(m => limitOf(m) > 0),
  async idle() {
    const r = await ask({ action: 'lastconnects' }),
      now = Date.now();
    return {
      more: paged(),
      list: Object.entries((r.lastconnects ?? {}) as Record<string, number>).flatMap(([id, time]): Idle[] => {
        const n = raw.nodes.get(id),
          mesh = raw.meshes.find(m => m._id === n?.meshid),
          limit = limitOf(mesh);
        return n && !n.conn && limit
          ? [
              {
                id: tail(id),
                name: String(n.name),
                group: String(mesh?.name ?? ''),
                days: Math.floor((now - time) / 86400000),
                limit,
              },
            ]
          : [];
      }),
    };
  },
};
