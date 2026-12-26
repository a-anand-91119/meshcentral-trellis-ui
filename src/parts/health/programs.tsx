import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, PackageSearch, RefreshCw, Search } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { csv, timeOnly } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { useStore } from '../../store.ts';
import { Button, Empty, Field, IconButton, Panel, saveText, Segmented, Tag, Toggle } from '../../ui/kit.tsx';
import { device } from '../device/index.ts';
import { list } from '../list/index.ts';
import type { Program } from '../device/api.ts';
import { Bulk, devices as many, Name, Pages, Progress } from './bits.tsx';
import { find, search, stopFind, type Asked } from './work.ts';

type View = 'with' | 'without' | 'none';
const SOME = 100;
interface Version {
  key: string;
  p: Program;
  at: Asked[];
}

/** Which devices to ask: "" for all, "g:<group>" or "t:<tag>". */
const inPlace = (d: Device, where: string) =>
  !where || (where[0] === 'g' ? d.group === where.slice(2) : d.tags.includes(where.slice(2)));

export function FindProgram() {
  const devices = useStore(s => s.devices),
    groups = useStore(s => s.groups),
    s = search.use(),
    here = useRaw(() => devices.filter(d => !list.record(d).away && device.info(d.id)?.kind === 2)),
    tags = useMemo(() => [...new Set(here.flatMap(d => d.tags))].sort((a, b) => a.localeCompare(b)), [here]);
  const [q, setQ] = useState(s.q),
    [where, setWhere] = useState(s.where),
    [store, setStore] = useState(s.store),
    [view, setView] = useState<View>('with'),
    [open, setOpen] = useState<ReadonlySet<string>>(() => new Set()),
    [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set()),
    [all, setAll] = useState(false);
  const scope = here.filter(d => inPlace(d, where)),
    up = scope.filter(d => d.online).length,
    windows = scope.some(d => d.os === 'windows'),
    group = (id: string) => groups.find(g => g.id === id)?.name ?? '';
  const start = (anew = false) => {
    const word = q.trim();
    if (!word || !scope.length) return;
    setPicked(new Set());
    setOpen(new Set());
    setAll(false);
    setView('with');
    void find(
      word,
      where,
      store && windows,
      scope.map((d): Asked => {
        const may = device.info(d.id)?.tabs.includes('software'),
          base = { id: d.id, name: d.name, group: group(d.group), programs: [] };
        return !may
          ? { ...base, state: 'failed', why: 'Your account may not see its programs' }
          : d.online
            ? { ...base, state: 'waiting' }
            : { ...base, state: 'offline', why: 'Offline' };
      }),
      anew,
    );
  };
  const word = s.q.toLowerCase(),
    is = (p: Program) => p.name.toLowerCase().includes(word);
  const { versions, has, without, none, done } = useMemo(() => {
    const by = new Map<string, Version>(),
      has: Asked[] = [],
      without: Asked[] = [],
      none: Asked[] = [];
    let done = 0;
    for (const a of s.all) {
      if (a.state === 'waiting' || a.state === 'asking') continue;
      done++;
      if (a.state !== 'done') {
        none.push(a);
        continue;
      }
      const hits = a.programs.filter(is);
      (hits.length ? has : without).push(a);
      for (const p of hits) {
        const key = `${p.name}\n${p.version ?? ''}\n${p.store}`,
          v = by.get(key);
        if (!v) by.set(key, { key, p, at: [a] });
        else if (!v.at.includes(a)) v.at.push(a);
      }
    }
    return {
      versions: [...by.values()].sort(
        (a, b) =>
          a.p.name.localeCompare(b.p.name) ||
          (b.p.version ?? '').localeCompare(a.p.version ?? '', undefined, { numeric: true }),
      ),
      has,
      without,
      none,
      done,
    };
  }, [s.all, word]);
  const rows = view === 'with' ? has : view === 'without' ? without : none,
    alive = new Map(devices.map(d => [d.id, d])),
    ids = rows.filter(a => picked.has(a.id) && alive.has(a.id)).map(a => a.id),
    mark = (which: string[], on: boolean) =>
      setPicked(old => {
        const n = new Set(old);
        for (const id of which)
          if (on) n.add(id);
          else n.delete(id);
        return n;
      });
  const label = s.where
      ? s.where[0] === 'g'
        ? group(s.where.slice(2))
        : `devices with the tag ${s.where.slice(2)}`
      : 'all devices',
    reading = s.all.map(a => a.at).filter((x): x is number => !!x),
    oldest = reading.length ? Math.min(...reading) : undefined;
  const save = () =>
    saveText(
      `program-${s.q.replace(/[^\w.-]+/g, '-')}.csv`,
      csv([
        ['Device', 'Group', 'Answer', 'Program', 'Version', 'Publisher'],
        ...has.flatMap(a =>
          a.programs.filter(is).map(p => [a.name, a.group, 'Installed', p.name, p.version ?? '', p.publisher ?? '']),
        ),
        ...without.map(a => [a.name, a.group, 'Not installed', '', '', '']),
        ...none.map(a => [a.name, a.group, a.why ?? 'No answer', '', '', '']),
      ]),
    );
  const tick = (of: string[], name: string) => {
    const on = of.length > 0 && of.every(id => picked.has(id));
    return (
      <input
        type="checkbox"
        aria-label={`Select ${name}`}
        checked={on}
        ref={e => {
          if (e) e.indeterminate = !on && of.some(id => picked.has(id));
        }}
        onChange={e => mark(of, e.target.checked)}
      />
    );
  };
  const line = (a: Asked) => {
    const d = alive.get(a.id);
    return d ? (
      <Name d={d} view={view === 'none' ? 'overview' : 'software'} />
    ) : (
      <span className="muted">{a.name}, no longer there</span>
    );
  };

  return (
    <>
      <Pages />
      <form
        className="panel health-ask"
        onSubmit={e => {
          e.preventDefault();
          start();
        }}
      >
        <Field label="Program">
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="For example Chrome" />
        </Field>
        <Field label="Where">
          <span className="select">
            <select value={where} onChange={e => setWhere(e.target.value)}>
              <option value="">All devices</option>
              {groups.length > 0 && (
                <optgroup label="Groups">
                  {groups.map(g => (
                    <option key={g.id} value={`g:${g.id}`}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {tags.length > 0 && (
                <optgroup label="Tags">
                  {tags.map(t => (
                    <option key={t} value={`t:${t}`}>
                      {t}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <ChevronDown size={14} aria-hidden />
          </span>
        </Field>
        <Button type="submit" kind="primary" icon={Search} disabled={!q.trim() || !up || s.running}>
          Search
        </Button>
        <p className="muted">
          {up} of {many(scope.length)} online. Only those can answer, each is asked directly, and the list is what its
          agent reports.
        </p>
        {windows && <Toggle label="Also apps from the Microsoft Store" value={store} onChange={setStore} />}
      </form>
      {s.running && (
        <Progress done={done} total={s.all.length} text={`Asking devices, ${done} of ${s.all.length} done`}>
          <Button onClick={stopFind}>Stop</Button>
        </Progress>
      )}
      {!s.run || !s.all.length ? (
        <Panel>
          <Empty icon={PackageSearch} title="Find a program on your devices">
            <p>Type a name to see which devices have it, in which version, and which ones do not.</p>
          </Empty>
        </Panel>
      ) : (
        <Panel
          flush
          title={`“${s.q}” on ${label}`}
          action={
            <div className="row">
              {!s.running && (
                <IconButton
                  icon={RefreshCw}
                  label="Ask the devices again"
                  onClick={() => {
                    setQ(s.q);
                    setWhere(s.where);
                    start(true);
                  }}
                  disabled={q.trim() !== s.q || where !== s.where || !up}
                />
              )}
              <IconButton icon={Download} label="Download as CSV" disabled={!done} onClick={save} />
            </div>
          }
        >
          <div className="health-views">
            <Segmented
              label="Result"
              value={view}
              onChange={v => {
                setView(v);
                setPicked(new Set());
                setAll(false);
              }}
              options={[
                { id: 'with', label: `Found on ${has.length}` },
                { id: 'without', label: `Not on ${without.length}` },
                { id: 'none', label: `No answer from ${none.length}` },
              ]}
            />
            {oldest && <span className="muted">Read at {timeOnly(oldest)}</span>}
          </div>
          {!rows.length ? (
            <Empty
              icon={PackageSearch}
              title={
                s.running
                  ? 'Nothing yet'
                  : view === 'with'
                    ? 'No device has it'
                    : view === 'without'
                      ? 'No device without it'
                      : 'Every device answered'
              }
            >
              {!s.running && view === 'with' && none.length > 0 && <p>{many(none.length)} did not answer.</p>}
            </Empty>
          ) : view === 'with' ? (
            <table className="health-table">
              <thead>
                <tr>
                  <th className="check">
                    {tick(
                      rows.map(a => a.id),
                      'all devices that have it',
                    )}
                  </th>
                  <th>Program</th>
                  <th className="hide-s">Version</th>
                  <th className="end">Devices</th>
                </tr>
              </thead>
              <tbody>
                {(all ? versions : versions.slice(0, SOME)).map(v => {
                  const on = open.has(v.key),
                    about = `${v.p.name} ${v.p.version ?? ''}`.trim();
                  return (
                    <Fragment key={v.key}>
                      <tr className={on ? 'health-open' : ''}>
                        <td className="check">
                          {tick(
                            v.at.map(a => a.id),
                            `devices with ${about}`,
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="health-fold"
                            aria-expanded={on}
                            aria-label={`Devices with ${about}`}
                            onClick={() =>
                              setOpen(o => {
                                const n = new Set(o);
                                if (on) n.delete(v.key);
                                else n.add(v.key);
                                return n;
                              })
                            }
                          >
                            {on ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}
                            <span>
                              <b>{v.p.name}</b>
                              {v.p.store && <Tag>Store</Tag>}
                              {v.p.publisher && <small>{v.p.publisher}</small>}
                              {v.p.version && <small className="health-under num">{v.p.version}</small>}
                            </span>
                          </button>
                        </td>
                        <td className="hide-s num">{v.p.version || <span className="muted">Not given</span>}</td>
                        <td className="end num">{v.at.length}</td>
                      </tr>
                      {on &&
                        v.at.map(a => (
                          <tr key={a.id} className={`health-in ${picked.has(a.id) ? 'picked' : ''}`}>
                            <td className="check">{tick([a.id], a.name)}</td>
                            <td colSpan={2}>{line(a)}</td>
                            <td className="end muted hide-s">{a.group}</td>
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="health-table">
              <thead>
                <tr>
                  <th className="check">
                    {tick(
                      rows.map(a => a.id),
                      'all of these devices',
                    )}
                  </th>
                  <th>Device</th>
                  <th className="hide-s">Group</th>
                  {view === 'none' && <th>Reason</th>}
                </tr>
              </thead>
              <tbody>
                {(all ? rows : rows.slice(0, SOME)).map(a => (
                  <tr key={a.id} className={picked.has(a.id) ? 'picked' : ''}>
                    <td className="check">{tick([a.id], a.name)}</td>
                    <td>{line(a)}</td>
                    <td className="hide-s muted">{a.group}</td>
                    {view === 'none' && <td className="health-what">{a.why}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!all && (view === 'with' ? versions : rows).length > SOME && (
            <p className="health-more">
              <button type="button" className="textlink" onClick={() => setAll(true)}>
                Show all {(view === 'with' ? versions : rows).length}
              </button>
            </p>
          )}
        </Panel>
      )}
      <Bulk ids={ids} view="software" clear={() => setPicked(new Set())} />
    </>
  );
}
