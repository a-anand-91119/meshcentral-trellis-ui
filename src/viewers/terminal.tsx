import { useEffect, useRef, useState } from 'react';
import { Terminal as Xterm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import {
  Circle,
  ClipboardPaste,
  Copy,
  Eraser,
  FileDown,
  Keyboard,
  Maximize,
  MoreHorizontal,
  Play,
  Settings2,
  SquareTerminal,
  Unplug,
  Users,
} from 'lucide-react';
import type { Device } from '../data/types.ts';
import { clock } from '../format.ts';
import { terminalOf } from '../live/links.ts';
import { nodeOf, raw, useRaw } from '../live/core.ts';
import { save } from '../live/files.ts';
import { getPrefJson, setPref, usePref } from '../live/prefs.ts';
import { images, useTerminal } from '../live/terminal-view.ts';
import { LIVE } from '../mode.ts';
import { PowerDialog } from '../parts/device/actions.tsx';
import { SessionsDialog } from '../parts/device/tools.tsx';
import { fileName, Recorder } from '../parts/record/recorder.ts';
import { connect, disconnect, openDialog, toast, useStore } from '../store.ts';
import { Button, Dialog, Field, IconButton, type Item, Menu, Select, Split, Tag, Toggle } from '../ui/kit.tsx';
import { Connecting } from '../ui/soon.tsx';
import { keepRecording } from './desktop.tsx';
import { isOther, others, OtherView } from './other.tsx';
import { allowed } from './rights.ts';
import { shell } from './shell.ts';
import { Ended, isLocal, Offline, OtherWays } from './start.tsx';
import { useTimer } from './timer.ts';
import { handsFree } from '../ui/leave.ts';

const sizes = ['Fit window', '80 × 25', '100 × 30'];
const keys: [string, string][] = [
  ['Backspace', '\x7f'],
  ['Delete', '\x1b[3~'],
  ['Up', '\x1b[A'],
  ['Down', '\x1b[B'],
  ['Left', '\x1b[D'],
  ['Right', '\x1b[C'],
  ['Home', '\x1b[H'],
  ['End', '\x1b[F'],
  ['Page up', '\x1b[5~'],
  ['Page down', '\x1b[6~'],
];
const fkeys: [string, string][] = [
  'OP',
  'OQ',
  'OR',
  'OS',
  '[15~',
  '[17~',
  '[18~',
  '[19~',
  '[20~',
  '[21~',
  '[23~',
  '[24~',
].map((c, i) => [`F${i + 1}`, '\x1b' + c]);
const ctrls: [string, string][] = Array.from({ length: 26 }, (_, i) => [
  `Ctrl-${String.fromCharCode(65 + i)}`,
  String.fromCharCode(i + 1),
]);
interface Look {
  font: number;
  keep: number;
  back: '^?' | '^H';
  select: boolean;
}
const standard: Look = { font: 13.5, keep: 5000, back: '^?', select: false },
  look = (): Look => ({ ...standard, ...getPrefJson<Partial<Look>>('_term', {}) });

/** The shells this server lets people open on this device. The first one is the normal one. */
function shells(d: Device): { list: string[]; ask: string[] } {
  const policy = LIVE ? (raw.server.shellPolicy as string | undefined) : undefined,
    forced = LIVE && d.os !== 'windows' ? (raw.server.linuxshell as string | undefined) : undefined,
    keep = (l: string[]) =>
      l.filter(x => !policy || x === 'Login shell' || (policy === 'user') === x.startsWith('User'));
  // MeshCentral's assistant for one Windows user has no shell of the system.
  if (LIVE && nodeOf(d.id).agent?.id === 34) return { list: keep(['User shell', 'User PowerShell']), ask: [] };
  if (d.os === 'windows') {
    const list = keep(['Admin shell', 'Admin PowerShell', 'User shell', 'User PowerShell']);
    return { list, ask: list };
  }
  const one = forced && { root: 'Root shell', user: 'User shell', login: 'Login shell' }[forced];
  return { list: one ? [one] : keep(['Root shell', 'User shell', 'Login shell']), ask: [] };
}

export function Terminal({ d, guest }: { d: Device; guest?: boolean }) {
  const session = useStore(s => s.sessions[d.id]?.terminal);
  if (session && isOther(session.method)) return <OtherView d={d} kind="terminal" method={session.method} />;
  return <AgentTerminal d={d} guest={guest} />;
}

function AgentTerminal({ d, guest }: { d: Device; guest?: boolean }) {
  const session = useStore(s => s.sessions[d.id]?.terminal),
    ready = session?.state === 'open',
    link = useTerminal(d.id);
  const host = useRef<HTMLDivElement>(null),
    view = useRef<HTMLDivElement>(null),
    feed = useRef<(s: string) => void>(() => {}),
    term = useRef<Xterm | null>(null),
    fit = useRef(() => {});
  const size = usePref('_termSize', sizes[0]),
    kept = usePref('_term'),
    [title, setTitle] = useState(''),
    [shape, setShape] = useState(''),
    [fake, setFake] = useState<Recorder>(),
    rec = useRef<Recorder>(undefined);
  rec.current = fake;
  const sec = useTimer(ready ? session?.since : undefined),
    a = useRaw(() => allowed(d, guest)),
    direct = guest ? [] : others(d, 'terminal'),
    recording = LIVE ? !!link?.recorder : !!fake;

  useEffect(() => {
    if (!session || !ready || !host.current) return;
    const box = host.current,
      l = look(),
      t = new Xterm({
        allowProposedApi: true,
        fontFamily: "'Geist Mono Variable', Menlo, monospace",
        fontSize: l.font,
        lineHeight: 1.25,
        scrollback: l.keep,
        cursorBlink: true,
        theme: {
          background: '#0e1011',
          foreground: '#dfe3e6',
          cursor: '#dfe3e6',
          green: '#45c186',
          blue: '#80a6ff',
          yellow: '#e3a642',
          selectionBackground: '#3a4044',
        },
      });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(box);
    term.current = t;
    setTitle('');
    setShape('');
    fit.current = () => {
      const m = /(\d+) × (\d+)/.exec(box.dataset.size ?? '');
      if (m) t.resize(+m[1], +m[2]);
      else if (box.clientWidth)
        try {
          f.fit();
        } catch {
          /* hidden */
        }
    };
    let seen = true;
    const ro = new ResizeObserver(() => {
        fit.current();
        const now = !!box.clientWidth;
        if (now && !seen && document.activeElement === document.body) t.focus();
        seen = now;
      }),
      stops: (() => void)[] = [
        () => ro.disconnect(),
        () => t.dispose(),
        () => {
          term.current = null;
        },
      ];
    ro.observe(box);
    t.onTitleChange(setTitle);
    t.onResize(x => setShape(`${x.cols} × ${x.rows}`));
    t.onSelectionChange(() => {
      if (look().select && t.hasSelection())
        void navigator.clipboard?.writeText(t.getSelection()).catch(() => undefined);
    });
    t.attachCustomKeyEventHandler(e => {
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyC') {
        if (e.type === 'keydown') copy();
        e.preventDefault();
        return false;
      } // as in other terminals, since Ctrl-C belongs to the shell
      if (e.code === 'Backspace' && look().back === '^H' && !e.ctrlKey && !e.altKey) {
        if (e.type === 'keydown') feed.current('\b');
        return false;
      }
      return true;
    });
    if (LIVE) {
      const l1 = terminalOf(d.id)!;
      t.onData(x => l1.send(x));
      t.onBinary(x => l1.send(x));
      t.onResize(x => l1.size(x.cols, x.rows));
      feed.current = x => {
        l1.send(x);
        t.focus();
      };
      fit.current();
      l1.size(t.cols, t.rows);
      setShape(`${t.cols} × ${t.rows}`);
      void images(t);
      const off = l1.attach(x => t.write(x));
      if (handsFree()) t.focus();
      return () => {
        off();
        stops.forEach(x => x());
      };
    }
    const sh = shell(d, session.method),
      past: string[] = [];
    let line = '',
      at = 0;
    const out = (s: string) => {
        t.write(s);
        rec.current?.data(new TextEncoder().encode(s));
      },
      swap = (s: string) => {
        out('\b \b'.repeat(line.length) + s);
        line = s;
      };
    const type = (data: string) => {
      if (data === '\x1b[A') {
        if (at > 0) swap(past[--at]);
        return;
      }
      if (data === '\x1b[B') {
        if (at < past.length) swap(past[++at] ?? '');
        return;
      }
      if (data.startsWith('\x1b')) return;
      for (const ch of data) {
        if (ch === '\r' || ch === '\n') {
          out('\r\n');
          if (/^(cls|clear)$/i.test(line.trim())) t.clear();
          else {
            const r = sh.run(line);
            if (r) out(r + '\r\n');
          }
          if (line.trim()) past.push(line);
          at = past.length;
          line = '';
          out(sh.prompt);
        } else if (ch === '\x7f' || ch === '\b') {
          if (line) {
            line = line.slice(0, -1);
            out('\b \b');
          }
        } else if (ch === '\x03') {
          out('^C\r\n' + sh.prompt);
          line = '';
        } else if (ch >= ' ') {
          line += ch;
          out(ch);
        }
      }
    };
    out(sh.hello + '\r\n' + sh.prompt);
    t.onData(type);
    feed.current = s => {
      type(s);
      t.focus();
    };
    fit.current();
    setShape(`${t.cols} × ${t.rows}`);
    if (handsFree()) t.focus();
    return () => stops.forEach(x => x());
  }, [ready, session?.since, d.id]);
  useEffect(() => {
    if (!session) setFake(undefined);
  }, [session]);
  useEffect(() => {
    const t = term.current,
      l = look();
    if (t) {
      t.options.fontSize = l.font;
      t.options.scrollback = l.keep;
    }
    if (host.current) host.current.dataset.size = size;
    fit.current();
  }, [size, kept, ready]);

  const text = () => {
    const b = term.current!.buffer.active,
      l: string[] = [];
    for (let i = 0; i < b.length; i++) {
      const x = b.getLine(i)!,
        s = x.translateToString(true);
      if (x.isWrapped && l.length) l[l.length - 1] += s;
      else l.push(s);
    }
    return l.join('\n').trimEnd() + '\n';
  };
  function copy() {
    const s = term.current?.getSelection();
    if (!s) return toast('Select some text first');
    Promise.resolve(navigator.clipboard?.writeText(s) ?? Promise.reject()).then(
      () => toast('Copied', 'ok'),
      () => toast('The browser did not allow copying', 'bad'),
    );
    term.current?.focus();
  }
  const record = () => {
    const shown = '\x1b[2J\x1b[H' + text().split('\n').slice(-term.current!.rows).join('\r\n').trimEnd();
    if (LIVE) {
      if (link?.recorder) link.keepRecord();
      else link?.record(d.name, shown, keepRecording('TerminalSession', d.name));
    } else if (fake) {
      keepRecording('TerminalSession', d.name)(fake.finish());
      setFake(undefined);
    } else {
      const r = new Recorder(1, d.name);
      r.note({ type: 'termsize', cols: term.current!.cols, rows: term.current!.rows });
      r.data(new TextEncoder().encode(shown));
      setFake(r);
    }
    term.current?.focus();
  };
  const open = (m: string) => connect(d.id, 'terminal', m),
    choice = shells(d),
    paste = () =>
      openDialog(
        <PasteDialog
          onSend={t => {
            term.current?.paste(t);
            setTimeout(() => term.current?.focus(), 60);
          }}
        />,
      );
  const send = (list: [string, string][]): Item[] =>
    list.map(([label, code]) => ({
      label,
      run: () => feed.current(label === 'Backspace' && look().back === '^H' ? '\b' : code),
    }));

  if (!d.online && !session)
    return (
      <Offline d={d} what="open a terminal" onWake={() => openDialog(<PowerDialog ids={[d.id]} />)}>
        <Ended id={d.id} kind="terminal" />
        <OtherWays d={d} kind="terminal" list={direct} />
      </Offline>
    );
  if (session && !ready) return <Connecting d={d} kind="terminal" />;
  const asRoot = d.os === 'windows' ? 'Admin shells run as SYSTEM.' : 'The root shell runs as root.',
    variants: Item[] = [
      ...choice.list.slice(1).map((m): Item => ({ label: m, run: () => open(m) })),
      ...(choice.ask.length
        ? [
            ...(choice.list.length > 1 ? ['line' as const] : []),
            { title: 'Ask the user first' },
            ...choice.ask.map((m): Item => ({ label: m, run: () => open(`${m}, consent`) })),
          ]
        : []),
    ];
  return (
    <div className="viewer" ref={view}>
      {session && (
        <div className="vbar">
          <Button icon={Unplug} onClick={() => disconnect(d.id, 'terminal')}>
            Disconnect
          </Button>
          {!guest && <Tag tone="live">{session.method}</Tag>}
          <span className="sep" />
          {[
            ['Ctrl-C', '\x03'],
            ['Ctrl-X', '\x18'],
            ['Tab', '\t'],
            ['Esc', '\x1b'],
          ].map(([l, v]) => (
            <Button key={l} kind="quiet" onClick={() => feed.current(v)}>
              {l}
            </Button>
          ))}
          <Menu label="Send a key" className="btn quiet" items={send(keys)}>
            <Keyboard size={15} />
            <span className="wide-only">Keys</span>
          </Menu>
          <Menu label="Send a Ctrl key" className="btn quiet" items={send(ctrls)}>
            Ctrl
          </Menu>
          <Menu label="Send a function key" className="btn quiet" items={send(fkeys)}>
            Fn
          </Menu>
          <span className="sep" />
          <IconButton icon={Copy} label="Copy selected text" onClick={copy} />
          <IconButton icon={ClipboardPaste} label="Paste text" onClick={paste} />
          {a.shots && (
            <IconButton
              icon={Circle}
              on={recording}
              className={recording ? 'rec' : ''}
              label={recording ? 'Stop recording' : 'Record this session'}
              onClick={record}
            />
          )}
          <Menu
            label="Terminal actions"
            className="btn quiet icon"
            width={230}
            items={[
              {
                label: 'Clear',
                icon: Eraser,
                run: () => {
                  term.current?.clear();
                  term.current?.focus();
                },
              },
              {
                label: 'Save the text to a file',
                icon: FileDown,
                run: () => save(fileName('Terminal', d.name, 'txt'), new Blob([text()], { type: 'text/plain' })),
              },
              ...(guest
                ? []
                : [
                    'line' as const,
                    { label: 'Who is connected', icon: Users, run: () => openDialog(<SessionsDialog id={d.id} />) },
                  ]),
            ]}
          >
            <MoreHorizontal size={16} />
          </Menu>
          <span className="grow" />
          <Menu
            label="Terminal size"
            className="btn quiet"
            align="right"
            items={sizes.map(s => ({
              label: s,
              checked: s === size,
              run: () => setPref('_termSize', s === sizes[0] ? null : s),
            }))}
          >
            {size}
          </Menu>
          <IconButton icon={Settings2} label="Terminal settings" onClick={() => openDialog(<TerminalSettings />)} />
          <IconButton
            icon={Maximize}
            label="Full screen"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else
                view.current!.requestFullscreen().then(
                  () => {
                    if (!matchMedia('(pointer: coarse)').matches) term.current?.focus();
                  },
                  () => toast('This window does not allow full screen', 'bad'),
                );
            }}
          />
        </div>
      )}
      {session ? (
        <div className="termbox">
          <div ref={host} data-size={size} />
        </div>
      ) : (
        <div className="stage idle dark">
          <div className="offcard">
            <SquareTerminal size={24} aria-hidden />
            {a.terminal && choice.list.length > 0 ? (
              <>
                <h2>Open a terminal</h2>
                <Ended id={d.id} kind="terminal" />
                {!guest && (
                  <p>
                    {choice.list.some(x => /^(Admin|Root)/.test(x))
                      ? asRoot
                      : 'Runs as the person who is signed in on the device.'}
                  </p>
                )}
                {variants.length && !guest ? (
                  <Split icon={Play} label="Shell options" onClick={() => open(choice.list[0])} items={variants}>
                    Connect
                  </Split>
                ) : (
                  <Button kind="primary" icon={Play} onClick={() => open(choice.list[0])}>
                    Connect
                  </Button>
                )}
                <OtherWays d={d} kind="terminal" list={direct} />
              </>
            ) : (
              <>
                <h2>{direct.length ? 'Open a terminal' : 'No terminal here'}</h2>
                <p>
                  {direct.length
                    ? isLocal(d)
                      ? 'This device has no agent, so the connection goes to its own service.'
                      : 'The agent terminal is not available to you here.'
                    : a.terminal
                      ? 'This server allows only administrator shells, and the agent on this device has none.'
                      : 'The device or your permissions do not allow a terminal.'}
                </p>
                <Ended id={d.id} kind="terminal" />
                <OtherWays d={d} kind="terminal" list={direct} main />
              </>
            )}
          </div>
        </div>
      )}
      {session && (
        <div className="vfoot num">
          <span>
            <i className="dot live" /> {clock(sec)}
          </span>
          {(LIVE ? !!link?.delay : true) && <span>{LIVE ? link?.delay : 21} ms</span>}
          <span className="wide-only">{shape}</span>
          {title && (
            <span className="clip term-title" title={title}>
              {title}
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
          {!LIVE && <span>Sample shell, type help</span>}
        </div>
      )}
    </div>
  );
}
function PasteDialog({ onSend }: { onSend: (t: string) => void }) {
  const [t, setT] = useState('');
  return (
    <Dialog title="Paste into terminal" ok="Paste" onOk={() => onSend(t)}>
      <textarea
        rows={5}
        autoFocus
        className="mono"
        value={t}
        onChange={e => setT(e.target.value)}
        aria-label="Text to paste"
      />
    </Dialog>
  );
}
function TerminalSettings() {
  const [l, setL] = useState(look),
    put = (p: Partial<Look>) => setL({ ...l, ...p });
  return (
    <Dialog
      title="Terminal settings"
      ok="Save"
      note="Kept in this browser"
      onOk={() => setPref('_term', JSON.stringify(l))}
    >
      <Field label="Text size">
        <Select
          value={`${l.font} px`}
          onChange={v => put({ font: parseFloat(v) })}
          options={[10, 11, 12, 13.5, 15, 17, 20, 24].map(n => `${n} px`)}
        />
      </Field>
      <Field label="Lines to keep">
        <Select
          value={String(l.keep)}
          onChange={v => put({ keep: Number(v) })}
          options={['1000', '5000', '20000', '100000']}
        />
      </Field>
      <Field label="Backspace key sends" hint="Change this if Backspace prints ^H or ^? in a program">
        <Select
          value={l.back === '^H' ? 'Ctrl-H' : 'Delete (^?)'}
          onChange={v => put({ back: v === 'Ctrl-H' ? '^H' : '^?' })}
          options={['Delete (^?)', 'Ctrl-H']}
        />
      </Field>
      <Toggle label="Copy text as soon as it is selected" value={l.select} onChange={v => put({ select: v })} />
    </Dialog>
  );
}
