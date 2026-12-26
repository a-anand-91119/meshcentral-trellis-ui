import { ask } from '../../live/api.ts';
import { nodeOf } from '../../live/core.ts';
import { nodeId } from '../../live/map.ts';
import { device } from '../device/index.ts';
import type { HealthApi } from './api.ts';
import { disksOf } from './disks.ts';

export const live: HealthApi = {
  record: d => nodeOf(d.id),
  mayDisks: id => {
    const i = device.info(id);
    return i?.kind === 2 && i.may.details;
  },
  async disks(id) {
    const nodeid = nodeId(id),
      online = ((nodeOf(id).conn ?? 0) & 1) !== 0,
      tag = `health-${crypto.randomUUID()}`;
    let old = false;
    // Agents only send this when they connect or are asked, so on a device that runs for months the server's copy is months old. The event comes once the new one is stored.
    if (online)
      old = await ask(
        { action: 'msg', type: 'sysinfo', nodeid, responseid: tag },
        m =>
          (m.responseid === tag && m.result !== 'OK') ||
          (m.action === 'event' && m.event?.action === 'sysinfohash' && m.event.nodeid === nodeid),
        25000,
      ).then(
        m => m.action !== 'event',
        () => true,
      );
    const r = await ask({ action: 'getsysinfo', nodeid, tag }, m => m.action === 'getsysinfo' && m.tag === tag);
    if (r.noinfo || !r.hardware) throw new Error('The server has no hardware details of this device');
    return {
      disks: disksOf(r.hardware, nodeOf(id).agent?.root !== false),
      at: typeof r.time === 'number' ? r.time : undefined,
      old,
    };
  },
  programs: async (id, store) => (store && !device.info(id)?.windows ? [] : device.programs(id, store)), // only Windows has Store apps
};
