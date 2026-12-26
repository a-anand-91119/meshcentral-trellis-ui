import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarX, Eye, Link2Off, ServerOff } from 'lucide-react';
import type { Device, Os } from '../../data/types.ts';
import { setDates } from '../../format.ts';
import { base } from '../../live/api.ts';
import type { FetchedPage } from '../../live/door.ts';
import { guests } from '../../live/relay.ts';
import { LIVE } from '../../mode.ts';
import { disconnect, get, go, set, useStore } from '../../store.ts';
import { Button, Tabs, Tag } from '../../ui/kit.tsx';
import { Desktop } from '../../viewers/desktop.tsx';
import { Files } from '../../viewers/files.tsx';
import { Terminal } from '../../viewers/later.tsx';
import { serverTitle, useBrand } from '../brand/brand.ts';
import { BrandFooter, Mark } from '../brand/logo.tsx';
import { Say } from './message.tsx';
import { Loading, Note, Overlays, Shell, useTitle } from './shell.tsx';
import { forgetPage, hidden, learnName, query, serverPage } from './source.ts';

type Tool = 'desktop' | 'terminal' | 'files';
const names: Record<Tool, string> = { desktop: 'Desktop', terminal: 'Terminal', files: 'Files' };
interface Shared {
  d: Device;
  tools: Tool[];
  viewOnly: boolean;
  until?: number;
  hide?: number;
}

/** "58 min", "3 h 20 min", "2 d 4 h" and, near the end, "4 min 20 s". */
function left(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)),
    m = Math.floor(s / 60),
    h = Math.floor(m / 60),
    d = Math.floor(h / 24);
  return d
    ? `${d} d ${h % 24} h`
    : h
      ? `${h} h ${m % 60} min`
      : m >= 5
        ? `${m} min`
        : m
          ? `${m} min ${s % 60} s`
          : `${s} s`;
}
/** The clock only ticks often near the end. */
function useLeft(until?: number) {
  const [now, setNow] = useState(Date.now()),
    ms = until === undefined ? Infinity : until - now;
  useEffect(() => {
    if (until === undefined || ms <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), Math.min(ms, ms > 330000 ? 20000 : 1000));
    return () => clearTimeout(t);
  }, [until, now]);
  return ms;
}

function Tools({ s, onLeave }: { s: Shared; onLeave?: () => void }) {
  const wish = query().get('tab') as Tool | null,
    [tab, setTab] = useState<Tool>(wish && s.tools.includes(wish) ? wish : s.tools[0]),
    ms = useLeft(s.until),
    { guest } = useBrand(),
    sessions = useStore(x => x.sessions[s.d.id]);
  useTitle(s.d.name);
  return (
    <main className="guest">
      {!((s.hide ?? 0) & 1) && (
        <header>
          <Mark size={24} />
          <div className="grow">
            <b className="clip">{s.d.name}</b>
            <small className="clip">
              {s.until === undefined ? 'Shared with you' : `Shared with you for ${left(ms)}`}
            </small>
          </div>
          {s.viewOnly && s.tools.includes('desktop') && (
            <Tag>
              <Eye size={13} aria-hidden />
              View only
            </Tag>
          )}
          {onLeave && (
            <Button icon={ArrowLeft} onClick={onLeave}>
              Leave guest view
            </Button>
          )}
        </header>
      )}
      {guest?.text && <p className="guest-text">{guest.text}</p>}
      {ms < 300000 && ms > 0 && (
        <p className="guest-text warn" role="status">
          Your access ends in {left(ms)}. Save your work.
        </p>
      )}
      {s.tools.length > 1 && (
        <Tabs
          label="Shared tools"
          value={tab}
          onChange={t => setTab(t as Tool)}
          tabs={s.tools.map(id => ({ id, label: names[id], live: !!sessions?.[id] }))}
        />
      )}
      {/* Each tool stays open while another one is in front. */}
      {s.tools.map(t => (
        <div className="pane" key={t} hidden={t !== tab}>
          {t === 'desktop' ? (
            <Desktop d={s.d} guest viewOnly={s.viewOnly} />
          ) : t === 'terminal' ? (
            <Terminal d={s.d} guest />
          ) : (
            <Files d={s.d} guest />
          )}
        </div>
      ))}
    </main>
  );
}

/** Sample mode's look at the guest view from the account menu and the share dialog. */
export function Guest({ d }: { d: Device }) {
  const [until] = useState(() => Date.now() + 58 * 60000);
  return (
    <Tools
      s={{ d, tools: ['desktop', 'terminal', 'files'], viewOnly: false, until }}
      onLeave={() => go(`device-${d.id}-desktop`)}
    />
  );
}

/** The device behind a link. There is only one, and the original page does not say its id, so it gets a name of our own. */
const ID = 'shared';
/** Ends every session of this guest and forgets the pass that opened them. */
function leave() {
  for (const t of Object.keys(names) as Tool[]) if (get().sessions[ID]?.[t]) disconnect(ID, t);
  guests.clear();
  forgetPage();
}

/* The server's page names the agent by number. These are the numbers its own page knows. */
const osOf = (a: number): Os =>
  [1, 2, 3, 4, 21, 22, 34, 42, 43].includes(a)
    ? 'windows'
    : [11, 16, 29, 10005].includes(a)
      ? 'mac'
      : a === 14
        ? 'android'
        : 'linux';
const field = (p: FetchedPage, name: string) =>
  p.vars[name] ?? new RegExp(`\\b${name}\\s*[:=]\\s*(?:parseInt\\()?['"]([^'"\\n]*)['"]`).exec(p.html)?.[1] ?? '';
/** Our own view of the page (server/views/sharing) has a line for it. The original one only has it inside a question about Macs and Windows. */
const agentOf = (p: FetchedPage) =>
  Number(field(p, 'agentId') || /\[[\d, ]+\]\.indexOf\(parseInt\('(\d+)'\)\)/.exec(p.html)?.[1]);
type Why = { say: number } | 'gone' | 'down';
function read(p: FetchedPage): Shared | Why {
  if (p.vars.title) serverTitle(p.vars.title);
  const auth = field(p, 'authCookie');
  if (!auth) {
    const id = Number(p.vars.msgid);
    return id ? { say: id } : p.status >= 500 ? 'down' : 'gone';
  }
  const viewOnly = field(p, 'viewOnly') === '1',
    bits = Number(field(p, 'features')) || 0,
    until = Number(field(p, 'expire')) || undefined;
  guests.set(ID, { auth, viewOnly, fine: (Number(field(p, 'features2')) & 1) === 1 });
  const os = osOf(agentOf(p)),
    tools = (
      [
        ['desktop', 2],
        ['terminal', 1],
        ['files', 4],
      ] as [Tool, number][]
    )
      .filter(([, b]) => bits & b)
      .map(([t]) => t);
  if (!tools.length) return 'gone';
  return {
    tools,
    viewOnly,
    until,
    hide: hidden(p.vars),
    d: {
      id: ID,
      name: p.vars.nodeName || 'Shared device',
      group: '',
      os,
      osName: { windows: 'Windows', mac: 'macOS', android: 'Android', linux: 'Linux' }[os],
      desc: '',
      online: true,
      seen: 0,
      users: [],
      ip: '',
      publicIp: '',
      mac: '',
      tags: [],
      antivirus: 'n/a',
      firewall: 'n/a',
      updates: 'n/a',
      disks: [],
      watchers: [],
    },
  };
}

/** The page behind a guest link. No account and no navigation, only the tools the link gives. */
export function GuestPage() {
  useState(() => {
    const locale = query().get('locale');
    if (locale) setDates({ locale });
  });
  const [s, setS] = useState<Shared | Why>(),
    over = useRef(false),
    had = useRef(0);
  const shared = typeof s === 'object' && 'd' in s ? s : undefined,
    on = !!shared,
    until = shared?.until,
    live = useStore(x => Object.keys(x.sessions[shared?.d.id ?? ''] ?? {}).length);
  const stop = (why: Why) => {
    over.current = true;
    leave();
    setS(why);
  };
  /** Asks again whether the link still works, and takes a fresh pass for the next connection. */
  const check = () =>
    serverPage('sharing', {}).then(
      p => {
        if (over.current) return;
        const r = read(p);
        if (r !== 'down' && !(typeof r === 'object' && 'd' in r)) stop(r === 'gone' ? { say: 12 } : r);
      },
      () => undefined,
    );
  useEffect(() => {
    if (!LIVE) {
      const d = get().devices.find(x => x.id === 'n1')!;
      setS(
        query().get('state') === 'expired'
          ? { say: 12 }
          : {
              d,
              tools: ['desktop', 'terminal', 'files'],
              viewOnly: query().has('view'),
              until: Date.now() + 58 * 60000,
            },
      );
      return;
    }
    serverPage('sharing', undefined).then(
      async p => {
        // A shared web page lives on another address. The server sends the browser there.
        if (p.status === 0 || new URL(p.url || base).origin !== new URL(base).origin) {
          location.replace(new URL('sharing?' + query(), base));
          return;
        }
        const r = read(p);
        if (r === 'gone') await learnName();
        if (typeof r === 'object' && 'd' in r) set({ devices: [r.d] });
        setS(r);
      },
      () => {
        if (query().get('c')) location.replace(new URL('sharing?' + query(), base));
        else setS('down');
      },
    );
  }, []);
  useEffect(() => {
    if (!LIVE || !on) return;
    const t = setInterval(() => void check(), 30 * 60000);
    return () => clearInterval(t);
  }, [on]);
  useEffect(() => {
    if (LIVE && had.current && !live && !over.current) void check();
    had.current = live;
  }, [live]);
  // Worked out again at least every ten minutes. A single timer cannot wait longer than 24.8 days, and stands still while the computer sleeps.
  useEffect(() => {
    if (!until) return;
    let t = 0;
    const wait = () => {
      const ms = until - Date.now();
      if (ms <= 0) stop({ say: 12 });
      else t = window.setTimeout(wait, Math.min(ms, 600000));
    };
    wait();
    return () => clearTimeout(t);
  }, [until]);
  useEffect(() => {
    if (!LIVE) return;
    const bye = () => {
        over.current = true;
        leave();
      },
      back = (e: PageTransitionEvent) => {
        if (e.persisted) location.reload();
      };
    addEventListener('pagehide', bye);
    addEventListener('pageshow', back);
    return () => {
      removeEventListener('pagehide', bye);
      removeEventListener('pageshow', back);
    };
  }, []);
  if (!s) return <Loading />;
  if (typeof s === 'object' && 'd' in s)
    return (
      <div className="guest-page">
        <Tools s={s} />
        {!((s.hide ?? 0) & 4) && <BrandFooter />}
        <Overlays />
      </div>
    );
  if (s === 'down')
    return (
      <Shell title="No connection" centre>
        <Note icon={ServerOff} title="The server could not be reached" tone="warn">
          <p>Check your internet connection, then try again.</p>
          <Button kind="primary" onClick={() => location.reload()}>
            Try again
          </Button>
        </Note>
      </Shell>
    );
  if (s === 'gone')
    return (
      <Shell title="Shared device" centre>
        <Note icon={Link2Off} title="This link does not work" tone="warn">
          <p>Part of it may be missing, or it was withdrawn. Ask the person who sent it for a new one.</p>
        </Note>
      </Shell>
    );
  return (
    <Shell title="Shared device" centre>
      {s.say === 12 && over.current ? (
        <Note icon={CalendarX} title="Your access has ended">
          <p>The time is up or the link was withdrawn. Ask the person who shared the device if you need more time.</p>
        </Note>
      ) : (
        <Say id={s.say} one="" two="" />
      )}
    </Shell>
  );
}
