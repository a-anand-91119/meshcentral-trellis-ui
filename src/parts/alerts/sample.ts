import { get } from '../../store.ts';
import { groups } from '../groups/service.ts';
import type { AlertsApi, Place } from './api.ts';

/* Invented answers for the sample. */
const wait = () => new Promise(r => setTimeout(r, 400));
const nameOf = (group: string) => get().groups.find(g => g.id === group)?.name ?? '';
export const sample: AlertsApi = {
  server: () => ({ mail: true, msg: true }),
  places: () => [
    ...groups
      .list()
      .filter(g => g.kind !== 3)
      .map((g): Place => ({
        key: g.full,
        on: { group: g.id },
        name: g.name,
        href: `#group-${g.id}`,
        kind: g.kind,
        bits: g.notify,
      })),
    ...get()
      .devices.map((d): Place => ({
        key: d.id,
        on: { device: d.id },
        name: d.name,
        href: `#device-${d.id}-overview`,
        kind: groups.info(d.group)?.kind,
        bits: groups.access(d.id)?.notify ?? 0,
        device: true,
        group: groups.info(d.group)?.full,
        groupName: nameOf(d.group),
      }))
      .filter(p => p.bits),
  ],
  devices: () =>
    get()
      .devices.filter(d => groups.info(d.group)?.kind !== 3)
      .map(d => ({ id: d.id, name: d.name, group: nameOf(d.group) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  save: async (on, bits) => {
    await wait();
    await groups.notify(on, bits);
  },
  mayTest: () => true,
  test: wait,
};
