import { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Camera,
  ChevronDown,
  Circle,
  Clipboard,
  Eye,
  Globe,
  Keyboard,
  Lock,
  LockOpen,
  LogOut,
  Maximize,
  MessageSquare,
  Minus,
  Monitor,
  MoreHorizontal,
  MousePointer2,
  MousePointerClick,
  PanelRight,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScrollText,
  Send,
  Settings2,
  Share2,
  TriangleAlert,
  Unplug,
  UserRound,
  Users,
} from 'lucide-react';
import type { Device } from '../data/types.ts';
import { bytes, clock, dateTimeExact, plural } from '../format.ts';
import { askAgent } from '../live/api.ts';
import { raw, userOf, useRaw } from '../live/core.ts';
import type { DesktopLink } from '../live/desktop.ts';
import { save } from '../live/files.ts';
import { nodeId } from '../live/map.ts';
import { mayNow } from '../live/may.ts';
import { getPref, setPref, usePref } from '../live/prefs.ts';
import { desktopOf } from '../live/links.ts';
import { LiveScreen, useDesktop } from '../live/screen.tsx';
import { LIVE } from '../mode.ts';
import {
  canPower,
  NotifyDialog,
  OpenUrlDialog,
  PowerDialog,
  RunDialog,
  ShareDialog,
} from '../parts/device/actions.tsx';
import type { Seat } from '../parts/device/api.ts';
import { device, useInfo } from '../parts/device/index.ts';
import { useAsked } from '../parts/device/kept.ts';
import { pause } from '../parts/device/records.ts';
import { askSignOut, SessionsDialog } from '../parts/device/tools.tsx';
import { canChat } from '../parts/public/chat/rules.ts';
import { fileName, Recorder } from '../parts/record/recorder.ts';
import { connect, disconnect, openDialog, set, toast, useStore } from '../store.ts';
import { Button, Dialog, Facts, IconButton, type Item, Menu, Split, Tag, Toggle } from '../ui/kit.tsx';
import { useClipboardSync } from './clipboard.ts';
import { FullNotes, fullClass, useFull } from './full.tsx';
import {
  ClipboardDialog,
  DesktopSettings,
  DisplaysDialog,
  PhrasesDialog,
  ShortcutsDialog,
  TypeDialog,
} from './dialogs.tsx';
import { androidKeys, CAD, phrases, shortcuts, shortcutName } from './keys.ts';
import { isOther, others, OtherView } from './other.tsx';
import { deskPrefs, encodings } from './prefs.ts';
import { allowed } from './rights.ts';
import { RemoteScreen, sampleShot, screenSize } from './screen.tsx';
import { hasScreen, onScreen, plain, screenOf, whereIs, withAway } from './seats.ts';
import { Ended, isLocal, Offline, OtherWays } from './start.tsx';
import { useTimer } from './timer.ts';
import { Tools } from './tools.tsx';

/** Devices set to connect as soon as their desktop tab opens. */
const autoConnect = new Set<string>();
const fingers = matchMedia('(pointer: coarse)').matches;
/** Someone in the session, by the server's id: "user/domain/name", and for a guest also "/guest:" with the name in base64. */
function viewerName(user: string) {
  const [id, coded] = user.split('/guest:'),
    u = userOf(id);
  let guest = '';
  if (coded)
    try {
      guest = new TextDecoder().decode(Uint8Array.from(atob(coded), c => c.charCodeAt(0)));
    } catch {
      guest = 'a guest';
    }
  return guest ? `${guest} (guest)` : u.realname || u.name || id.split('/').pop() || user;
}
/** Who has the desktop of a device open, this account included. The second kind is shared by the server. */
const viewersOf = (id: string) => device.info(id)?.open.filter(s => s.kind === 'kvm' || s.kind === 'multidesk') ?? [];
/** A device has one picture for everybody. Whoever asks for another screen while it is open gets the old one, without a word. */
async function isFree(id: string, ms: number) {
  for (const end = Date.now() + ms; viewersOf(id).length; await pause(200)) if (Date.now() > end) return false;
  return true;
}
/** Saves what the browser recorded. The connection calls this itself when it ends, so nothing is lost. */
export const keepRecording = (what: string, name: string) => (b: Blob) => {
  save(fileName(what, name, 'mcrec'), b);
  toast('Recording saved to your downloads', 'ok');
};

export function Desktop({ d, guest, viewOnly }: { d: Device; guest?: boolean; viewOnly?: boolean }) {
  const session = useStore(s => s.sessions[d.id]?.desktop);
  if (session && isOther(session.method)) return <OtherView d={d} kind="desktop" method={session.method} />;
  return <AgentDesktop d={d} guest={guest} watching={viewOnly} />;
}

const seatLabel = (s: Seat) => s.user || (hasScreen(s) ? 'Nobody signed in' : `Session ${s.id}`);
/** In the order of MeshCentral's own setting. */
const views = ['fit', 1, 'fill'] as const;
function AgentDesktop({ d, guest, watching }: { d: Device; guest?: boolean; watching?: boolean }) {
  const session = useStore(s => s.sessions[d.id]?.desktop),
    open = session?.state === 'open',
    link = useDesktop(d.id),
    i = useInfo(d.id),
    may = guest ? undefined : i?.may;
  const view = useRef<HTMLDivElement>(null),
    a = useRaw(() => allowed(d, guest)),
    direct = guest ? [] : others(d, 'desktop');
  const viewOnly = watching || !a.input || !!session?.method.includes('view only'),
    inputOn = usePref('DeskControl', '1') === '1';
  /* The connection checks the same before it sends. */
  const now = mayNow(a, viewOnly, LIVE ? (link?.keyCaps ?? 0) : 2, inputOn),
    input = now.input;
  const trackpad = usePref('_deskTrackpad') === '1',
    [keyboard, setKeyboard] = useState(false);
  const [tools, setTools] = useState(false),
    [zoom, setZoom] = useState<number | 'fit' | 'fill'>(() => views[Number(getPref('deskAspectRatio'))] ?? 'fit'),
    [rotate, setRotate] = useState(0),
    [over, setOver] = useState(false);
  const [auto, setAuto] = useState(autoConnect.has(d.id)),
    [who, setWho] = useState<{
      method: string;
      now: 'asking' | 'pick' | 'silent' | 'taken' | 'moving';
      to?: Seat;
    } | null>(null),
    asked = useRef(0);
  /* Whose screen, on Windows. Null when the device did not say. The people without a screen take longer and are only asked for when somebody looks. */
  const seated = !guest && a.sessions,
    [screens, setScreens] = useState<Seat[] | null>(),
    people = useAsked<Seat[]>(d, 'people', () => device.seats(d.id), false),
    seats = withAway(screens ?? [], people.data),
    current = session && screenOf(session.method, screens ?? []);
  const look = async () => {
      const list = await device.screens(d.id);
      setScreens(list ?? null);
      return list;
    },
    lookAway = () => {
      if (!people.data) void people.ask();
    };
  useEffect(() => {
    if (open && seated) void look();
  }, [open, d.users.join()]);
  /* Only the sample device needs these. A real one tells its state itself. */
  const [fake, setFake] = useState({
      display: 1,
      locked: false,
      secure: false,
      held: false,
      wallpaper: true,
      typed: '',
      notice: '',
      recording: undefined as Recorder | undefined,
      ms: 24,
    }),
    pretend = (p: Partial<typeof fake>) => setFake(f => ({ ...f, ...p }));
  const sec = useTimer(open ? session?.since : undefined),
    mac = a.mac,
    phone = a.android;
  const recording = LIVE ? !!link?.recording : !!fake.recording,
    held = LIVE ? !!link?.remoteLocked : fake.held,
    prefs = deskPrefs(d.id),
    size = LIVE ? { w: link?.canvas.width ?? 0, h: link?.canvas.height ?? 0 } : screenSize(d);
  const displays = LIVE
      ? (link?.displays ?? [])
      : [
          { id: 1, label: 'Display 1', at: { x: 0, y: 0, w: 1280, h: 800 } },
          { id: 2, label: 'Display 2', at: { x: 1280, y: 80, w: 1080, h: 720 } },
          { id: 65535, label: 'All displays' },
        ],
    display = LIVE ? (link?.display ?? 0) : fake.display;

  const bars = useFull(view, open, {
    zoom,
    set: setZoom,
    width: rotate % 180 ? size.h : size.w,
    used: () => link?.usedHere(),
  });

  useEffect(() => {
    if (open) return;
    setTools(false);
    setKeyboard(false);
    setOver(false);
    pretend({ locked: false, secure: false, held: false, typed: '' });
  }, [open]);
  useEffect(() => {
    if (LIVE || !open) return;
    const t = setInterval(() => pretend({ ms: 18 + Math.round(Math.random() * 14) }), 2000);
    return () => clearInterval(t);
  }, [open]);
  useEffect(() => {
    if (LIVE || session) return;
    if (fake.recording) keepRecording('DesktopSession', d.name)(fake.recording.finish());
    pretend({ recording: undefined, held: false, locked: false, secure: false, typed: '', notice: '', display: 1 });
  }, [session]);
  useEffect(() => {
    if (!fake.notice) return;
    const t = setTimeout(() => pretend({ notice: '' }), 6000);
    return () => clearTimeout(t);
  }, [fake.notice]);
  useClipboardSync(
    d.id,
    LIVE && open && now.text && prefs.autoclipboard ? { out: a.clipOut, in: a.clipIn } : null,
    () => !!document.activeElement?.classList.contains('desk-keys') && !!view.current?.contains(document.activeElement),
  );

  /* Connecting. On Windows the person first picks whose session to see, when there are several. */
  const go = (method: string) => {
    setWho(null);
    connect(d.id, 'desktop', method);
  };
  const start = async (method: string) => {
    if ((!a.input || watching) && !method.includes('view only')) method += ', view only'; // what was asked for besides that stays
    if (!seated) return go(method);
    const turn = ++asked.current;
    setWho({ method, now: 'asking' });
    const list = await look();
    if (turn !== asked.current) return;
    if (!list) return setWho({ method, now: 'silent' });
    if (list.length < 2) return go(onScreen(method, list[0]));
    const free = await isFree(d.id, 1500); // an own session that has just ended takes a moment
    if (turn !== asked.current) return;
    setWho({ method, now: free ? 'pick' : 'taken', to: list.find(s => s.station === 'Console') ?? list[0] });
    if (free) lookAway();
  };
  /** Opens another screen of the device, or asks again which one. */
  const move = async (method: string, to?: Seat) => {
    const turn = ++asked.current;
    setWho({ method, now: 'moving', to });
    disconnect(d.id, 'desktop');
    const free = await isFree(d.id, 6000);
    if (turn !== asked.current) return;
    if (to && free) go(onScreen(method, to));
    else void start(method);
  };
  const cancel = () => {
    asked.current++;
    setWho(null);
  };
  useEffect(() => {
    if (autoConnect.has(d.id) && d.online && !session && a.desktop) void start('Agent');
    return () => {
      asked.current++;
    };
  }, []);
  const stop = () => disconnect(d.id, 'desktop');
  /** The agent locks the screen when the session closes, or does not, whatever the setting says. Only this session is closed, even if another one has begun by then. */
  const stopWith = (lock: boolean) => {
    if (!LIVE) return stop();
    const l = link;
    if (!l) return;
    l.lockOnClose(lock);
    setTimeout(() => {
      if (desktopOf(d.id) === l) stop();
    }, 200);
  };

  /** Afterwards this screen is gone, so the next one is asked for. */
  const signOut = (s: Seat) => {
    const method = plain(session!.method),
      turn = asked.current;
    askSignOut(d, s, async () => {
      await device.signOut(d.id, s);
      toast(`${s.user} is signed out`, 'ok');
      if (people.data) people.put({ at: people.at, data: people.data.filter(p => p.id !== s.id) });
      if (turn === asked.current) void move(method);
    });
  };

  /* Actions */
  const press = (k: number) => {
    if (LIVE) return link?.press(k);
    if (k === CAD) return pretend({ secure: true });
    if (shortcutName(k, mac).endsWith('Win + L')) return pretend({ locked: true });
    toast(`Sent ${shortcutName(k, mac)}`);
  };
  const type = (t: string) => (LIVE ? link?.type(t) : pretend({ typed: fake.typed + t }));
  const shot = () => {
    const c = LIVE ? link!.canvas : sampleShot(d);
    c.toBlob(b => {
      if (!b) return toast('The picture could not be saved', 'bad');
      save(fileName('Desktop', d.name, 'png'), b);
      toast('Screenshot saved to your downloads', 'ok');
    });
  };
  const record = async () => {
    if (LIVE) {
      if (!link) return;
      if (link.recording) link.keepRecord();
      else if (!(await link.record(d.name, keepRecording('DesktopSession', d.name))) && desktopOf(d.id) !== link)
        toast('The session ended before the recording began', 'bad');
      return;
    }
    if (fake.recording) {
      keepRecording('DesktopSession', d.name)(fake.recording.finish());
      return pretend({ recording: undefined });
    }
    const r = new Recorder(2, d.name);
    await r.picture(sampleShot(d));
    pretend({ recording: r });
  };
  const wallpaper = async () => {
    if (!LIVE) return pretend({ wallpaper: !fake.wallpaper });
    if (!now.full) return;
    try {
      const r = await askAgent(nodeId(d.id), 'deskBackground', { op: 1 }, 8000);
      toast(r.data === '' ? 'Wallpaper hidden' : 'Wallpaper shown', 'ok');
    } catch {
      toast('The device did not answer. It may not support this.', 'bad');
    }
  };
  const fullscreen = () => {
    const k = (navigator as { keyboard?: { lock?(): Promise<void> } }).keyboard;
    if (document.fullscreenElement) return void document.exitFullscreen();
    view.current!.requestFullscreen().then(
      () => k?.lock?.().catch(() => undefined),
      () => toast('This window does not allow full screen', 'bad'),
    );
  }; // with the lock, keys such as Alt and Tab reach the device
  const show = (id: number) => (LIVE ? link?.show(id) : pretend({ display: id }));
  const drop = async (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (/\.txt$/i.test(f.name) && now.text) return openDialog(<TypeDialog start={await f.text()} onSend={type} />);
    if (/\.agentconsole$/i.test(f.name) ? may?.shellConsole : /\.(bat|ps1|sh)$/i.test(f.name) && may?.run)
      return openDialog(<RunDialog ids={[d.id]} file={f} />);
    toast(
      may?.run
        ? `${now.text ? 'Drop a text file to type it, or a' : 'Drop a'} .bat, .ps1 or .sh script to run it`
        : now.text
          ? 'Only text files can be dropped here, to type them'
          : 'Nothing can be dropped here now',
    );
  };
  const nextView = () => {
    const i = zoom === 'fit' ? 1 : zoom === 1 ? 2 : 0;
    setZoom(views[i]);
    setPref('deskAspectRatio', String(i));
  };
  const zoomBy = (by: number) =>
    setZoom(z => Math.max(0.2, Math.min(4, Math.round(((typeof z === 'number' ? z : 0.8) + by) * 10) / 10)));

  if (!d.online && !session)
    return (
      <Offline d={d} what="connect" onWake={() => openDialog(<PowerDialog ids={[d.id]} />)}>
        <Ended id={d.id} kind="desktop" />
        <OtherWays d={d} kind="desktop" list={direct} />
      </Offline>
    );

  const details = () =>
    openDialog(
      <SessionDetails
        d={d}
        link={link}
        method={session?.method ?? ''}
        since={session?.since ?? Date.now()}
        size={size}
      />,
    );
  const here = Object.entries(link?.others ?? {}),
    alone = guest && here.filter(x => x[0].includes('/guest:')).length === 1; // a guest is not told which name is their own
  const watchers = LIVE
    ? here
        .filter(([u, n]) => !(alone && n === 1 && u.includes('/guest:')))
        .flatMap(([u, n]) =>
          u === raw.me._id ? (n > 1 ? [`you, ${n} times`] : []) : [viewerName(u) + (n > 1 ? `, ${n} times` : '')],
        )
    : d.watchers.filter(x => x.kind === 'desktop').map(x => x.user);
  const keyItems: Item[] = [
    ...(phone
      ? androidKeys.map(([label, k]): Item => ({
          label,
          run: () =>
            LIVE ? link?.tapKey(k) : label === 'Lock screen' ? pretend({ locked: true }) : toast(`Sent ${label}`),
        }))
      : shortcuts(mac).map((k): Item => ({ label: shortcutName(k, mac), run: () => press(k) }))),
    ...(phone
      ? []
      : ['line' as const, { label: 'Change this list', run: () => openDialog(<ShortcutsDialog mac={mac} />) }]),
  ];
  const ready = LIVE
      ? ((raw.server.preConfiguredRemoteInput as { name: string; value: string }[] | undefined) ?? [])
      : [],
    own = guest ? [] : phrases();
  const typeItems: Item[] = [
    { label: 'Type text', run: () => openDialog(<TypeDialog onSend={type} />) },
    ...(own.length ? [{ title: 'Saved text' }, ...own.map(p => ({ label: p.n, run: () => type(p.v) }))] : []),
    ...(ready.length
      ? [{ title: 'From the server' }, ...ready.map(p => ({ label: p.name, run: () => type(p.value) }))]
      : []),
    ...(guest ? [] : ['line' as const, { label: 'Change saved text', run: () => openDialog(<PhrasesDialog />) }]),
  ];
  const real = displays.filter(x => x.at);
  const shared = watchers.length > 0,
    seatItems: Item[] = [
      { title: shared ? 'Others are connected too, so this cannot be changed' : 'Whose screen' },
      ...(screens
        ? seats.map((s): Item => ({
            label: seatLabel(s),
            hint: whereIs(s),
            checked: s === current,
            disabled: s !== current && (shared || !hasScreen(s)),
            run: () => {
              if (s !== current) void move(plain(session!.method), s);
            },
          }))
        : [{ title: screens === null ? 'The user list did not arrive' : 'Looking for signed-in users' }]),
      ...(people.busy ? [{ title: 'Looking for people who are not connected' }] : []),
      'line',
      {
        label: 'Look again',
        icon: RefreshCw,
        run: () => {
          void look();
          void people.ask();
        },
      },
      ...(current?.station === 'Console' && now.combos
        ? [{ label: 'Switch user in Windows', hint: 'Ctrl + Alt + Del', icon: Users, run: () => press(CAD) }]
        : []),
      ...(current?.user && may?.run
        ? [
            'line' as const,
            { label: `Sign out ${current.user}`, icon: LogOut, danger: true, run: () => signOut(current) },
          ]
        : []),
    ];
  const displayItems: Item[] = [
    ...displays.map((x): Item => ({
      label: x.at ? `${x.label}, ${x.at.w} × ${x.at.h}` : x.label,
      checked: x.id === display,
      run: () => show(x.id),
    })),
    ...(real.length > 1
      ? [
          'line' as const,
          {
            label: 'Pick on a map',
            run: () => openDialog(<DisplaysDialog displays={displays} current={display} onPick={show} />),
          },
        ]
      : []),
  ];
  const groups: Item[][] = [
    [
      ...(a.lock && now.full
        ? [{ label: 'Lock device', icon: Lock, run: () => (LIVE ? link?.lockNow() : pretend({ locked: true })) }]
        : []),
      ...(may?.message
        ? [
            {
              label: 'Show a message',
              icon: Send,
              run: () => openDialog(<NotifyDialog ids={[d.id]} onSent={notice => pretend({ notice })} />),
            },
          ]
        : []),
      ...(may?.openUrl && now.full
        ? [{ label: 'Open a web address', icon: Globe, run: () => openDialog(<OpenUrlDialog d={d} />) }]
        : []),
      ...(may?.run || may?.shellConsole
        ? [{ label: 'Run commands', icon: ScrollText, run: () => openDialog(<RunDialog ids={[d.id]} />) }]
        : []),
      ...(may?.share
        ? [{ label: 'Share with a guest', icon: Share2, run: () => openDialog(<ShareDialog d={d} />) }]
        : []),
    ],
    [
      ...(a.wallpaper && now.full
        ? [
            LIVE
              ? { label: 'Show or hide wallpaper', run: () => void wallpaper() }
              : { label: 'Remote wallpaper', checked: fake.wallpaper, run: () => void wallpaper() },
          ]
        : []),
      ...(!now.full || phone
        ? []
        : [
            {
              label: 'Block mouse and keyboard at the device',
              checked: held,
              run: () => (LIVE ? link?.lockInput(!held) : pretend({ held: !held })),
            },
          ]),
      { label: 'Refresh picture', icon: RefreshCw, run: () => (LIVE ? link?.refresh() : toast('Picture refreshed')) },
    ],
    [
      { label: 'Rotate left', icon: RotateCcw, run: () => setRotate(rotate - 90) },
      { label: 'Rotate right', icon: RotateCw, run: () => setRotate(rotate + 90) },
    ],
    [
      { label: 'Session details', icon: Eye, run: details },
      ...(guest
        ? []
        : [{ label: 'Who is connected', icon: Users, run: () => openDialog(<SessionsDialog id={d.id} />) }]),
      ...(!guest && canPower([d.id])
        ? [{ label: 'Power', icon: Power, run: () => openDialog(<PowerDialog ids={[d.id]} />) }]
        : []),
    ],
  ];
  const more = groups.filter(g => g.length).flatMap((g, n): Item[] => (n ? ['line', ...g] : g));
  const consent: Item[] = [
    { title: 'Before connecting' },
    { label: 'Ask the user first', run: () => void start('Agent, consent') },
    { label: 'Ask first, show privacy bar', run: () => void start('Agent, consent and privacy bar') },
    { label: 'Show privacy bar', run: () => void start('Agent, privacy bar') },
    ...(a.input && !watching
      ? ['line' as const, { label: 'View only, send no input', run: () => void start('Agent, view only') }]
      : []),
  ];

  const idle = () => {
    if (session)
      return (
        <>
          <span className="spinner" />
          <h2>{session.note ? 'Waiting for the device' : 'Connecting'}</h2>
          <p role="status">
            {session.note ?? (a.ios ? 'Waiting for the user to start screen sharing' : `Reaching ${d.name}`)}
          </p>
          <Button onClick={stop}>Cancel</Button>
        </>
      );
    if (who?.now === 'pick')
      return (
        <>
          <Users size={24} aria-hidden />
          <h2>Whose screen?</h2>
          <p>{plural(seats.filter(s => s.user || !hasScreen(s)).length, 'person is', 'people are')} signed in.</p>
          <span className="select desk-who">
            <select
              aria-label="Whose screen"
              value={who.to?.id}
              onChange={e => setWho({ ...who, to: seats.find(s => s.id === Number(e.target.value)) })}
            >
              {seats.map(s => (
                <option key={s.id} value={s.id} disabled={!hasScreen(s)}>
                  {seatLabel(s)}, {whereIs(s)}
                </option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden />
          </span>
          {seats.some(s => !hasScreen(s)) && (
            <p>
              To reach somebody who is not connected, open the screen at the device and choose Switch user in Windows.
            </p>
          )}
          <div className="row">
            <Button onClick={cancel}>Cancel</Button>
            <Button kind="primary" onClick={() => go(onScreen(who.method, who.to))}>
              Connect
            </Button>
          </div>
        </>
      );
    if (who?.now === 'taken')
      return (
        <>
          <Users size={24} aria-hidden />
          <h2>Already connected: {[...new Set(viewersOf(d.id).map(s => s.name))].join(', ') || 'somebody'}</h2>
          <p>MeshCentral shows everybody the same screen of a device, so you will see the one that is open now.</p>
          <div className="row">
            <Button onClick={cancel}>Cancel</Button>
            <Button kind="primary" onClick={() => go(`${who.method}, joined`)}>
              Join
            </Button>
          </div>
        </>
      );
    if (who?.now === 'silent')
      return (
        <>
          <TriangleAlert size={24} aria-hidden />
          <h2>The user list did not arrive</h2>
          <p>{d.name} did not say who is signed in. You can still connect to the screen it shows now.</p>
          <div className="row">
            <Button icon={RefreshCw} onClick={() => void start(who.method)}>
              Look again
            </Button>
            <Button kind="primary" onClick={() => go(who.method)}>
              Connect anyway
            </Button>
          </div>
        </>
      );
    if (who)
      return (
        <>
          <span className="spinner" />
          <h2>{who.now === 'moving' && who.to ? `Switching to ${seatLabel(who.to)}` : 'Connecting'}</h2>
          <p>{who.now === 'moving' ? 'Closing the screen that was open' : 'Looking for signed-in users'}</p>
          <Button onClick={cancel}>Cancel</Button>
        </>
      );
    if (!a.desktop)
      return (
        <>
          <Monitor size={24} aria-hidden />
          <h2>{direct.length ? 'Connect to the desktop' : 'No desktop here'}</h2>
          <p>
            {direct.length
              ? isLocal(d)
                ? 'This device has no agent, so the connection goes to its own service.'
                : 'The agent desktop is not available to you here.'
              : 'The device or your permissions do not allow a desktop connection.'}
          </p>
          <Ended id={d.id} kind="desktop" />
          <OtherWays d={d} kind="desktop" list={direct} main />
        </>
      );
    return (
      <>
        <Monitor size={24} aria-hidden />
        <h2>Connect to the desktop</h2>
        <Ended id={d.id} kind="desktop" />
        <p>
          {d.users.length
            ? `${d.users.join(', ')} ${d.users.length > 1 ? 'are' : 'is'} signed in.`
            : guest
              ? 'The person at the device may have to allow it.'
              : 'Nobody is signed in on this device.'}
        </p>
        {guest ? (
          <Button kind="primary" icon={Play} onClick={() => void start('Agent')}>
            {viewOnly ? 'Connect, view only' : 'Connect'}
          </Button>
        ) : (
          <Split icon={Play} label="Connection options" onClick={() => void start('Agent')} items={consent}>
            {viewOnly ? 'Connect, view only' : 'Connect'}
          </Split>
        )}
        <OtherWays d={d} kind="desktop" list={direct} />
        {!guest && (
          <Toggle
            label="Connect automatically next time"
            value={auto}
            onChange={on => {
              setAuto(on);
              if (on) autoConnect.add(d.id);
              else autoConnect.delete(d.id);
            }}
          />
        )}
      </>
    );
  };

  const held1 = (m: 'ctrl' | 'shift' | 'alt', label: string) => (
    <Button
      kind="quiet"
      on={!!link?.sticky.has(m)}
      onClick={() => (LIVE ? link?.stick(m) : toast(`${label} is held in the live version`))}
    >
      {label}
    </Button>
  );
  return (
    <div className={`viewer desk ${fullClass(bars)}`} ref={view}>
      <FullNotes f={bars} zooms />
      {open && (
        <div className="vbar">
          {a.lock && now.full ? (
            <Split
              kind="plain"
              icon={Unplug}
              label="Disconnect options"
              onClick={stop}
              items={[
                { label: 'Lock, then disconnect', icon: Lock, run: () => stopWith(true) },
                { label: 'Disconnect without locking', icon: LockOpen, run: () => stopWith(false) },
              ]}
            >
              Disconnect
            </Split>
          ) : (
            <Button icon={Unplug} onClick={stop}>
              Disconnect
            </Button>
          )}
          {!guest && <Tag tone="live">{seated ? plain(session.method) : session.method}</Tag>}
          <span className="sep" />
          {seated && (
            <Menu
              label="Whose screen"
              items={seatItems}
              className="btn quiet"
              width={310}
              onOpen={() => {
                void look();
                lookAway();
              }}
            >
              <UserRound size={15} />
              <span className="wide-only">{current ? seatLabel(current).split('\\').pop() : 'Users'}</span>
            </Menu>
          )}
          {displays.length > 1 && (
            <Menu label="Display" items={displayItems} className="btn quiet">
              <Monitor size={15} />
              <span className="wide-only">{displays.find(x => x.id === display)?.label ?? 'Display'}</span>
            </Menu>
          )}
          {!viewOnly && (
            <>
              {(phone ? now.text : now.combos) && (
                <Menu label="Send keys" className="btn quiet" items={keyItems}>
                  <Keyboard size={15} />
                  <span className="wide-only">Keys</span>
                </Menu>
              )}
              {now.text && (
                <Menu label="Type text" className="btn quiet" items={typeItems}>
                  <AppWindow size={15} />
                  <span className="wide-only">Type</span>
                </Menu>
              )}
              {(a.clipIn || a.clipOut) && now.full && (
                <IconButton
                  icon={Clipboard}
                  label="Clipboard"
                  onClick={() =>
                    openDialog(
                      <ClipboardDialog
                        id={d.id}
                        out={a.clipOut}
                        back={a.clipIn}
                        brief={d.os === 'linux'}
                        onSent={t => {
                          if (!LIVE) type(t);
                        }}
                      />,
                    )
                  }
                />
              )}
              <IconButton
                icon={inputOn ? MousePointerClick : MousePointer2}
                on={inputOn}
                label={
                  inputOn
                    ? 'Mouse and keyboard are sent. Press to only look.'
                    : 'Only looking. Press to send mouse and keyboard.'
                }
                onClick={() => setPref('DeskControl', inputOn ? '0' : '1')}
              />
            </>
          )}
          <span className="sep" />
          {a.shots && (
            <>
              <IconButton icon={Camera} label="Save a screenshot" onClick={shot} />
              <IconButton
                icon={Circle}
                on={recording}
                className={recording ? 'rec' : ''}
                label={recording ? 'Stop recording' : 'Record this session'}
                onClick={() => void record()}
              />
            </>
          )}
          {!guest && canChat(d) && (
            <IconButton icon={MessageSquare} label="Chat with the user" onClick={() => set({ chat: d.id })} />
          )}
          <Menu label="Desktop actions" items={more} className="btn quiet icon" width={250}>
            <MoreHorizontal size={16} />
          </Menu>
          <span className="grow" />
          <span className="zoom">
            <IconButton icon={Minus} label="Zoom out" onClick={() => zoomBy(-0.2)} />
            <button
              type="button"
              className="btn quiet"
              onClick={nextView}
              title={
                zoom === 'fit' ? 'Show at full size' : zoom === 1 ? 'Stretch over the whole window' : 'Fit to window'
              }
            >
              {zoom === 'fit' ? 'Fit' : zoom === 'fill' ? 'Stretch' : Math.round(zoom * 100) + '%'}
            </button>
            <IconButton icon={Plus} label="Zoom in" onClick={() => zoomBy(0.2)} />
          </span>
          {a.tools && now.full && (
            <IconButton icon={PanelRight} on={tools} label="Processes and services" onClick={() => setTools(!tools)} />
          )}
          <IconButton
            icon={Settings2}
            label="Desktop settings"
            onClick={() =>
              openDialog(
                <DesktopSettings id={d.id} clipboard={(a.clipIn || a.clipOut) && now.full} lock={a.lock && now.full} />,
              )
            }
          />
          <IconButton icon={Maximize} label="Full screen" onClick={fullscreen} />
        </div>
      )}
      <div className="stage-row">
        <div
          className={`stage ${open ? '' : 'idle light'} ${over ? 'desk-over' : ''}`}
          onDragOver={e => {
            if (open && !viewOnly && e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setOver(true);
            }
          }}
          onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
          }}
          onDrop={e => {
            if (open && !viewOnly) void drop(e);
          }}
        >
          {!open ? (
            <div className="offcard">{idle()}</div>
          ) : LIVE ? (
            <LiveScreen
              id={d.id}
              input={input}
              zoom={zoom}
              rotate={rotate}
              touch={{ trackpad, keyboard }}
              onZoom={setZoom}
              onKeyboard={setKeyboard}
            />
          ) : (
            <RemoteScreen
              device={d}
              input={input}
              locked={fake.locked}
              wallpaper={fake.wallpaper}
              typed={fake.typed}
              notice={fake.notice}
              zoom={zoom}
              rotate={rotate}
              secure={fake.secure}
              onSecure={l => pretend({ secure: false, locked: l })}
            />
          )}
          {!LIVE && fake.locked && open && (
            <button type="button" className="btn unlock" onClick={() => pretend({ locked: false })}>
              <LockOpen size={15} />
              Unlock with sign-in
            </button>
          )}
        </div>
        {open && tools && a.tools && now.full && <Tools d={d} act={now.full} />}
      </div>
      {open && fingers && input && (
        <div className="desk-touch" role="group" aria-label="Touch controls" onPointerDown={e => e.preventDefault()}>
          <Button kind="quiet" icon={Keyboard} on={keyboard} onClick={() => setKeyboard(!keyboard)}>
            Keyboard
          </Button>
          <Button
            kind="quiet"
            icon={MousePointer2}
            on={trackpad}
            onClick={() => setPref('_deskTrackpad', trackpad ? null : '1')}
          >
            Trackpad
          </Button>
          <Button
            kind="quiet"
            on={!!link?.rightClicks}
            onClick={() => {
              if (link) {
                link.rightClicks = !link.rightClicks;
                link.changed();
              }
            }}
          >
            Right click
          </Button>
          {now.combos && !phone && (
            <>
              {held1('ctrl', 'Ctrl')}
              {held1('alt', mac ? 'Option' : 'Alt')}
              {held1('shift', 'Shift')}
            </>
          )}
          {(
            [
              ['Esc', 27],
              ['Tab', 9],
              ['Enter', 13],
              ['Backspace', 8],
              ['Left', 37],
              ['Up', 38],
              ['Down', 40],
              ['Right', 39],
              ['Del', 46],
            ] as const
          )
            .filter(k => now.text || k[1] === 13 || k[1] === 8)
            .map(([label, k]) => (
              <Button key={k} kind="quiet" onClick={() => (LIVE ? link?.tapKey(k) : toast(`Sent ${label}`))}>
                {label}
              </Button>
            ))}
        </div>
      )}
      {open && (
        <div className="vfoot num">
          <span>
            <i className="dot live" /> {clock(sec)}
          </span>
          {(LIVE ? !!link?.delay : true) && (
            <span title="Time for a message to reach the device and come back">{LIVE ? link?.delay : fake.ms} ms</span>
          )}
          {LIVE && link?.direct && <span className="wide-only">Direct connection</span>}
          <span className="wide-only">
            {size.w} × {size.h}
          </span>
          <span className="wide-only">
            {encodings.find(x => x[1] === prefs.agentencoding)?.[0] ?? 'JPEG'}, {prefs.quality}%
          </span>
          {watchers.length > 0 && (
            <span className="foot-names">
              <span className="clip" title={watchers.join('; ')}>
                Also here: {watchers.join('; ')}
              </span>
            </span>
          )}
          <span className="grow" />
          {recording && (
            <span className="recnote">
              <i className="dot bad" /> Recording
            </span>
          )}
          {link?.recorded && (
            <span className="recnote">
              <i className="dot bad" /> The server is recording
            </span>
          )}
          {!input && <span>View only</span>}
          {input && a.limited && <span>Letters and digits only</span>}
          {held && <span>Mouse and keyboard at the device are blocked</span>}
          {LIVE && !!link?.locks && (
            <span className="wide-only" title="Lock keys that are on at the device">
              {[
                [1, 'Num Lock'],
                [2, 'Scroll Lock'],
                [4, 'Caps Lock'],
              ]
                .filter(([bit]) => link.locks & Number(bit))
                .map(x => x[1])
                .join(', ')}{' '}
              on
            </span>
          )}
          {!LIVE && <span className="wide-only">Simulated picture</span>}
        </div>
      )}
    </div>
  );
}

function SessionDetails({
  d,
  link,
  method,
  since,
  size,
}: {
  d: Device;
  link?: DesktopLink;
  method: string;
  since: number;
  size: { w: number; h: number };
}) {
  const sec = useTimer(since),
    live = useDesktop(d.id),
    l = LIVE ? (live ?? link) : undefined,
    p = deskPrefs(d.id); // the timer also keeps the numbers fresh
  const here = Object.entries(l?.others ?? {});
  return (
    <Dialog title="Session details">
      <Facts
        rows={[
          ['Connected to', d.name],
          ['Method', method],
          ['Connected for', clock(sec)],
          ['Started', dateTimeExact(since)],
          ['Path', l?.direct ? 'Straight to the device (WebRTC)' : 'Through the server'],
          ['Round trip', l ? (l.delay ? `${l.delay} ms` : undefined) : '24 ms'],
          ['Screen', `${size.w} × ${size.h}`],
          [
            'Picture',
            `${encodings.find(x => x[1] === p.agentencoding)?.[0] ?? 'JPEG'}, quality ${p.quality}%, scaled to ${p.scaling / 10.24}%`,
          ],
          ['Received', l ? bytes(l.received) : '18.4 MB'],
          ['Sent', l ? bytes(l.sent) : '212 KB'],
          ['Recorded by the server', l ? (l.recorded ? 'Yes' : 'No') : 'No'],
          [
            'In this session',
            here.length > 1 || here[0]?.[1] > 1
              ? here.map(([u, n]) => viewerName(u) + (n > 1 ? `, ${n} times` : '')).join('; ')
              : undefined,
          ],
          ['Shared since', l?.sharedSince ? dateTimeExact(l.sharedSince) : undefined],
        ]}
      />
    </Dialog>
  );
}
