import { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Plus, QrCode, Trash2 } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { dateTime, timeOnly, weekday } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { set, toast } from '../../store.ts';
import { Button, CopyLine, Dialog, Field, IconButton } from '../../ui/kit.tsx';
import { SHARE, type Info, type Share } from './api.ts';
import { Choice, copy, fail } from './bits.tsx';
import { device } from './index.ts';

const { terminal, desktop, files, http, https } = SHARE;
/* Links that let someone without an account in. The kinds, times and consent bits are MeshCentral's. */
type Kind = { id: string; label: string; what: number; viewOnly?: boolean };
function kinds(i: Info): Kind[] {
  // A guest always comes through the agent. The tabs of this page can also be there because of Intel AMT.
  const d = i.can.desktop && !i.may.noDesktop,
    t = i.can.terminal && !i.may.noTerminal,
    f = i.can.files && !i.may.noFiles,
    full = d && !i.may.onlyView;
  return [
    ...(full ? [{ id: 'd', label: 'Desktop', what: desktop }] : []),
    ...(d ? [{ id: 'v', label: 'Desktop, view only', what: desktop, viewOnly: true }] : []),
    ...(t ? [{ id: 't', label: 'Terminal', what: terminal }] : []),
    ...(f ? [{ id: 'f', label: 'Files', what: files }] : []),
    ...(full && f ? [{ id: 'df', label: 'Desktop and files', what: desktop | files }] : []),
    ...(t && f ? [{ id: 'tf', label: 'Terminal and files', what: terminal | files }] : []),
    ...(full && t && f ? [{ id: 'dtf', label: 'Desktop, terminal and files', what: desktop | terminal | files }] : []),
    ...(i.may.relay
      ? [
          { id: 'h', label: 'Web page on the device, HTTP', what: http },
          { id: 's', label: 'Web page on the device, HTTPS', what: https },
        ]
      : []),
  ];
}
const times: [number, string][] = [
  [1, '1 minute'],
  [5, '5 minutes'],
  [10, '10 minutes'],
  [15, '15 minutes'],
  [30, '30 minutes'],
  [45, '45 minutes'],
  [60, '1 hour'],
  [120, '2 hours'],
  [240, '4 hours'],
  [480, '8 hours'],
  [720, '12 hours'],
  [960, '16 hours'],
  [1440, '1 day'],
  [2880, '2 days'],
  [5760, '4 days'],
  [0, 'No end'],
];
const within = (max?: number) => times.filter(([m]) => max === undefined || (m > 0 && m <= max));
const long = (m: number) => times.find(t => t[0] === m)?.[1] ?? `${m} minutes`;
/** The value of a date and time field, in local time. */
const field = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
/** 0 tell, 1 ask, 2 nothing. */
const consentBits = (what: number, ask: number) =>
  ask === 2
    ? 0
    : (what & terminal ? 2 | (ask ? 0x10 : 0) : 0) |
      (what & desktop ? 0x41 | (ask ? 8 : 0) : 0) |
      (what & files ? 4 | (ask ? 0x20 : 0) : 0);

export function shareWords(s: Share): string {
  const parts = [
    s.what & desktop && (s.viewOnly ? 'desktop, view only' : 'desktop'),
    s.what & terminal && 'terminal',
    s.what & files && 'files',
    s.what & http && `web page on port ${s.port ?? 80}`,
    s.what & https && `secure web page on port ${s.port ?? 443}`,
  ]
    .filter(Boolean)
    .join(', ');
  return parts.replace(/^./, c => c.toUpperCase());
}
export function shareTime(s: Share): string {
  if (s.repeat && s.start) {
    return `${s.repeat === 1 ? 'Every day' : `Every ${weekday(s.start, 'long')}`} at ${timeOnly(s.start)}, for ${long(s.minutes ?? 0)}`;
  }
  if (!s.end) return 'No end';
  return s.start && s.start > Date.now() ? `${dateTime(s.start)} to ${dateTime(s.end)}` : `Until ${dateTime(s.end)}`;
}
const asks = (s: Share) =>
  s.what & (http | https)
    ? ''
    : s.consent & 0x38
      ? 'The user is asked first'
      : s.consent & 7
        ? 'The user is told'
        : 'The user is not told';

export function Code({ text }: { text: string }) {
  const [rows, setRows] = useState<boolean[][]>(),
    [bad, setBad] = useState('');
  useEffect(() => {
    let on = true;
    device.qr(text).then(
      r => {
        if (on) setRows(r);
      },
      (e: Error) => {
        if (on) setBad(e.message);
      },
    );
    return () => {
      on = false;
    };
  }, [text]);
  if (bad) return <p className="muted">{bad}</p>;
  if (!rows) return <span className="spinner" />;
  const n = rows.length + 8;
  return (
    <svg
      className="device-code"
      viewBox={`-4 -4 ${n} ${n}`}
      role="img"
      aria-label="QR code for the link"
      shapeRendering="crispEdges"
    >
      <rect x={-4} y={-4} width={n} height={n} fill="#fff" />
      {rows.flatMap((r, y) =>
        r.map((on, x) => on && <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#000" />),
      )}
    </svg>
  );
}

export function ShareDialog({ d }: { d: Device }) {
  const [i] = useState(() => device.info(d.id)!),
    place = device.place(),
    options = kinds(i);
  const [list, setList] = useState<Share[]>(),
    [bad, setBad] = useState(''),
    [view, setView] = useState<'list' | 'new' | { url: string; guest: string } | { remove: Share }>();
  const [guest, setGuest] = useState(''),
    [kind, setKind] = useState(options[0]?.id ?? ''),
    [when, setWhen] = useState<0 | 1 | 2 | 3>(0),
    [minutes, setMinutes] = useState(
      () => within(place.shareMax).find(t => t[0] === 60)?.[0] ?? within(place.shareMax)[0]?.[0] ?? 1,
    ),
    [ask, setAsk] = useState(1),
    [port, setPort] = useState('80');
  const [start, setStart] = useState(() => field(Date.now())),
    [end, setEnd] = useState(() => field(Date.now() + 86400000));
  const load = () =>
    device.shares(d.id).then(
      l => {
        setList(l);
        setBad('');
        setView(v => v ?? (l.length ? 'list' : 'new'));
      },
      (e: Error) => {
        setBad(e.message);
        setView(v => v ?? 'new');
      },
    );
  useEffect(() => {
    void load();
    return device.watchShares(d.id, () => void load());
  }, [d.id]);
  const pick = options.find(k => k.id === kind),
    web = !!pick && (pick.what & (http | https)) !== 0,
    mode = web ? 0 : when,
    title = `Share ${d.name}`;
  const back = <IconButton icon={ArrowLeft} label="Back to the list" onClick={() => setView('list')} />;
  if (!view)
    return (
      <Dialog key="wait" title={title}>
        <span className="spinner" />
      </Dialog>
    );

  if (view === 'new')
    return (
      <Dialog
        key="new"
        title={title}
        ok={pick ? 'Create link' : undefined}
        onOk={async () => {
          if (!guest.trim()) fail('Say who the link is for');
          if (!pick) return;
          const from = Date.parse(start),
            to = Date.parse(end),
            p = Number(port);
          if (web && (!Number.isInteger(p) || p < 1 || p > 65535)) fail('The port is a number from 1 to 65535');
          if (mode && !from) fail('Choose when it starts');
          if (mode === 1 && !(to > from)) fail('The end has to be after the start');
          const url = await device.share(d.id, {
            guest: guest.trim(),
            what: pick.what,
            viewOnly: !!pick.viewOnly,
            consent: consentBits(pick.what, i.can.desktop ? ask : 0),
            ...(web ? { port: p } : {}),
            ...(mode === 0
              ? { minutes }
              : mode === 1
                ? { start: from, end: to }
                : { start: from, minutes, repeat: (mode - 1) as 1 | 2 }),
          });
          void load();
          setView({ url, guest: guest.trim() });
          return false;
        }}
      >
        {!!list?.length && (
          <div className="row">
            {back}
            <h3>New link</h3>
          </div>
        )}
        <p className="muted">Someone without an account can reach this device through the link for a limited time.</p>
        {bad && (
          <p className="failed" role="alert">
            {bad}
          </p>
        )}
        {!pick ? (
          <p>Nothing on this device can be shared right now.</p>
        ) : (
          <>
            <Field label="Who is it for">
              <input
                autoFocus
                maxLength={128}
                value={guest}
                onChange={e => setGuest(e.target.value)}
                placeholder="A name you recognise later"
              />
            </Field>
            <div className="two">
              <Choice
                label="Access"
                value={kind}
                onChange={k => {
                  setKind(k);
                  setPort(k === 's' ? String(i.web.https) : String(i.web.http));
                }}
                options={options.map(k => [k.id, k.label] as const)}
              />
              {web ? (
                <Field label="Port">
                  <input inputMode="numeric" value={port} onChange={e => setPort(e.target.value)} />
                </Field>
              ) : (
                i.can.desktop && (
                  <Choice
                    label="The user of the device"
                    value={ask}
                    onChange={setAsk}
                    options={[
                      [1, 'Is asked first'],
                      [0, 'Is told'],
                      [2, 'Is not told'],
                    ]}
                  />
                )
              )}
            </div>
            <div className="two">
              {!web && (
                <Choice
                  label="Valid"
                  value={when}
                  onChange={w => {
                    setWhen(w);
                    if (w >= 2 && (minutes === 0 || minutes > 720)) setMinutes(60);
                  }}
                  options={[
                    [0, 'From now'],
                    [1, 'Between two times'],
                    [2, 'Every day'],
                    [3, 'Every week'],
                  ]}
                />
              )}
              {mode !== 0 && (
                <Field label={mode === 1 ? 'Start' : 'First start'}>
                  <input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} />
                </Field>
              )}
              {mode === 1 && (
                <Field label="End">
                  <input type="datetime-local" value={end} min={start} onChange={e => setEnd(e.target.value)} />
                </Field>
              )}
              {mode !== 1 && (
                <Choice
                  label={mode ? 'Each time for' : 'For'}
                  value={minutes}
                  onChange={setMinutes}
                  options={within(place.shareMax).filter(t => !mode || (t[0] > 0 && t[0] <= 720))}
                />
              )}
            </div>
            {place.shareMax && mode === 1 && (
              <p className="muted">This server ends guest access after {long(place.shareMax)}.</p>
            )}
          </>
        )}
      </Dialog>
    );
  if (typeof view === 'object' && 'url' in view)
    return (
      <Dialog key="made" title={title}>
        <div className="row">
          {back}
          <h3>Link for {view.guest}</h3>
        </div>
        <CopyLine text={view.url} />
        <Code text={view.url} />
        <p className="muted">Anyone who has this link can use it until it ends or you remove it.</p>
        {!LIVE && (
          <div>
            <Button
              onClick={() => {
                location.hash = `guest-${d.id}`;
                set({ dialog: null });
              }}
            >
              See what the guest sees
            </Button>
          </div>
        )}
      </Dialog>
    );
  if (typeof view === 'object')
    return (
      <Dialog
        key="remove"
        title={title}
        danger
        ok="Remove"
        onOk={async () => {
          await device.unshare(d.id, view.remove.id);
          toast('Link removed', 'ok');
          await load();
          setView('list');
          return false;
        }}
      >
        <p>
          The link for {view.remove.guest || 'this guest'} stops working right away
          {view.remove.own ? '. It was made on the device itself' : ''}.
        </p>
      </Dialog>
    );
  return (
    <Dialog key="list" title={title}>
      {bad && (
        <p className="failed" role="alert">
          {bad}
        </p>
      )}
      <ul className="device-shares">
        {list?.map(s => (
          <li key={s.id}>
            <div>
              <b>{s.guest || 'Guest'}</b>
              <span>{shareWords(s)}</span>
              <small>{[shareTime(s), asks(s), s.own && 'made on the device'].filter(Boolean).join('. ')}</small>
            </div>
            {s.url && (
              <>
                <IconButton
                  icon={Copy}
                  label={`Copy the link for ${s.guest}`}
                  onClick={() => void copy(s.url!, 'Link copied')}
                />
                <IconButton
                  icon={QrCode}
                  label={`Show the QR code for ${s.guest}`}
                  onClick={() => setView({ url: s.url!, guest: s.guest })}
                />
              </>
            )}
            <IconButton icon={Trash2} label={`Remove the link for ${s.guest}`} onClick={() => setView({ remove: s })} />
          </li>
        ))}
      </ul>
      {list && !list.length && <p className="muted">Nobody has a link to this device.</p>}
      <div>
        <Button icon={Plus} onClick={() => setView('new')}>
          New link
        </Button>
      </div>
    </Dialog>
  );
}
