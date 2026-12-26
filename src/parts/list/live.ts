import { ask, base, listen, send, type Msg } from '../../live/api.ts';
import { loadNodes } from '../../live/backend.ts';
import { confirmed, deviceRights, feature, fullAdmin, nodeOf, raw, site, touched } from '../../live/core.ts';
import { fetchPage } from '../../live/door.ts';
import { may as canDo } from '../../live/may.ts';
import { nodeId, tail } from '../../live/map.ts';
import { set } from '../../store.ts';
import { mustAddStep } from '../account/steps.ts';
import type { Extras, ListApi } from './api.ts';
import { guestOf, key } from './words.ts';

/** Sends something about a device's sessions and waits until the device reports that it happened. */
const until = (m: Msg, nodeid: string, done: (sessions: Msg) => boolean) =>
  new Promise<void>((ok, fail) => {
    const over = (f: () => void) => {
      clearTimeout(late);
      stop();
      f();
    };
    const stop = listen(r => {
      if (
        r.action === 'event' &&
        r.event?.action === 'devicesessions' &&
        r.event.nodeid === nodeid &&
        done(r.event.sessions ?? {})
      )
        over(ok);
    });
    const late = setTimeout(
      () =>
        over(() =>
          fail(new Error('The device did not confirm this. It may be offline, or you may not have permission.')),
        ),
      8000,
    );
    try {
      send(m);
    } catch (e) {
      over(() => fail(e as Error));
    }
  });
let extras: Promise<Extras> | undefined;
/** The server's name as other programs reach it. */
const host = () => {
  const name = String(raw.server.name ?? '');
  return !name.includes('.') || feature(2) ? new URL(base).hostname : name;
};
const folder = () => new URL(base).pathname;
const text = (v: unknown) => encodeURIComponent(String(v ?? ''));
const keyed = () => (key() ? `&key=${text(key())}` : '');
const cookie = async (m: Msg) => {
  const r = await ask(
    { action: 'getcookie', ...m },
    x => x.action === 'getcookie' && x.tag === m.tag && x.nodeid === m.nodeid,
  );
  if (!r.cookie && m.tag !== 'MCRouter') throw new Error('The server refused this connection.');
  return r;
};
/** Local devices can sit behind another device's agent. */
const through = (id: string) => {
  const n = nodeOf(id),
    mesh = raw.meshes.find(m => m._id === n.meshid);
  return { n, mesh, relay: n.mtype === 3 && mesh?.relayid ? (mesh.relayid as string) : undefined };
};

export const live: ListApi = {
  record: d => nodeOf(d.id),
  mesh: id => raw.meshes.find(m => m._id === id),
  rights: deviceRights,
  input: d => {
    const m = canDo(d.id);
    return m.desktop && m.input;
  },
  myId: () => raw.me._id ?? '',
  flags: () => ({
    bothNames: feature(0x8000, 2),
    groupNames: feature(0x10000000, 2),
    longUsers: feature(2, 3),
    toTop: feature(0x08000000, 2),
    geo: feature(0x8000),
    noConnectAll: feature(1, 3),
    webRdp: !feature(0x40000000),
    webVnc: !feature(0x20000000),
    webSsh: feature(0x200, 2),
    newGroups: !site('noNewGroups'),
    newDevices: !site('noNewDevices'),
    fixedAddress: feature(0x10000000),
  }),
  person(k, n) {
    const id = k.split('/').slice(0, 3).join('/'),
      u = raw.users.find(x => x._id === id) ?? (raw.me._id === id ? raw.me : undefined),
      guest = guestOf(k);
    const linked = () => [n.links, ...raw.meshes.map(m => m.links)].map(l => l?.[id]?.name).find(Boolean);
    const name = String(u?.realname || u?.name || n.sessionNames?.[id] || linked() || id.split('/')[2] || k);
    return guest ? `${name}, guest ${guest}` : name;
  },
  extras: () =>
    (extras ??= fetchPage('')
      .then(({ vars, html }) => {
        let ui: Msg = {};
        try {
          ui = vars.customui ? JSON.parse(decodeURIComponent(vars.customui)) : {};
        } catch {
          /* not readable, so no buttons */
        }
        return {
          buttons: ui?.devicesbarbuttons ?? {},
          onDevice: ui ?? {},
          dialogs: ui?.dialogs ?? {},
          folded: vars.collapseGroups === 'true',
          hide: Number(/var globalHide = parseInt\('(\d+)'\)/.exec(html)?.[1] ?? 0),
          relayPort: Number(vars.webRelayPort) || 0,
          relayHost: vars.webRelayDns ?? '',
        };
      })
      .catch(e => {
        extras = undefined;
        throw e;
      })),
  blocked: () =>
    raw.server.emailcheck === true && raw.me.emailVerified !== true && !fullAdmin()
      ? 'Confirm your email address first. The server asks for this before devices can be opened.'
      : mustAddStep()
        ? 'Set up two-step sign-in first. The server asks for this before devices can be opened.'
        : undefined,
  endSession(d, kind, k) {
    const nodeid = nodeId(d.id),
      xuserid = k.split('/').slice(0, 3).join('/'),
      guestname = guestOf(k) || null;
    return until(
      kind === 'multidesk'
        ? { action: 'endDesktopMultiplex', nodeid, xuserid, guestname }
        : { action: 'msg', type: 'endtunnel', nodeid, xuserid, guestname, protocol: kind },
      nodeid,
      s => !s[kind]?.[k],
    );
  },
  dismissHelp: (d, appid) =>
    until(
      { action: 'msg', type: 'localapp', nodeid: nodeId(d.id), appid, value: { cmd: 'cancelhelp' } },
      nodeId(d.id),
      s => !s.help?.[appid],
    ),
  async details(ids, type) {
    const r = await ask(
      {
        action: 'getDeviceDetails',
        nodeids: ids.map(nodeId),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        tf: new Date().getTimezoneOffset(),
        l: navigator.language,
        type,
      },
      m => m.action === 'getDeviceDetails' && m.type === type,
      60000,
    );
    return typeof r.data === 'string' ? r.data : JSON.stringify(r.data, null, 2);
  },
  async place(id, at) {
    const nodeid = nodeId(id),
      to = at ? [Number(at.lat.toFixed(6)), Number(at.lon.toFixed(6))] : [];
    await confirmed({ action: 'changedevice', nodeid, userloc: to }, 'changenode', nodeid, e => {
      const v = e.node?.userloc,
        now = (Array.isArray(v) ? v : v ? String(v).split(',') : []).map(Number);
      return at ? now[0] === to[0] && now[1] === to[1] : !now.length;
    });
  },
  async lastConnects() {
    const r = await ask({ action: 'lastconnects' }),
      fresh = new Map<string, number>();
    for (const [id, time] of Object.entries((r.lastconnects ?? {}) as Record<string, number>)) {
      const n = raw.nodes.get(id);
      if (n && !(n.lastconnect >= time)) {
        raw.nodes.set(id, { ...n, lastconnect: time });
        fresh.set(tail(id), time);
      }
    }
    if (!fresh.size) return;
    touched();
    // The lines are made from the devices, so those have to change as well.
    set(s => ({
      devices: s.devices.map(d => (fresh.has(d.id) ? { ...d, seenAt: d.online ? undefined : fresh.get(d.id) } : d)),
    }));
  },
  page: () => raw.page,
  paged: () => raw.server.maxdeviceview != null,
  load: loadNodes,
  async webTool(d, tool) {
    const { n, mesh, relay } = through(d.id),
      port = tool === 'mstsc' ? (n.rdpport ?? 3389) : tool === 'novnc' ? (n.rfbport ?? 5900) : (n.sshport ?? 22);
    const r = await cookie({
      nodeid: tool === 'novnc' && relay ? relay : nodeId(d.id),
      tcpport: port,
      ...(tool === 'novnc' && relay ? { tcpaddr: n.host } : {}),
      tag: tool,
      name: mesh?.name ?? null,
    });
    if (tool === 'novnc')
      return `${base}novnc/vnc.html?ws=${text(`wss://${location.host}${folder()}${r.localRelay ? 'local' : 'mesh'}relay.ashx?auth=${r.cookie}`)}&show_dot=1${keyed()}&l=en&name=${text(n.name)}`;
    return `${base}${tool}.html?ws=${text(r.cookie)}${keyed()}&name=${text(n.name)}${r.localRelay ? '&local=1' : ''}`;
  },
  async webPage(d, https) {
    const { n, relay } = through(d.id),
      x = await live.extras(),
      { rcookie } = await ask({ action: 'authcookie' }),
      port = https ? (n.httpsport ?? 443) : (n.httpport ?? 80);
    return `https://${x.relayHost || host()}:${x.relayPort}/control-redirect.ashx?n=${text(n._id)}&p=${port}&appid=${https ? 2 : 1}&c=${text(rcookie)}${relay ? `&addr=${text(n.host)}&relayid=${text(relay)}` : ''}`;
  },
  async router(d, l) {
    const { n, mesh, relay } = through(d.id),
      port = l.port ?? (l.app === 3 ? (n.rdpport ?? 3389) : (n.sshport ?? 22)),
      ip = relay ? n.host : l.host,
      nodeid = relay ?? nodeId(d.id);
    const [c, r] = await Promise.all([
      ask({ action: 'authcookie' }),
      cookie({
        nodeid,
        tcpport: port,
        ip,
        tag: 'MCRouter',
        protocol: l.app,
        localport: l.local,
        name: mesh?.name ?? null,
      }),
    ]);
    return `mcrouter://${host()}${raw.server.port === 443 ? '' : `:${raw.server.port}`}${folder()}control.ashx?c=${c.cookie}&t=${raw.server.tlshash}&l=en${keyed()}&nodeid=${nodeid}&protocol=1&remoteport=${port}${r.localRelay ? '&local=1' : ''}${l.local ? `&localport=${l.local}` : ''}${mesh ? `&name=${text(mesh.name)}` : ''}${ip ? `&remoteip=${text(ip)}` : ''}&appid=${text(l.app)}&autoexit=1`;
  },
  routerLinks: () => raw.server.devicemeshrouterlinks,
  customEvent: m => send({ action: 'uicustomevent', ...m }),
  async routerApp() {
    const { cookie: c } = await ask({ action: 'authcookie' }),
      file = (kind: string) => `${base}meshagents?meshaction=${kind}${keyed()}`;
    return {
      windows: file('winrouter'),
      mac: file('macrouter'),
      start: `mcrouter://${host()}${raw.server.port === 443 ? '' : `:${raw.server.port}`}${folder()}control.ashx?c=${c}&t=${raw.server.tlshash}&l=en${keyed()}`,
    };
  },
};
