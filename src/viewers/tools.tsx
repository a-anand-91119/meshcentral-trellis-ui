import { useEffect, useRef, useState } from 'react';
import { Info, RefreshCw, Search, CircleX } from 'lucide-react';
import { backend, type Proc, type Service } from '../backend.ts';
import type { Device } from '../data/types.ts';
import { LIVE } from '../mode.ts';
import { device } from '../parts/device/index.ts';
import { ProcessDialog, ServiceDialog } from '../parts/device/tools.tsx';
import { openDialog } from '../store.ts';
import { Button, confirmFirst, IconButton, Tabs } from '../ui/kit.tsx';
import { report } from '../ui/soon.tsx';

type Sort = 'pid' | 'user' | 'name' | 'cpu';
/** Processes and services next to the remote screen. */
export function Tools({ d, act }: { d: Device; /** May end processes and change services. */ act: boolean }) {
  const [tab, setTab] = useState('proc'),
    [sort, setSort] = useState<Sort>('name'),
    [running, setRunning] = useState(false),
    [q, setQ] = useState(''),
    [list, setList] = useState<Proc[]>(),
    [services, setServices] = useState<Service[]>(),
    [failed, setFailed] = useState(''),
    [busy, setBusy] = useState<string[]>([]),
    here = useRef(true);
  const proc = tab === 'proc',
    measured = !!list?.some(p => p.cpu !== undefined),
    named = !!list?.some(p => p.user),
    fits = (...s: (string | number | undefined)[]) =>
      s.some(x =>
        String(x ?? '')
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      );
  const load = () => {
    setFailed('');
    return (
      proc
        ? backend.processes(d.id).then(l => {
            if (here.current) setList(l);
          })
        : backend.services(d.id).then(l => {
            if (here.current) setServices(l);
          })
    ).catch((e: Error) => {
      if (here.current) setFailed(e.message);
    });
  };
  useEffect(() => {
    here.current = true;
    void load();
    return () => {
      here.current = false;
    };
  }, [tab, d.id]);
  const end = (p: Proc) =>
    confirmFirst(
      'End this process?',
      'End process',
      `${p.name.slice(0, 200)}, number ${p.pid}, on ${d.name}. Unsaved work in it is lost.`,
      () => {
        void report(
          backend.endProcess(d.id, p).then(async () => {
            if (!LIVE) return load();
            await new Promise(r => setTimeout(r, 700));
            const now = await backend.processes(d.id).catch(() => []); // the agent does not say whether it worked
            if (!now.length)
              throw new Error(`It is not certain that ${p.name.slice(0, 60)} ended: the device did not send its list.`);
            if (here.current) setList(now);
            if (now.some(x => x.pid === p.pid && x.name === p.name))
              throw new Error(`${p.name.slice(0, 60)} is still running. The agent may not be allowed to end it.`);
          }),
          `Ended ${p.name.slice(0, 60)}`,
        );
      },
    );
  const turn = (s: Service, action: 'Start' | 'Stop' | 'Restart') => {
    const go = () => {
      setBusy(b => [...b, s.id]);
      // It resolves with the service as it is afterwards, and fails when that is not what was asked for.
      void report(
        device.serviceDo(d.id, s.id, action).finally(() => {
          if (!here.current) return;
          setBusy(b => b.filter(x => x !== s.id));
          return load();
        }),
        action === 'Restart'
          ? `Asked ${s.name.slice(0, 60)} to restart. It is running`
          : `${s.name.slice(0, 60)} is ${action === 'Start' ? 'running' : 'stopped'}`,
      );
    };
    if (action === 'Start') go();
    else confirmFirst(`${action} ${s.name}?`, action, `On ${d.name}. Other programs may depend on this service.`, go);
  };
  const order = (a: Proc, b: Proc) =>
    sort === 'pid'
      ? a.pid - b.pid
      : sort === 'cpu' && measured
        ? (b.cpu ?? 0) - (a.cpu ?? 0)
        : sort === 'user'
          ? (a.user ?? '').localeCompare(b.user ?? '') || a.name.localeCompare(b.name)
          : a.name.localeCompare(b.name);
  const head = (k: Sort, label: string, end1 = false) => (
    <th className={end1 ? 'end' : undefined} aria-sort={sort === k ? 'ascending' : undefined}>
      <button type="button" onClick={() => setSort(k)}>
        {label}
      </button>
    </th>
  );
  return (
    <aside className="tools" aria-label="Processes and services">
      <Tabs
        label="Tools"
        value={tab}
        onChange={t => {
          setTab(t);
          setQ('');
        }}
        tabs={[
          { id: 'proc', label: 'Processes' },
          { id: 'svc', label: 'Services' },
        ]}
      />
      <div className="fm-bar">
        <span className="search slim">
          <Search size={15} aria-hidden />
          <input
            type="search"
            placeholder={proc ? 'Find a process' : 'Find a service'}
            aria-label={proc ? 'Find a process' : 'Find a service'}
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </span>
        <span className="grow" />
        <IconButton icon={RefreshCw} label="Refresh list" onClick={() => void load()} />
      </div>
      <div className="tools-body">
        {failed ? (
          <p className="muted none">{failed}</p>
        ) : proc ? (
          list ? (
            <table>
              <thead>
                <tr>
                  {head('pid', 'PID')}
                  {head('name', 'Name')}
                  {named && head('user', 'User')}
                  {measured && head('cpu', 'CPU', true)}
                  <th />
                </tr>
              </thead>
              <tbody>
                {list
                  .filter(p => fits(p.name, p.pid, p.user))
                  .sort(order)
                  .map(p => (
                    <tr key={p.pid}>
                      <td className="num muted">{p.pid}</td>
                      <td title={p.name}>
                        <button
                          type="button"
                          className="fname"
                          onClick={() => openDialog(<ProcessDialog id={d.id} pid={p.pid} name={p.name.slice(0, 60)} />)}
                        >
                          <span className="clip desk-proc">{p.name}</span>
                        </button>
                      </td>
                      {named && (
                        <td className="muted" title={p.user}>
                          <span className="clip desk-user">{p.user?.split('\\').pop()}</span>
                        </td>
                      )}
                      {measured && <td className="end num">{p.cpu}%</td>}
                      <td>
                        {act && (
                          <IconButton icon={CircleX} label={`End ${p.name.slice(0, 60)}`} onClick={() => end(p)} />
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <span className="spinner" />
          )
        ) : services ? (
          services.length ? (
            <table>
              <thead>
                <tr>
                  <th>
                    <button
                      type="button"
                      onClick={() => setRunning(!running)}
                      title={running ? 'Sort by name' : 'Show running services first'}
                    >
                      {running ? 'Running first' : 'Name'}
                    </button>
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {services
                  .filter(s => fits(s.name, s.id))
                  .sort((a, b) => (running ? Number(b.on) - Number(a.on) : 0) || a.name.localeCompare(b.name))
                  .map(s => (
                    <tr key={s.id}>
                      <td title={[s.id, s.state].filter(Boolean).join(', ')}>
                        <span className="status">
                          <i className={`dot ${s.on ? 'ok' : 'off'}`} />
                          <span className="clip desk-proc">{s.name}</span>
                        </span>
                      </td>
                      <td className="end desk-svc">
                        {act &&
                          (s.state ? (
                            <Button
                              kind="quiet"
                              disabled={busy.includes(s.id)}
                              onClick={() => turn(s, s.on ? 'Stop' : 'Start')}
                            >
                              {s.on ? 'Stop' : 'Start'}
                            </Button>
                          ) : (
                            <Button kind="quiet" disabled={busy.includes(s.id)} onClick={() => turn(s, 'Restart')}>
                              Restart
                            </Button>
                          ))}
                        <IconButton
                          icon={Info}
                          label={`Details of ${s.name}`}
                          onClick={() =>
                            openDialog(<ServiceDialog id={d.id} name={s.id} onChange={() => void load()} />)
                          }
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <p className="muted none">The agent reports no services.</p>
          )
        ) : (
          <span className="spinner" />
        )}
      </div>
    </aside>
  );
}
