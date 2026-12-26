import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { plural } from '../../format.ts';
import { allows, groupRights, raw, useRaw } from '../../live/core.ts';
import { openDialog, useStore } from '../../store.ts';
import { Dialog, OsIcon, Status, Tag, Toggle } from '../../ui/kit.tsx';
import { RunDialog } from '../device/actions.tsx';
import { device } from '../device/index.ts';
import { list } from '../list/index.ts';
import type { Result, Shell } from '../device/api.ts';
import { KINDS } from './text.ts';

/** An account that may not run commands anywhere gets no button for it. Its rights decide, not which devices are online or on this page of the list. */
export const useMayRun = () => {
  const devices = useStore(s => s.devices);
  return useRaw(() => {
    const all = [...raw.meshes.map(m => groupRights(m._id)), ...devices.map(d => list.rights(d.id))];
    return {
      commands: all.some(r => allows(r, 'commands')),
      console: all.some(r => allows(r, 'remote') && allows(r, 'console')),
    };
  });
};
const MOST = 200,
  nameOf = (all: { id: string; name: string }[], id: string) =>
    all.find(x => x.id === id)?.name ?? 'A device that is gone';
/** Which devices a script runs on. Those that cannot run it are left out and counted. */
export function ChooseDevices({ name, shell, next }: { name: string; shell: Shell; next: (ids: string[]) => void }) {
  const devices = useStore(s => s.devices),
    groups = useStore(s => s.groups),
    page = useRaw(() => list.page()),
    [q, setQ] = useState(''),
    [where, setWhere] = useState(''),
    [online, setOnline] = useState(true),
    [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useRaw(() =>
      devices
        .filter(d => !list.record(d).away)
        .map(d => {
          const i = device.info(d.id),
            fits = !!i?.shells.includes(shell) && i.kind === 2;
          return { d, fits, can: fits && d.online && (shell === 4 ? i!.may.shellConsole : i!.may.run) };
        }),
    ),
    tags = useMemo(() => [...new Set(devices.flatMap(d => d.tags))].sort((a, b) => a.localeCompare(b)), [devices]);
  const word = q.trim().toLowerCase(),
    match = rows.filter(
      ({ d }) =>
        (!where || (where[0] === 'g' ? d.group === where.slice(2) : d.tags.includes(where.slice(2)))) &&
        (!word || `${d.name} ${d.desc} ${d.osName}`.toLowerCase().includes(word)),
    );
  const shown = match
      .filter(r => r.fits && (!online || r.d.online))
      .sort((a, b) => a.d.name.localeCompare(b.d.name, undefined, { numeric: true })),
    can = shown.filter(r => r.can).map(r => r.d.id),
    ids = rows.filter(r => r.can && picked.has(r.d.id)).map(r => r.d.id),
    all = can.length > 0 && can.every(id => picked.has(id)),
    other = match.filter(r => !r.fits).length,
    off = match.filter(r => r.fits && !r.d.online).length;
  const mark = (which: string[], on: boolean) =>
    setPicked(old => {
      const n = new Set(old);
      for (const id of which)
        if (on) n.add(id);
        else n.delete(id);
      return n;
    });
  return (
    <Dialog
      wide
      title={`Run ${name}`}
      ok={ids.length ? `Continue with ${plural(ids.length, 'device')}` : 'Continue'}
      note="Nothing runs yet"
      onOk={() => {
        if (!ids.length) return Promise.reject(new Error('Choose at least one device'));
        next(ids);
        return false;
      }}
    >
      <div className="toolbar scripts-find">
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
        <span className="select">
          <select aria-label="Where" value={where} onChange={e => setWhere(e.target.value)}>
            <option value="">All groups and tags</option>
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
        <Toggle label="Only online" value={online} onChange={setOnline} />
      </div>
      {shown.length ? (
        <div className="scripts-pick">
          <label className="scripts-all">
            <input
              type="checkbox"
              checked={all}
              disabled={!can.length}
              ref={e => {
                if (e) e.indeterminate = !all && can.some(id => picked.has(id));
              }}
              onChange={e => mark(can, e.target.checked)}
            />
            {can.length ? `All ${can.length} that can run it` : 'None of these can run it now'}
          </label>
          {shown.slice(0, MOST).map(({ d, can }) => (
            <label key={d.id} className={can ? '' : 'off'}>
              <input
                type="checkbox"
                disabled={!can}
                checked={can && picked.has(d.id)}
                onChange={e => mark([d.id], e.target.checked)}
              />
              <Status d={d} />
              <OsIcon os={d.os} />
              <span className="clip">{d.name}</span>
              <small className="clip">
                {can ? nameOf(groups, d.group) : d.online ? 'Not allowed for you' : 'Offline'}
              </small>
            </label>
          ))}
          {shown.length > MOST && <p className="muted">And {shown.length - MOST} more. Search to see them.</p>}
        </div>
      ) : (
        <p className="muted scripts-none">
          {match.length
            ? `None of ${plural(match.length, 'device')} can run this. It needs ${KINDS.find(k => k.shell === shell)!.label}.`
            : 'No devices match'}
        </p>
      )}
      {(other > 0 || (online && off > 0)) && shown.length > 0 && (
        <p className="muted">
          {[
            other > 0 &&
              `${plural(other, 'device')} left out: ${other === 1 ? 'it' : 'they'} cannot run this kind of script`,
            online && off > 0 && `${off} offline`,
          ]
            .filter(Boolean)
            .join('. ')}
          .
        </p>
      )}
      {page && page.total > page.limit && (
        <p className="muted">
          This server hands out its devices in pages. Only devices {page.skip + 1} to{' '}
          {Math.min(page.total, page.skip + page.limit)} of {page.total} are here.
        </p>
      )}
    </Dialog>
  );
}
export const runFile = (name: string, file: File, shell: Shell) =>
  openDialog(<ChooseDevices name={name} shell={shell} next={ids => openDialog(<RunDialog ids={ids} file={file} />)} />);
export const runSaved = (index: number, name: string, shell: Shell) =>
  openDialog(
    <ChooseDevices
      name={name}
      shell={shell}
      next={ids => openDialog(<RunSaved ids={ids} index={index} name={name} shell={shell} />)}
    />,
  );

const states: Record<Result['state'], string> = {
  running: 'Running',
  done: 'Finished',
  heard: 'Heard for a while',
  failed: 'Failed',
};
/** A script of the server's configuration. The server picks it by its place in the list, so what really ran is shown with the result. */
function RunSaved({ ids, index, name, shell }: { ids: string[]; index: number; name: string; shell: Shell }) {
  const devices = useStore(s => s.devices),
    [out, setOut] = useState<Record<string, Result>>({}),
    stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const done = ids.filter(id => out[id]);
  return (
    <Dialog
      wide
      title={`Run ${name}`}
      ok={done.length ? 'Run again' : 'Run'}
      onOk={() => {
        stop.current?.();
        setOut({});
        stop.current = device.run(ids, { shell, as: 0, saved: index }, (id, r) => setOut(o => ({ ...o, [id]: r })));
        return false;
      }}
    >
      <p>
        On {ids.length > 3 ? plural(ids.length, 'device') : ids.map(id => nameOf(devices, id)).join(', ')}. The server
        decides about the commands and the account they run with. You see the commands with the result.
      </p>
      {done.length > 0 && (
        <div className="device-results" aria-live="polite">
          {done.map(id => (
            <section key={id}>
              <h3>
                {nameOf(devices, id)}
                <Tag tone={out[id].state === 'failed' ? 'bad' : undefined}>{states[out[id].state]}</Tag>
              </h3>
              {out[id].text && <pre className="output">{out[id].text}</pre>}
              {out[id].ran && (
                <details className="device-ran">
                  <summary>Commands that ran</summary>
                  <pre className="output">{out[id].ran}</pre>
                </details>
              )}
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
