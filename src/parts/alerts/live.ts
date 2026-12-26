import { brandName } from '../brand/brand.ts';
import { feature, meshOf, nodeOf, raw, site } from '../../live/core.ts';
import { tail } from '../../live/map.ts';
import { groups } from '../groups/service.ts';
import { people } from '../people/index.ts';
import type { AlertsApi, Place } from './api.ts';

const groupPlaces = () =>
  groups
    .list()
    .filter(g => g.kind !== 3)
    .map((g): Place => ({
      key: g.full,
      on: { group: g.id },
      name: g.name,
      href: `#group-${g.id}`,
      kind: g.kind,
      bits: g.notify,
    }));
const devicePlaces = () =>
  Object.entries((raw.me.notify ?? {}) as Record<string, number>)
    .filter(([id, bits]) => id.startsWith('node/') && bits)
    .map(([id, bits]): Place => {
      const n = nodeOf(tail(id)),
        g = n.meshid ? meshOf(tail(n.meshid)) : {},
        base = { key: id, on: { device: tail(id) }, bits, device: true };
      return n._id
        ? {
            ...base,
            name: n.name,
            href: `#device-${tail(id)}-overview`,
            kind: n.mtype,
            group: n.meshid,
            groupName: g.name,
          }
        : {
            ...base,
            name: raw.page ? 'A device that is not on the loaded page' : 'A device you can no longer see',
            missing: true,
          };
    })
    .sort((a, b) => Number(!!a.missing) - Number(!!b.missing) || a.name.localeCompare(b.name));

export const live: AlertsApi = {
  server: () => ({ mail: feature(0x4000, 2), msg: feature(0x2000000, 2) }),
  places: () => [...groupPlaces(), ...devicePlaces()],
  devices: () =>
    [...raw.nodes.values()]
      .filter(n => n.mtype !== 3)
      .map(n => ({ id: tail(n._id), name: String(n.name), group: String(meshOf(tail(n.meshid)).name ?? '') }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  save: (on, bits) => groups.notify(on, bits),
  mayTest: () => site('users'),
  async test(way) {
    const me = people.data().users.find(u => u._id === raw.me._id);
    if (!me) throw new Error('The server did not hand out your account, so nothing was sent.');
    await people.tell(me, way === 'mail' ? 'email' : 'app', {
      subject: `Test from ${brandName()}`,
      text: `This is a test. Alerts from ${brandName().slice(0, 90)} arrive here.`,
    });
  },
};
