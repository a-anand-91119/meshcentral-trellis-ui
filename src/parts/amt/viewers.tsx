import { useEffect, useRef, useState } from 'react';
import { Maximize, RotateCw, X } from 'lucide-react';
import type { Msg } from '../../live/api.ts';
import { openDialog, toast, useStore } from '../../store.ts';
import { Button, Dialog, Field, Menu, Panel, Select, Toggle, saveText } from '../../ui/kit.tsx';
import { AmtCredentialsDialog, Consent, amtPowerItems } from './actions.tsx';
import type { Connection, Options, Session, View } from './api.ts';
import { deskPrefs, keepDeskPrefs } from '../../viewers/prefs.ts';
import { amt, canAmt } from './service.ts';
import { Images } from './media.tsx';

const functions = Array.from({ length: 12 }, (_, i) => 'F' + (i + 1));
const keys: Record<string, number> = {
  Ctrl: 0xffe3,
  Shift: 0xffe1,
  Alt: 0xffe9,
  Win: 0xffeb,
  Del: 0xffff,
  Esc: 0xff1b,
  Tab: 0xff09,
  Enter: 0xff0d,
  Backspace: 0xff08,
  Left: 0xff51,
  Up: 0xff52,
  Right: 0xff53,
  Down: 0xff54,
  Home: 0xff50,
  End: 0xff57,
  Insert: 0xff63,
  'Page up': 0xff55,
  'Page down': 0xff56,
  Print: 0xff61,
  Space: 32,
};
const shortcuts = [
  'Ctrl+Alt+Del',
  'Win',
  'Win+Down',
  'Win+Up',
  'Win+L',
  'Win+M',
  'Win+Shift+M',
  'Win+R',
  'Alt+F4',
  'Ctrl+W',
  'Alt+Tab',
  'Win+Left',
  'Win+Right',
  'Ctrl+Shift+Esc',
  'Ctrl+Esc',
  'Alt+Enter',
  'Ctrl+Alt+Backspace',
  ...Object.keys(keys).slice(4),
  ...functions,
];
const serialKeys = [
  'Ctrl+C',
  'Ctrl+X',
  'Esc',
  'Tab',
  'Backspace',
  'Enter',
  ...functions,
  ...'ABDEFGHIJKLMNOPQRSTUVWYZ'.split('').map(x => 'Ctrl+' + x),
];
const chord = (m: Msg, codes: number[]) => m.sendkey([...codes.map(k => [k, 1]), ...codes.reverse().map(k => [k, 0])]);
function key(m: Msg, kvm: boolean, name: string) {
  const fx = functions.indexOf(name);
  if (kvm)
    chord(
      m,
      name
        .split('+')
        .map(k => keys[k] ?? (functions.includes(k) ? 0xffbe + functions.indexOf(k) : k.toLowerCase().charCodeAt(0))),
    );
  else if (fx >= 0) m.TermHandleKeyDown({ which: 112 + fx, repeat: false });
  else
    m.TermSendKeys(
      name === 'Enter'
        ? m.lineFeed
        : String.fromCharCode(name.startsWith('Ctrl+') ? name.charCodeAt(5) - 64 : keys[name] & 255),
    );
  m.screen.focus();
}
function TypeDialog({ m, kvm }: { m: Msg; kvm: boolean }) {
  const [value, setValue] = useState('');
  return (
    <Dialog
      title={kvm ? 'Type text' : 'Paste text'}
      ok="Send"
      onOk={() => {
        if (!m.screen.isConnected) return;
        if (kvm)
          for (const c of value.replace(/\r\n?/g, '\n')) {
            const code = c.codePointAt(0)!;
            chord(m, [c === '\n' ? keys.Enter : c === '\t' ? keys.Tab : code > 255 ? 0x1000000 + code : code]);
          }
        else m.TermSendKeys(value.replace(/\r?\n/g, m.lineFeed));
      }}
    >
      <Field label="Text to send">
        <textarea required rows={5} maxLength={8192} value={value} onChange={e => setValue(e.target.value)} />
      </Field>
    </Dialog>
  );
}
function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function finish(m: Msg, kvm: boolean) {
  if (!kvm && m.capture != null) {
    saveText('serial.txt', m.capture);
    delete m.capture;
  }
  if (kvm) m.stopCapture?.();
  if (kvm && m.recordedData)
    download(new Blob(m.StopRecording().map((s: string) => Uint8Array.from(s, c => c.charCodeAt(0)))), 'desktop.mcrec');
}
// In the order of MeshCentral's own numbers, 1 to 4.
const encodings = ['8-bit ZRLE', '16-bit ZRLE', '8-bit raw', '16-bit raw'],
  areas = ['Whole picture', 'Small area', 'Large area'],
  sizes = ['80 × 25', '100 × 30'];
const types = ['UTF-8', 'Extended ASCII', 'Intel ASCII'],
  modes = ['Intel', 'Alternate', 'VT100+'];
function Viewer({ d, onEnd, kvm, embedded }: { kvm: boolean } & View) {
  useStore(s => s.rev);
  const access = amt.access(d),
    input = access.input;
  // The same settings as in MeshCentral's own page.
  const [options, setOptions] = useState<Options>(() => {
      const p = deskPrefs();
      return {
        encoding: encodings[p.encoding - 1] ?? encodings[1],
        local: p.localkeymap,
        reverse: p.kvmrmw,
        cursor: p.showmouse,
        focus: p.showfocus,
        size: sizes[0],
        input,
      };
    }),
    [area, setArea] = useState(0);
  const keep = (o: Options) => {
    setOptions(o);
    keepDeskPrefs({
      encoding: encodings.indexOf(o.encoding) + 1,
      localkeymap: o.local,
      kvmrmw: o.reverse,
      showmouse: o.cursor,
      showfocus: o.focus,
    });
  };
  const look = (n: number) => {
    setArea(n);
    if (m) {
      m.focusmode = n * 64;
      const box = m.screen.ownerDocument.getElementById('DeskFocus');
      if (!n && box) box.style.display = 'none';
    }
  };
  const [status, setStatus] = useState('Connecting'),
    [ready, setReady] = useState(false),
    [session, setSession] = useState<Session>(),
    [record, setRecord] = useState(false),
    [fit, setFit] = useState(true);
  const [serial, setSerial] = useState({ type: types[1], mode: modes[0], line: 'CR + LF' });
  const [retry, setRetry] = useState(0),
    target = useRef<HTMLDivElement>(null),
    holder = useRef<HTMLDivElement>(null),
    [connection, setConnection] = useState<Connection>();
  const [picked, setPicked] = useState(kvm ? shortcuts[0] : serialKeys[0]);
  const permitted = canAmt(d) && (kvm ? access.desktop : access.terminal);
  const user = access.info.user;
  useEffect(() => {
    setConnection(undefined);
    setSession(undefined);
    if (!permitted || !user) return;
    let ended = false,
      ws: Session | undefined,
      redir: Connection | undefined;
    setStatus('Connecting');
    setReady(false);
    setRecord(false);
    setFit(true);
    setArea(0);
    amt.session(d).then(
      s => {
        if (ended) s.close();
        else {
          ws = s;
          setSession(s);
        }
      },
      () => {},
    );
    amt
      .connect(d, target.current!, kvm ? 'desktop' : 'terminal', { ...options, input }, (s, ok) => {
        if (!ended) {
          setStatus(s);
          setReady(!!ok);
        }
      })
      .then(
        c => {
          if (ended) c.stop();
          else {
            redir = c;
            setRetryState(c.module);
            setConnection(c);
          }
        },
        e => {
          if (!ended) setStatus(e.message);
        },
      );
    function setRetryState(m: Msg) {
      if (!kvm)
        Object.assign(m, {
          terminalEmulation: types.indexOf(serial.type),
          fxEmulation: modes.indexOf(serial.mode),
          lineFeed: serial.line === 'LF' ? '\n' : '\r\n',
        });
    }
    return () => {
      ended = true;
      ws?.close();
      if (redir) {
        finish(redir.module, kvm);
        redir.stop();
      }
    };
  }, [d.id, user, permitted, retry, kvm, input]);
  const m = connection?.module,
    items = amtPowerItems(d);
  const update = (type: string, mode: string, line: string) => {
    setSerial({ type, mode, line });
    if (m)
      Object.assign(m, {
        terminalEmulation: types.indexOf(type),
        fxEmulation: modes.indexOf(mode),
        lineFeed: line === 'LF' ? '\n' : '\r\n',
      });
  };
  return (
    <div ref={holder} className="amt-view">
      <Panel>
        <div className="amt-row">
          <strong>{kvm ? 'Hardware desktop' : 'Serial over LAN'}</strong>
          <span role="status">{!permitted ? 'Unavailable' : !user ? 'Credentials required' : status}</span>
          {access.edit && (
            <Button onClick={() => openDialog(<AmtCredentialsDialog deviceId={d.id} />)}>Credentials</Button>
          )}
          {user && permitted && <Button onClick={() => setRetry(n => n + 1)}>Reconnect</Button>}
          <Button icon={X} onClick={() => onEnd()}>
            Disconnect
          </Button>
        </div>
        {permitted && user && (
          <>
            <div className="amt-screen" ref={target} />
            <div className="amt-row">
              {input && (
                <>
                  <Select
                    label="Key combination"
                    options={kvm ? shortcuts : serialKeys}
                    value={picked}
                    onChange={setPicked}
                  />
                  <Button disabled={!ready} onClick={() => m && key(m, kvm, picked)}>
                    Send key
                  </Button>
                  <Button disabled={!ready} onClick={() => m && openDialog(<TypeDialog m={m} kvm={kvm} />)}>
                    {kvm ? 'Type text' : 'Paste'}
                  </Button>
                </>
              )}
              {kvm && (
                <>
                  <Button disabled={!ready} icon={RotateCw} onClick={() => m?.setRotation(m.rotation + 1)}>
                    Rotate
                  </Button>
                  {options.focus && (
                    <Select
                      label="What is refreshed"
                      options={areas}
                      value={areas[area]}
                      onChange={v => look(areas.indexOf(v))}
                    />
                  )}
                  <Button
                    disabled={!ready}
                    onClick={() => {
                      if (m) {
                        m.screen.style.maxWidth = fit ? 'none' : '100%';
                        setFit(!fit);
                      }
                    }}
                  >
                    {fit ? 'Actual size' : 'Fit'}
                  </Button>
                  <Button disabled={!ready} onClick={() => m?.screen.toBlob((b: Blob) => download(b, 'desktop.png'))}>
                    Screenshot
                  </Button>
                </>
              )}
              <Button
                disabled={!ready && !record}
                on={record}
                onClick={() => {
                  if (!m) return;
                  if (record) finish(m, kvm);
                  else if (!kvm) m.capture = '';
                  else if (!m.StartRecording?.()) {
                    toast('Recording is unavailable for this display');
                    return;
                  }
                  setRecord(!record);
                }}
              >
                {record ? 'Stop and save' : kvm ? 'Record' : 'Capture'}
              </Button>
              <Button
                icon={Maximize}
                onClick={() =>
                  document.fullscreenElement ? document.exitFullscreen() : holder.current?.requestFullscreen()
                }
              >
                Full screen
              </Button>
              {!embedded && !!items.length && (
                <Menu items={items} width={300}>
                  Power actions
                </Menu>
              )}
            </div>
            <details className="amt-images">
              <summary>Session options</summary>
              {kvm ? (
                <>
                  <Field label="Encoding">
                    <Select
                      label="Encoding"
                      options={encodings}
                      value={options.encoding}
                      onChange={encoding => keep({ ...options, encoding })}
                    />
                  </Field>
                  <Toggle
                    label="Local keyboard layout"
                    value={options.local}
                    onChange={local => keep({ ...options, local })}
                  />
                  <Toggle
                    label="Reverse mouse wheel"
                    value={options.reverse}
                    onChange={reverse => keep({ ...options, reverse })}
                  />
                  <Toggle
                    label="Show cursor"
                    value={options.cursor}
                    onChange={cursor => keep({ ...options, cursor })}
                  />
                  <Toggle
                    label="Focus tool"
                    hint="Refreshes only the area around the pointer, which is faster on slow connections"
                    value={options.focus}
                    onChange={focus => {
                      keep({ ...options, focus });
                      if (!focus) look(0);
                    }}
                  />
                </>
              ) : (
                <div className="amt-row">
                  <Field label="Terminal size">
                    <Select
                      label="Terminal size"
                      options={sizes}
                      value={options.size}
                      onChange={size => setOptions({ ...options, size })}
                    />
                  </Field>
                  <Field label="Character set">
                    <Select
                      label="Character set"
                      options={types}
                      value={serial.type}
                      onChange={v => update(v, serial.mode, serial.line)}
                    />
                  </Field>
                  <Field label="Function keys">
                    <Select
                      label="Function keys"
                      options={modes}
                      value={serial.mode}
                      onChange={v => update(serial.type, v, serial.line)}
                    />
                  </Field>
                  <Field label="Line ending">
                    <Select
                      label="Line ending"
                      options={['CR + LF', 'LF']}
                      value={serial.line}
                      onChange={v => update(serial.type, serial.mode, v)}
                    />
                  </Field>
                </div>
              )}
              <Button onClick={() => setRetry(n => n + 1)}>Apply and reconnect</Button>
            </details>
            {input && session && (
              <Consent
                session={session}
                done={() => {
                  if (!ready) setRetry(n => n + 1);
                }}
              />
            )}
            {input && !embedded && <Images d={d} />}
          </>
        )}
      </Panel>
    </div>
  );
}
export const AmtDesktop = (props: View) => <Viewer {...props} kvm />;
export const AmtTerminal = (props: View) => <Viewer {...props} kvm={false} />;
