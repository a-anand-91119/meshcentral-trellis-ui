import { ask, listen, Offline, send, type Msg } from '../../live/api.ts';
import { allows, confirmed, deviceRights, groupRights, nodeOf, raw, request, site, touched } from '../../live/core.ts';
import { fetchPage, loginKey, withKey } from '../../live/door.ts';
import { registryOf } from '../../live/links.ts';
import { meshId, nodeId, tail, toWeek } from '../../live/map.ts';
import type {
  AgentAction,
  DeviceApi,
  Line,
  Outcome,
  Place,
  PowerOp,
  Program,
  Removal,
  Result,
  Share,
  Shell,
} from './api.ts';
import { current, drop, pause, reread, tally, toAgent, together } from './records.ts';
import { heard, stepAside, toolbox } from './toolbox.ts';
import { isWindows, processRows, serviceRows, serviceState, toBlocks, toInfo } from './info.ts';

/** What the server only says inside its own page. */
let page: Record<string, string> = {},
  reading: Promise<void> | undefined;
const people = () =>
  Object.fromEntries([raw.me, ...raw.users].filter(u => u._id).map(u => [u._id, String(u.realname || u.name)]));
const id64 = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
const reply = (m: Msg, ms?: number) => {
  const responseid = crypto.randomUUID();
  return ask({ ...m, responseid }, r => r.responseid === responseid, ms);
};
/** Waits for the server's own event about one device, for requests it never answers. It sends none about devices outside the page of the list. */
const event = (id: string, ms: number, matches: (e: Msg) => boolean) => {
  let end = () => {};
  const nodeid = nodeId(id),
    seen = new Promise<Msg | undefined>(done => {
      const late = setTimeout(() => {
          end();
          done(undefined);
        }, ms),
        stop = listen(m => {
          if (m.action === 'event' && m.event?.nodeid === nodeid && matches(m.event)) {
            end();
            done(m.event);
          }
        });
      end = () => {
        stop();
        clearTimeout(late);
      };
    });
  return { seen, stop: () => end() };
};
const edit = (id: string, p: Msg) =>
  request({ action: 'changedevice', nodeid: nodeId(id), ...p }).catch((e: Error) => {
    throw new Error(e.message === 'Access Denied' ? 'You may not change this device, or it is gone' : e.message);
  });
const online = (id: string) => ((nodeOf(id).conn ?? 0) & 1) !== 0;
/** What an agent put in a message. Undefined when it cannot be read, which says nothing about the device. */
const facts = (v: unknown): Msg | undefined => {
  try {
    const o = typeof v === 'string' ? JSON.parse(v || '{}') : v;
    return o && typeof o === 'object' ? (o as Msg) : undefined;
  } catch {
    return undefined;
  }
};
/** Loads a program library the server already hands out to its own page. */
const library = (path: string, name: string) =>
  name in window
    ? Promise.resolve()
    : new Promise<void>((done, fail) => {
        const s = document.createElement('script');
        s.src = withKey(path);
        s.onload = () => done();
        s.onerror = () => fail(new Error('A part of the server could not be loaded'));
        document.head.append(s);
      });
const typed: Record<string, Shell> = { bat: 1, ps1: 2, sh: 3, agent: 4 };
/** The rest goes through the agent's console. */
const powers: Partial<Record<PowerOp, number>> = {
  off: 2,
  reset: 3,
  sleep: 4,
  'amt-on': 302,
  'amt-off': 308,
  'amt-reset': 310,
  'amt-on-bios': 311,
  'amt-reset-bios': 312,
  'amt-on-pxe': 315,
  'amt-reset-pxe': 316,
  flash: 400,
  vibrate: 401,
};
const cores: Partial<Record<AgentAction, string>> = {
  default: 'default',
  clear: 'clear',
  recovery: 'recovery',
  tiny: 'tiny',
};

function place(): Place {
  const s = raw.server,
    f = Number(s.features ?? 0),
    all = site('files');
  return {
    webRelay: page.webRelayPort !== undefined && page.webRelayPort !== '0',
    shares: s.guestdevicesharing !== false,
    shareMax:
      typeof s.guestdevicesharingmaxtime === 'number' && s.guestdevicesharingmaxtime > 0
        ? s.guestdevicesharingmaxtime
        : undefined,
    geo: (f & 0x8000) !== 0,
    tools: !site('noMeshCmd'),
    serverFiles: all,
    mail: (f & 0x40) !== 0,
    mqtt: (f & 0x400000) !== 0,
    scripts: ((s.preConfiguredScripts ?? []) as Msg[])
      .map((x, index) => ({
        index,
        name: String(x.name),
        shell: (typeof x.type === 'string' ? typed[x.type.toLowerCase()] : x.type) as Shell,
      }))
      .filter(x => x.shell),
    chats: ((s.altmessenging ?? []) as Msg[])
      .map((x, index) => ({ index, name: String(x.name), type: x.type }))
      .filter(x => x.type == null || x.type === 'device')
      .map(({ index, name }) => ({ index, name })),
    title: document.title.split(/ [|·-] /).pop() ?? '',
    markdown: page.showNotesPanel === 'true',
    powerLine: page.hidePowerTimeline !== 'true',
  };
}
const info: DeviceApi['info'] = id => {
  const n = raw.nodes.get(nodeId(id));
  return (
    n &&
    toInfo(n, {
      rights: deviceRights(id),
      server: raw.server,
      me: raw.me,
      meshes: raw.meshes,
      names: people(),
      webRelay: place().webRelay,
    })
  );
};

const toShare = (s: Msg): Share => ({
  id: s.publicid,
  guest: s.guestName ?? '',
  what: s.p ?? 0,
  port: s.port,
  viewOnly: s.viewOnly === true,
  consent: s.consent ?? 0,
  start: s.startTime,
  end: s.expireTime,
  minutes: s.duration,
  repeat: s.recurring,
  url: s.url,
  own: String(s.publicid ?? '').startsWith('AS:node/'),
});
/** Texts another chat program's address may ask for. */
function chatUrl(url: string, id: string) {
  const me = raw.me,
    short = encodeURIComponent(tail(me._id)),
    full = encodeURIComponent(String(me._id).split('/').join('-')),
    name = me.realname as string | undefined,
    node = encodeURIComponent(tail(nodeId(id)));
  const words = [
    node,
    node,
    node,
    node,
    short,
    full,
    name ? encodeURIComponent(name.split(' ').join('')) : short,
    name ? encodeURIComponent(name.split(' ').join('-')) : full,
  ];
  return url.replace(/\{([0-7])\}/g, (_, i) => words[Number(i)]);
}
const relayed = (id: string) => {
  const n = nodeOf(id),
    m = raw.meshes.find(x => x._id === n.meshid);
  return n.mtype === 3 && m?.relayid
    ? { nodeid: m.relayid as string, addr: n.host as string }
    : { nodeid: nodeId(id), addr: undefined };
};
const post = async (path: string, fields: [string, string | File][]) => {
  const { cookie } = await ask({ action: 'authcookie' }),
    form = new FormData();
  form.append('auth', cookie);
  for (const [k, v] of fields) form.append(k, v);
  const r = await fetch(withKey(path), { method: 'POST', body: form, credentials: 'same-origin' });
  if (!r.ok)
    throw new Error(
      r.status === 401
        ? 'The server did not accept your sign-in'
        : r.status === 404
          ? 'The server refused this file, or your account may not do this'
          : `The server answered with error ${r.status}`,
    );
};

/** What the agent puts in its answer when commands could not be started as the signed-in user. */
const noStart =
    /^No user logged in, commands not run\.$|^Unable to run commands as user: |Unable to start commands as user .* \(timeout, .*\)\.$/,
  HEAR = 12000;
/** Devices with a removal under way, and the last list that was asked for, by full id. */
const removing = new Set<string>(),
  reads = new Map<string, Promise<unknown>>();
/** The agent calls a Store removal "Finished" whatever happened. Its log says more. */
export function storeResult(log: string): Removal {
  const good = (log.match(/^SUCCESS: Removed/gm) ?? []).length + (log.match(/^SUCCESS: Deprovisioned/gm) ?? []).length,
    bad = [...log.matchAll(/^ERROR: (.+)$/gm)].map(m => m[1].trim());
  if (bad.length)
    return {
      state: good ? 'unclear' : 'failed',
      text: `${good ? 'Only partly removed' : 'Not removed'}. ${bad[0].slice(0, 300)}`,
    };
  return good
    ? { state: 'done', text: 'Removed' }
    : /packages/.test(log)
      ? { state: 'failed', text: 'The device found no such app' }
      : { state: 'unclear', text: 'The device did not say what it removed' };
}

export const live: DeviceApi = {
  ...toolbox((ids, job, on) => live.run(ids, job, on)),
  info,
  place,
  prepare: () =>
    (reading ??= fetchPage('').then(
      p => {
        page = p.vars;
        touched();
      },
      () => {
        reading = undefined;
      },
    )),
  refresh: async id => {
    if (nodeOf(id).away && !(await reread(id))) throw new Error('This device is gone, or you may no longer see it');
  },
  async change(id, p) {
    await current(id);
    await edit(id, p);
    if (nodeOf(id).away) await reread(id);
  },
  tag: (ids, action, tags) =>
    tally(ids, 'done', async id => {
      const old = (nodeOf(id).tags ?? []) as string[],
        now =
          action === 'set'
            ? tags
            : action === 'remove'
              ? old.filter(t => !tags.includes(t))
              : [...new Set([...old, ...tags])];
      if (now.join() !== old.join()) await edit(id, { tags: now.join(',') });
    }),
  // The server checks one right for the group in the request and another for each device, and wants both on the new group.
  takes: group => {
    const r = groupRights(meshId(group));
    return allows(r, 'editGroup') && allows(r, 'manageDevices');
  },
  // Its answers do not name the device, so every device gets a request of its own.
  move: (ids, group) =>
    tally(ids, 'done', id =>
      request({ action: 'changeDeviceMesh', nodeids: [nodeId(id)], meshid: meshId(group) }).then(
        () => undefined,
        (e: Error) => {
          if (!/already in correct group/i.test(e.message))
            throw new Error(
              { 'Permission denied': 'You may not move this device there', 'Device not found': 'This device is gone' }[
                e.message
              ] ?? e.message,
            );
        },
      ),
    ),
  remove: ids =>
    tally(ids, 'done', id =>
      request({ action: 'removedevices', nodeids: [nodeId(id)] }).then(
        () => drop(id),
        (e: Error) => {
          throw new Error(e.message === 'Denied' ? 'You may not remove this device, or it is gone already' : e.message);
        },
      ),
    ),
  notes: async id => {
    const r = await ask({ action: 'getNotes', id: nodeId(id) }, x => x.action === 'getNotes' && x.id === nodeId(id));
    return r.notes ? decodeURIComponent(r.notes) : '';
  },
  async saveNotes(id, text) {
    await current(id);
    send({ action: 'setNotes', id: nodeId(id), notes: encodeURIComponent(text) });
    if ((await live.notes(id)) !== text) throw new Error('The note was not saved. You may not have permission.');
  },
  addEvent: (ids, text) =>
    tally(ids, 'done', async id => {
      const m = { action: 'setDeviceEvent', nodeid: nodeId(id), msg: encodeURIComponent(text) },
        mine = (e: Msg) => e.action === 'manual' && e.msg === text && e.userid === raw.me._id;
      if (!nodeOf(id).away) return void (await confirmed(m, 'manual', nodeId(id), mine));
      const tag = crypto.randomUUID(),
        since = Date.now() - 60000;
      send(m);
      await pause(600);
      if (
        !(
          (
            await ask(
              { action: 'events', nodeid: nodeId(id), limit: 20, tag },
              r => r.action === 'events' && (r.tag === tag || r.nodeid === nodeId(id)),
            )
          ).events as Msg[]
        ).some(e => mine(e) && Date.parse(e.time) > since)
      )
        throw new Error('The server did not confirm this');
    }),
  week: async d =>
    toWeek(
      (
        await ask(
          { action: 'powertimeline', nodeid: nodeId(d.id) },
          r => r.action === 'powertimeline' && r.nodeid === nodeId(d.id),
        )
      ).timeline ?? [],
      nodeOf(d.id).firstconnect,
    ),

  async power(ids, op, ms) {
    if (op in stepAside) return tally(ids, 'passed', stepAside[op]!);
    // The server says "ok" before it looks at any device, so all it proves is that the request arrived.
    if (op !== 'wake')
      return together(ids, 'asked', ok =>
        request({
          action: 'poweraction',
          nodeids: ok.map(nodeId),
          actiontype: powers[op],
          ...(op === 'vibrate' || op === 'flash' ? { time: ms ?? 1000 } : {}),
        }),
      );
    let note = '';
    const out = await tally(ids, 'passed', async id => {
      const nodeids = [nodeId(id)];
      if (nodeOf(id).mtype === 4) {
        // a port of a power switch: no answer, only an event
        const on = event(id, 6000, e => e.action === 'turnon');
        try {
          send({ action: 'wakedevices', nodeids });
        } catch (e) {
          on.stop();
          throw e;
        }
        if (nodeOf(id).away) {
          on.stop();
          return 'asked';
        }
        if (!(await on.seen)) throw new Error('The server did not pass this on to the power switch');
        return 'passed';
      }
      const r = String((await reply({ action: 'wakedevices', nodeids }, 10000)).result ?? ''),
        used = /^Used (\d+) device/.exec(r);
      if (/^No known MAC/.test(r)) throw new Error('No network card address is known for this device yet');
      if (/^No network information/.test(r))
        throw new Error('This device never reported its network cards, so it cannot be woken');
      if (/^Invalid/.test(r)) throw new Error('You may not wake this device');
      if (used?.[1] === '0' && Number(raw.server.features ?? 0) & 1)
        throw new Error('No device nearby could send the wake packet');
      if (used)
        note =
          used[1] === '0'
            ? 'The server sent the wake packet. It cannot tell whether the device woke up.'
            : `${used[1] === '1' ? 'One nearby device was' : `${used[1]} nearby devices were`} asked to send wake packets.`;
      return 'passed';
    });
    return { ...out, note: ids.length === 1 ? note : undefined };
  },
  run(ids, job, on) {
    const file = job.serverFile !== undefined || job.saved !== undefined,
      console = job.shell === 4;
    const stops = ids.map(id => {
      const nodeid = nodeId(id),
        responseid = `next-${crypto.randomUUID()}`;
      let out = '',
        over = false,
        late = 0,
        heard = 0,
        sent = 0,
        taken = false,
        ran: string | undefined,
        last: Result = { state: 'running', text: '' };
      const tell = (state: Result['state'], text: string, sure = true) => {
        if (over) return;
        over = sure && state !== 'running';
        if (state !== 'running') {
          clearTimeout(late);
          clearTimeout(heard);
        }
        last = { state, text };
        on(id, { ...last, ran });
      };
      const stop = listen(m => {
        if (m.responseid === responseid && (m.action === 'runcommands' || m.action === 'msg')) {
          const r = String(m.result ?? '');
          taken = true;
          if (
            m.action === 'runcommands' &&
            /^(Access denied|Agent not connected|Invalid command type|Invalid nodeid|Invalid domain)$/.test(r)
          )
            return tell(
              'failed',
              {
                'Access denied': 'Your account may not run commands here',
                'Agent not connected': 'The device is offline',
                'Invalid command type': 'This device does not have that shell',
              }[r] ?? r,
            );
          if (console) return listenFor();
          const text = r.replace(/\r\n?/g, '\n').trim();
          if (noStart.test(text))
            return tell(
              'failed',
              /^No user logged in/.test(text) ? 'Nobody is signed in on the device, so nothing was run' : text,
            );
          return tell('done', text || 'No output');
        }
        if (m.action === 'msg' && m.type === 'console' && m.nodeid === nodeid && !over) {
          if (console && heard) {
            out = `${out}${out ? '\n' : ''}${String(m.value).replace(/\r/g, '')}`.slice(-200000);
            tell('running', out);
          }
          // The agent says this at once, but to every window, also to the one whose commands it is running. A result that still comes replaces it.
          else if (!console && Date.now() - sent < 3000 && /can't execute, already busy/i.test(String(m.value)))
            tell('failed', 'The device is still busy with earlier commands', false);
        }
        // The server never says that it could not read a file. This event only comes when it could, and it holds what was in it.
        if (
          file &&
          m.action === 'event' &&
          m.event?.action === 'runcommands' &&
          m.event.nodeid === nodeid &&
          m.event.userid === raw.me._id &&
          !ran
        ) {
          taken = true;
          ran = String(m.event.cmds ?? '');
          if (job.saved !== undefined && m.event.cmdType !== job.shell)
            return tell(
              'failed',
              'The server ran another script than the one chosen. Its list of scripts has a faulty entry. The commands are shown here.',
            );
          if (!over) on(id, { ...last, ran });
        }
      });
      // The console is one stream for everything, so it is heard for a fixed time and never called finished.
      const listenFor = () => {
        if (heard) return;
        heard = window.setTimeout(() => tell('heard', out || 'The agent said nothing.'), HEAR);
        tell('running', '');
      };
      const doubt = () => {
        if (over) return;
        if (file && !taken && !nodeOf(id).away)
          return tell(
            'failed',
            job.saved !== undefined
              ? 'The server did not run it. The file of this script may be missing there.'
              : 'The server could not use that file. It must hold 1 to 65,535 bytes.',
          );
        if (!console && (job.as === 2 || file))
          late = window.setTimeout(
            () => tell('running', 'No answer yet. It may still be running, or nobody is signed in on the device.'),
            9000,
          );
      };
      on(id, last);
      void current(id)
        .then(() => {
          if (over) return;
          late = window.setTimeout(doubt, 6000);
          sent = Date.now();
          send({
            action: 'runcommands',
            nodeids: [nodeid],
            ...(job.saved !== undefined
              ? { presetcmd: job.saved }
              : {
                  type: job.shell,
                  runAsUser: console ? 0 : job.as,
                  ...(job.serverFile !== undefined ? { cmdpath: job.serverFile } : { cmds: job.text ?? '' }),
                }),
            reply: true,
            responseid,
          });
        })
        .catch((e: Error) => tell('failed', e.message));
      return () => {
        over = true;
        clearTimeout(late);
        clearTimeout(heard);
        stop();
      };
    });
    return () => stops.forEach(f => f());
  },
  async notify(ids, n) {
    if (n.kind === 'push')
      return together(ids, 'asked', ok =>
        ok.forEach(id => send({ action: 'pushmessage', nodeid: nodeId(id), title: n.title, msg: n.text })),
      );
    // The answer to a notification comes before the devices are looked at. For the boxes the server says whether the agent got them.
    if (n.kind === 'toast')
      return together(ids, 'asked', async ok => {
        for (let i = 0; i < ok.length; i += 256)
          await request({ action: 'toast', nodeids: ok.slice(i, i + 256).map(nodeId), title: n.title, msg: n.text });
      });
    return tally(ids, 'passed', id =>
      toAgent(id, n.kind === 'alert' ? 'alertbox' : 'messagebox', {
        title: n.title,
        msg: n.text,
        timeout: n.minutes * 60000,
      }).then(() => undefined),
    );
  },
  openUrl: (ids, url) =>
    tally(ids, 'passed', async id => {
      const nodeid = nodeId(id),
        responseid = `next-${crypto.randomUUID()}`,
        answer = ask(
          { action: 'msg', type: 'openUrl', nodeid, url, responseid },
          m =>
            m.action === 'msg' &&
            (m.responseid === responseid
              ? m.result !== 'OK'
              : m.nodeid === nodeid && m.type === 'openUrl' && m.url === url),
          6000,
        );
      const r = await answer.catch((e: Error) => {
        if (e instanceof Offline) throw e;
        return undefined;
      });
      if (!r) return 'passed';
      if (r.result) throw new Error('The device could not be reached, or your account may not do this');
      if (r.success === false) throw new Error('The device could not open a browser. Nobody may be signed in there');
      return 'done';
    }),
  // The server gives no answer to this one, and an agent that does not run as a service ignores it. One that removes itself stays away.
  async uninstallAgent(ids) {
    const sent = await together(ids, 'asked', ok => send({ action: 'uninstallagent', nodeids: ok.map(nodeId) })),
      away = new Map<string, number>(),
      end = Date.now() + 30000;
    for (let turn = 1; Date.now() < end && sent.ok.some(id => away.get(id) !== 0); turn++) {
      await pause(500);
      for (const id of sent.ok) {
        if (away.get(id) === 0) continue;
        if (nodeOf(id).away && turn % 4 === 0) await reread(id).catch(() => undefined);
        if (online(id)) away.delete(id);
        else if (!away.has(id)) away.set(id, Date.now());
        else if (Date.now() - away.get(id)! > 3000) away.set(id, 0);
      }
    }
    const stays = sent.ok.filter(id => away.get(id) !== 0);
    return {
      how: 'asked',
      ok: sent.ok.filter(id => !stays.includes(id)),
      bad: [
        ...sent.bad,
        ...stays.map(id => ({
          id,
          name: nodeOf(id).name ?? 'This device',
          why: 'Asked, but the agent is still connected. It may not run as a service',
        })),
      ],
    };
  },
  agent(ids, a) {
    if (a === 'restart')
      return tally(ids, 'passed', id => toAgent(id, 'console', { value: 'service restart' }).then(() => undefined));
    return together(ids, 'asked', ok => {
      const nodeids = ok.map(nodeId);
      if (cores[a]) send({ action: 'uploadagentcore', nodeids, type: cores[a] });
      else if (a === 'update') send({ action: 'updateAgents', nodeids });
      else
        for (const nodeid of nodeids) send({ action: 'agentdisconnect', nodeid, disconnectMode: a === 'soft' ? 1 : 2 });
    });
  },
  coreFile: (ids, file) =>
    tally(
      ids,
      'asked',
      id =>
        post('uploadmeshcorefile.ashx', [
          ['attrib', nodeId(id)],
          ['files', file],
        ]).then(() => undefined),
      3,
    ),
  // The server has a message for a core file of its own, but 1.3.3 never carries it out. So the file takes the way through the browser.
  async serverFile(path) {
    const r = await fetch(withKey(`downloadfile.ashx?link=${encodeURIComponent(path)}`), {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!r.ok)
      throw new Error(
        r.status === 404
          ? 'This file is not on the server any more, or your account may not read it'
          : `The server answered with error ${r.status}`,
      );
    const data = await r.blob();
    if (!data.size) throw new Error('This file is empty');
    return new File([data], path.split('/').pop()!, { type: 'text/javascript' });
  },
  async upload(ids, files, o) {
    // The server has a folder for "Windows" and one for the rest, and counts the newest Windows agents to the rest. So each kind goes on its own.
    const kinds: [string[], 'winpath' | 'linuxpath', string][] = [
        [[], 'winpath', o.windows],
        [[], 'linuxpath', o.windows],
        [[], 'linuxpath', o.unix],
      ],
      all: Outcome = { how: 'passed', ok: [], bad: [] };
    for (const id of ids) {
      const i = info(id);
      kinds[i?.winUpload ? 0 : i?.windows ? 1 : 2][0].push(id);
    }
    for (const [some, field, folder] of kinds) {
      if (!some.length) continue;
      const checked = await together(some, 'passed', () => undefined);
      all.bad.push(...checked.bad);
      if (!checked.ok.length) continue;
      const fields: [string, string | File][] = [
        ['nodeIds', checked.ok.map(nodeId).join(',')],
        [field, folder],
        ...(o.make ? [['createFolder', 'on'] as [string, string]] : []),
        ...(o.overwrite ? [['overwriteFiles', 'on'] as [string, string]] : []),
      ];
      const seen = checked.ok.map(id => ({ id, ...event(id, 3600e3, e => e.action === 'batchupload') }));
      try {
        await post('uploadfilebatch.ashx', [...fields, ...files.map((f): [string, File] => ['files', f])]);
      } catch (e) {
        seen.forEach(x => x.stop());
        throw e;
      }
      // The files are up now. The server tells of each device it passes them on to.
      const late = pause(8000).then(() => undefined);
      await Promise.all(
        seen.map(async x => {
          const away = nodeOf(x.id).away,
            got = await Promise.race([x.seen, late]);
          x.stop();
          if (got || away) {
            all.ok.push(x.id);
            if (!got) all.how = 'asked';
          } else all.bad.push({ id: x.id, name: nodeOf(x.id).name, why: 'The server did not pass the files on' });
        }),
      );
    }
    return all;
  },
  // The server only answers when something is wrong with the request.
  mqtt: (ids, topic, msg) =>
    together(ids, 'asked', async ok => {
      const responseid = `next-${crypto.randomUUID()}`,
        r = await ask(
          { action: 'sendmqttmsg', nodeids: ok.map(nodeId), topic, msg, responseid },
          m => m.action === 'sendmqttmsg' && m.responseid === responseid,
          1500,
        ).catch((e: Error) => {
          if (e instanceof Offline) throw e;
          return undefined;
        });
      if (r) throw new Error(String(r.result ?? 'The server refused the message'));
    }),
  mqttLogin: async id =>
    (await request({ action: 'getmqttlogin', nodeid: nodeId(id) })) as Awaited<ReturnType<DeviceApi['mqttLogin']>>,
  chat(id, index) {
    const c = raw.server.altmessenging[index] as Msg,
      url = chatUrl(String(c.url ?? ''), id);
    if (url) send({ action: 'msg', type: 'openUrl', nodeid: nodeId(id), url });
    const here = typeof c.localurl === 'string' ? chatUrl(c.localurl, id) : url;
    return /^https?:\/\//i.test(here) ? here : '';
  },

  async end(id, s) {
    await current(id);
    const [d, dom, who, guest] = s.user.split('/'),
      xuserid = [d, dom, who].join('/'),
      guestname = guest?.startsWith('guest:')
        ? new TextDecoder().decode(Uint8Array.from(atob(guest.slice(6)), c => c.charCodeAt(0)))
        : undefined,
      nodeid = nodeId(id);
    if (s.kind === 'multidesk') send({ action: 'endDesktopMultiplex', nodeid, xuserid, guestname });
    else await toAgent(id, 'endtunnel', { xuserid, guestname, protocol: s.kind });
    for (let i = 0; i < 16; i++) {
      if (nodeOf(id).sessions?.[s.kind]?.[s.user] == null) return;
      await pause(500);
    }
    throw new Error('The session is still open. Only administrators of the device can end sessions of others.');
  },
  dismissHelp: (id, app) => toAgent(id, 'localapp', { appid: app, value: { cmd: 'cancelhelp' } }),

  async shares(id) {
    const nodeid = nodeId(id),
      responseid = crypto.randomUUID(),
      r = await ask(
        { action: 'deviceShares', nodeid, responseid },
        m => m.action === 'deviceShares' && (m.responseid === responseid || (m.nodeid === nodeid && !m.result)),
      );
    if (r.result && !r.deviceShares) throw new Error(String(r.result));
    return ((r.deviceShares ?? []) as Msg[]).map(toShare);
  },
  async share(id, s) {
    await current(id);
    const at = (ms?: number) => (ms === undefined ? undefined : Math.floor(ms / 1000));
    const r = await request({
      action: 'createDeviceShareLink',
      nodeid: nodeId(id),
      guestname: s.guest,
      p: s.what,
      consent: s.consent,
      viewOnly: s.viewOnly,
      ...(s.port ? { port: s.port } : {}),
      ...(s.repeat
        ? { start: at(s.start), expire: s.minutes, recurring: s.repeat }
        : s.end !== undefined
          ? { start: at(s.start), end: at(s.end) }
          : { expire: s.minutes ?? 60 }),
    });
    if (!r.url) throw new Error('The server did not make a link');
    return String(r.url);
  },
  // The first answer names the link that was removed, or null. A later "OK" can also mean that only ended ones went.
  async unshare(id, publicid) {
    await current(id);
    const r = await request({ action: 'removeDeviceShare', nodeid: nodeId(id), publicid });
    if (r.removed?.publicid !== publicid) throw new Error('This link had already ended');
  },
  watchShares: (id, on) =>
    listen(m => {
      if (m.action === 'event' && m.event?.action === 'deviceShareUpdate' && m.event.nodeid === nodeId(id)) on();
    }),
  async qr(text) {
    await library('scripts/qrcode.min.js', 'QRCode');
    const w = window as unknown as {
      QRCode: new (el: HTMLElement, o: object) => { _oQRCode: { modules: boolean[][] } };
    };
    return new w.QRCode(document.createElement('div'), { text, width: 200, height: 200 })._oQRCode.modules.map(r =>
      r.map(Boolean),
    );
  },

  async webPage(id, o) {
    // The server's own "webrelay" request only works with a separate relay name, so the address is made here like its own page does.
    if (!place().webRelay) throw new Error('The web relay is switched off on this server');
    const { rcookie } = await ask({ action: 'authcookie' }),
      to = relayed(id),
      q = new URLSearchParams({ n: nodeId(id), p: String(o.port), appid: o.https ? '2' : '1', c: String(rcookie) }),
      addr = o.host ?? to.addr,
      name = String(raw.server.name ?? '');
    if (addr) q.set('addr', addr);
    if (to.nodeid !== nodeId(id)) q.set('relayid', to.nodeid);
    return `https://${page.webRelayDns || (name.includes('.') && !(raw.server.features & 2) ? name : location.hostname)}:${page.webRelayPort}/control-redirect.ashx?${q}`;
  },
  routerLinks(id) {
    const n = nodeOf(id),
      win = isWindows(n),
      rules: Msg = raw.server.devicemeshrouterlinks ?? {},
      ssh = n.sshport ?? 22,
      named: Record<string, number> = { http: 1, https: 2, rdp: 3, ssh: 4, scp: 5, mcrdesktop: 6, mcrfiles: 7 };
    const fits = (f: unknown) =>
      f == null ||
      (Array.isArray(f) &&
        [n.meshid, n._id, ...((n.tags ?? []) as string[]).map(t => `tag:${t}`)].some(x => f.includes(x)));
    return [
      ...(win && rules.rdp !== false ? [{ label: 'Remote Desktop', protocol: 3, port: n.rdpport ?? 3389 }] : []),
      ...(!win && rules.ssh !== false ? [{ label: 'SSH', protocol: 4, port: ssh }] : []),
      ...(!win && rules.scp !== false ? [{ label: 'SCP', protocol: 5, port: ssh }] : []),
      ...((Array.isArray(rules.extralinks) ? rules.extralinks : []) as Msg[])
        .filter(r => fits(r.filter) && !(n.mtype === 3 && /^mcr/.test(r.protocol)))
        .map(r => ({
          label: String(r.name),
          protocol: typeof r.protocol === 'number' ? r.protocol : (named[r.protocol] ?? 0),
          port: r.port,
          host: r.ip ?? undefined,
          localPort: r.localport || undefined,
        })),
    ];
  },
  async router(id, l) {
    const { nodeid, addr } = relayed(id),
      once = crypto.randomUUID(),
      group = raw.meshes.find(m => m._id === nodeOf(id).meshid)?.name ?? null;
    const [r, { cookie }] = [
      await ask(
        {
          action: 'getcookie',
          nodeid,
          tcpport: l.port,
          ip: addr ?? l.host,
          tag: 'MCRouter',
          protocol: l.protocol,
          localport: l.localPort ?? 0,
          name: group,
          once,
        },
        m => m.action === 'getcookie' && m.once === once,
      ),
      await ask({ action: 'authcookie' }),
    ];
    const s = raw.server,
      text = encodeURIComponent,
      host = !String(s.name).includes('.') || (s.features & 2) !== 0 ? location.hostname : s.name;
    return `mcrouter://${host}${s.port === 443 ? '' : `:${s.port}`}${page.domainUrl ?? '/'}control.ashx?c=${cookie}&t=${s.tlshash}&l=en${loginKey ? `&key=${text(loginKey)}` : ''}&nodeid=${r.nodeid}&protocol=1&remoteport=${Number(r.tcpport)}${r.localRelay ? '&local=1' : ''}${l.localPort ? `&localport=${Number(l.localPort)}` : ''}${r.name != null ? `&name=${text(r.name)}` : ''}${r.ip != null ? `&remoteip=${text(r.ip)}` : ''}&appid=${l.protocol}&autoexit=1`;
  },
  tool(name, id) {
    if (name === 'powerlog')
      return withKey(
        `devicepowerevents.ashx?id=${encodeURIComponent(nodeId(id!))}&tf=${new Date().getTimezoneOffset()}&l=${encodeURIComponent(navigator.language)}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`,
      );
    if (name === 'action') return withKey(`meshagents?meshaction=route&nodeid=${encodeURIComponent(nodeId(id!))}`);
    if (name === 'router-windows' || name === 'router-mac')
      return withKey(`meshagents?meshaction=${name === 'router-mac' ? 'macrouter' : 'winrouter'}`);
    return withKey(`meshagents?meshcmd=${Number(name.slice(8))}`);
  },
  kvmPage: id => withKey(`ipkvm.ashx/${tail(nodeId(id))}/`),

  async formatted(text) {
    await library('scripts/marked.js', 'marked');
    await library('scripts/purify.js', 'DOMPurify');
    const w = window as unknown as {
      marked: { parse(t: string, o: object): string };
      DOMPurify: { sanitize(t: string, o: object): string };
    };
    return w.DOMPurify.sanitize(w.marked.parse(text, { breaks: true }), {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
      FORBID_ATTR: ['style', 'id', 'name'],
    });
  },
  async report(id) {
    const nodeid = nodeId(id),
      gaps: string[] = [],
      get = (action: string, what: string) =>
        ask({ action, nodeid }, r => r.action === action && (!r.nodeid || r.nodeid === nodeid)).then(
          r => (r.noinfo ? {} : r),
          (e: Error) => {
            if (e instanceof Offline) throw e;
            gaps.push(`${what}: ${e.message}`);
            return {} as Msg;
          },
        );
    if (!info(id)?.may.details) throw new Error('Your account may not see the details of this device');
    const [hw, net, last] = await Promise.all([
        get('getsysinfo', 'Hardware'),
        get('getnetworkinfo', 'Network'),
        get('lastconnect', 'Last connection'),
      ]),
      n = nodeOf(id),
      hardware: Msg = hw.hardware ?? {},
      about = info(id);
    if (!about) throw new Error('This device is gone');
    if (gaps.length === 3) throw new Error('The server did not answer');
    return {
      blocks: toBlocks(n, hardware, net, about, last),
      at: hardware.time,
      gaps,
      raw: { hardware, network: { netif: net.netif, netif2: net.netif2 } },
    };
  },
  refreshReport: id => toAgent(id, 'sysinfo'),
  load(id, on) {
    const nodeid = nodeId(id),
      poll = () => {
        try {
          send({ action: 'msg', type: 'cpuinfo', nodeid });
        } catch {
          /* reconnecting */
        }
      };
    const stop = listen(m => {
      if (m.action !== 'msg' || m.type !== 'cpuinfo' || m.nodeid !== nodeid) return;
      const c = m.cpu?.total,
        u = m.memory?.percentConsumed;
      on({
        cpu: typeof c === 'number' ? c / 100 : undefined,
        memory: typeof u === 'number' ? u / 100 : undefined,
        heat: ((Array.isArray(m.thermals) ? m.thermals : []) as Msg[])
          .map(t => ({
            name: String(t.InstanceName ?? 'Sensor').replace(/^.*\\/, ''),
            degrees: Number(t.CurrentTemperature),
          }))
          .filter(t => t.degrees > 0),
      });
    });
    poll();
    const t = setInterval(poll, 2000);
    return () => {
      stop();
      clearInterval(t);
    };
  },
  programs(id, store) {
    // The agent answers both lists and every removal with the same kind of message, so lists are read one after the other.
    const nodeid = nodeId(id),
      go = async () => {
        const responseid = `next-${crypto.randomUUID()}`;
        let list: Msg[] = [];
        const r = await ask(
          { action: 'software', nodeid, type: store ? 'installedstoreapps' : 'installedapps', responseid },
          m => {
            if (m.action !== 'software') return false;
            if (m.responseid === responseid) return m.result !== 'OK';
            if (m.nodeid !== nodeid || typeof m.value !== 'string') return false;
            let v: Msg;
            try {
              v = JSON.parse(m.value || '[]');
            } catch {
              return false;
            }
            if (Array.isArray(v) || !['error', 'success', 'status', 'command', 'exitCode'].some(k => k in v)) {
              const all = (Object.values(v) as Msg[]).filter(a => a?.name);
              if (all.length && all.some(a => a.packageFullName) !== store) return false;
              list = all;
              return true;
            }
            return !!v.error && !removing.has(nodeid);
          },
          60000,
        );
        if (r.responseid === responseid)
          throw new Error('The device could not be reached, or your account may not see its programs');
        const v = JSON.parse(r.value || '[]');
        if (v?.error)
          throw new Error(
            v.error === 'Denied' ? 'Your account may not see the programs of this device' : String(v.error),
          );
        return list
          .map((a): Program => ({
            name: String(a.name),
            version: a.version,
            publisher: a.publisher,
            date: a.date,
            location: store ? a.packageFullName : a.location,
            arch: a.arch,
            scope: a.scope,
            store,
            remove: a.uninstall,
          }))
          .sort((a, b) => a.name.localeCompare(b.name));
      };
    const mine = (reads.get(nodeid) ?? Promise.resolve()).then(go);
    reads.set(
      nodeid,
      mine.catch(() => undefined),
    );
    return mine;
  },
  async uninstallApp(id, p) {
    const nodeid = nodeId(id);
    await current(id);
    if (removing.has(nodeid))
      throw new Error('Another program is being removed on this device. Wait until that is done');
    removing.add(nodeid);
    await reads.get(nodeid); // its error would look like ours
    return new Promise<Removal>((done, fail) => {
      let command: string | undefined;
      const responseid = `next-${crypto.randomUUID()}`,
        end = () => {
          stop();
          clearTimeout(late);
          removing.delete(nodeid);
        };
      const stop = listen(m => {
        if (m.action !== 'software') return;
        if (m.responseid === responseid) {
          if (m.result !== 'OK') {
            end();
            fail(new Error('The device could not be reached, or your account may not remove programs there'));
          }
          return;
        }
        if (m.nodeid !== nodeid || typeof m.value !== 'string') return;
        let v: Msg;
        try {
          v = JSON.parse(m.value);
        } catch {
          return;
        }
        if (Array.isArray(v) || !['error', 'success', 'status'].some(k => k in v)) return;
        if (v.command && command && v.command !== command) return;
        if (v.status && v.status !== 'Finished') {
          command = v.command;
          return;
        }
        end();
        if (v.status) return done(storeResult(String(v.output ?? '')));
        if (v.success === true) return done({ state: 'done', text: 'The uninstaller finished' });
        if (v.error === 'Timeout') return done({ state: 'unclear', text: 'The device gave no result within a minute' });
        done({
          state: 'failed',
          text:
            v.error === 'Denied'
              ? 'Your account may not remove programs on this device'
              : String(
                  v.error ??
                    v.stderr ??
                    (v.exitCode != null ? `The uninstaller ended with code ${v.exitCode}` : 'The uninstaller failed'),
                ),
        });
      });
      const late = setTimeout(() => {
        end();
        done({
          state: 'unclear',
          text: 'No result after five minutes. The uninstaller may need someone at the device',
        });
      }, 310000);
      try {
        send({
          action: 'software',
          nodeid,
          type: p.store ? 'uninstallstoreapp' : 'uninstallapp',
          responseid,
          value: p.store ? `"${p.name.replace(/"/g, '\\"')}"` : id64(p.remove!),
        });
      } catch (e) {
        end();
        fail(e as Error);
      }
    });
  },
  talk(id, on) {
    const nodeid = nodeId(id),
      text = (v: unknown) => String(v ?? '').replace(/\r/g, '');
    const stop = listen(m => {
      if (m.action === 'msg' && m.type === 'console' && m.nodeid === nodeid)
        on({ from: (m.source === 'MQTT' ? 'mqtt' : 'agent') as Line['from'], text: text(m.value) });
    });
    // Other parts of the page ask through the same console, and their answers show up here too.
    const asked = (device: string, command: string) => {
      if (device === id) on({ from: 'note', text: `Asked by this page: ${command}` });
    };
    heard.add(asked);
    return {
      stop: () => {
        stop();
        heard.delete(asked);
      },
      greeting: 'Type help for the commands this agent knows.',
      send(command, through) {
        try {
          if (through === 'mqtt') send({ action: 'sendmqttmsg', topic: 'console', nodeids: [nodeid], msg: command });
          else if (through === 'push') send({ action: 'pushconsole', nodeid, console: command });
          else toAgent(id, 'console', { value: command }).catch((e: Error) => on({ from: 'note', text: e.message }));
        } catch (e) {
          on({ from: 'note', text: (e as Error).message });
        }
      },
    };
  },
  registry: registryOf,
  async process(id, pid) {
    const nodeid = nodeId(id),
      r = await ask(
        { action: 'msg', type: 'psinfo', nodeid, pid },
        m => m.action === 'msg' && m.type === 'psinfo' && m.nodeid === nodeid && Number(m.pid) === pid,
      ),
      p = facts(r.value ?? {});
    if (!p) throw new Error('The answer of the device could not be read');
    return { rows: [['Process id', String(pid)], ...processRows(p)] };
  },
  async service(id, name) {
    // The agent sends the whole list of services after this, also when it does not know the one asked for.
    const nodeid = nodeId(id);
    let s: Msg = {};
    await ask({ action: 'msg', type: 'service', nodeid, serviceName: name }, m => {
      if (m.action !== 'msg' || m.type !== 'service' || m.nodeid !== nodeid || m.value == null) return false;
      s = facts(m.value) ?? {};
      return String(s.name).toLowerCase() === name.toLowerCase();
    }).catch((e: Error) => {
      throw e instanceof Offline ? e : new Error('The device said nothing about this service');
    });
    const state = serviceState(s);
    return { name: s.displayName || s.name || name, state, running: /^running$/i.test(state), rows: serviceRows(s) };
  },
  async serviceDo(id, serviceName, action) {
    await current(id);
    await toAgent(id, `service${action}`, { serviceName });
    let now = await pause(1500).then(() => live.service(id, serviceName));
    for (let i = 0; i < 3 && now.running !== (action !== 'Stop'); i++)
      now = await pause(2000).then(() => live.service(id, serviceName));
    if (now.running !== (action !== 'Stop'))
      throw new Error(
        `Asked, but the service is ${now.state.toLowerCase() || 'in an unknown state'}. It may need more time, or the agent may not be allowed to do this`,
      );
    return now;
  },
};
