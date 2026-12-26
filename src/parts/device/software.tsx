import { useEffect, useRef, useState } from 'react';
import { Download, Package, RefreshCw, Search } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { csv, dateOnly } from '../../format.ts';
import { touched, useRaw } from '../../live/core.ts';
import { getPref, setPref } from '../../live/prefs.ts';
import { openDialog, toast } from '../../store.ts';
import { Button, Dialog, Empty, IconButton, Panel, Tag, Toggle, saveText } from '../../ui/kit.tsx';
import type { Info, Program, Removal } from './api.ts';
import { Tick } from './bits.tsx';
import { device } from './index.ts';

const day = (t?: string) => (t && /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}` : t);
const seenDay = (t?: string) => {
  const d = day(t);
  return d && /^\d{4}-\d\d-\d\d$/.test(d) ? dateOnly(`${d}T12:00:00`) : d;
};
const words = (s = '') =>
  [/user/i.test(s) && 'This user', /system/i.test(s) && 'Everyone', /prov/i.test(s) && 'New users']
    .filter(Boolean)
    .join(', ');
const tones = { done: 'device-under', unclear: 'device-under unclear', failed: 'device-under failed' };
/** Removals go on when someone looks at another tab, so they are kept outside the page. One at a time per device. */
const jobs = new Map<string, { key: string; at: Removal | 'working' }[]>();
/** For Store apps the agent removes everything with the name somewhere in it, for everyone, so all of that is listed. */
function RemoveProgram({ d, a, all, go }: { d: Device; a: Program; all: Program[]; go: () => void }) {
  const same = a.store
      ? all.filter(x => x.store && `${x.name} ${x.location ?? ''}`.toLowerCase().includes(a.name.toLowerCase()))
      : [],
    [sure, setSure] = useState(same.length < 2);
  return (
    <Dialog
      title={`Uninstall ${a.name}?`}
      danger
      ok="Uninstall"
      onOk={() => (sure ? go() : Promise.reject(new Error('Confirm that all of these may go')))}
    >
      <p>This runs without questions on {d.name}. Anyone using the program will lose unsaved work.</p>
      {a.store ? (
        <>
          <p>The device removes every Store app with “{a.name}” in its name, for all users and for new ones.</p>
          {same.length > 1 && (
            <>
              <ul className="device-missed">
                {same.map((x, n) => (
                  <li key={n}>
                    <b>{x.name}</b>
                    <small>{x.location ?? x.version}</small>
                  </li>
                ))}
              </ul>
              <Tick label={`Yes, remove all ${same.length}`} value={sure} onChange={setSure} />
            </>
          )}
        </>
      ) : (
        a.remove && <code className="device-wrap">{a.remove}</code>
      )}
    </Dialog>
  );
}
/* Installed software */
export function Software({ d, i }: { d: Device; i: Info }) {
  const [q, setQ] = useState(''),
    [store, setStore] = useState(() => getPref('_storeApps') === '1' && i.windows),
    [apps, setApps] = useState<Program[]>(),
    [failed, setFailed] = useState(''),
    [busy, setBusy] = useState(false),
    run = useRef(0),
    mine = useRaw(() => jobs.get(d.id)) ?? [],
    working = mine.some(j => j.at === 'working');
  const load = async () => {
    const n = ++run.current;
    setFailed('');
    setBusy(true);
    try {
      const list = await device.programs(d.id, false);
      if (n === run.current) setApps(list);
      if (store) {
        const more = await device.programs(d.id, true);
        if (n === run.current) setApps([...list, ...more]);
      }
    } catch (e) {
      if (n === run.current) {
        setFailed((e as Error).message);
        setApps(a => a ?? []);
      }
    } finally {
      if (n === run.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (d.online) void load();
    else {
      setApps([]);
      setFailed('');
    }
    return () => {
      run.current++;
    };
  }, [d.id, d.online, store]);
  const key = (a: Program) => `${a.store} ${a.name} ${a.version}`,
    find = q.toLowerCase(),
    list = (apps ?? []).filter(a => `${a.name} ${a.publisher ?? ''}`.toLowerCase().includes(find)),
    extra = list.some(a => a.date),
    where = list.some(a => a.location || a.scope);
  const was = useRef(working);
  useEffect(() => {
    if (was.current && !working && d.online) void load();
    was.current = working;
  }, [working]);
  const uninstall = (a: Program) => {
    const k = key(a),
      mark = (at: Removal | 'working') => {
        jobs.set(d.id, [...(jobs.get(d.id) ?? []).filter(j => j.key !== k), { key: k, at }]);
        touched();
      };
    openDialog(
      <RemoveProgram
        d={d}
        a={a}
        all={apps ?? []}
        go={() => {
          mark('working');
          device
            .uninstallApp(d.id, a)
            .catch((e: Error): Removal => ({ state: 'failed', text: e.message }))
            .then(r => {
              mark(r);
              toast(`${a.name}: ${r.text}`, { done: 'ok', unclear: 'info', failed: 'bad' }[r.state] as 'ok');
            });
        }}
      />,
    );
  };
  const table = () =>
    csv([
      ['Name', 'Version', 'Publisher', 'Installed', 'Location', 'Kind'],
      ...list.map(a => [a.name, a.version, a.publisher, day(a.date), a.location, a.store ? 'Store app' : 'Program']),
    ]);
  return (
    <div className="device-programs">
      <Panel
        flush
        title={apps ? `${list.length} programs` : 'Programs'}
        action={
          <div className="row">
            <span className="search slim">
              <Search size={15} />
              <input
                type="search"
                placeholder="Find a program"
                aria-label="Find a program"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </span>
            {i.windows && (
              <Toggle
                label="Store apps"
                value={store}
                disabled={working || busy || !d.online}
                onChange={v => {
                  setStore(v);
                  setPref('_storeApps', v ? '1' : null);
                }}
              />
            )}
            <IconButton
              icon={Download}
              label="Download the list"
              disabled={!list.length}
              onClick={() => saveText(`${d.name}-programs.csv`, table())}
            />
            <IconButton
              icon={RefreshCw}
              label="Refresh"
              disabled={busy || working || !d.online}
              onClick={() => void load()}
            />
          </div>
        }
      >
        {failed && !!apps?.length && (
          <p className="failed device-pad" role="alert">
            {failed}
          </p>
        )}
        {!!list.length && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="hide-s">Version</th>
                  <th className="hide-s">Publisher</th>
                  {extra && <th className="hide-s">Installed</th>}
                  {where && <th className="hide-m">Location</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((a, n) => {
                  const s = mine.find(j => j.key === key(a))?.at;
                  return (
                    <tr key={key(a) + n}>
                      <td>
                        <span className="status">
                          <Package size={15} className="muted" />
                          {a.name}
                          {a.store && <Tag>Store</Tag>}
                        </span>
                        {a.version && <small className="device-version num">{a.version}</small>}
                        {typeof s === 'object' && <small className={tones[s.state]}>{s.text}</small>}
                      </td>
                      <td className="num muted hide-s">{a.version}</td>
                      <td className="muted hide-s">{a.publisher}</td>
                      {extra && <td className="muted num hide-s device-day">{seenDay(a.date)}</td>}
                      {where && (
                        <td className="muted hide-m device-wrap">
                          {a.store ? (
                            <span title={a.location}>{words(a.scope)}</span>
                          ) : (
                            <>
                              {a.location}
                              {a.location && a.arch && ` (${a.arch})`}
                            </>
                          )}
                        </td>
                      )}
                      <td className="end">
                        {s === 'working' ? (
                          <span className="status muted">
                            <span className="spinner small" />
                            Removing
                          </span>
                        ) : i.may.uninstallApps && d.online && (a.store ? i.windows : a.remove && i.windows) ? (
                          <Button kind="quiet" disabled={working} onClick={() => uninstall(a)}>
                            Uninstall
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!apps || (busy && !list.length) ? (
          <Empty icon={Package} title="Asking the device">
            <span className="spinner" />
          </Empty>
        ) : (
          !list.length && (
            <Empty
              icon={Package}
              title={
                failed ||
                (apps.length
                  ? 'Nothing matches'
                  : d.online
                    ? 'The agent reports no programs'
                    : 'Available when the device is online')
              }
            >
              {failed && (
                <Button icon={RefreshCw} onClick={() => void load()}>
                  Try again
                </Button>
              )}
            </Empty>
          )
        )}
      </Panel>
    </div>
  );
}
