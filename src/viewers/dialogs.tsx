import { useState } from 'react';
import { ArrowDown, ArrowUp, Clipboard, Plus, X } from 'lucide-react';
import { backend } from '../backend.ts';
import type { Shown } from '../live/desktop.ts';
import { finePicture } from '../live/relay.ts';
import { useDesktop } from '../live/screen.tsx';
import { LIVE } from '../mode.ts';
import { toast } from '../store.ts';
import { Button, Dialog, Field, IconButton, Select, Toggle } from '../ui/kit.tsx';
import { report } from '../ui/soon.tsx';
import {
  allKeys,
  ALT,
  CTRL,
  defaults,
  keepPhrases,
  keepShortcuts,
  phrases,
  SHIFT,
  shortcutName,
  shortcuts,
  WIN,
} from './keys.ts';
import { deskPrefs, encodings, keepDeskPrefs, near, qualities, rates, readsTiff, scalings } from './prefs.ts';

const nearest = (list: [string, number][], v: number) =>
    list.find(
      x =>
        x[1] ===
        near(
          list.map(y => y[1]),
          v,
        ),
    )![0],
  valueOf = (list: [string, number][], name: string) => list.find(x => x[0] === name)![1];

/** Settings of the agent desktop. They follow the account and apply to every device. */
export function DesktopSettings({
  id,
  clipboard = true,
  lock = true,
}: {
  id: string;
  clipboard?: boolean;
  lock?: boolean;
}) {
  const link = useDesktop(id),
    [s, setS] = useState(() => deskPrefs(id)),
    put = (p: Partial<typeof s>) => setS({ ...s, ...p }),
    levels = qualities(!LIVE || finePicture(id));
  const save = () => {
    const before = deskPrefs().autolock;
    keepDeskPrefs(s);
    link?.applyPicture();
    link?.refresh();
    if (link && before !== s.autolock) link.lockOnClose(s.autolock);
    link?.changed();
    toast('Desktop settings saved', 'ok');
  };
  return (
    <Dialog title="Desktop settings" ok="Save" wide onOk={save}>
      <div className="two">
        <div className="stack">
          <h3>Picture</h3>
          <Field label="Quality">
            <Select
              value={near(levels, s.quality) + '%'}
              onChange={v => put({ quality: parseInt(v) })}
              options={levels.map(q => q + '%')}
            />
          </Field>
          <Field label="Scaling" hint="A smaller picture needs less bandwidth. Not every agent supports it.">
            <Select
              value={nearest(scalings, s.scaling)}
              onChange={v => put({ scaling: valueOf(scalings, v) })}
              options={scalings.map(x => x[0])}
            />
          </Field>
          <Field label="Frame rate">
            <Select
              value={nearest(rates, s.framerate)}
              onChange={v => put({ framerate: valueOf(rates, v) })}
              options={rates.map(r => r[0])}
            />
          </Field>
          <Field label="Encoding" hint="An agent that does not know it sends JPEG.">
            <Select
              value={nearest(encodings, s.agentencoding)}
              onChange={v => put({ agentencoding: valueOf(encodings, v) })}
              options={encodings.filter(x => x[1] !== 3 || readsTiff).map(x => x[0])}
            />
          </Field>
        </div>
        <div className="stack">
          <h3>Input</h3>
          <Toggle
            label="Use the keyboard layout of the device"
            value={s.remotekeymap}
            onChange={v => put({ remotekeymap: v })}
          />
          <Toggle label="Swap mouse buttons" value={s.swapmouse} onChange={v => put({ swapmouse: v })} />
          <Toggle label="Reverse mouse wheel" value={s.rmw} onChange={v => put({ rmw: v })} />
          <Toggle
            label="Show the mouse pointer of this computer"
            value={s.showmouse}
            onChange={v => put({ showmouse: v })}
          />
          {clipboard && (
            <Toggle
              label="Keep both clipboards the same"
              hint="While the remote screen has the focus"
              value={s.autoclipboard}
              onChange={v => put({ autoclipboard: v })}
            />
          )}
          {lock && (
            <Toggle label="Lock the device when I disconnect" value={s.autolock} onChange={v => put({ autolock: v })} />
          )}
        </div>
      </div>
    </Dialog>
  );
}
export function ClipboardDialog({
  id,
  out,
  back,
  brief,
  onSent,
}: {
  id: string;
  out: boolean;
  back: boolean;
  /** Agents on Linux offer the text for a minute only. */ brief?: boolean;
  onSent?: (t: string) => void;
}) {
  const [text, setText] = useState(''),
    [note, setNote] = useState('');
  const get = async () => {
    setNote('Asking the device');
    try {
      const t = await backend.clipboard(id);
      setText(t);
      setNote(t ? '' : 'The clipboard of the device holds no text.');
    } catch {
      setNote('The device sent nothing. Its clipboard may be empty.');
    }
  };
  return (
    <Dialog
      title="Clipboard"
      ok={out ? 'Send to device' : undefined}
      note={out && brief ? 'The device keeps it for 60 seconds' : undefined}
      onOk={() =>
        text
          ? backend.setClipboard(id, text).then(() => {
              onSent?.(text);
              toast('Now in the clipboard of the device', 'ok');
            })
          : false
      }
    >
      <textarea
        rows={6}
        autoFocus
        value={text}
        readOnly={!out}
        onChange={e => setText(e.target.value)}
        aria-label="Clipboard text"
        placeholder={out ? 'Paste text here, or fetch it from the device' : 'Fetch the text from the device'}
      />
      <div className="row">
        {back && (
          <Button icon={Clipboard} onClick={() => void get()}>
            Get from device
          </Button>
        )}
        {back && text && (
          <Button onClick={() => void report(navigator.clipboard.writeText(text), 'Copied to this computer')}>
            Copy to this computer
          </Button>
        )}
        <span className="muted" role="status">
          {note}
        </span>
      </div>
    </Dialog>
  );
}
export function TypeDialog({ start = '', onSend }: { start?: string; onSend: (t: string) => void }) {
  const [text, setText] = useState(start.slice(0, 2000)),
    cut = start.length > 2000;
  return (
    <Dialog
      title="Type text"
      ok="Type it"
      onOk={() => {
        if (!text) return false;
        onSend(text);
      }}
      note="Sent as key presses"
    >
      {cut && (
        <p className="failed" role="alert">
          This text is too long to type. Only its first 2,000 characters are here, of {start.length.toLocaleString()}.
          Send it as a file instead.
        </p>
      )}
      <textarea
        rows={6}
        autoFocus
        maxLength={2000}
        value={text}
        onChange={e => setText(e.target.value)}
        aria-label="Text to type"
      />
    </Dialog>
  );
}
/** Texts someone types often, such as an address or a command. */
export function PhrasesDialog() {
  const [list, setList] = useState(phrases),
    [n, setN] = useState(''),
    [v, setV] = useState(''),
    full = n.trim() && v;
  const with1 = () => (full ? [...list.filter(p => p.n !== n.trim()), { n: n.trim(), v }] : list);
  const move = (i: number, by: number) => {
    const l = [...list];
    [l[i], l[i + by]] = [l[i + by], l[i]];
    setList(l);
  };
  return (
    <Dialog
      title="Saved text"
      ok="Save"
      onOk={() => {
        keepPhrases(with1());
        toast('Saved text updated', 'ok');
      }}
    >
      {list.length ? (
        <ul className="desk-list">
          {list.map((p, i) => (
            <li key={p.n}>
              <span className="grow">
                <b className="clip">{p.n}</b>
                <small className="clip">{p.v}</small>
              </span>
              <IconButton icon={ArrowUp} label={`Move ${p.n} up`} disabled={!i} onClick={() => move(i, -1)} />
              <IconButton
                icon={ArrowDown}
                label={`Move ${p.n} down`}
                disabled={i === list.length - 1}
                onClick={() => move(i, 1)}
              />
              <IconButton icon={X} label={`Remove ${p.n}`} onClick={() => setList(list.filter(x => x !== p))} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nothing saved yet. Do not keep passwords here.</p>
      )}
      <Field label="Name">
        <input value={n} maxLength={32} onChange={e => setN(e.target.value)} />
      </Field>
      <Field label="Text">
        <textarea rows={3} value={v} maxLength={256} onChange={e => setV(e.target.value)} />
      </Field>
      <div>
        <Button
          icon={Plus}
          disabled={!full}
          onClick={() => {
            setList(with1());
            setN('');
            setV('');
          }}
        >
          Add
        </Button>
      </div>
    </Dialog>
  );
}
/** The list behind the Keys button. */
export function ShortcutsDialog({ mac }: { mac: boolean }) {
  const [list, setList] = useState(() => shortcuts(mac)),
    [held, setHeld] = useState(0),
    [key, setKey] = useState(allKeys[0][1]);
  const move = (i: number, by: number) => {
      const l = [...list];
      [l[i], l[i + by]] = [l[i + by], l[i]];
      setList(l);
    },
    code = allKeys.find(k => k[1] === key)![0],
    fresh = held | code;
  const mods: [number, string][] = [
    [CTRL, 'Ctrl'],
    [SHIFT, 'Shift'],
    [ALT, mac ? 'Option' : 'Alt'],
    [WIN, mac ? 'Cmd' : 'Win'],
  ];
  return (
    <Dialog
      title="Key combinations"
      ok="Save"
      onOk={() => {
        keepShortcuts(mac, list.join() === defaults[mac ? 'mac' : 'pc'].join() ? null : list);
        toast('Key combinations saved', 'ok');
      }}
      note={mac ? 'For Mac devices' : undefined}
    >
      <ul className="desk-list">
        {list.map((k, i) => (
          <li key={k}>
            <span className="grow">{shortcutName(k, mac)}</span>
            <IconButton
              icon={ArrowUp}
              label={`Move ${shortcutName(k, mac)} up`}
              disabled={!i}
              onClick={() => move(i, -1)}
            />
            <IconButton
              icon={ArrowDown}
              label={`Move ${shortcutName(k, mac)} down`}
              disabled={i === list.length - 1}
              onClick={() => move(i, 1)}
            />
            <IconButton
              icon={X}
              label={`Remove ${shortcutName(k, mac)}`}
              onClick={() => setList(list.filter(x => x !== k))}
            />
          </li>
        ))}
      </ul>
      <div className="row" role="group" aria-label="New combination">
        {mods.map(([bit, name]) => (
          <Button key={name} on={!!(held & bit)} onClick={() => setHeld(held ^ bit)}>
            {name}
          </Button>
        ))}
        <Select label="Key" value={key} onChange={setKey} options={allKeys.map(k => k[1])} />
        <Button
          icon={Plus}
          disabled={!fresh || list.includes(fresh)}
          onClick={() => {
            setList([...list, fresh]);
            setHeld(0);
            setKey(allKeys[0][1]);
          }}
        >
          Add
        </Button>
      </div>
      <div>
        <Button kind="quiet" onClick={() => setList(defaults[mac ? 'mac' : 'pc'])}>
          Restore the standard list
        </Button>
      </div>
    </Dialog>
  );
}
/** The screens as they stand on the desk. */
export function DisplaysDialog({
  displays,
  current,
  onPick,
}: {
  displays: Shown[];
  current: number;
  onPick: (id: number) => void;
}) {
  const real = displays.filter(x => x.at),
    x0 = Math.min(...real.map(x => x.at!.x)),
    y0 = Math.min(...real.map(x => x.at!.y)),
    w = Math.max(...real.map(x => x.at!.x + x.at!.w)) - x0,
    h = Math.max(...real.map(x => x.at!.y + x.at!.h)) - y0;
  const [pick, setPick] = useState(current);
  return (
    <Dialog title="Displays" ok="Show" onOk={() => onPick(pick)}>
      <div className="desk-displays" style={{ aspectRatio: `${w} / ${h}` }}>
        {real.map(({ id, label, at }) => (
          <button
            key={id}
            type="button"
            aria-pressed={pick === id}
            onClick={() => setPick(id)}
            style={{
              left: `${((at!.x - x0) / w) * 100}%`,
              top: `${((at!.y - y0) / h) * 100}%`,
              width: `${(at!.w / w) * 100}%`,
              height: `${(at!.h / h) * 100}%`,
            }}
          >
            <b>{label}</b>
            <small>
              {at!.w} × {at!.h}
            </small>
          </button>
        ))}
      </div>
      {displays.some(x => x.id === 65535) && (
        <Button on={pick === 65535} onClick={() => setPick(65535)}>
          All displays together
        </Button>
      )}
    </Dialog>
  );
}
