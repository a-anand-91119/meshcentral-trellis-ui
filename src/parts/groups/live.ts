import type { LogEvent } from '../../data/types.ts';
import { dateTime } from '../../format.ts';
import { ask, base, listen, send, type Msg } from '../../live/api.ts';
import {
  allows,
  confirmed,
  deviceRights,
  feature,
  fullAdmin,
  FULL,
  groupRights,
  meshOf,
  nodeOf,
  raw,
  request,
  site,
} from '../../live/core.ts';
import { meshId, nodeId, tail, toEvent, userKey } from '../../live/map.ts';
import { rightsWords, within } from '../../ui/rights.tsx';
import {
  amtComputers,
  amtHosts,
  type GroupInfo,
  type GroupsApi,
  type Kind,
  type Member,
  type Reach,
  type Share,
  type Target,
} from './api.ts';
import { textOf } from '../roles/api.ts';
import { inviteLink, type Place } from './links.ts';

const page = new URLSearchParams(location.search);
const domain = () => String(raw.server.domain ?? '');
const known = (id: string) =>
  id.startsWith('ugrp/')
    ? raw.ugroups[id]
    : (raw.users.find(u => u._id === id) ?? (raw.me._id === id ? raw.me : undefined));
const nameOf = (id: string, link?: Msg) => {
  const r = known(id);
  return String(r?.realname || r?.name || link?.name || tail(id));
};
const hrefOf = (id: string) =>
  !known(id)
    ? undefined
    : id.startsWith('ugrp/')
      ? site('userGroups')
        ? `#usergroup-${encodeURIComponent(id).replaceAll('-', '%2D')}`
        : undefined
      : site('users')
        ? `#user-${userKey(id)}`
        : undefined;
const membersOf = (links: Record<string, Msg> = {}): Member[] =>
  Object.entries(links)
    .map(([id, l]) => ({
      id,
      name: nameOf(id, l),
      group: id.startsWith('ugrp/'),
      rights: (l.rights ?? 0) >>> 0,
      me: id === raw.me._id,
      href: hrefOf(id),
    }))
    .sort((a, b) => Number(b.group) - Number(a.group) || a.name.localeCompare(b.name));

const info = (id: string): GroupInfo | undefined => {
  const m = meshOf(id);
  if (!m._id) return undefined;
  return {
    id,
    full: m._id,
    name: m.name,
    desc: m.desc ?? '',
    kind: m.mtype as Kind,
    relay: m.relayid ? tail(m.relayid) : undefined,
    kvm: m.kvm && { model: m.kvm.model, host: m.kvm.host, user: m.kvm.user },
    creator:
      m.creatorid || m.creatorname
        ? {
            name: m.creatorid ? nameOf(m.creatorid, { name: m.creatorname }) : m.creatorname,
            href: m.creatorid && hrefOf(m.creatorid),
          }
        : undefined,
    created: m.creation,
    flags: m.flags ?? 0,
    expireDays: m.expireDevs ?? 0,
    consent: m.consent ?? 0,
    invite: m.invite && { codes: m.invite.codes ?? [], flags: m.invite.flags ?? 0, agents: m.invite.ag ?? 0 },
    policy: m.amt && {
      type: m.amt.type ?? 0,
      hasPassword: !!m.amt.password,
      badpass: m.amt.badpass,
      ccm: m.amt.ccm,
      cirasetup: m.amt.cirasetup,
    },
    notify: (raw.me.links?.[m._id]?.notify ?? 0) | (raw.me.notify?.[m._id] ?? 0),
    rights: groupRights(m._id),
    members: membersOf(m.links),
  };
};
const day = (v: unknown) => dateTime(v as number);
const minutes = (n: number) => (n % 60 ? `${n} min` : `${n / 60} h`);
const toShare = (s: Msg): Share => {
  const p = s.p ?? 0,
    names = [
      [2, 'Desktop'],
      [1, 'Terminal'],
      [4, 'Files'],
    ]
      .filter(([b]) => p & Number(b))
      .map(([, n]) => n);
  if (p & 8) names.push(`HTTP on port ${s.port ?? 80}`);
  if (p & 16) names.push(`HTTPS on port ${s.port ?? 443}`);
  const notes = [
    p & 2 && s.viewOnly && 'View only',
    s.consent & 0x38 ? 'Asks the user first' : s.consent & 7 ? 'Tells the user' : '',
    s.consent & 0x40 && 'Privacy bar',
  ].filter((x): x is string => !!x);
  return {
    id: s.publicid,
    device: tail(s.nodeid),
    deviceName: nodeOf(tail(s.nodeid)).name ?? 'Unknown device',
    guest: String(s.publicid).startsWith('AS:node/') ? 'Started on the device' : (s.guestName ?? ''),
    what: names.join(', '),
    notes,
    url: s.url,
    when:
      s.startTime && s.recurring
        ? `${s.recurring === 1 ? 'Every day' : 'Every week'} from ${day(s.startTime)}, ${minutes(s.duration)}`
        : s.startTime && s.expireTime
          ? `${day(s.startTime)} to ${day(s.expireTime)}`
          : s.expireTime
            ? `Until ${day(s.expireTime)}`
            : 'No end',
  };
};
const until = async (done: () => boolean, failed: string) => {
  for (let i = 0; i < 30; i++) {
    if (done()) return;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(failed);
};
const linksOf = (on: Target): Record<string, Msg> => ('group' in on ? meshOf(on.group) : nodeOf(on.device)).links ?? {};
let serial = 0;

export const live: GroupsApi = {
  info,
  list: () => raw.meshes.map(m => info(tail(m._id))!).sort((a, b) => a.name.localeCompare(b.name)),
  options: () => {
    const s = raw.server,
      me = raw.me,
      factors = ['otpsecret', 'otphkeys', 'otpekey', 'otpkeys', 'otpduo', 'otpdev'].some(k => me[k] > 0);
    return {
      wanOnly: feature(1),
      lanOnly: feature(2),
      cira: !feature(0x400),
      mail: feature(0x40),
      acm: feature(0x100000),
      inviteCodes: feature(0x1000000),
      amtManager: feature(1, 2),
      kvm: feature(0x10000, 2),
      signInFirst: feature(0x80000),
      notifyMail: feature(0x4000, 2) && me.emailVerified === true,
      notifyMessage: feature(0x2000000, 2) && !!me.msghandle,
      recording: s.devGroupSessionRecording === 1,
      guestLinks: s.guestdevicesharing !== false,
      consent: s.consent ?? 0,
      expireDays: s.autoremoveinactivedevices ?? 0,
      acmNames: s.amtAcmFqdn ?? [],
      bareMetal: feature(0x20, 2) && s.amtProvServerMeshId ? tail(s.amtProvServerMeshId) : undefined,
      newGroups: !site('noNewGroups'),
      newDevices: !site('noNewDevices'),
      tools: !site('noMeshCmd'),
      settingsLocked: site('lockSettings'),
      debug: page.get('debug') === '1',
      blocked:
        s.emailcheck && me.emailVerified !== true && !fullAdmin()
          ? 'Verify your email address first. You can do that in your account settings.'
          : feature(0x40000) && !factors
            ? 'Set up two-step sign-in first. You can do that in your account settings.'
            : undefined,
    };
  },
  place: (): Place => {
    const s = raw.server;
    return {
      name: s.name ?? '',
      port: s.port,
      folder: s.domainsuffix ? `/${s.domainsuffix}/` : '/',
      host: location.hostname,
      key: page.get('key') ?? undefined,
      lanOnly: feature(2),
      noProxy: feature(0x2000),
      untrusted: feature(0x80000000),
      phone: s.magenturl ?? '',
      agentHash: s.agentCertHash ?? '',
      tlsHash: s.tlshash ?? '',
    };
  },
  download: path => base + path,
  devices: group =>
    [...raw.nodes.values()]
      .filter(n => n.meshid === meshId(group))
      .map(n => {
        const w = n.wsc,
          core = String(n.agent?.core ?? '');
        return {
          id: tail(n._id),
          conn: n.conn ?? 0,
          power: n.pwr ?? 0,
          agent: n.agent?.id,
          version: core ? core.split(',').slice(0, 2).join(',').trim() : undefined,
          security: w && {
            antivirus: w.antiVirus === 'OK',
            updates: w.autoUpdate === 'OK',
            firewall: w.firewall === 'OK',
          },
        };
      }),
  access: id => {
    const n = nodeOf(id);
    return (
      n._id && {
        id,
        name: n.name,
        rights: deviceRights(id),
        notify: raw.me.notify?.[n._id] ?? 0,
        amt: !!n.intelamt,
        members: membersOf(n.links),
      }
    );
  },
  reach: on => {
    const links = linksOf(on),
      above =
        'device' in on && nodeOf(on.device).meshid
          ? ((meshOf(tail(nodeOf(on.device).meshid)).links as Record<string, Msg> | undefined) ?? {})
          : {},
      teams = Object.entries(raw.ugroups);
    return Object.fromEntries(
      Object.keys(links).map((id): [string, Reach] => {
        const part = (l: Record<string, Msg>, of: string, name: string) =>
            l[of]?.rights ? [{ name, rights: l[of].rights >>> 0 }] : [],
          team = raw.ugroups[id];
        if (id.startsWith('ugrp/'))
          return [
            id,
            {
              off: 0,
              also: part(above, id, 'its access to the device group'),
              people:
                team && site('userGroups')
                  ? Object.keys(team.links ?? {})
                      .filter(u => u.startsWith('user/'))
                      .map(u => nameOf(u))
                      .sort((a, b) => a.localeCompare(b))
                  : undefined,
              mine: !!raw.me.links?.[id],
            },
          ];
        const inside = teams.filter(([, t]) => t.links?.[id]);
        return [
          id,
          {
            off: (known(id)?.removeRights ?? 0) >>> 0,
            also: [
              ...part(above, id, 'the device group'),
              ...inside.flatMap(([t, g]) => [...part(links, t, String(g.name)), ...part(above, t, String(g.name))]),
            ],
          },
        ];
      }),
    );
  },
  single: group =>
    [...raw.nodes.values()]
      .filter(n => n.meshid === meshId(group) && Object.keys(n.links ?? {}).length)
      .map(n => live.access(tail(n._id))!)
      .sort((a, b) => a.name.localeCompare(b.name)),
  relays: () =>
    [...raw.nodes.values()]
      .filter(n => raw.meshes.find(m => m._id === n.meshid)?.mtype === 2 && deviceRights(tail(n._id)) === FULL)
      .map(n => ({ id: tail(n._id), name: String(n.name), group: raw.meshes.find(m => m._id === n.meshid)!.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  contacts: () =>
    [
      ...Object.entries(raw.ugroups).map(([id, g]) => ({
        id,
        name: String(g.name),
        hint: textOf(g) || 'User group',
        group: true,
      })),
      ...raw.users.map(u => ({
        id: u._id,
        name: String(u.realname || u.name),
        hint: [u.realname ? u.name : '', u.email].filter(Boolean).join(', '),
        group: false,
      })),
    ].sort((a, b) => a.name.localeCompare(b.name)),

  create: async g =>
    tail(
      (
        await request({
          action: 'createmesh',
          meshname: g.name,
          meshtype: g.kind,
          desc: g.desc,
          ...(g.relay ? { relayid: nodeId(g.relay) } : {}),
          ...(g.kvm ? { kvmmodel: g.kvm.model, kvmhost: g.kvm.host, kvmuser: g.kvm.user, kvmpass: g.kvm.pass } : {}),
        })
      ).meshid,
    ),
  async edit(id, p) {
    const m: Msg = { action: 'editmesh', meshid: meshId(id) };
    if (p.name !== undefined) m.meshname = p.name;
    if (p.desc !== undefined) m.desc = p.desc;
    if (p.consent !== undefined) m.consent = p.consent;
    if (p.flags !== undefined) m.flags = p.flags;
    if (p.expireDays !== undefined) m.expireDevs = p.expireDays;
    if (p.relay) m.relayid = nodeId(p.relay);
    if (p.invite !== undefined)
      m.invite = p.invite ? { codes: p.invite.codes, flags: p.invite.flags, ag: p.invite.agents } : '*';
    // A code that another group uses is refused with a notice instead of an answer.
    let taken = false;
    const stop = listen(r => {
      if (r.action === 'msg' && r.type === 'notify' && r.msgid === 22) taken = true;
    });
    try {
      return await request(m, 6000);
    } catch (e) {
      throw taken ? new Error('Another group already uses one of these codes.') : e;
    } finally {
      stop();
    }
  },
  setPolicy: (id, p) =>
    confirmed(
      {
        action: 'meshamtpolicy',
        meshid: meshId(id),
        amtpolicy: {
          type: p.type,
          ...(p.password !== undefined ? { password: p.password } : {}),
          ...(p.badpass !== undefined ? { badpass: p.badpass } : {}),
          ...(p.ccm !== undefined ? { ccm: p.ccm } : {}),
          ...(p.cirasetup !== undefined ? { cirasetup: p.cirasetup } : {}),
        },
      },
      'meshchange',
      undefined,
      e => {
        const a = e.amt;
        if (e.meshid !== meshId(id) || a?.type !== p.type) return false;
        if (p.type !== 2 && p.type !== 3) return true;
        return (
          a.badpass === p.badpass &&
          a.cirasetup === p.cirasetup &&
          (p.type !== 3 || a.ccm === p.ccm) &&
          (p.password == null || !!a.password === p.password.length > 0)
        );
      },
    ),
  remove: id => request({ action: 'deletemesh', meshid: meshId(id), meshname: meshOf(id).name }),
  async give(on, who, wanted) {
    const domainId = domain(),
      typed = who.names.map(n => `user/${domainId}/${n.toLowerCase()}`),
      userids = [...who.ids, ...typed],
      few = userids.length > 1 ? 'some of these people' : 'this person',
      before = linksOf(on),
      rights = 'group' in on ? wanted : (wanted & ~7) >>> 0;
    const there = who.names.filter((_, i) => before[typed[i]]);
    if (there.length)
      throw new Error(
        `${there.join(', ')} already ${there.length > 1 ? 'have' : 'has'} access. Edit the rights in the list instead.`,
      );
    if (who.was !== undefined && (before[who.ids[0]]?.rights ?? 0) >>> 0 !== who.was)
      throw new Error('Somebody else changed these rights in the meantime. Close this and open it again.');
    const mine = 'group' in on ? groupRights(meshId(on.group)) : deviceRights(on.device),
      expected = Object.fromEntries(userids.map(u => [u, within(rights, mine, before[u]?.rights ?? 0)]));
    const target = 'group' in on ? meshId(on.group) : nodeId(on.device);
    let news: Record<string, Msg> | undefined;
    const stop = listen(m => {
      const e = m.event;
      if (
        m.action === 'event' &&
        (e.action === 'meshchange' ? e.meshid : e.action === 'changenode' && (e.nodeid ?? e.node?._id)) === target
      )
        news = e.links ?? e.node?.links ?? news;
    });
    try {
      if ('group' in on) {
        const responseid = `groups-${++serial}`,
          r = await ask(
            {
              action: 'addmeshuser',
              meshid: meshId(on.group),
              meshname: meshOf(on.group).name,
              userids,
              meshadmin: rights,
              responseid,
            },
            x => x.responseid === responseid,
          );
        if (r.success !== userids.length) {
          const why = String(r.result ?? '')
            .split(', ')
            .filter(t => !t.startsWith('Added user '))
            .join(', ');
          throw new Error(why || `The server did not add ${few}.`);
        }
      } else
        await request(
          { action: 'adddeviceuser', nodeid: nodeId(on.device), nodename: nodeOf(on.device).name, userids, rights },
          6000,
        ).catch((e: Error) => {
          throw e.message.startsWith('No answer')
            ? new Error('The server did not confirm this. You may not have permission.')
            : e;
        });
      await until(() => userids.every(u => linksOf(on)[u]), `The server did not add ${few}. Check the names.`);
      // The server decides what is stored. Its own news about the change says what that is, before the lists here are read again.
      await until(() => !!news, '').catch(() => undefined);
      const stored = (u: string) => (news ?? linksOf(on))[u]?.rights >>> 0,
        other = () => userids.filter(u => stored(u) !== expected[u]);
      await until(() => !other().length, '').catch(() => {
        throw new Error(
          `The server stored other rights than you chose. ${other()
            .map(u => `${nameOf(u, before[u])}: ${rightsWords(stored(u), 'group' in on ? 'group' : 'device')}`)
            .join('. ')}.`,
        );
      });
    } finally {
      stop();
    }
  },
  async take(on, id) {
    if ('group' in on)
      await request({
        action: 'removemeshuser',
        meshid: meshId(on.group),
        meshname: meshOf(on.group).name,
        userid: id,
      });
    else
      await request(
        {
          action: 'adddeviceuser',
          nodeid: nodeId(on.device),
          nodename: nodeOf(on.device).name,
          userids: [id],
          rights: 0,
          remove: true,
        },
        6000,
      );
    await until(() => !linksOf(on)[id], 'The server did not remove this access.');
  },
  async notify(on, notify) {
    const now = 'group' in on ? info(on.group)?.notify : live.access(on.device)?.notify;
    if (now === notify) return;
    // Settings from the time when only a user group gave access stay beside the newer ones and keep counting. The server drops them when it is told 0.
    if ('group' in on && notify && raw.me.links?.[meshId(on.group)] && raw.me.notify?.[meshId(on.group)] & ~notify)
      await live.notify(on, 0);
    // The event carries the whole account, so the saved value can be read from it.
    const saved = (e: Msg) => {
      const u = e.account;
      if (u?._id !== raw.me._id) return false;
      const id = 'group' in on ? meshId(on.group) : nodeId(on.device),
        link = 'group' in on && u.links?.[id];
      return ((link ? link.notify : u.notify?.[id]) ?? 0) === notify;
    };
    await confirmed(
      'group' in on
        ? { action: 'changemeshnotify', meshid: meshId(on.group), notify }
        : { action: 'changeusernotify', nodeid: nodeId(on.device), notify },
      'accountchange',
      undefined,
      saved,
    );
  },
  notes: async id => {
    const full = meshId(id),
      r = await ask({ action: 'getNotes', id: full }, x => x.action === 'getNotes' && x.id === full);
    return r.notes ? decodeURIComponent(r.notes) : '';
  },
  async saveNotes(id, text) {
    send({ action: 'setNotes', id: meshId(id), notes: encodeURIComponent(text) });
    if ((await live.notes(id)) !== text) throw new Error('The notes were not saved. You may not have permission.');
  },

  shares: async id =>
    (
      (
        await ask(
          { action: 'deviceMeshShares', meshid: meshId(id) },
          r => r.action === 'deviceMeshShares' && r.meshid === meshId(id),
        )
      ).deviceShares ?? []
    ).map(toShare),
  mayEndShare: (s, group) => {
    const r = nodeOf(s.device)._id ? deviceRights(s.device) : groupRights(meshId(group));
    return r === FULL || (allows(r, 'remote') && allows(r, 'guestSharing') && !allows(r, 'limitedInput'));
  },
  async endShare(s) {
    // The first answer names the link that was removed, or null. A later "OK" can also mean that only expired ones went.
    const r = await request({ action: 'removeDeviceShare', nodeid: nodeId(s.device), publicid: s.id });
    if (r.removed?.publicid !== s.id) throw new Error('This link had already ended.');
  },
  async events(id) {
    // The server cannot filter by group, so this looks through the latest events the account may see.
    const tag = `groups-${++serial}`,
      full = meshId(id),
      r = await ask({ action: 'events', limit: 1000, tag }, x => x.action === 'events' && x.tag === tag);
    return (r.events as Msg[])
      .filter(e => e.meshid === full || raw.nodes.get(e.nodeid)?.meshid === full)
      .map(toEvent)
      .filter((e): e is LogEvent => e !== null)
      .slice(0, 50);
  },
  watch: (id, on) =>
    listen(m => {
      if (m.action !== 'event') return;
      const e = m.event,
        full = meshId(id);
      if (e.action === 'deviceShareUpdate' || /DeviceShare/i.test(e.action ?? '')) on('shares');
      if (!e.nolog && (e.meshid === full || raw.nodes.get(e.nodeid)?.meshid === full)) on('events');
    }),

  async invite(id, o) {
    const r = await request({
      action: 'createInviteLink',
      meshid: meshId(id),
      expire: o.hours,
      flags: o.flags,
      agents: o.agents,
    });
    if (!r.cookie) throw new Error('The server did not make a link.');
    return inviteLink(live.place(), r.cookie);
  },
  inviteByMail: (id, o) =>
    request({
      action: 'inviteAgent',
      meshid: meshId(id),
      email: o.email,
      name: o.name,
      os: String(o.os),
      flags: o.flags,
      msg: o.message,
      expire: o.hours,
    }),
  addAmt: (id, d) =>
    request({
      action: 'addamtdevice',
      meshid: meshId(id),
      devicename: d.name,
      hostname: d.host || d.name,
      amtusername: d.user,
      amtpassword: d.pass,
      amttls: d.tls ? 1 : 0,
    }),
  async scan(range) {
    const r = (
      await ask(
        { action: 'scanamtdevice', range },
        x => x.action === 'event' && x.event.action === 'scanamtdevice' && x.event.range === range,
        12000,
      )
    ).event.results as Record<string, Msg> | null;
    return (
      r &&
      Object.entries(r).map(([host, d]) => ({
        host,
        name: String(d.hostname || host),
        version: String(d.ver ?? ''),
        active: d.state === 2,
        tls: d.tls === 1,
      }))
    );
  },
  async importAmt(id, file, bulk) {
    const full = meshId(id);
    if (!bulk) {
      const list = amtComputers(file),
        missing: string[] = [];
      let reason = '';
      for (const [i, c] of list.entries()) {
        try {
          await request(
            {
              action: 'addamtdevice',
              meshid: full,
              devicename: c.name,
              hostname: c.host,
              amtusername: c.user,
              amtpassword: c.pass,
              amttls: c.tls === true || c.tls === 1 ? 1 : 0,
              ...(typeof c.ver === 'string' ? { ver: c.ver } : {}),
              ...(typeof c.pstate === 'number' ? { state: c.pstate } : {}),
              ...(typeof c.digestrealm === 'string' ? { realm: c.digestrealm } : {}),
              ...(typeof c.tlscerthash === 'string' ? { hash: c.tlscerthash } : {}),
            },
            6000,
          );
        } catch (e) {
          reason = (e as Error).message;
          missing.push(`${c.host} (${reason})`);
          if (reason.startsWith('No answer')) {
            missing.push(...list.slice(i + 1).map(x => x.host));
            break;
          }
        }
      }
      if (missing.length === list.length) throw new Error(`No device was added. ${reason}`);
      return { added: list.length - missing.length, missing };
    }
    // The server gives no answer to a whole file. It announces each device, so ours are recognised by account and address.
    const left = new Map(amtHosts(file).map(h => [h.toLowerCase(), h])),
      all = left.size;
    return new Promise((done, fail) => {
      let timer = 0;
      const end = () => {
          clearTimeout(timer);
          stop();
          if (left.size < all) done({ added: all - left.size, missing: [...left.values()] });
          else fail(new Error('The server did not add any device. You may not have permission.'));
        },
        wait = () => {
          clearTimeout(timer);
          timer = window.setTimeout(end, 4000);
        };
      const stop = listen(m => {
        const e = m.event;
        if (
          m.action === 'event' &&
          e.action === 'addnode' &&
          e.userid === raw.me._id &&
          e.node?.meshid === full &&
          left.delete(String(e.node.host).toLowerCase())
        ) {
          if (left.size) wait();
          else end();
        }
      });
      wait();
      try {
        send({ action: 'importamtdevices', meshid: full, amtdevices: file });
      } catch (e) {
        clearTimeout(timer);
        stop();
        fail(e as Error);
      }
    });
  },
  exportAmt: id => ({
    webappversion: '0.9.0',
    computers: [...raw.nodes.values()]
      .filter(n => n.meshid === meshId(id) && n.intelamt)
      .map(n => {
        const a = n.intelamt;
        return {
          name: n.name,
          host: n.host ?? '',
          user: a.user ?? 'admin',
          pass: '',
          tls: a.tls ?? 0,
          ver: a.ver,
          pstate: a.state,
          ...(a.state === 2 ? { pmode: 1 } : {}),
          ...(a.realm ? { digestrealm: a.realm } : {}),
          ...(a.hash ? { tlscerthash: a.hash } : {}),
        };
      }),
  }),
  addLocal: (id, d) =>
    request({
      action: 'addlocaldevice',
      meshid: meshId(id),
      devicename: d.name,
      hostname: d.host || d.name,
      type: d.type,
    }),
  async setupBin(oldmebxpass, newmebxpass, baremetal) {
    const r = await ask({ action: 'amtsetupbin', oldmebxpass, newmebxpass, baremetal });
    if (!r.file) throw new Error('The server did not make the file.');
    return new Blob([Uint8Array.from(atob(r.file), c => c.charCodeAt(0))], { type: 'application/octet-stream' });
  },
  qr: text => qrCode().then(make => make(text)),
};

/** The server already serves the QR code library its own page uses. */
let loading: Promise<(text: string) => boolean[][]> | undefined;
const lib = () => (window as any).QRCode;
function qrCode() {
  return (loading ??= new Promise<void>((done, fail) => {
    if (lib()) return done();
    const s = document.createElement('script');
    s.src = base + 'scripts/qrcode.min.js';
    s.onload = () => done();
    s.onerror = () => {
      loading = undefined;
      s.remove();
      fail(new Error('The code could not be drawn. Use the link instead.'));
    };
    document.head.append(s);
  }).then(() => text => {
    const q = new (lib())(document.createElement('div'), {
        text,
        width: 180,
        height: 180,
        correctLevel: lib().CorrectLevel.M,
      })._oQRCode,
      n = q.getModuleCount() as number;
    return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x) as boolean));
  }));
}
