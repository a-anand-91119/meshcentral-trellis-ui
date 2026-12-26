/* What the agent can tell and do on request, although MeshCentral itself has no page for it. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AppWindow,
  Network as NetworkIcon,
  Printer as PrinterIcon,
  RefreshCw,
  ScrollText,
  Search,
  UserRound,
  Wifi,
  type LucideIcon,
} from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { dateTime, dateTimeExact, plural, timeOnly } from '../../format.ts';
import { touched, useRaw } from '../../live/core.ts';
import { confirmFirst, Button, Dialog, Empty, Facts, Field, IconButton, Panel, Segmented, Tag } from '../../ui/kit.tsx';
import { openDevice, openDialog, toast } from '../../store.ts';
import { canEditPorts, ports } from '../direct/index.tsx';
import { direct } from '../direct/service.ts';
import { NotifyDialog, OpenFileDialog, PowerDialog, RunDialog } from './actions.tsx';
import type {
  AgentEntry,
  Boot,
  Info,
  Network,
  Printer,
  Seat,
  Spotted,
  Update,
  UpdateList,
  WindowsSettings,
} from './api.ts';
import { Choice, fail, said, Tick } from './bits.tsx';
import { device } from './index.ts';
import { kept, type Kept } from './kept.ts';

const all = [
  ['updates', 'Updates', true],
  ['printers', 'Printers', true],
  ['people', 'People', true],
  ['network', 'Network', false],
  ['windows', 'Windows settings', true],
  ['agentlog', 'Agent log', false],
] as const;
type Part = (typeof all)[number][0];
/** Each part has an address of its own, such as #device-<id>-updates. */
export const isTool = (view: string) => all.some(([id]) => id === view);

function useAsked<T>(d: Device, what: string, get: () => Promise<T>, byItself = true) {
  const k = `${d.id} ${what}`,
    now = useRaw(() => kept.get(k)) as (Kept & { data?: T }) | undefined,
    put = (v: Kept) => {
      kept.set(k, v);
      touched();
    };
  const ask = () => {
    const old = kept.get(k);
    if (old?.busy) return Promise.resolve();
    put({ ...old, busy: true, bad: undefined });
    return get().then(
      data => put({ at: Date.now(), data }),
      (e: Error) => put({ ...old, busy: false, bad: e.message }),
    );
  };
  useEffect(() => {
    if (byItself && d.online && !kept.has(k)) void ask();
  }, [k, d.online]);
  return { ...now, ask, put };
}
type Asked<T> = Kept & { data?: T; ask: () => Promise<unknown> };
/** A panel around one answer: when it came, a button to ask again, and what went wrong. */
function Answer<T>({
  d,
  a,
  title,
  icon,
  wait,
  action,
  flush,
  none,
  children,
}: {
  d: Device;
  a: Asked<T>;
  title: string;
  icon: LucideIcon;
  wait: string;
  action?: ReactNode;
  flush?: boolean;
  none?: string | false;
  children: (v: T) => ReactNode;
}) {
  const again = (
      <IconButton icon={RefreshCw} label="Check again" disabled={a.busy || !d.online} onClick={() => void a.ask()} />
    ),
    has = a.data !== undefined;
  return (
    <Panel
      flush={flush}
      title={title}
      action={
        <div className="row device-answer">
          {has && a.at && (
            <span className="muted" title={dateTime(a.at)}>
              {a.busy ? <span className="spinner small" /> : `Checked ${timeOnly(a.at)}`}
            </span>
          )}
          {action}
          {has || a.bad ? again : !a.busy && d.online && <Button onClick={() => void a.ask()}>Check</Button>}
        </div>
      }
    >
      {has && a.bad && (
        <p className="failed device-pad" role="alert">
          {a.bad}
        </p>
      )}
      {has && !none ? (
        children(a.data!)
      ) : has ? (
        <Empty icon={icon} title={none as string} />
      ) : a.busy ? (
        <Empty icon={icon} title={wait}>
          <span className="spinner" />
        </Empty>
      ) : a.bad ? (
        <Empty icon={icon} title={a.bad}>
          <Button icon={RefreshCw} disabled={!d.online} onClick={() => void a.ask()}>
            Try again
          </Button>
        </Empty>
      ) : d.online ? (
        <p className={`muted ${flush ? 'device-pad' : ''}`}>Not checked yet</p>
      ) : (
        <Empty icon={icon} title="Available when the device is online" />
      )}
    </Panel>
  );
}

export function Tools({ d, i, view }: { d: Device; i: Info; view: string }) {
  const parts = all.filter(p => i.windows || !p[2]),
    part: Part = parts.find(p => p[0] === view)?.[0] ?? parts[0][0],
    bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bar.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [part]); // the row scrolls sideways on a phone
  return (
    <div className="device-toolbox">
      <div className="device-parts" ref={bar}>
        <Segmented
          label="Tools"
          value={part}
          onChange={v => openDevice(d.id, v)}
          options={parts.map(([id, label]) => ({ id, label }))}
        />
      </div>
      {part === 'updates' && <Updates d={d} i={i} />}
      {part === 'printers' && <Printers d={d} />}
      {part === 'people' && <People d={d} i={i} />}
      {part === 'network' && <Networks d={d} i={i} />}
      {part === 'windows' && <Windows d={d} i={i} />}
      {part === 'agentlog' && <AgentLog d={d} />}
      <p className="muted">
        The answers come from the agent on the device. Each check also shows up in the device’s events and in its
        console.
      </p>
    </div>
  );
}

/* Windows Update */
const lists: { id: UpdateList; label: string; none: string }[] = [
  { id: 'pending', label: 'Waiting', none: 'No updates are waiting' },
  { id: 'installed', label: 'Installed', none: 'Windows lists no installed updates' },
  { id: 'history', label: 'History', none: 'Windows has no update history' },
];
function Updates({ d, i }: { d: Device; i: Info }) {
  const [which, setWhich] = useState<UpdateList>('pending'),
    a = useAsked<Update[]>(d, `updates ${which}`, () => device.updates(d.id, which)),
    [q, setQ] = useState(''),
    long = (a.data?.length ?? 0) > 12,
    find = long ? q.trim().toLowerCase() : '';
  const list = (a.data ?? []).filter(u =>
      `${u.title} ${u.kb.map(k => `KB${k}`).join(' ')}`.toLowerCase().includes(find),
    ),
    now = lists.find(l => l.id === which)!;
  return (
    <Answer
      key={which}
      flush
      d={d}
      a={a}
      icon={AppWindow}
      title={a.data?.length ? plural(a.data.length, 'update') : 'Updates'}
      wait="Asking Windows Update. This can take a minute"
      none={!a.data?.length && now.none}
      action={
        <Segmented
          label="Updates"
          value={which}
          onChange={setWhich}
          options={lists.map(({ id, label }) => ({ id, label }))}
        />
      }
    >
      {() => (
        <>
          {long && (
            <div className="device-pad">
              <span className="search slim">
                <Search size={15} />
                <input
                  type="search"
                  placeholder="Find an update"
                  aria-label="Find an update"
                  value={q}
                  onChange={e => setQ(e.target.value)}
                />
              </span>
            </div>
          )}
          <ul className="device-rows">
            {list.map((u, n) => (
              <li key={n}>
                <div>
                  <b>{u.title}</b>
                  {u.kb.length > 0 && (
                    <small>
                      {u.kb.map((k, x) => (
                        <span key={k}>
                          {x > 0 && ', '}
                          <a href={`https://support.microsoft.com/help/${k}`} target="_blank" rel="noopener noreferrer">
                            KB{k}
                          </a>
                        </span>
                      ))}
                    </small>
                  )}
                </div>
                {u.severity && (
                  <Tag tone={u.severity === 'Critical' ? 'bad' : u.severity === 'Important' ? 'warn' : undefined}>
                    {u.severity}
                  </Tag>
                )}
              </li>
            ))}
          </ul>
          {!list.length && <p className="muted device-pad">Nothing matches.</p>}
          {which === 'pending' && (
            <p className="muted device-pad">
              MeshCentral can show updates but not install them.{' '}
              {i.may.run ? (
                <>
                  Windows installs them on its own schedule, or you can{' '}
                  <button type="button" className="textlink" onClick={() => openDialog(<RunDialog ids={[d.id]} />)}>
                    run a command
                  </button>
                  .
                </>
              ) : (
                'Windows installs them on its own schedule.'
              )}
            </p>
          )}
        </>
      )}
    </Answer>
  );
}

/* Printers */
function Printers({ d }: { d: Device }) {
  const a = useAsked<Printer[]>(d, 'printers', () => device.printers(d.id)),
    known = (a.data ?? []).filter(p => p.status),
    bad = known.filter(p => p.errors.length || p.status === 'Offline').length;
  return (
    <Answer
      flush
      d={d}
      a={a}
      icon={PrinterIcon}
      title={a.data?.length ? `${plural(a.data.length, 'printer')}${bad ? `, ${bad} with a problem` : ''}` : 'Printers'}
      wait="Asking Windows for its printers"
      none={!a.data?.length && 'Windows has no printers'}
    >
      {list => (
        <ul className="device-rows">
          {list.map((p, n) => (
            <li key={n}>
              <div>
                <b>{p.name}</b>
                <small>
                  {[
                    p.address ?? p.port,
                    p.address && p.port !== p.address && p.port,
                    p.person && `Only for ${p.person}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </small>
              </div>
              <span className="tags">
                {p.jobs > 0 && (
                  <Tag tone={p.errors.length || p.status === 'Offline' || p.status === 'Stopped' ? 'warn' : undefined}>
                    {plural(p.jobs, 'job')} waiting
                  </Tag>
                )}
                {p.errors.map(e => (
                  <Tag key={e} tone="bad">
                    {e}
                  </Tag>
                ))}
                {p.status && !p.errors.includes(p.status) && (
                  <Tag
                    tone={
                      p.status === 'Offline' || p.status === 'Stopped'
                        ? 'warn'
                        : p.status === 'Idle' || p.status === 'Printing'
                          ? 'ok'
                          : undefined
                    }
                  >
                    {p.status === 'Idle' ? 'Ready' : p.status}
                  </Tag>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Answer>
  );
}

/* People */
const whereabouts = (s: Seat) =>
  s.state === 'Disconnected'
    ? 'Signed in, but not connected'
    : `${s.state === 'Active' ? 'Signed in' : s.state}${s.station === 'Console' ? ' at the device' : /^RDP/i.test(s.station) ? ' through Remote Desktop' : s.station && `, ${s.station}`}`;
function People({ d, i }: { d: Device; i: Info }) {
  const a = useAsked<Seat[]>(d, 'people', () => device.seats(d.id)),
    [busy, setBusy] = useState<number>(),
    power = (op: 'lock' | 'screen-off' | 'screen-on') => () => openDialog(<PowerDialog ids={[d.id]} start={op} />);
  const who = (s: Seat) => s.user || `Session ${s.id}`;
  const out = (s: Seat) =>
    confirmFirst(
      `Sign out ${who(s)}?`,
      'Sign out',
      `Windows closes every program ${s.user || 'this person'} has open on ${d.name}. Work that is not saved is lost.`,
      () => {
        setBusy(s.id);
        void device
          .signOut(d.id, s)
          .then(
            // It was read back already, so the list is right without asking again.
            () => {
              a.put({
                at: Date.now(),
                data: ((kept.get(`${d.id} people`)?.data as Seat[] | undefined) ?? []).filter(x => x.id !== s.id),
              });
              toast(`${who(s)} is signed out`, 'ok');
            },
            (e: Error) => {
              toast(`${who(s)}: ${e.message}`, 'bad');
              void a.ask();
            },
          )
          .finally(() => setBusy(undefined));
      },
    );
  return (
    <>
      <Answer
        flush
        d={d}
        a={a}
        icon={UserRound}
        title="People signed in"
        wait="Asking Windows who is signed in"
        none={!a.data?.length && 'Nobody is signed in'}
      >
        {list => (
          <ul className="device-rows device-one">
            {list.map(s => (
              <li key={s.id}>
                <div>
                  <b>{s.user || 'Name not known'}</b>
                  <small>
                    {whereabouts(s)}, session {s.id}
                  </small>
                </div>
                {i.may.run &&
                  (busy === s.id ? (
                    <span className="status muted">
                      <span className="spinner small" />
                      Signing out
                    </span>
                  ) : (
                    <Button kind="quiet" disabled={busy !== undefined || !d.online} onClick={() => out(s)}>
                      Sign out
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </Answer>
      {d.online && (
        <Panel title="On their screen">
          <div className="row device-wraps">
            {i.may.message && <Button onClick={() => openDialog(<NotifyDialog ids={[d.id]} />)}>Send a message</Button>}
            <Button onClick={() => openDialog(<OpenFileDialog ids={[d.id]} />)}>Open a file or folder</Button>
            <Button onClick={power('lock')}>Lock the screen</Button>
            <Button onClick={power('screen-off')}>Turn the screen off</Button>
            <Button onClick={power('screen-on')}>Turn the screen on</Button>
          </div>
        </Panel>
      )}
    </>
  );
}

/* Network */
const rate = (b: number) => (b >= 1e9 ? `${+(b / 1e9).toFixed(1)} Gbit/s` : `${Math.round(b / 1e6)} Mbit/s`);
/** Linux gives dBm or a part of 70, Windows percent, and nothing says which. Only dBm can be told apart. */
const strength = (n?: number) => (n === undefined ? '' : n < 0 ? `${n} dBm` : `Signal ${n}`);
function Networks({ d, i }: { d: Device; i: Info }) {
  const a = useAsked<Network>(d, 'network', () => device.network(d.id)),
    wifi = useAsked<Spotted[]>(d, 'wifi', () => device.wifi(d.id), false),
    dc = useAsked<[string, string][][]>(d, 'controllers', () => device.controllers(d.id), false),
    wireless = a.data?.cards.some(c => c.wireless);
  return (
    <>
      <Answer
        flush
        d={d}
        a={a}
        icon={NetworkIcon}
        title="Network cards"
        wait="Asking the device"
        none={a.data && !a.data.cards.length && 'The device reports no network cards'}
      >
        {v => (
          <>
            <ul className="device-rows">
              {v.cards.map(c => (
                <li key={c.name}>
                  <div>
                    <b>
                      {c.name}
                      {c.about && c.about !== c.name && <span className="muted device-about">{c.about}</span>}
                    </b>
                    <small className="num">
                      {[...c.addresses, c.gateway && `gateway ${c.gateway}`, c.mac].filter(Boolean).join(', ')}
                    </small>
                  </div>
                  <span className="tags">
                    {c.wireless && <Tag>Wi-Fi</Tag>}
                    {c.speed && c.up !== false && <Tag>{rate(c.speed)}</Tag>}
                    {c.up !== undefined && (
                      <Tag tone={c.up ? 'ok' : undefined}>{c.up ? 'Connected' : 'Not connected'}</Tag>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div className="device-pad">
              <Facts
                rows={[
                  [
                    'Name servers (DNS)',
                    v.dns.length ? <span className="num">{v.dns.join(', ')}</span> : 'None reported',
                  ],
                ]}
              />
            </div>
          </>
        )}
      </Answer>
      {wireless && (
        <Answer
          flush
          d={d}
          a={wifi}
          icon={Wifi}
          title="Wi-Fi networks nearby"
          wait="Listening for about ten seconds"
          none={wifi.data && !wifi.data.length && 'No Wi-Fi networks heard'}
        >
          {list => (
            <ul className="device-rows device-one">
              {list.map(s => (
                <li key={s.id}>
                  <div>
                    <b>{s.name || 'Hidden network'}</b>
                    <small className="num">{s.id}</small>
                  </div>
                  <span className="muted num">{strength(s.signal)}</span>
                </li>
              ))}
            </ul>
          )}
        </Answer>
      )}
      <Wake d={d} />
      {i.windows && (
        <Answer
          d={d}
          a={dc}
          icon={NetworkIcon}
          title="Domain controllers"
          wait="Windows is looking. This can take a minute"
          none={dc.data && !dc.data.length && 'Windows knows no domain controller'}
        >
          {list =>
            list.map((rows, n) => (
              <div key={n} className="device-part">
                <Facts rows={rows} />
              </div>
            ))
          }
        </Answer>
      )}
    </>
  );
}
function Wake({ d }: { d: Device }) {
  const [mac, setMac] = useState(''),
    [busy, setBusy] = useState(false),
    good = /^([\da-f]{2}[:-]?){5}[\da-f]{2}$/i.test(mac.trim());
  const go = () => {
    setBusy(true);
    device
      .wakeFrom(d.id, mac.trim())
      .then(
        n =>
          toast(
            n
              ? `Wake packet sent on ${plural(n, 'network card')}. Nobody can tell whether it woke anything`
              : 'The device has no network card to send it on',
            n ? 'ok' : 'bad',
          ),
        (e: Error) => toast(e.message, 'bad'),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Panel title="Wake something nearby">
      <form
        className="device-wake"
        onSubmit={e => {
          e.preventDefault();
          if (good && !busy && d.online) go();
        }}
      >
        <Field
          label="Network address (MAC)"
          hint={`${d.name} sends the wake packet on its own network. That also reaches computers without an agent.`}
        >
          <input
            className="mono"
            value={mac}
            maxLength={17}
            placeholder="00:1A:2B:3C:4D:5E"
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            onChange={e => setMac(e.target.value)}
          />
        </Field>
        <Button type="submit" disabled={!good || busy || !d.online}>
          {busy && <span className="spinner small" />}Wake
        </Button>
      </form>
    </Panel>
  );
}

/* Windows settings */
const boots: Record<Boot, string> = { normal: 'Normal', safe: 'Safe mode', network: 'Safe mode with network' };
const prompts = { desktop: 'On the normal desktop', secure: 'On the dimmed secure desktop' } as const,
  drawings = { on: 'With the graphics card', off: 'Without the graphics card', default: 'Windows decides' } as const;
function Windows({ d, i }: { d: Device; i: Info }) {
  const a = useAsked<WindowsSettings>(d, 'windows', () => device.windows(d.id)),
    v = a.data,
    edit = (n: ReactNode) => () => openDialog(n),
    saved = (p: Partial<WindowsSettings>) => {
      a.put({ at: Date.now(), data: { ...(kept.get(`${d.id} windows`)?.data as WindowsSettings), ...p } });
    };
  const row = (title: string, value: string | undefined, text: ReactNode, action: ReactNode) => (
    <li>
      <div>
        <b>{title}</b>
        <small>{text}</small>
      </div>
      <span>{value ?? 'Not known'}</span>
      {d.online && value !== undefined && action}
    </li>
  );
  return (
    <Answer flush d={d} a={a} icon={AppWindow} title="Windows settings" wait="Reading the settings">
      {() => (
        <>
          <ul className="device-rows device-settings">
            {row(
              'Remote Desktop port',
              v!.rdp?.toString(),
              <>
                Used by Microsoft’s own Remote Desktop, not by the Desktop tab.
                {v!.rdp !== undefined &&
                  canEditPorts(d) &&
                  ports(d).rdp !== v!.rdp &&
                  ` This server connects to port ${ports(d).rdp}, so the two do not match.`}
              </>,
              <Button kind="quiet" onClick={edit(<RdpDialog d={d} now={v!.rdp!} saved={rdp => saved({ rdp })} />)}>
                Change
              </Button>,
            )}
            {row(
              'Permission prompts (UAC)',
              v!.uac && prompts[v!.uac],
              'On the secure desktop, remote control can lose the picture while Windows asks for administrator rights.',
              <Button kind="quiet" onClick={edit(<UacDialog d={d} now={v!.uac!} saved={uac => saved({ uac })} />)}>
                Change
              </Button>,
            )}
            {row(
              'Drawing of program windows',
              v!.drawing && drawings[v!.drawing],
              'For the person signed in at the device. Turn the graphics card off when some program windows look black in remote control.',
              <Button
                kind="quiet"
                onClick={edit(<DrawDialog d={d} now={v!.drawing!} saved={drawing => saved({ drawing })} />)}
              >
                Change
              </Button>,
            )}
            {row(
              'Start mode',
              v!.boot && boots[v!.boot.now],
              v!.boot && v!.boot.next !== v!.boot.now
                ? `The next start is ${boots[v!.boot.next].toLowerCase()}.`
                : 'Safe mode starts Windows with only the basics, to repair it. The device may not come back here by itself.',
              i.may.reset && (
                <Button
                  kind="quiet"
                  onClick={edit(
                    <PowerDialog
                      ids={[d.id]}
                      start={v!.boot?.now === 'normal' && v!.boot.next === 'normal' ? 'safe' : 'normal'}
                    />,
                  )}
                >
                  {v!.boot?.now === 'normal' && v!.boot.next === 'normal' ? 'Restart in safe mode' : 'Back to normal'}
                </Button>
              ),
            )}
          </ul>
          {v!.gaps.length > 0 && <p className="muted device-pad">Could not read: {v!.gaps.join('. ')}.</p>}
        </>
      )}
    </Answer>
  );
}
function RdpDialog({ d, now, saved }: { d: Device; now: number; saved: (n: number) => void }) {
  const [port, setPort] = useState(String(now)),
    [both, setBoth] = useState(canEditPorts(d));
  const go = async () => {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1 || n > 65535) fail('Ports are numbers from 1 to 65535');
    await device.setWindows(d.id, { rdp: n });
    saved(n);
    if (both && ports(d).rdp !== n)
      await direct
        .change(d, { rdp: n })
        .catch((e: Error) => fail(`Windows has the new port, but this server could not store it: ${e.message}`));
    toast('Port changed. Windows uses it after the next restart', 'ok');
  };
  return (
    <Dialog title={`Remote Desktop port, ${d.name}`} ok="Change" onOk={go}>
      <Field label="Port" hint="The usual port is 3389">
        <input inputMode="numeric" value={port} maxLength={5} onChange={e => setPort(e.target.value)} />
      </Field>
      {canEditPorts(d) && (
        <Tick
          label="Connect to this port from here too"
          hint="Until the device has restarted, Remote Desktop through this page does not work then."
          value={both}
          onChange={setBoth}
        />
      )}
      <p className="muted">
        Windows uses the new port after its next restart. Its firewall only lets the usual port through, so another one
        needs a rule of its own for people who connect over the network.
      </p>
    </Dialog>
  );
}
function UacDialog({
  d,
  now,
  saved,
}: {
  d: Device;
  now: 'desktop' | 'secure';
  saved: (v: 'desktop' | 'secure') => void;
}) {
  const [v, setV] = useState(now);
  return (
    <Dialog
      title={`Permission prompts, ${d.name}`}
      ok="Save"
      onOk={() =>
        v === now
          ? undefined
          : said(
              device.setWindows(d.id, { uac: v }).then(() => saved(v)),
              'Saved',
            )
      }
    >
      <Choice
        label="Show them"
        value={v}
        onChange={setV}
        options={Object.entries(prompts) as ['desktop' | 'secure', string][]}
      />
      <p className="muted">
        The secure desktop keeps other programs from pressing the buttons of the prompt, so it is the safer choice. Move
        prompts to the normal desktop while you help someone, and back afterwards.
      </p>
    </Dialog>
  );
}
function DrawDialog({
  d,
  now,
  saved,
}: {
  d: Device;
  now: 'on' | 'off' | 'default';
  saved: (v: 'on' | 'off' | 'default') => void;
}) {
  const [v, setV] = useState(now);
  return (
    <Dialog
      title={`Drawing of program windows, ${d.name}`}
      ok="Save"
      onOk={() =>
        v === now
          ? undefined
          : said(
              device.setWindows(d.id, { drawing: v }).then(() => saved(v)),
              'Saved. Programs have to be started again',
            )
      }
    >
      <Choice
        label="Programs draw"
        value={v}
        onChange={setV}
        options={Object.entries(drawings) as ['on' | 'off' | 'default', string][]}
      />
      <p className="muted">
        This is about programs made with WPF, such as many business programs. It applies to the person signed in at the
        device.
      </p>
    </Dialog>
  );
}

function AgentLog({ d }: { d: Device }) {
  const a = useAsked<AgentEntry[]>(d, 'agentlog', () => device.agentLog(d.id));
  return (
    <Answer
      flush
      d={d}
      a={a}
      icon={ScrollText}
      title={a.data?.length ? plural(a.data.length, 'entry', 'entries') : 'Agent log'}
      wait="Asking the agent"
      none={a.data && !a.data.length && 'The agent has noted no errors'}
    >
      {list => (
        <ul className="device-rows">
          {list.slice(0, 500).map((e, n) => (
            <li key={n}>
              <div>
                <b className="device-logged">{e.text}</b>
                <small>{[e.at && dateTimeExact(e.at), e.place].filter(Boolean).join(', ')}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Answer>
  );
}
