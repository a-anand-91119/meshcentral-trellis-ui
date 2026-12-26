/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. Order, sections and filters follow the stock page. */
import type { Msg } from '../../live/api.ts';
import type { Row } from './api.ts';
import { inSession, POWER } from './words.ts';

/** `key` is what the stock page writes down for a folded section. */
export interface Section {
  key: string;
  title: string;
  note?: string;
  /** Set when the section is one device group. */ mesh?: string;
  rows: Row[];
}
export interface Order {
  sort: number;
  real: boolean;
  mesh(id: string): Msg | undefined;
  /** Groups to show even when they are empty, by full id. */ empty?: string[];
}

const words = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const nameOf = (n: Msg, real: boolean): string => (real && n.rname) || n.name || '';
const byName = (real: boolean) => (a: Row, b: Row) =>
  words.compare(nameOf(a.n, real), nameOf(b.n, real)) || (a.d.id < b.d.id ? -1 : 1);
const LOOSE = 'Individual devices';
const kindOf = (m: Msg | undefined) =>
  m?.mtype === 1 ? 'Intel AMT only' : m?.mtype === 3 ? (m.relayid ? 'Relayed devices' : 'Local devices') : undefined;
const tagKey = (t: string) => `tag:${encodeURIComponent(t)}`;
const online = (n: Msg) => (n.conn ?? 0) > 0;
/** Longest away first, then the connected ones, and those nobody knows about last. */
const away = (n: Msg) => (online(n) ? 8.64e15 : (n.lastconnect ?? Infinity));

export function sectionsOf(rows: Row[], o: Order): Section[] {
  const name = byName(o.real),
    sorted = [...rows].sort(name);
  if (o.sort === 1)
    return [...group(sorted, r => [r.n.pwr ?? 0])]
      .sort((a, b) => b[0] - a[0])
      .map(([p, list]) => ({ key: `pwr:${p}`, title: p ? (POWER[p] ?? 'Unknown') : 'Power unknown', rows: list }));
  if (o.sort === 2) return [{ key: '', title: '', rows: sorted }];
  if (o.sort === 5)
    return [{ key: '', title: '', rows: sorted.sort((a, b) => cmp(away(a.n), away(b.n)) || name(a, b)) }];
  if (o.sort === 6)
    return [
      {
        key: '',
        title: '',
        rows: sorted.sort((a, b) => cmp(a.n.lastbootuptime ?? Infinity, b.n.lastbootuptime ?? Infinity) || name(a, b)),
      },
    ];
  if (o.sort === 3) return byTag(sorted, t => t, '', 'No tags');
  const known = new Map<string, Row[]>((o.empty ?? []).map(id => [id, []])),
    loose: Row[] = [];
  for (const r of sorted) {
    const id = r.n.meshid;
    if (!o.mesh(id)) loose.push(r);
    else known.get(id)?.push(r) ?? known.set(id, [r]);
  }
  const groups = [...known]
    .map(([id, list]) => ({ id, mesh: o.mesh(id)!, list }))
    .filter(g => g.mesh)
    .sort((a, b) => words.compare(a.mesh.name, b.mesh.name) || (a.id < b.id ? -1 : 1));
  if (o.sort === 4)
    return [
      ...groups.flatMap(g => byTag(g.list, t => `${g.mesh.name} - ${t}`, g.mesh.name, g.mesh.name)),
      ...(loose.length ? byTag(loose, t => `${LOOSE} - ${t}`, LOOSE, LOOSE) : []),
    ];
  const out: Section[] = groups.map(g => ({
    key: g.id,
    title: g.mesh.name,
    note: kindOf(g.mesh),
    mesh: g.id,
    rows: g.list,
  }));
  // Devices shared one by one: their group is not visible, so they are put together.
  if (loose.length) out.push({ key: 'loose', title: LOOSE, rows: loose });
  return out;
}
/** A device is listed under each of its tags. The rest comes last. */
function byTag(rows: Row[], title: (t: string) => string, plainKey: string, plain: string): Section[] {
  const tags = [
      ...group(
        rows.filter(r => r.n.tags?.length),
        r => [...new Set(r.n.tags as string[])],
      ),
    ].sort((a, b) => words.compare(a[0], b[0])),
    rest = rows.filter(r => !r.n.tags?.length);
  return [
    ...tags.map(([t, list]) => ({ key: tagKey(title(t)), title: title(t), rows: list })),
    ...(rest.length ? [{ key: tagKey(plainKey), title: plain, rows: rest }] : []),
  ];
}
/** Ids of the devices in sections that are open, each once. */
export const inView = (sections: Section[], folded: Record<string, true>) => [
  ...new Set(sections.flatMap(s => (s.title && folded[s.key] ? [] : s.rows.map(r => r.d.id)))),
];
const cmp = (a: number, b: number) => (a === b ? 0 : a - b);
function group<K>(rows: Row[], keys: (r: Row) => K[]) {
  const m = new Map<K, Row[]>();
  for (const r of rows)
    for (const k of keys(r)) {
      const l = m.get(k);
      if (l) l.push(r);
      else m.set(k, [r]);
    }
  return m;
}

/** The stock page's filters by number. 9 is ours, `bad` answers it. */
export function passes(
  filter: number,
  starred: ReadonlySet<string>,
  bad: (id: string) => boolean,
): (r: Row) => boolean {
  switch (filter) {
    case 1:
      return r => online(r.n) || r.n.mtype === 3;
    case 2:
      return r => inSession(r.n.sessions);
    case 3:
      return r => starred.has(r.d.id);
    case 4:
      return r => r.n.intelamt != null;
    case 5:
      return r => !online(r.n); // local devices have no connection of their own, so they are here and under online
    case 6:
      return r => r.n.sessions?.help != null;
    case 7:
      return r => r.n.tags?.length > 0;
    case 8:
      return r => !r.n.tags?.length;
    case 9:
      return r => bad(r.d.id);
  }
  return () => true;
}
export const nameFor = nameOf;
