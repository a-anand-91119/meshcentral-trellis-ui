import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CircleCheck, Download, HardDrive, Layers, Monitor, Search } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { csv, dateTime, plural } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { useStore } from '../../store.ts';
import { Button, Empty, IconButton, Panel, saveText, Segmented, Select } from '../../ui/kit.tsx';
import { list } from '../list/index.ts';
import { Bulk, devices as many, Head, Name, Pages, Progress, seen } from './bits.tsx';
import { KINDS, lastSeen, look, type Finding, type Kind, type Silent } from './facts.ts';
import { health } from './index.ts';
import { check, checkDisks, stopCheck } from './work.ts';

type Pick = Kind | 'all' | 'mute';
type Mode = 'problem' | 'device';
const EVERY = 'All groups',
  SOME = 100;
interface Line {
  d: Device;
  found: Finding[];
}

export function Attention() {
  const devices = useStore(s => s.devices),
    groups = useStore(s => s.groups),
    link = useStore(s => s.link),
    page = useRaw(() => list.page()),
    rights = useRaw(() => devices.map(d => (health.mayDisks(d.id) ? 1 : 0)).join('')),
    c = check.use();
  const [only, setOnly] = useState<Pick>('all'),
    [mode, setMode] = useState<Mode>('problem'),
    [q, setQ] = useState(''),
    [group, setGroup] = useState(''),
    [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set()),
    [sort, setSort] = useState({ by: 'name', up: true }),
    [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (link !== 'lost') list.lastConnects().catch(() => undefined);
  }, [page?.skip, page?.filter, link]);

  const nameOf = (d: Device) => groups.find(g => g.id === d.group)?.name ?? '',
    rows = useMemo(
      () =>
        devices.flatMap(d => {
          const n = health.record(d);
          return !n._id || n.away || (group && d.group !== group) ? [] : [{ d, n }];
        }),
      [devices, group],
    );
  const { found, silent, mute } = useMemo(() => look(rows, c.got), [rows, c.got]),
    counts = useMemo(
      () => new Map(KINDS.map(k => [k.id, new Set(found.filter(f => f.kind === k.id).map(f => f.d.id)).size])),
      [found],
    ),
    bad = useMemo(() => new Set(found.map(f => f.d.id)).size, [found]);
  const may = useMemo(() => rows.filter(r => health.mayDisks(r.d.id)).map(r => r.d.id), [rows, rights]);
  const checked = may.filter(id => c.got.has(id)).length;
  const word = q.trim().toLowerCase(),
    fits = (d: Device) => !word || `${d.name} ${d.desc} ${nameOf(d)}`.toLowerCase().includes(word);
  const shown = found.filter(f => (only === 'all' || f.kind === only) && fits(f.d)),
    quiet = (only === 'mute' ? mute : only === 'all' ? [] : silent[only]).filter(s => fits(s.d));
  const at = (d: Device) => lastSeen(d, rows.find(r => r.d === d)?.n ?? {}) ?? (d.online ? Infinity : 0);
  const order = (a: Device, b: Device) =>
      (sort.by === 'group' ? nameOf(a).localeCompare(nameOf(b)) : sort.by === 'seen' ? at(b) - at(a) || 0 : 0) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    way = (a: Device, b: Device) => (sort.up ? order(a, b) : order(b, a));
  const lines = (all: Finding[]): Line[] => {
    const by = new Map<Device, Finding[]>();
    for (const f of all) by.set(f.d, [...(by.get(f.d) ?? []), f]);
    return [...by].map(([d, found]) => ({ d, found })).sort((a, b) => way(a.d, b.d));
  };
  const sections =
    mode === 'device'
      ? [{ id: 'all', label: '', lines: lines(shown) }]
      : KINDS.map(k => ({
          id: k.id as string,
          label: k.label,
          lines: lines(shown.filter(f => f.kind === k.id)),
        })).filter(s => s.lines.length);
  const still = only === 'mute' ? quiet.map(s => s.d) : sections.flatMap(s => s.lines.map(l => l.d)),
    here = [...new Set(still.map(d => d.id))],
    ids = here.filter(id => picked.has(id)),
    mark = (which: string[], on: boolean) =>
      setPicked(old => {
        const s = new Set(old);
        for (const id of which)
          if (on) s.add(id);
          else s.delete(id);
        return s;
      });
  const save = () =>
    saveText(
      'health.csv',
      csv([
        ['Device', 'Group', 'Problem', 'Details', 'Online', 'Last seen'],
        ...sections.flatMap(s =>
          s.lines.flatMap(l =>
            l.found.map(f => [
              l.d.name,
              nameOf(l.d),
              f.text,
              f.more ?? '',
              l.d.online ? 'Yes' : 'No',
              dateTime(isFinite(at(l.d)) && at(l.d) ? at(l.d) : undefined),
            ]),
          ),
        ),
        ...(only === 'mute' ? quiet : []).map(s => [
          s.d.name,
          nameOf(s.d),
          'Not reported',
          s.why,
          s.d.online ? 'Yes' : 'No',
          dateTime(at(s.d) && isFinite(at(s.d)) ? at(s.d) : undefined),
        ]),
      ]),
    );

  if (!rows.length && !group)
    return (
      <>
        <Pages />
        <Panel>
          <Empty icon={Monitor} title="No devices to look at">
            <p>Devices appear here once they are in a group you may see.</p>
          </Empty>
        </Panel>
      </>
    );
  const disk = (k: Kind) => k === 'disk' || k === 'encryption',
    about =
      KINDS.find(k => k.id === only)?.about ??
      (only === 'mute'
        ? 'What is wrong with these devices cannot be told from here. That does not mean that they are fine.'
        : '');
  const tile = (id: Pick, label: string, Icon: typeof Layers, count: number | undefined, under: string) => (
    <button
      key={id}
      type="button"
      className={`health-tile ${count ? '' : 'none'}`}
      aria-pressed={only === id}
      onClick={() => {
        setOnly(only === id ? 'all' : id);
        setPicked(new Set());
      }}
    >
      <span>
        <Icon size={15} aria-hidden />
        {label}
      </span>
      <b className="num">{count ?? '–'}</b>
      <small>{under}</small>
    </button>
  );
  const box = (d: Device) => (
    <td className="check">
      <input
        type="checkbox"
        aria-label={`Select ${d.name}`}
        checked={picked.has(d.id)}
        onChange={e => mark([d.id], e.target.checked)}
      />
    </td>
  );
  const cells = (d: Device, what: ReactNode) => (
    <>
      {box(d)}
      <td>
        <Name d={d} under={`${nameOf(d)}, ${seen(d).toLowerCase()}`} />
      </td>
      <td className="hide-s muted">{nameOf(d)}</td>
      <td className="health-what">{what}</td>
      <td className="hide-s muted health-seen">{seen(d)}</td>
    </>
  );
  const everyone = here.length > 0 && here.every(id => picked.has(id));

  return (
    <>
      <Pages />
      <div className="health-tiles" role="group" aria-label="Problems">
        {tile('all', 'All problems', Layers, bad, `of ${many(rows.length)}`)}
        {KINDS.map(k =>
          tile(
            k.id,
            k.label,
            k.icon,
            disk(k.id) && !counts.get(k.id) && !checked ? undefined : counts.get(k.id)!,
            disk(k.id)
              ? !may.length
                ? 'Not allowed for you'
                : !checked
                  ? 'Not checked yet'
                  : checked < may.length
                    ? `${checked} of ${may.length} checked`
                    : silent[k.id].length
                      ? `${silent[k.id].length} not reported`
                      : 'All checked'
              : silent[k.id].length
                ? `${silent[k.id].length} not reported`
                : k.id === 'help' || k.id === 'battery'
                  ? 'Online devices'
                  : 'All reported',
          ),
        )}
        {tile('mute', 'No report', Search, mute.length, 'About security')}
      </div>
      {c.running && (
        <Progress done={c.done} total={c.total} text={`Checking disks, ${c.done} of ${c.total}`}>
          <Button onClick={stopCheck}>Stop</Button>
        </Progress>
      )}
      <div className="toolbar">
        <span className="search">
          <Search size={15} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Find a device"
            aria-label="Find a device"
          />
        </span>
        {groups.length > 1 && (
          <Select
            label="Group"
            value={groups.find(g => g.id === group)?.name ?? EVERY}
            options={[EVERY, ...new Set(groups.map(g => g.name))]}
            onChange={v => {
              setGroup(groups.find(g => g.name === v)?.id ?? '');
              setPicked(new Set());
            }}
          />
        )}
        <span className="grow" />
        {only !== 'mute' && (
          <Segmented
            label="Sorted by"
            value={mode}
            onChange={setMode}
            options={[
              { id: 'problem', label: 'By problem' },
              { id: 'device', label: 'By device' },
            ]}
          />
        )}
        {may.length > 0 && (
          <Button icon={HardDrive} disabled={c.running} onClick={() => void checkDisks(may)}>
            {checked ? 'Check disks again' : 'Check disks'}
          </Button>
        )}
        <IconButton className="plain" icon={Download} label="Download as CSV" disabled={!here.length} onClick={save} />
      </div>
      {about && <p className="muted health-about">{about}</p>}
      {here.length > 0 && (
        <Panel flush>
          <table className="health-table">
            <thead>
              <tr>
                <th className="check">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={everyone}
                    ref={e => {
                      if (e) e.indeterminate = ids.length > 0 && !everyone;
                    }}
                    onChange={e => mark(here, e.target.checked)}
                  />
                </th>
                <Head id="name" sort={sort} set={setSort}>
                  Device
                </Head>
                <Head id="group" sort={sort} set={setSort} className="hide-s">
                  Group
                </Head>
                <th>{only === 'mute' ? 'Reason' : 'Problem'}</th>
                <Head id="seen" sort={sort} set={setSort} className="hide-s">
                  Last seen
                </Head>
              </tr>
            </thead>
            {only === 'mute' ? (
              <tbody>
                {[...quiet]
                  .sort((a, b) => way(a.d, b.d))
                  .map(s => (
                    <tr key={s.d.id} className={picked.has(s.d.id) ? 'picked' : ''}>
                      {cells(s.d, <span className="muted">{s.why}</span>)}
                    </tr>
                  ))}
              </tbody>
            ) : (
              sections.map(s => (
                <tbody key={s.id}>
                  {s.label && only === 'all' && (
                    <tr className="group">
                      <td colSpan={5}>
                        <div>
                          <b>{s.label}</b>
                          <span className="muted num">{s.lines.length}</span>
                        </div>
                      </td>
                    </tr>
                  )}
                  {(open.has(s.id) ? s.lines : s.lines.slice(0, SOME)).map(l => (
                    <tr key={l.d.id} className={picked.has(l.d.id) ? 'picked' : ''}>
                      {cells(
                        l.d,
                        l.found.map((f, i) => (
                          <span key={i} className="health-line">
                            <i className={`dot ${f.bad ? 'bad' : 'warn'}`} aria-hidden />
                            <span>
                              <b>{f.text}</b>
                              {f.more && <small>{f.more}</small>}
                            </span>
                          </span>
                        )),
                      )}
                    </tr>
                  ))}
                  {!open.has(s.id) && s.lines.length > SOME && (
                    <tr>
                      <td colSpan={5}>
                        <button type="button" className="textlink" onClick={() => setOpen(new Set([...open, s.id]))}>
                          Show all {s.lines.length}
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              ))
            )}
          </table>
        </Panel>
      )}
      {!here.length && (
        <Panel>
          <Empty
            icon={word || group ? Search : CircleCheck}
            title={
              word
                ? 'No devices match'
                : only === 'all'
                  ? 'Nothing needs attention'
                  : only === 'mute'
                    ? 'Every device reports something'
                    : (only === 'disk' || only === 'encryption') && !checked
                      ? 'The disks were not checked yet'
                      : 'No device reports this problem'
            }
          >
            {word ? (
              <Button onClick={() => setQ('')}>Clear search</Button>
            ) : (
              <p>
                {(only === 'disk' || only === 'encryption') && !checked
                  ? may.length
                    ? 'Devices are asked one by one, so this only happens when you ask for it.'
                    : 'Your account may not read the hardware details of these devices.'
                  : mute.length && only !== 'mute'
                    ? `${plural(mute.length, 'device')} ${mute.length === 1 ? 'reports' : 'report'} nothing, so nobody can tell.`
                    : 'As far as the devices report it.'}
              </p>
            )}
          </Empty>
        </Panel>
      )}
      {only !== 'mute' && quiet.length > 0 && <Unknown rows={quiet} />}
      <Bulk ids={ids} clear={() => setPicked(new Set())} />
    </>
  );
}
/** Devices that say nothing about the chosen problem, so nobody takes them for healthy. */
function Unknown({ rows }: { rows: Silent[] }) {
  const by = new Map<string, Device[]>();
  for (const s of rows) by.set(s.why, [...(by.get(s.why) ?? []), s.d]);
  return (
    <details className="panel health-unknown">
      <summary>Not known for {many(rows.length)}</summary>
      <ul>
        {[...by].map(([why, all]) => (
          <li key={why}>
            <b>{why}</b>
            <span className="muted">
              {all.slice(0, SOME).map((d, i) => (
                <span key={d.id}>
                  {i > 0 && ', '}
                  <a href={`#device-${d.id}-overview`}>{d.name}</a>
                </span>
              ))}
              {all.length > SOME && ` and ${all.length - SOME} more`}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
