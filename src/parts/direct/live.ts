import { can, confirmed, feature, nodeOf, raw } from '../../live/core.ts';
import { ask, type Msg } from '../../live/api.ts';
import { nodeId } from '../../live/map.ts';
import type { Device } from '../../data/types.ts';
import { defaults, type DirectApi, type Ports } from './api.ts';
import { rdp, vnc } from './graphics.ts';
import { files, terminal } from './ssh.ts';

const portKeys = { rdp: 'rdpport', vnc: 'rfbport', ssh: 'sshport' };
const access: DirectApi['access'] = ({ id }) => {
  const n = nodeOf(id),
    a = n.agent,
    local = n.mtype === 3;
  const reachable = !!a && (local || !!(n.conn & 1)) && can(id, 'remote');
  const desktop = reachable && !can(id, 'noDesktop'),
    ssh = reachable && feature(0x200, 2);
  const remember = !feature(0x400000, 2);
  return {
    ports: { rdp: n.rdpport || defaults.rdp, vnc: n.rfbport || defaults.vnc, ssh: n.sshport || defaults.ssh },
    saved: { rdp: remember && n.rdp === 1 ? 1 : 0, ssh: remember && [1, 2, 3].includes(n.ssh) ? n.ssh : 0 },
    edit: can(id, 'manageDevices'),
    remember,
    limited: can(id, 'limitedInput'),
    viewOnly: feature(0x2000, 2) || can(id, 'viewOnly') || [14, 46].includes(a?.id),
    available: {
      // The device's Web-RDP link also supports non-Windows RDP hosts.
      rdp: desktop && !feature(0x40000000),
      vnc: desktop && !feature(0x20000000),
      ssh:
        ssh &&
        !can(id, 'noTerminal') &&
        !feature(0x1000000, 2) &&
        a.id !== 3 &&
        ((local && a.id > 4) || !!(a.caps & 2)),
      sftp: ssh && !can(id, 'noFiles') && !feature(0x800000, 2) && ![3, 4].includes(a.id),
    },
  };
};

async function cookie(d: Device, tag: 'mstsc' | 'novnc', tcpport: number) {
  const n = nodeOf(d.id),
    mesh = raw.meshes.find(m => m._id === n.meshid);
  const relay = tag === 'novnc' && n.mtype === 3 && mesh?.relayid;
  const command = {
    action: 'getcookie',
    nodeid: relay || nodeId(d.id),
    tcpaddr: relay ? n.host : undefined,
    tcpport,
    tag,
    name: mesh?.name,
    requestId: crypto.randomUUID(),
  };
  const r = await ask(command, m => m.action === 'getcookie' && m.requestId === command.requestId);
  if (!r.cookie) throw new Error(r.result || 'The server refused this connection.');
  return r;
}

export const live: DirectApi = {
  access,
  terminal,
  files,
  async change(d, ports, clear) {
    const before = access(d),
      nodeid = nodeId(d.id);
    const patch: Msg = {};
    for (const key of Object.keys(ports) as (keyof Ports)[]) {
      if (ports[key] !== before.ports[key]) patch[portKeys[key]] = ports[key];
    }
    if (clear && before.saved[clear]) patch[clear] = 0;
    if (!Object.keys(patch).length) return;
    if (!before.edit) throw new Error('You need permission to manage this device.');
    await confirmed({ action: 'changedevice', nodeid, ...patch }, 'changenode', nodeid);
    const after = access(d);
    if (
      (clear && after.saved[clear]) ||
      (Object.keys(ports) as (keyof Ports)[]).some(k => after.ports[k] !== ports[k])
    ) {
      throw new Error('The server did not confirm the change.');
    }
  },
  async desktop(d, protocol, host, opts, hooks, signal) {
    const r = await cookie(d, protocol === 'rdp' ? 'mstsc' : 'novnc', opts.port);
    signal.throwIfAborted();
    return protocol === 'rdp'
      ? rdp(host, r.cookie, opts, hooks, signal)
      : vnc(host, r.cookie, r.localRelay, opts, hooks, signal);
  },
};
