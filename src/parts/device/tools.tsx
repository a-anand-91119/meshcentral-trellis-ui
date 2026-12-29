import { useEffect, useState } from 'react';
import type { Device } from '../../data/types.ts';
import { dateTime } from '../../format.ts';
import { toast } from '../../store.ts';
import { Button, confirmFirst, Dialog, Facts, Tag } from '../../ui/kit.tsx';
import type { Info, ProcessFacts, Seat, ServiceFacts } from './api.ts';
import { nameOf, said } from './bits.tsx';
import { device, useInfo } from './index.ts';

/** Everything the device knows about one process. */
export function ProcessDialog({ id, pid, name }: { id: string; pid: number; name?: string }) {
  const [facts, setFacts] = useState<ProcessFacts>(),
    [bad, setBad] = useState('');
  useEffect(() => {
    let on = true;
    device.process(id, pid).then(
      f => {
        if (on) setFacts(f);
      },
      (e: Error) => {
        if (on) setBad(e.message);
      },
    );
    return () => {
      on = false;
    };
  }, [id, pid]);
  return (
    <Dialog title={name ? `${name}, process ${pid}` : `Process ${pid}`}>
      {bad ? (
        <p className="failed" role="alert">
          {bad}
        </p>
      ) : !facts ? (
        <span className="spinner" />
      ) : facts.rows.length < 2 ? (
        <p>The device says nothing more about this process.</p>
      ) : (
        <Facts rows={facts.rows} />
      )}
    </Dialog>
  );
}
/** One service with its settings, and the buttons to start and stop it. */
export function ServiceDialog({ id, name, onChange }: { id: string; name: string; onChange?: () => void }) {
  const [s, setS] = useState<ServiceFacts>(),
    [bad, setBad] = useState(''),
    [busy, setBusy] = useState(''),
    [sure, setSure] = useState<'Stop' | 'Restart'>(),
    full = useInfo(id)?.may.control === true;
  const load = () =>
    device.service(id, name).then(
      x => {
        setS(x);
        setBad('');
      },
      (e: Error) => setBad(e.message),
    );
  useEffect(() => {
    void load();
  }, [id, name]);
  const act = (a: 'Start' | 'Stop' | 'Restart') => {
    setSure(undefined);
    setBad('');
    setBusy(a);
    void device
      .serviceDo(id, name, a)
      .then(x => {
        setS(x);
        toast(
          a === 'Restart'
            ? `Asked ${x.name} to restart. It is running`
            : `${x.name} is ${a === 'Start' ? 'running' : 'stopped'}`,
          'ok',
        );
      })
      .catch((e: Error) => setBad(e.message))
      .finally(() => {
        setBusy('');
        onChange?.();
      });
  };
  return (
    <Dialog title={s?.name ?? name}>
      {bad && (
        <p className="failed" role="alert">
          {bad}
        </p>
      )}
      {!s &&
        (bad ? (
          <div>
            <Button
              onClick={() => {
                setBad('');
                void load();
              }}
            >
              Try again
            </Button>
          </div>
        ) : (
          <span className="spinner" />
        ))}
      {s && (
        <>
          <div className="row">
            <Tag tone={s.running ? 'ok' : undefined}>{s.state || 'State unknown'}</Tag>
            <span className="grow" />
            {full &&
              (['Start', 'Stop', 'Restart'] as const).map(a => (
                <Button
                  key={a}
                  disabled={!!busy || (a === 'Start' ? s.running : !s.running)}
                  onClick={() => (a === 'Start' ? act(a) : setSure(a))}
                >
                  {busy === a && <span className="spinner small" />}
                  {a}
                </Button>
              ))}
          </div>
          {sure && (
            <div className="callout warn">
              <div>
                <b>
                  {sure} {s.name} on {nameOf(id)}?
                </b>
                <p>Other programs may depend on this service.</p>
              </div>
              <Button onClick={() => setSure(undefined)}>Cancel</Button>
              <Button kind="danger" onClick={() => act(sure)}>
                {sure}
              </Button>
            </div>
          )}
          <Facts rows={s.rows} />
        </>
      )}
    </Dialog>
  );
}

export const seatName = (s: Seat) => s.user || `Session ${s.id}`;
export const askSignOut = (d: Device, s: Seat, run: () => void | Promise<unknown>) =>
  confirmFirst(
    `Sign out ${seatName(s)}?`,
    'Sign out',
    `Windows closes every program ${s.user || 'this person'} has open on ${d.name}. Work that is not saved is lost.`,
    run,
  );

/** Who else is connected right now. */
export function SessionsDialog({ id }: { id: string }) {
  const i = useInfo(id);
  return (
    <Dialog title={`Connected to ${nameOf(id)}`}>
      {i?.open.length ? <Sessions i={i} /> : <p>Nobody is connected right now.</p>}
    </Dialog>
  );
}
export function Sessions({ i }: { i: Info }) {
  const [sure, setSure] = useState(''),
    [busy, setBusy] = useState('');
  const end = (k: string, s: Info['open'][number]) => {
    if (sure !== k) return setSure(k);
    setBusy(k);
    void device
      .end(i.id, s)
      .then(
        () => toast('Session ended', 'ok'),
        (e: Error) => toast(e.message, 'bad'),
      )
      .finally(() => {
        setBusy('');
        setSure('');
      });
  };
  return (
    <ul className="device-list">
      {i.open.map(s => {
        const k = `${s.kind} ${s.user}`;
        return (
          <li key={k}>
            <div>
              <b>{s.name}</b>
              <small>
                {s.label}
                {s.count > 1 ? `, ${s.count} sessions` : ''}
              </small>
            </div>
            {s.mayEnd && (
              <Button
                kind={sure === k ? 'danger' : 'quiet'}
                disabled={busy === k}
                onClick={() => end(k, s)}
                onBlur={() => setSure('')}
              >
                {sure === k ? 'End it now' : 'End'}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
export const HelpButton = ({ i, app }: { i: Info; app: string }) => (
  <Button
    kind="quiet"
    onClick={() =>
      void said(device.dismissHelp(i.id, app), 'Marked as done').catch((e: Error) => toast(e.message, 'bad'))
    }
  >
    Mark as done
  </Button>
);
export const seen = (i: Info) => (i.lastSeen ? dateTime(i.lastSeen) : undefined);
