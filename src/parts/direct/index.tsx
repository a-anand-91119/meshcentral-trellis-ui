import { useEffect, useRef, useState } from 'react';
import type { Terminal } from '@xterm/xterm';
import { Camera, Clipboard, ClipboardPaste, Keyboard, Maximize, RotateCw, Unplug } from 'lucide-react';
import { feature, useRaw } from '../../live/core.ts';
import { save } from '../../live/files.ts';
import { LIVE } from '../../mode.ts';
import { openDialog, toast, useStore } from '../../store.ts';
import { Button, Dialog, IconButton, Menu, Tag } from '../../ui/kit.tsx';
import { FullNotes, fullClass, useFull } from '../../viewers/full.tsx';
import { RemoteScreen, sampleShot } from '../../viewers/screen.tsx';
import { fileName } from '../record/recorder.ts';
import type { Connection, Files, Hooks, View } from './api.ts';
import { shortcuts } from './graphics.ts';
import { direct } from './service.ts';
import { handsFree } from '../../ui/leave.ts';
import { askOptions } from './settings.tsx';

export { canEditPorts, canRdp, canSftp, canSsh, canVnc, ports, savedCredentials } from './service.ts';
export { ForgetCredentialsDialog, PortsDialog } from './settings.tsx';

export const RdpView = (props: View) => <Viewer {...props} protocol="rdp" />;
export const VncView = (props: View) => <Viewer {...props} protocol="vnc" />;
export const SshView = (props: View) => <Viewer {...props} protocol="ssh" />;

export async function openSftp(d: View['d'], onEnd: View['onEnd']): Promise<Files | null> {
  const opts = await askOptions(d, 'sftp');
  if (!opts) return null;
  try {
    return await direct.files(d, opts, onEnd);
  } catch (error) {
    onEnd((error as Error).message);
    return null;
  }
}

function TextDialog({
  title,
  initial = '',
  send,
  readOnly,
}: {
  title: string;
  initial?: string;
  send(text: string): void;
  readOnly?: boolean;
}) {
  const [text, setText] = useState(initial);
  return (
    <Dialog title={title} ok={readOnly ? undefined : 'Send'} onOk={() => send(text)}>
      <textarea
        rows={6}
        autoFocus
        aria-label={title}
        value={text}
        readOnly={readOnly}
        onChange={e => setText(e.target.value)}
      />
      {initial && (
        <Button
          onClick={() => navigator.clipboard?.writeText(text).catch(() => toast('Select the text to copy it.', 'bad'))}
        >
          Copy to this computer
        </Button>
      )}
    </Dialog>
  );
}

const terminalKeys = {
  'Ctrl+C': '\x03',
  'Ctrl+D': '\x04',
  'Ctrl+Z': '\x1a',
  'Ctrl+X': '\x18',
  Esc: '\x1b',
  Tab: '\t',
  Backspace: '\x7f',
  Home: '\x1b[H',
  End: '\x1b[F',
  'Page up': '\x1b[5~',
  'Page down': '\x1b[6~',
  F1: '\x1bOP',
  F2: '\x1bOQ',
  F10: '\x1b[21~',
  F11: '\x1b[23~',
  F12: '\x1b[24~',
};

function Viewer({ d, protocol, onEnd }: View & { protocol: 'rdp' | 'vnc' | 'ssh' }) {
  const ssh = protocol === 'ssh',
    vnc = protocol === 'vnc';
  const root = useRef<HTMLDivElement>(null),
    host = useRef<HTMLDivElement>(null);
  const link = useRef<Connection | null>(null),
    terminal = useRef<Terminal | null>(null);
  const clipboard = useRef(''),
    auto = useRef(false),
    watching = useRef(false);
  const end = useRef(onEnd);
  end.current = onEnd;
  const [state, setState] = useState('Sign in'),
    [attempt, retry] = useState(0);
  const [fit, scale] = useState(true),
    [readOnly, view] = useState(false),
    [sample, show] = useState('');
  const [port, setPort] = useState(0),
    [fixed, setFixed] = useState(false),
    [slow, setSlow] = useState(false);
  const connected = state === 'Connected';
  useStore(s => s.rev);
  const rights = direct.access(d);
  const access = rights.available[protocol];
  const locked = rights.viewOnly || (vnc && rights.limited);
  const device = useRef(d);
  device.current = d;
  const restart = useRef<() => void>(() => {});

  useEffect(() => {
    if (!access) {
      end.current('This connection is no longer available.');
      return;
    }
    const controller = new AbortController(),
      { signal } = controller;
    const box = host.current!;
    let timer = 0,
      late = 0,
      resize = 0,
      poll = 0,
      observer: ResizeObserver | undefined,
      ready = false;
    const dispose = () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(late);
      clearTimeout(resize);
      clearInterval(poll);
      observer?.disconnect();
      terminal.current?.dispose();
      terminal.current = null;
      link.current?.close();
      link.current = null;
      clipboard.current = '';
      auto.current = false;
    };
    function finish(reason?: string) {
      if (signal.aborted) return;
      dispose();
      end.current(reason);
    }
    const active = () =>
      !signal.aborted &&
      document.hasFocus() &&
      !!box.offsetWidth &&
      !watching.current &&
      box.contains(document.activeElement);
    function blocked() {
      if (auto.current && !signal.aborted)
        toast('Clipboard access was blocked. Use the clipboard button instead.', 'bad');
      auto.current = false;
    }
    const hooks: Hooks = {
      end: finish,
      ready() {
        if (!signal.aborted) {
          ready = true;
          clearTimeout(timer);
          clearTimeout(late);
          setState('Connected');
          if (handsFree()) terminal.current?.focus();
          restart.current();
        }
      },
      output(text) {
        if (ssh) terminal.current?.write(text);
        else show(text);
      },
      clipboard(text) {
        clipboard.current = text;
        if (auto.current && active()) void navigator.clipboard.writeText(text).catch(blocked);
      },
    };
    async function start() {
      const deviceNow = device.current;
      setState('Sign in');
      setSlow(false);
      setFixed(false);
      scale(true);
      show('');
      const opts = await askOptions(deviceNow, protocol, signal);
      if (signal.aborted) return;
      if (!opts) {
        end.current();
        return;
      }
      setPort(opts.port);
      setState('Connecting');
      view(opts.viewOnly);
      watching.current = opts.viewOnly;
      // The server says nothing when the computer refuses the password. It just never connects.
      if (protocol === 'rdp') late = window.setTimeout(() => setSlow(true), 10000);
      timer = window.setTimeout(
        () =>
          finish(
            protocol === 'rdp'
              ? 'The computer did not let you in. Most often the username or password is wrong. Otherwise check the port.'
              : 'The connection timed out. Check the host and port.',
          ),
        40000,
      );
      if (ssh) {
        const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);
        if (signal.aborted) return;
        const t = new Terminal({
          fontSize: 14,
          fontFamily: "'Geist Mono Variable', monospace",
          cursorBlink: true,
          theme: { background: '#0e1011', foreground: '#dfe3e6' },
        });
        const fit = new FitAddon();
        terminal.current = t;
        t.loadAddon(fit);
        t.open(box);
        const size = () => ({ width: box.clientWidth, height: box.clientHeight, cols: t.cols, rows: t.rows });
        restart.current = () => {
          if (!box.clientWidth || !box.clientHeight || signal.aborted) return;
          if (!box.dataset.fixed) fit.fit();
          link.current?.resize?.(size());
        };
        delete box.dataset.fixed;
        fit.fit();
        link.current = direct.terminal(deviceNow, opts, size(), hooks);
        t.onData(data => link.current?.input(data));
        observer = new ResizeObserver(() => {
          clearTimeout(resize);
          resize = window.setTimeout(restart.current, 150);
        });
        observer.observe(box);
      } else {
        const conn = await direct.desktop(deviceNow, protocol, box, opts, hooks, signal);
        if (signal.aborted) {
          conn.close();
          return;
        }
        link.current = conn;
        auto.current = opts.auto && !!navigator.clipboard;
        if (auto.current)
          poll = window.setInterval(async () => {
            if (!ready || !auto.current || !active()) return;
            try {
              const text = await navigator.clipboard.readText();
              if (active() && text !== clipboard.current) {
                clipboard.current = text;
                conn.clipboard?.(text);
              }
            } catch {
              blocked();
            }
          }, 1000);
      }
    }
    void start().catch(e => finish(e.message));
    return dispose;
  }, [d.id, protocol, access, attempt, ssh]);

  useEffect(() => {
    if (ssh || !connected) return;
    if (locked) {
      watching.current = true;
      link.current?.viewOnly?.(true);
      view(true);
    }
    if (locked || rights.limited) auto.current = false;
  }, [locked, rights.limited, connected, ssh]);

  function toggleView() {
    watching.current = !readOnly;
    link.current?.viewOnly?.(!readOnly);
    view(!readOnly);
  }
  const shots = useRaw(() => !LIVE || !feature(0x0400, 2)),
    shot = () => {
      const c = LIVE ? link.current?.picture?.() : sampleShot(d);
      if (!c) return;
      c.toBlob(b => {
        if (!b) return toast('The picture could not be saved', 'bad');
        save(fileName('Desktop', d.name, 'png'), b);
        toast('Screenshot saved to your downloads', 'ok');
      });
    };
  const paste = () =>
    openDialog(
      <TextDialog
        title={ssh ? 'Paste into terminal' : 'Type text'}
        send={text => {
          if (ssh) {
            terminal.current?.paste(text);
            terminal.current?.focus();
          } else link.current?.input(text);
        }}
      />,
    );
  const bars = useFull(root, connected && !ssh);
  return (
    <div ref={root} className={`viewer direct-view ${fullClass(bars)}`}>
      <FullNotes f={bars} />
      <div className="vbar direct-bar">
        <Button icon={Unplug} onClick={() => end.current()}>
          Disconnect
        </Button>
        <Tag tone={connected ? 'live' : undefined}>
          {protocol.toUpperCase()}
          {port ? ' · ' + port : ''}
        </Tag>
        {connected && ssh && (
          <>
            <Menu
              label="Send a key"
              className="btn quiet"
              items={Object.entries(terminalKeys).map(([label, key]) => ({
                label,
                run() {
                  link.current?.input(key);
                  terminal.current?.focus();
                },
              }))}
            >
              <Keyboard size={16} /> Keys
            </Menu>
            <IconButton icon={RotateCw} label="Reconnect" onClick={() => retry(attempt + 1)} />
            <IconButton icon={ClipboardPaste} label="Paste text" onClick={paste} />
            <Button
              kind="quiet"
              on={fixed}
              onClick={() => {
                if (!fixed) {
                  host.current!.dataset.fixed = '1';
                  terminal.current?.resize(80, 25);
                } else delete host.current!.dataset.fixed;
                setFixed(!fixed);
                restart.current();
              }}
            >
              80 × 25
            </Button>
          </>
        )}
        {connected && !ssh && (
          <>
            {shots && <IconButton icon={Camera} label="Save a screenshot" onClick={shot} />}
            <Button
              kind="quiet"
              on={fit}
              onClick={() => {
                link.current?.scale?.(!fit);
                scale(!fit);
              }}
            >
              Fit
            </Button>
            {locked ? (
              <Tag>View only</Tag>
            ) : (
              <Button kind="quiet" on={readOnly} onClick={toggleView}>
                View only
              </Button>
            )}
            {!readOnly &&
              !rights.limited &&
              (vnc ? (
                <Button kind="quiet" onClick={() => link.current?.keys?.('Ctrl+Alt+Del')}>
                  Ctrl+Alt+Del
                </Button>
              ) : (
                <Menu
                  label="Send a key"
                  className="btn quiet"
                  items={[
                    ...Object.keys(shortcuts).map(label => ({ label, run: () => link.current?.keys?.(label) })),
                    { label: 'Type text', run: paste },
                  ]}
                >
                  <Keyboard size={16} /> Keys
                </Menu>
              ))}
            {!rights.limited && (
              <IconButton
                icon={Clipboard}
                label="Remote clipboard"
                onClick={() =>
                  openDialog(
                    <TextDialog
                      title="Remote clipboard"
                      initial={clipboard.current}
                      readOnly={readOnly}
                      send={text => link.current?.clipboard?.(text)}
                    />,
                  )
                }
              />
            )}
          </>
        )}
        <span className="grow" />
        <IconButton
          icon={Maximize}
          label="Full screen"
          onClick={() =>
            (document.fullscreenElement ? document.exitFullscreen() : root.current!.requestFullscreen())
              .then(() => {
                if (!matchMedia('(pointer: coarse)').matches) terminal.current?.focus();
              })
              .catch(() => toast('Full screen is unavailable.', 'bad'))
          }
        />
      </div>
      <div className={ssh ? 'termbox direct-stage' : 'direct-stage'}>
        <div className={ssh ? 'direct-term' : 'direct-screen'} ref={host}>
          {!LIVE && !ssh && connected && (
            <RemoteScreen device={d} input={!readOnly} typed={sample} notice={sample} zoom={fit ? 'fit' : 1} />
          )}
        </div>
        {!connected && (
          <div className="direct-status" role="status">
            <span className="spinner" />
            {state}
            {slow && (
              <>
                <p>No answer from the computer yet. A wrong username or password looks like this too.</p>
                <Button onClick={() => retry(attempt + 1)}>Sign in again</Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
