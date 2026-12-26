import type { Device } from '../../data/types.ts';
import { useStore } from '../../store.ts';
import { look, type Finding } from './facts.ts';
import { health } from './index.ts';
import { check, type Check } from './work.ts';

/* What is wrong with every device, worked out in one place. The menu, the list of devices, a device's own page and Health all use it, so they never disagree. */
export interface Problems {
  /** The worst first. Nothing for a device that is fine. */
  of(id: string): readonly Finding[];
  /** How many devices of the list have a problem. */
  count: number;
}
const none: readonly Finding[] = [];
let last: { devices?: Device[]; got?: Check['got']; words: string; all: Problems } = {
  words: '',
  all: { of: () => none, count: 0 },
};
function problems(devices: Device[], got: Check['got']): Problems {
  if (last.devices === devices && last.got === got) return last.all;
  const rows = devices.map(d => ({ d, n: health.record(d) })).filter(r => r.n._id),
    by = new Map<string, Finding[]>();
  const add = (some: typeof rows) => {
    for (const f of look(some, got).found) by.set(f.d.id, [...(by.get(f.d.id) ?? []), f]);
  };
  add(rows.filter(r => !r.n.away));
  const count = by.size;
  // Devices from another page of the list have a page of their own, but Health and the count leave them out.
  rows.filter(r => r.n.away).forEach(r => add([r]));
  by.forEach(l => l.sort((a, b) => Number(!!b.bad) - Number(!!a.bad)));
  // Most changes of a device have nothing to do with its problems. The same answer again saves drawing every line of the list.
  const words = JSON.stringify([count, ...[...by].map(([id, l]) => [id, ...l.map(f => f.text)])]);
  last = {
    devices,
    got,
    words,
    all: words === last.words ? last.all : { of: id => by.get(id) ?? none, count },
  };
  return last.all;
}
export function useProblems(): Problems {
  const devices = useStore(s => s.devices),
    { got } = check.use();
  return problems(devices, got);
}
