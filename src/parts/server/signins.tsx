import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck, UserCheck } from 'lucide-react';
import { ago, dateTime, plural } from '../../format.ts';
import { feature, useRaw } from '../../live/core.ts';
import { tail, userKey } from '../../live/map.ts';
import { closeDialog, openDialog, toast, useStore } from '../../store.ts';
import { Avatar, Button, Dialog, Empty, Panel, Segmented, Tag } from '../../ui/kit.tsx';
import { run, Stale } from './bits.tsx';
import { HowTo } from './how.tsx';
import { server } from './index.ts';
import { at } from './setup.ts';
import {
  covers,
  isHeld,
  readFailed,
  readGuard,
  readSessions,
  wasClosed,
  type Guard,
  type SignedIn,
} from './signins.ts';
import type { Now } from './state.ts';

/** Reads something again and again while the page is in front of somebody. Not in the background, and not while the server is away. */
export function useWatched<T>(load: () => Promise<T>, seconds: number) {
  const connected = useStore(s => s.link === 'in'),
    [value, setValue] = useState<T>(),
    [failed, setFailed] = useState(''),
    latest = useRef(load);
  latest.current = load;
  const turn = useRef(0),
    read = useCallback(async () => {
      const mine = ++turn.current;
      // An answer that was overtaken by a later question is old news.
      try {
        const v = await latest.current();
        if (mine === turn.current) {
          setValue(v);
          setFailed('');
        }
      } catch (e) {
        if (mine === turn.current) setFailed((e as Error).message);
      }
    }, []);
  useEffect(() => {
    if (!connected) return;
    let last = 0;
    const look = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > seconds * 1000 - 500) {
        last = Date.now();
        void read();
      }
    };
    look();
    const again = setInterval(look, seconds * 1000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(again);
      document.removeEventListener('visibilitychange', look);
      turn.current++;
    };
  }, [connected, seconds, read]);
  return { value, failed, read };
}

const EVERY = 15;
async function readAll() {
  const [people, passwords, steps] = await Promise.all(
    ['usersessions', 'badlogins', 'bad2fa'].map(c => server.answer(c)),
  );
  return { people: readSessions(people), guards: { badlogins: readGuard(passwords), bad2fa: readGuard(steps) } };
}
/** What a panel shows as long as there is nothing else. */
const Waiting = ({ failed }: { failed: string }) => (
  <p className={failed ? 'failed' : 'muted'} role={failed ? 'alert' : 'status'}>
    {failed || 'Loading…'}
  </p>
);
export function SignIns({ now }: { now: Now }) {
  const { value, failed, read } = useWatched(readAll, EVERY),
    mine = value?.people.find(p => p.id === server.me())?.from.map(f => f.address) ?? [];
  return (
    <>
      <div className="server-two">
        <div className="stack">
          <SignedInNow people={value?.people} failed={failed} read={read} />
          <FailedSignIns />
        </div>
        <div className="stack">
          <Refusals now={now} guards={value?.guards} mine={mine} failed={failed} read={read} />
          <StepLock now={now} />
        </div>
      </div>
      <p className="muted server-notes">This page looks again every {EVERY} seconds while it is open.</p>
    </>
  );
}

/** The name of an account as the other pages show it. Accounts of another domain may not be known here. */
function useWho() {
  const people = useStore(s => s.people),
    me = useRaw(server.me),
    own = me.split('/')[1];
  return (id: string) => {
    const key = userKey(id),
      p = people.find(x => x.id === key),
      domain = id.split('/')[1];
    return {
      key,
      name: p?.name || tail(id),
      username: tail(id),
      known: !!p,
      locked: !!p?.locked,
      full: p?.role === 'Full administrator',
      you: id === me,
      domain: domain !== own ? domain || 'main' : undefined,
    };
  };
}

function SignedInNow({
  people: value,
  failed,
  read,
}: {
  people?: SignedIn[];
  failed: string;
  read: () => Promise<void>;
}) {
  const whois = useWho(),
    all = useRaw(server.about).domain !== undefined;
  const list = useMemo(
    () =>
      [...(value ?? [])].sort(
        (a, b) => Number(b.id === server.me()) - Number(a.id === server.me()) || a.id.localeCompare(b.id),
      ),
    [value],
  );
  const ask = (s: SignedIn) => openDialog(<Disconnect s={s} done={read} />),
    windows = list.reduce((n, s) => n + s.windows, 0);
  return (
    <Panel
      flush
      title="Signed in now"
      action={
        value && (
          <span className="muted">
            {plural(list.length, 'person', 'people')}, {plural(windows, 'window')}
          </span>
        )
      }
    >
      {!value ? (
        <div className="server-pad">
          <Waiting failed={failed} />
        </div>
      ) : (
        <>
          {failed && (
            <div className="server-pad">
              <Stale failed={failed} />
            </div>
          )}
          {!list.length ? (
            <Empty icon={UserCheck} title="Nobody has this server open">
              <p>The server names people here as long as they have a window open.</p>
            </Empty>
          ) : (
            <ul className="server-people">
              {list.map(s => {
                const w = whois(s.id),
                  from = s.from.map(f => `${f.address}${f.windows > 1 ? `, ${f.windows} windows` : ''}`).join('; ');
                return (
                  <li key={s.id}>
                    <Avatar name={w.name} />
                    <div className="server-grow">
                      <p>
                        <b>{w.known ? <a href={`#user-${w.key}`}>{w.name}</a> : w.name}</b>
                        {w.you && <Tag>You</Tag>}
                        {w.locked && <Tag tone="bad">Locked</Tag>}
                        {w.domain && all && <Tag>{w.domain}</Tag>}
                      </p>
                      <small>
                        {w.username !== w.name && <>{w.username} · </>}
                        <span className="num">{from}</span>
                      </small>
                    </div>
                    {w.you ? (
                      <span className="muted server-own">
                        {s.windows === 1 ? 'This window' : 'One of these is this window'}
                      </span>
                    ) : (
                      <Button onClick={() => ask(s)} aria-label={`Disconnect ${w.name}`}>
                        Disconnect
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}

function Disconnect({ s, done }: { s: SignedIn; done: () => Promise<void> }) {
  const w = useWho()(s.id);
  const close = async () => {
    // The server's console takes a name with spaces in quotation marks, so a name that has one itself cannot be given.
    if (s.id.includes('"'))
      throw new Error('This name has a quotation mark in it. The server cannot be told to disconnect it.');
    const text = await server.answer(`closeusersessions "${s.id}"`),
      found = wasClosed(text);
    if (found === undefined) throw new Error(text.trim() || 'The server did not say whether it worked.');
    toast(found ? `${w.name} is disconnected` : `${w.name} had no window open any more`, 'ok');
    void done();
  };
  return (
    <Dialog title={`Disconnect ${w.name}?`} danger ok="Disconnect" onOk={close}>
      <p>
        This ends {s.windows === 1 ? 'the window' : s.windows === 2 ? 'both windows' : `all ${s.windows} windows`} this
        person has open here. Remote sessions in {s.windows === 1 ? 'it' : 'them'} end too.
      </p>
      <p>
        It does not sign them out. They can come back right away by loading the page again, without their password.{' '}
        {w.full ? (
          'A full administrator cannot be locked out.'
        ) : w.known ? (
          <>
            To keep them out,{' '}
            <a href={`#user-${w.key}`} onClick={closeDialog}>
              lock the account
            </a>{' '}
            instead.
          </>
        ) : (
          'To keep them out, lock the account.'
        )}
      </p>
    </Dialog>
  );
}

const guards = [
  { id: 'badlogins', title: 'Wrong passwords', none: 'No wrong passwords lately.' },
  { id: 'bad2fa', title: 'Wrong second steps', none: 'No wrong second steps lately.' },
] as const;
function Refusals({
  now,
  guards: value,
  mine,
  failed,
  read,
}: {
  now: Now;
  guards?: Record<'badlogins' | 'bad2fa', Guard | undefined>;
  mine: string[];
  failed: string;
  read: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(''),
    twoStep = useRaw(() => server.about().features === undefined || (server.about().features & 0x1000) !== 0);
  const reset = async (id: string) => {
    setBusy(id);
    try {
      const text = await server.answer(`${id} reset`);
      if (!/^done/i.test(text.trim())) throw new Error(text.trim());
      toast('The list is empty. Everybody can try again.', 'ok');
      await read();
    } finally {
      setBusy('');
    }
  };
  return (
    <Panel title="Refused for now">
      {!value ? (
        <Waiting failed={failed} />
      ) : (
        <>
          <Stale failed={failed} />
          {guards.map(g =>
            g.id === 'bad2fa' && !twoStep ? null : (
              <Guarded
                key={g.id}
                {...g}
                now={now}
                guard={value[g.id]}
                mine={g.id === 'badlogins' ? mine : []}
                busy={busy === g.id}
                reset={() => run(reset(g.id))}
              />
            ),
          )}
        </>
      )}
    </Panel>
  );
}

function Guarded({
  id,
  title,
  none,
  guard: g,
  mine,
  now,
  busy,
  reset,
}: {
  id: string;
  title: string;
  none: string;
  guard?: Guard;
  /** The addresses this account is here from. */ mine: string[];
  now: Now;
  busy: boolean;
  reset: () => void;
}) {
  const held = g?.list.filter(r => isHeld(r, g)) ?? [],
    tries = g?.list.filter(r => !isHeld(r, g)) ?? [],
    unnamed = held.filter(r => r.who === undefined);
  const left = (r: { left?: number }) =>
    r.left === undefined ? 'refused' : r.left < 1 ? 'less than a minute left' : `${r.left} min left`;
  return (
    <section className="server-guard" aria-label={title}>
      <h3>{title}</h3>
      {!g ? (
        <p className="muted">The server gave an answer this page does not understand. The Console tab shows it.</p>
      ) : !g.on ? (
        <p className="muted">
          There is no limit. Somebody can try as often as they like.{' '}
          <button type="button" className="textlink" onClick={() => openDialog(<HowTo id="tries" now={now} />)}>
            How to switch it on
          </button>
        </p>
      ) : (
        <>
          <p className="muted">
            {g.most} within {plural(g.minutes, 'minute')}, then the address is refused{' '}
            {g.pause ? `for ${plural(g.pause, 'minute')}` : 'until the tries are older than that'}.
          </p>
          {!g.list.length ? (
            <p className="server-state">
              <i className="dot ok" />
              {none}
            </p>
          ) : (
            <>
              <ul className="server-refused">
                {held
                  .filter(r => r.who !== undefined)
                  .map(r => (
                    <li key={r.who}>
                      <i className="dot bad" />
                      <span className="mono">{r.who}</span>
                      <span className="num">{left(r)}</span>
                    </li>
                  ))}
                {unnamed.map((r, i) => (
                  <li key={`u${i}`}>
                    <i className="dot bad" />
                    <span>An address the server does not name</span>
                    <span className="num">{left(r)}</span>
                  </li>
                ))}
                {tries.map(r => (
                  <li key={r.who}>
                    <i className="dot warn" />
                    <span className="mono">{r.who}</span>
                    <span className="num">
                      {r.tries} of {g.most}
                    </span>
                  </li>
                ))}
              </ul>
              {g.list.some(r => r.who?.endsWith('.*')) && (
                <p className="muted">The star stands for every address that starts like this. They count together.</p>
              )}
              {held.some(r => mine.some(address => covers(r, address))) ? (
                <p className="callout warn server-flat">
                  You are here from one of these addresses. Do not reload this page before you have unblocked it: the
                  server would not let you back in.
                </p>
              ) : (
                id === 'badlogins' &&
                held.length > 0 && (
                  <p className="muted">
                    From a refused address nobody can open or reload this page either, also people who are signed in.
                  </p>
                )
              )}
              <div className="row">
                <Button disabled={busy} onClick={reset}>
                  Unblock all
                </Button>
                <small>The server can only empty the whole list, not one line.</small>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function StepLock({ now }: { now: Now }) {
  const about = useRaw(server.about),
    on = !!about.lock2factor,
    offered = about.features === undefined || (about.features & 0x1000) !== 0,
    fixed = !!now.setup && at(now.setup.domain, 'passwordrequirements', 'lock2factor') === true,
    forced = feature(0x40000);
  const change = async (lock: boolean) => {
    const text = await server.answer(`2falock ${lock ? 'set' : 'clear'}`);
    if (!new RegExp(`2FA lock is ${lock ? 'set' : 'cleared'}`).test(text))
      throw new Error(text.trim() || 'The server did not say whether it worked.');
    toast(lock ? 'Nobody can change their second step now' : 'People can change their second step again', 'ok');
  };
  const lock = () =>
    openDialog(
      <Dialog title="Freeze second steps?" ok="Freeze" onOk={() => change(true)}>
        <p>
          Nobody can add, change or remove a second step until you allow it again or the server restarts. Signing in
          works as before.
        </p>
        {forced && (
          <p>
            This server asks everybody for a second step. Accounts that have none yet cannot add one and so cannot get
            in while this is on.
          </p>
        )}
      </Dialog>,
    );
  if (!offered) return null;
  return (
    <Panel title="Changes to second steps" action={on && <Tag tone="warn">Frozen</Tag>}>
      <div className="stack server-tight">
        <p>
          Freeze them when an account may have been taken over: whoever is in there then cannot swap the second step for
          their own.
        </p>
        {on && (
          <p className="muted">
            {fixed
              ? 'The configuration sets this. If you allow changes here, it is frozen again after the next restart.'
              : 'It lasts until the server restarts.'}
          </p>
        )}
        <div>
          <Button onClick={() => (on ? run(change(false)) : lock())}>{on ? 'Allow changes again' : 'Freeze'}</Button>
        </div>
      </div>
    </Panel>
  );
}

/** "2 of 5: ", or nothing when it is all of them. */
const part = (n: number, all: number) => (n === all ? '' : `${n} of ${all}: `);
const DAY = 86400,
  periods = [
    { id: '1', label: '1 day' },
    { id: '7', label: '7 days' },
    { id: '30', label: '30 days' },
  ] as const;
function FailedSignIns() {
  const [days, setDays] = useState<(typeof periods)[number]['id']>('1'),
    [all, setAll] = useState(false),
    later = useRef(0),
    people = useStore(s => s.people);
  const load = async () => {
    const end = Math.floor(Date.now() / 1000),
      r = await server.call({ action: 'report', type: 3, groupBy: 1, start: end - Number(days) * DAY, end }, 'report', {
        ms: 30000,
      });
    return { days, list: readFailed(r.data) };
  };
  // The server cannot leave out the good sign-ins, so this is only read when something new failed, not all the time.
  const { value, failed, read } = useWatched(load, 3600);
  useEffect(() => {
    void read();
  }, [days, read]);
  useEffect(() => {
    const stop = server.listen(m => {
      if (m.action === 'event' && m.event?.action === 'authfail') {
        clearTimeout(later.current);
        later.current = window.setTimeout(() => void read(), 1500);
      }
    });
    return () => {
      stop();
      clearTimeout(later.current);
    };
  }, [read]);
  const list = value?.list ?? [],
    shown = all ? list : list.slice(0, 8),
    own = server.me().split('/')[1] ?? '',
    known = (name: string) => people.find(p => p.id === userKey(`user/${own}/${name}`));
  return (
    <Panel
      flush
      title="Failed sign-ins"
      action={<Segmented label="Period" options={[...periods]} value={days} onChange={setDays} />}
    >
      {!value ? (
        <div className="server-pad">
          <Waiting failed={failed} />
        </div>
      ) : (
        <div aria-busy={value.days !== days}>
          {failed && (
            <div className="server-pad">
              <Stale failed={failed} />
            </div>
          )}
          {!list.length ? (
            <Empty icon={ShieldCheck} title="None in this time" />
          ) : (
            <>
              <div className="scroll">
                <table className="server-failed">
                  <thead>
                    <tr>
                      <th>From</th>
                      <th>Account</th>
                      <th className="end">Tries</th>
                      <th className="end">Last</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(f => (
                      <tr key={f.address}>
                        <td className="mono">{f.address || 'Not known'}</td>
                        <td>
                          {f.names.map((n, i) => {
                            const p = known(n);
                            return (
                              <span key={n}>
                                {i > 0 && ', '}
                                {p ? <a href={`#user-${p.id}`}>{n}</a> : n}
                              </span>
                            );
                          })}
                          {(f.second > 0 || f.locked > 0) && (
                            <small>
                              {[
                                f.second && `${part(f.second, f.tries)}right password, wrong second step`,
                                f.locked && `${part(f.locked, f.tries)}account is locked`,
                              ]
                                .filter(Boolean)
                                .join(', ')}
                            </small>
                          )}
                        </td>
                        <td className="num end">{f.tries}</td>
                        <td className="num end server-when" title={dateTime(f.last)}>
                          {ago((Date.now() - f.last) / 60000)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="server-pad muted">
                {list.length > shown.length && (
                  <>
                    <button type="button" className="textlink" onClick={() => setAll(true)}>
                      Show all {list.length}
                    </button>
                    .{' '}
                  </>
                )}
                Every sign-in is under <a href="#reports">Reports</a>.
              </p>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}
