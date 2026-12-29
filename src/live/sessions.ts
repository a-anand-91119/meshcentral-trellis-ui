/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { askAgent, type Msg } from './api.ts';
import { fetchPage } from './door.ts';
import { nodeId } from './map.ts';
import type { Seat } from '../parts/device/api.ts';
import { hasScreen } from '../viewers/seats.ts';

/** The screens of a Windows device. Undefined when it does not say, which old agents never do. */
export async function windowsSessions(device: string): Promise<Seat[] | undefined> {
  const r = await askAgent(nodeId(device), 'userSessions', { tag: 1 }, 6000).catch(() => undefined);
  if (!r?.data) return;
  const list = (Object.values(r.data) as Msg[]).filter(s => s && hasScreen({ state: s.State, station: s.StationName }));
  const by =
    list.length > 1
      ? await fetchPage('')
          .then(p => p.vars.userSessionsSort ?? '')
          .catch(() => '')
      : '';
  if (by)
    list.sort((a, b) => {
      const x = a[by],
        y = b[by];
      return !x ? -1 : !y ? 1 : x < y ? -1 : x > y ? 1 : 0;
    });
  // Number 0 is a session like any other. One without a number cannot be asked for.
  const id = (v: unknown) => (typeof v === 'number' ? v : /^\s*\d+/.test(String(v ?? '')) ? parseInt(String(v)) : NaN);
  return list
    .map(s => ({
      id: id(s.SessionId),
      state: String(s.State ?? ''),
      station: String(s.StationName ?? ''),
      user: [s.Domain, s.Username].filter(Boolean).join('\\'),
    }))
    .filter(s => Number.isFinite(s.id));
}
