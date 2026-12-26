import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CircuitBoard, HardDrive, Laptop, Layers, Monitor, Router, Server, Smartphone } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { plural } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { meshOf, useRaw } from '../../live/core.ts';
import { getPref, getPrefJson, setPref } from '../../live/prefs.ts';
import { closeTab, get, openDialog, toast, useStore } from '../../store.ts';
import { Button, Dialog, Field, Tag, Toggle, type Item } from '../../ui/kit.tsx';
import { canAmt } from '../amt/service.ts';
import { brandName, useBrand } from '../brand/brand.ts';
import { ServerFilePicker } from '../library/files.tsx';
import type { AgentAction, May, Notice, Outcome, PowerOp, Result, Shell } from './api.ts';
import {
  able,
  Choice,
  fail,
  FileInput,
  may,
  nameOf,
  names,
  said,
  splitTags,
  Targets,
  Tick,
  useOutcome,
  whyNot,
} from './bits.tsx';
import { device } from './index.ts';
import { forget } from './kept.ts';

export { ShareDialog } from './share.tsx';

/** The chosen devices an action fits, kept current while the dialog is open. */
const useFit = (ids: string[], fits: (id: string) => boolean) => useRaw(() => ids.filter(fits));
/** The same, but it stands still while the devices go away because of the action itself. */
function useHeld(ids: string[], fits: (id: string) => boolean, busy: boolean) {
  const now = useFit(ids, fits),
    held = useRef(now);
  useEffect(() => {
    if (!busy) held.current = now;
  });
  return busy ? held.current : now;
}

/* Power */
const asks: Partial<Record<PowerOp, string>> = {
  reset: 'restart',
  sleep: 'sleep',
  off: 'power off',
  hibernate: 'hibernate',
  lock: 'lock the screen',
  'screen-off': 'turn the screen off',
  'screen-on': 'turn the screen on',
  safe: 'restart in safe mode',
  normal: 'restart normally',
  'amt-on': 'power on',
  'amt-reset': 'reset',
  'amt-off': 'power off',
  'amt-on-bios': 'power on to BIOS',
  'amt-reset-bios': 'reset to BIOS',
  'amt-on-pxe': 'power on to network boot',
  'amt-reset-pxe': 'reset to network boot',
  flash: 'flash the light',
  vibrate: 'vibrate',
};
/** These need the agent itself, on a system that knows them. */
const on = (id: string, ...os: Device['os'][]) => {
  const d = get().devices.find(x => x.id === id),
    i = device.info(id);
  return !!d && !!i && i.kind === 2 && (i.conn & 1) !== 0 && os.includes(d.os);
};
const notes: Partial<Record<PowerOp, string>> = {
  hibernate:
    'Windows only does this when hibernation is turned on there. You can wake the device again if it allows that over the network.',
  safe: 'Windows starts with only the basics, to repair it, and keeps starting this way until that is undone. The device will probably not come back here: in our test with Windows Server 2022 the agent could not sign in to the server from safe mode, although the network worked. To leave safe mode at the device, sign in with a password (a PIN does not work), run msconfig, clear “Safe boot” under “Boot” and restart. If the disk is encrypted, Windows may ask for the recovery key first.',
  normal: 'Leaves safe mode and starts Windows as usual.',
  lock: 'Whoever is signed in has to enter the password again.',
  'screen-off': 'It comes back when someone uses the mouse or the keyboard. Somebody has to be signed in.',
  'screen-on': 'Somebody has to be signed in.',
};
const powers: [PowerOp, string, (id: string) => boolean][] = [
  ['wake', 'Wake', id => may(id, 'wake') || may(id, 'portOn')],
  ['reset', 'Restart', id => may(id, 'reset')],
  ['sleep', 'Sleep', id => may(id, 'reset')],
  ['off', 'Power off', id => may(id, 'reset') || may(id, 'portOff')],
  ['hibernate', 'Hibernate', id => may(id, 'reset') && may(id, 'console') && on(id, 'windows', 'linux')],
  ['lock', 'Lock the screen', id => may(id, 'console') && on(id, 'windows', 'linux')],
  ['screen-off', 'Turn the screen off', id => may(id, 'console') && on(id, 'windows', 'mac')],
  ['screen-on', 'Turn the screen on', id => may(id, 'console') && on(id, 'windows', 'mac')],
  ['safe', 'Restart in safe mode', id => may(id, 'reset') && may(id, 'console') && on(id, 'windows')],
  ['normal', 'Restart, leave safe mode', id => may(id, 'reset') && may(id, 'console') && on(id, 'windows')],
  ['amt-on', 'Intel AMT: power on', id => may(id, 'amtPower') && may(id, 'wake')],
  ['amt-reset', 'Intel AMT: reset', id => may(id, 'amtPower') && may(id, 'reset')],
  ['amt-off', 'Intel AMT: power off', id => may(id, 'amtPower') && may(id, 'reset')],
  ['amt-on-bios', 'Intel AMT: power on to BIOS', id => may(id, 'amtPower') && may(id, 'reset')],
  ['amt-reset-bios', 'Intel AMT: reset to BIOS', id => may(id, 'amtPower') && may(id, 'reset')],
  ['amt-on-pxe', 'Intel AMT: power on to network boot', id => may(id, 'amtPower') && may(id, 'reset')],
  ['amt-reset-pxe', 'Intel AMT: reset to network boot', id => may(id, 'amtPower') && may(id, 'reset')],
  ['flash', 'Flash the light', id => may(id, 'phone')],
  ['vibrate', 'Vibrate', id => may(id, 'phone')],
];
export const canPower = (ids: string[]) => powers.some(p => ids.some(p[2]));
export function PowerDialog({ ids, start }: { ids: string[]; start?: PowerOp }) {
  const d = useStore(s => (ids.length === 1 ? s.devices.find(x => x.id === ids[0]) : undefined)),
    own = !!d && canAmt(d); // one device gets the full list of the Intel AMT part
  const open = powers.filter(p => ids.some(p[2]) && !(own && p[0].startsWith('amt'))),
    up = ids.some(id => (device.info(id)?.conn ?? 0) & 1);
  const [op, setOp] = useState<PowerOp>(
      () => open.find(p => p[0] === (start ?? (up ? 'reset' : 'wake')))?.[0] ?? open[0]?.[0] ?? 'wake',
    ),
    [ms, setMs] = useState(1000),
    [sure, setSure] = useState(false);
  const now = powers.find(p => p[0] === op)!,
    used = useFit(ids, now[2]),
    { view, after } = useOutcome('Power'),
    risky = !/^(wake|amt-on|flash|vibrate|lock|screen)/.test(op);
  const firmware = own && <AmtPower d={d} />;
  if (view) return view;
  const go = async () => {
    if (!used.length) fail('None of these devices can do this right now');
    if (op === 'safe' && !sure) fail('Make sure first that somebody can get to the screen of the device');
    const who = names(used),
      o = await device.power(used, op, ms);
    if (/^(reset|off|safe|normal)$/.test(op)) forget(o.ok);
    return after(o, who, w => (op === 'wake' ? (o.note ?? `Wake packets sent for ${w}`) : `Asked ${w} to ${asks[op]}`));
  };
  if (!open.length)
    return (
      <Dialog title={`Power, ${names(ids)}`}>
        {firmware || (
          <p>
            There is no power action for {ids.length > 1 ? 'these devices' : 'this device'} right now.{' '}
            {up ? 'Your account may not do this.' : 'It has to be reachable through the agent or Intel AMT.'}
          </p>
        )}
      </Dialog>
    );
  return (
    <Dialog
      title={`Power, ${names(ids)}`}
      ok={(op === 'safe' || op === 'normal' ? 'Restart' : now[1])
        .replace('Intel AMT: ', '')
        .replace(/^./, c => c.toUpperCase())}
      danger={risky}
      onOk={go}
    >
      <Choice label="Action" value={op} onChange={setOp} options={open.map(p => [p[0], p[1]] as const)} />
      {(op === 'vibrate' || op === 'flash') && (
        <Choice
          label="How long"
          value={ms}
          onChange={setMs}
          options={[
            [1000, '1 second'],
            [5000, '5 seconds'],
            [10000, '10 seconds'],
          ]}
        />
      )}
      {notes[op] && <p className="muted">{notes[op]}</p>}
      {op === 'safe' && (
        <Tick
          label={
            used.length > 1
              ? 'Somebody can get to the screens of these devices'
              : 'Somebody can get to the screen of this device'
          }
          hint="Without that, nobody can bring it back"
          value={sure}
          onChange={setSure}
        />
      )}
      <Targets all={ids} used={used} always={risky} />
      {risky && op !== 'hibernate' && <p className="muted">People signed in may lose unsaved work.</p>}
      {firmware}
    </Dialog>
  );
}
/** Loaded when a device has it, so the others do not pay for it. */
function AmtPower({ d }: { d: Device }) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    let on = true;
    void import('../amt/actions.tsx').then(m => {
      if (on) setItems(m.amtPowerItems(d));
    });
    return () => {
      on = false;
    };
  }, [d]);
  return items.length ? (
    <div className="device-amt">
      <h3>Intel AMT</h3>
      <div className="row">
        {items.map(
          i =>
            typeof i === 'object' &&
            'label' in i && (
              <Button key={i.label} onClick={i.run}>
                {i.label.replace(/^Intel AMT (.)/, (_, c: string) => c.toUpperCase())}
              </Button>
            ),
        )}
      </div>
    </div>
  ) : null;
}

/* Commands */
const shells: [Shell, string][] = [
  [1, 'Windows command prompt'],
  [2, 'Windows PowerShell'],
  [3, 'Linux, BSD or macOS shell'],
  [4, 'Agent console'],
];
const byName: [RegExp, Shell][] = [
  [/\.bat$/i, 1],
  [/\.ps1$/i, 2],
  [/\.sh$/i, 3],
  [/\.agentconsole$/i, 4],
];
const LIMIT = 65535;
/** 3 is a script saved on the server. It is not remembered: the stock page does not know it. */
type Source = 0 | 1 | 2 | 3;
const states: Record<Result['state'], string> = {
  running: 'Running',
  done: 'Finished',
  heard: 'Heard for 12 seconds',
  failed: 'Failed',
};
export function RunDialog({ ids, file: given }: { ids: string[]; file?: File }) {
  const fits = (id: string, s: Shell) => {
    const i = device.info(id);
    return !!i && i.shells.includes(s) && (s === 4 ? i.may.shellConsole : i.may.run);
  };
  const kinds = shells.filter(([s]) => ids.some(id => fits(id, s))),
    old = getPrefJson('runopt', { type: 0, runAs: 0, source: 0, cmd: '' }),
    place = device.place(),
    scripts = place.scripts.filter(s => ids.some(id => fits(id, s.shell)));
  const [own, setOwn] = useState<Shell>(
      () => (kinds.find(k => k[0] === old.type) ?? kinds.find(k => k[0] === 2) ?? kinds[0])?.[0] ?? 3,
    ),
    [as, setAs] = useState<0 | 1 | 2>(() => ([0, 1, 2].includes(old.runAs) ? old.runAs : 0) as 0 | 1 | 2);
  const [from, setFrom] = useState<Source>(
      given ? 1 : old.source === 2 && !place.serverFiles ? 0 : (old.source as Source) || 0,
    ),
    [text, setText] = useState(() => {
      try {
        return decodeURIComponent(old.cmd ?? '');
      } catch {
        return '';
      }
    }),
    [file, setFile] = useState(given),
    [path, setPath] = useState(''),
    [saved, setSaved] = useState(scripts[0]?.index ?? 0);
  const script = from === 3 ? scripts.find(s => s.index === saved) : undefined,
    sh = script?.shell ?? own;
  const [out, setOut] = useState<Record<string, Result>>({}),
    [ran, setRan] = useState<string[]>([]),
    stop = useRef<() => void>(undefined),
    used = useFit(ids, id => fits(id, sh));
  const meant = (name = '') => byName.find(([r]) => r.test(name))?.[1],
    shellOf = (name: string) => {
      const s = meant(name);
      if (s && kinds.some(k => k[0] === s)) setOwn(s);
    };
  useEffect(() => {
    if (given) shellOf(given.name);
    return () => stop.current?.();
  }, []);
  const run = async () => {
    const cmd = from === 1 ? (file ? await file.text() : fail('Choose a file first')) : text;
    if (!used.length) fail('None of these devices can run this right now');
    if (from === 2 && !path) fail('Choose a file first');
    if (from < 2 && !cmd.trim()) fail('There are no commands to run');
    if (from < 2 && cmd.length > LIMIT) fail(`Commands can hold ${LIMIT.toLocaleString()} characters at most`);
    const kind = from === 1 ? meant(file?.name) : from === 2 ? meant(path) : undefined;
    if (kind && kind !== sh)
      fail(
        `This file is for ${['', 'the Windows command prompt', 'Windows PowerShell', 'a Linux, BSD or macOS shell', 'the agent console'][kind]}${kinds.some(k => k[0] === kind) ? '. Choose that shell' : ', which cannot be used here'}`,
      );
    if (from !== 3)
      setPref('runopt', JSON.stringify({ type: sh, runAs: as, source: from, cmd: encodeURIComponent(text) }));
    stop.current?.();
    setOut({});
    setRan(used);
    stop.current = device.run(
      used,
      { shell: sh, as, ...(script ? { saved: script.index } : from === 2 ? { serverFile: path } : { text: cmd }) },
      (id, r) => setOut(o => ({ ...o, [id]: r })),
    );
    return false;
  };
  const why = (id: string) => {
    const i = device.info(id);
    return i && i.conn & 1 && i.kind === 2 && !i.shells.includes(sh) ? 'does not have this shell' : whyNot(id);
  };
  if (!kinds.length)
    return (
      <Dialog title={`Run commands on ${names(ids)}`}>
        <p>
          Commands cannot run here right now. The device has to be online, and your account needs the right to run
          commands.
        </p>
      </Dialog>
    );
  const done = ran.filter(id => out[id]);
  return (
    <Dialog wide title={`Run commands on ${names(ids)}`} ok={done.length ? 'Run again' : 'Run'} onOk={run}>
      <div className="two">
        <Choice
          label="Commands from"
          value={from}
          onChange={setFrom}
          options={[
            [0, 'Text below'],
            [1, 'A file on this computer'],
            ...(place.serverFiles ? [[2, 'A file on the server'] as const] : []),
            ...(scripts.length ? [[3, 'A saved script'] as const] : []),
          ]}
        />
        {script ? (
          <Choice
            label="Script"
            value={saved}
            onChange={setSaved}
            options={scripts.map(s => [s.index, s.name] as const)}
          />
        ) : (
          <Choice label="Shell" value={sh} onChange={setOwn} options={kinds} />
        )}
        {!script && sh !== 4 && (
          <Choice
            label="Run as"
            value={as}
            onChange={setAs}
            options={[
              [0, 'The agent'],
              [1, 'Signed-in user, agent if none'],
              [2, 'Signed-in user only'],
            ]}
          />
        )}
      </div>
      {script && (
        <p className="muted">
          {sh === 4
            ? 'Runs in the agent console.'
            : `Runs in ${sh === 3 ? 'the Unix shell' : shells.find(s => s[0] === sh)![1]}.`}{' '}
          A faulty entry in the server settings can start another script
          {sh === 4 ? '' : ', so check the commands that ran'}.
        </p>
      )}
      {from === 0 && (
        <Field label="Commands">
          <textarea
            className="mono"
            rows={7}
            autoFocus
            value={text}
            maxLength={LIMIT}
            onChange={e => setText(e.target.value)}
            placeholder={sh === 4 ? 'info' : sh === 3 ? 'systemctl reload nginx' : 'Restart-Service Spooler'}
          />
        </Field>
      )}
      {from === 1 &&
        (given && file ? (
          <p>{file.name}</p>
        ) : (
          <FileInput
            label="File"
            accept=".bat,.ps1,.sh,.agentconsole,.txt"
            onPick={f => {
              setFile(f[0]);
              if (f[0]) shellOf(f[0].name);
            }}
          />
        ))}
      {from === 2 && (
        <div className="field">
          <span>{path ? `File: ${path.split('/').pop()}` : 'File'}</span>
          <ServerFilePicker
            ext={['bat', 'ps1', 'sh', 'agentconsole', 'txt']}
            onPick={p => {
              setPath(p);
              shellOf(p);
            }}
          />
        </div>
      )}
      <Targets all={ids} used={used} why={why} />
      {done.length > 0 && (
        <div className="device-results" aria-live="polite">
          {done.map(id => (
            <section key={id}>
              <h3>
                {ids.length > 1 && nameOf(id)}
                <Tag tone={out[id].state === 'failed' ? 'bad' : undefined}>{states[out[id].state]}</Tag>
              </h3>
              {out[id].text && <pre className="output">{out[id].text}</pre>}
              {out[id].ran && (
                <details className="device-ran" open={out[id].state === 'failed'}>
                  <summary>Commands that ran</summary>
                  <pre className="output">{out[id].ran}</pre>
                </details>
              )}
            </section>
          ))}
          {sh === 4 && <p className="muted">The agent console is shared, so other output can show up here too.</p>}
        </div>
      )}
    </Dialog>
  );
}

/* Messages */
export function NotifyDialog({ ids, onSent }: { ids: string[]; onSent?: (t: string) => void }) {
  const here = able(ids, 'message'),
    push = able(ids, 'push'),
    kinds: [Notice['kind'], string][] = [
      ...(here.length
        ? ([
            ['toast', 'Notification'],
            ['box', 'Message box'],
            ['alert', 'Alert box'],
          ] as [Notice['kind'], string][])
        : []),
      ...(push.length ? [['push', 'Push message to the phone'] as [Notice['kind'], string]] : []),
    ];
  const [t, setT] = useState(''),
    [title, setTitle] = useState(brandName),
    [kind, setKind] = useState<Notice['kind']>(kinds[0]?.[0] ?? 'toast'),
    [minutes, setMinutes] = useState(2),
    used = kind === 'push' ? push : here,
    { view, after } = useOutcome('Message');
  if (!kinds.length)
    return (
      <Dialog title={`Message ${names(ids)}`}>
        <p>Messages need the device to be online, and an account that may chat and notify.</p>
      </Dialog>
    );
  if (view) return view;
  const go = async () => {
    if (!t.trim()) fail('Write a message first');
    const who = names(used),
      o = await device.notify(used, { kind, title: title.trim() || brandName(), text: t.trim(), minutes });
    if (o.ok.length) onSent?.(t);
    return after(o, who, w =>
      kind === 'push'
        ? `Asked for a push message to ${w}`
        : o.how === 'passed'
          ? `The message reached ${w}`
          : `Asked ${w} to show the message`,
    );
  };
  return (
    <Dialog title={`Message ${names(ids)}`} unsaved={!!t.trim()} ok="Send" onOk={go}>
      <div className="two">
        <Choice label="Show as" value={kind} onChange={setKind} options={kinds} />
        {(kind === 'box' || kind === 'alert') && (
          <Choice
            label="Keep it open"
            value={minutes}
            onChange={setMinutes}
            options={[
              [2, '2 minutes'],
              [10, '10 minutes'],
              [30, '30 minutes'],
              [60, '60 minutes'],
              [0, 'Until dismissed'],
            ]}
          />
        )}
      </div>
      <Field label="Title">
        <input value={title} maxLength={kind === 'push' ? 1024 : 512} onChange={e => setTitle(e.target.value)} />
      </Field>
      <Field label="Message">
        <textarea
          rows={4}
          autoFocus
          value={t}
          maxLength={kind === 'push' ? 1024 : 4096}
          onChange={e => setT(e.target.value)}
        />
      </Field>
      <Targets all={ids} used={used} />
    </Dialog>
  );
}
export function OpenUrlDialog({ d, ids = d ? [d.id] : [] }: { d?: Device; ids?: string[] }) {
  const [u, setU] = useState('https://'),
    used = useFit(ids, id => may(id, 'openUrl')),
    { view, after } = useOutcome('Open a web address');
  if (view) return view;
  const go = async () => {
    if (!/^https?:\/\/\S+$/.test(u.trim())) fail('Enter a full address, such as https://example.com');
    const who = names(used),
      o = await device.openUrl(used, u.trim());
    return after(o, who, w => (o.how === 'done' ? `Opened on ${w}` : `Passed on to ${w}`));
  };
  return (
    <Dialog title={`Open a web address on ${names(ids)}`} ok="Open" onOk={go}>
      <Field label="Address" hint="Opens in the browser of the person signed in">
        <input autoFocus inputMode="url" value={u} onChange={e => setU(e.target.value)} />
      </Field>
      <Targets all={ids} used={used} />
    </Dialog>
  );
}
/** The device opens it for the person at the screen, with the program that is set for such files. */
export function OpenFileDialog({ ids }: { ids: string[] }) {
  const [path, setPath] = useState(''),
    used = useFit(ids, id => may(id, 'console') && on(id, 'windows', 'linux', 'mac')),
    { view, after } = useOutcome('Open a file or folder');
  if (view) return view;
  const go = async () => {
    const p = path.trim().replace(/^"(.*)"$/, '$1');
    if (!p || p.includes('"')) fail('Enter the full path, without quotation marks');
    if (!/^([a-z]:[\\/]|\\\\|\/)/i.test(p))
      fail('Enter the full path, such as C:\\Users\\Public\\Readme.txt or /home/ana/notes.txt');
    const who = names(used);
    return after(await device.openFile(used, p), who, w => `Asked ${w} to open it`);
  };
  return (
    <Dialog title={`Open a file or folder on ${names(ids)}`} ok="Open" onOk={go}>
      <Field
        label="Path on the device"
        hint="Opens on the screen of the person signed in. It has to be on the device already. The device does not say whether it really opened."
      >
        <input
          autoFocus
          className="mono"
          value={path}
          maxLength={1000}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="C:\Users\Public\Readme.txt"
          onChange={e => setPath(e.target.value)}
        />
      </Field>
      <Targets all={ids} used={used} />
    </Dialog>
  );
}
export function MqttDialog({ ids }: { ids: string[] }) {
  const [topic, setTopic] = useState(''),
    [t, setT] = useState(''),
    used = useFit(ids, id => may(id, 'mqtt')),
    { view, after } = useOutcome('MQTT message');
  if (view) return view;
  const go = async () => {
    if (!topic.trim() || !t) fail('Enter a topic and a message');
    const who = names(used);
    return after(await device.mqtt(used, topic.trim(), t), who, w => `Asked the server to send it to ${w}`);
  };
  return (
    <Dialog title={`MQTT message to ${names(ids)}`} ok="Send" onOk={go}>
      <Field label="Topic">
        <input autoFocus maxLength={64} value={topic} onChange={e => setTopic(e.target.value)} />
      </Field>
      <Field label="Message">
        <textarea rows={5} maxLength={4096} value={t} onChange={e => setT(e.target.value)} />
      </Field>
      <Targets all={ids} used={used} why={() => 'no MQTT connection'} />
    </Dialog>
  );
}
export function EventDialog({ ids }: { ids: string[] }) {
  const [t, setT] = useState(''),
    used = useFit(ids, id => may(id, 'event')),
    { view, after } = useOutcome('Add an event');
  if (view) return view;
  // The server counts the text in its encoded form, where a space takes three characters and other letters up to twelve.
  const go = async () => {
    const text = t.trim(),
      size = encodeURIComponent(text).length;
    if (!text) fail('Write something first');
    if (size > 4096)
      fail(
        `This is too long for the server. Shorten it to about ${Math.floor((text.length * 4096) / size).toLocaleString()} characters`,
      );
    const who = names(used);
    return after(await device.addEvent(used, text), who, w =>
      used.length > 1 ? `Event added to ${w}` : 'Event added',
    );
  };
  return (
    <Dialog title={`Add an event to ${names(ids)}`} ok="Add" onOk={go}>
      <Field label="Text" hint="Everyone who can see the events of this device can read it">
        <textarea rows={4} autoFocus maxLength={4096} value={t} onChange={e => setT(e.target.value)} />
      </Field>
      <Targets all={ids} used={used} />
    </Dialog>
  );
}

/* What the server stores about a device */
export const ICONS: [number, string][] = [
  [1, 'Desktop'],
  [2, 'Laptop'],
  [3, 'Mobile'],
  [4, 'Server'],
  [5, 'Disk'],
  [6, 'Router'],
  [7, 'Raspberry Pi'],
  [8, 'Virtual machine'],
];
const signs = [Monitor, Laptop, Smartphone, Server, HardDrive, Router, CircuitBoard, Layers];
/** Shows the server's own pictures where it has them. */
function IconPick({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const own = useBrand().devices;
  return (
    <fieldset className="device-icons">
      <legend>Icon</legend>
      {ICONS.map(([n, label], x) => {
        const Sign = signs[x];
        return (
          <label key={n} title={label}>
            <input
              type="radio"
              name="device-icon"
              aria-label={label}
              checked={value === n}
              onChange={() => onChange(n)}
            />
            <span>
              {own?.[n] ? <img src={own[n]} alt="" width={20} height={20} /> : <Sign size={20} aria-hidden />}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
export function EditDialog({ d }: { d: Device }) {
  const [i] = useState(() => device.info(d.id)!),
    [name, setName] = useState(i.name),
    [host, setHost] = useState(i.host ?? ''),
    [desc, setDesc] = useState(i.desc),
    [tags, setTags] = useState(i.tags.join(', ')),
    [icon, setIcon] = useState(i.icon),
    [http, setHttp] = useState(String(i.web.http)),
    [https, setHttps] = useState(String(i.web.https));
  const save = async () => {
    const t = splitTags(tags),
      p = [Number(http), Number(https)];
    if (!name.trim()) fail('The device needs a name');
    if (t.some(x => x.length > 63)) fail('A tag can hold 63 characters at most');
    if (i.may.relay && p.some(x => !Number.isInteger(x) || x < 1 || x > 65535))
      fail('Ports are numbers from 1 to 65535');
    const patch = {
      ...(name.trim() !== i.name && { name: name.trim() }),
      ...(i.host !== undefined && host.trim() !== i.host && { host: host.trim() }),
      ...(desc.trim() !== i.desc && { desc: desc.trim() }),
      ...(t.join() !== i.tags.join() && { tags: t.join(',') }),
      ...(icon !== i.icon && { icon }),
      ...(p[0] !== i.web.http && { httpport: p[0] }),
      ...(p[1] !== i.web.https && { httpsport: p[1] }),
    };
    if (Object.keys(patch).length) await said(device.change(d.id, patch), 'Device saved');
  };
  return (
    <Dialog title="Edit device" ok="Save" onOk={save}>
      {i.may.rename && (
        <Field label="Name">
          <input value={name} maxLength={64} onChange={e => setName(e.target.value)} />
        </Field>
      )}
      {i.host !== undefined && (
        <Field label="Address" hint="Host name or IP address the server uses to reach it">
          <input value={host} maxLength={64} onChange={e => setHost(e.target.value)} />
        </Field>
      )}
      <Field label="Description">
        <input value={desc} maxLength={1024} onChange={e => setDesc(e.target.value)} />
      </Field>
      <Field label="Tags" hint="Separate tags with commas">
        <input value={tags} maxLength={4096} onChange={e => setTags(e.target.value)} />
      </Field>
      <Known onAdd={t => setTags(splitTags(`${tags}, ${t}`).join(', '))} have={splitTags(tags)} />
      <IconPick value={icon} onChange={setIcon} />
      {i.may.relay && (
        <div className="two">
          <Field label="Web port, HTTP">
            <input inputMode="numeric" value={http} onChange={e => setHttp(e.target.value)} />
          </Field>
          <Field label="Web port, HTTPS">
            <input inputMode="numeric" value={https} onChange={e => setHttps(e.target.value)} />
          </Field>
        </div>
      )}
    </Dialog>
  );
}
/** Tags already used on other devices. */
function Known({ onAdd, have }: { onAdd: (t: string) => void; have: string[] }) {
  const all = [...new Set(get().devices.flatMap(d => d.tags))]
    .filter(t => !have.includes(t))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 24);
  return all.length ? (
    <div className="device-known">
      <span className="muted">In use</span>
      {all.map(t => (
        <button key={t} type="button" className="tag" onClick={() => onAdd(t)}>
          {t}
        </button>
      ))}
    </div>
  ) : null;
}
export function TagsDialog({ ids }: { ids: string[] }) {
  const [t, setT] = useState(''),
    [op, setOp] = useState<'add' | 'set' | 'remove'>('add'),
    used = useFit(ids, id => may(id, 'edit')),
    { view, after } = useOutcome('Tags');
  if (view) return view;
  const go = async () => {
    const tags = splitTags(t);
    if (!tags.length && op !== 'set') fail('Enter at least one tag');
    if (tags.some(x => x.length > 63)) fail('A tag can hold 63 characters at most');
    const who = names(used);
    return after(await device.tag(used, op, tags), who, w => `Tags of ${w} saved`);
  };
  return (
    <Dialog title={`Tags, ${names(ids)}`} ok="Save" onOk={go}>
      <Choice
        label="What to do"
        value={op}
        onChange={setOp}
        options={[
          ['add', 'Add these tags'],
          ['set', 'Replace all tags with these'],
          ['remove', 'Remove these tags'],
        ]}
      />
      <Field label="Tags" hint="Separate tags with commas">
        <input autoFocus value={t} onChange={e => setT(e.target.value)} />
      </Field>
      <Known onAdd={x => setT(splitTags(`${t}, ${x}`).join(', '))} have={splitTags(t)} />
      <Targets all={ids} used={used} />
    </Dialog>
  );
}
export function MoveDialog({ ids }: { ids: string[] }) {
  const all = useStore(s => s.groups),
    able = useFit(ids, id => may(id, 'move')),
    kind = device.info(able[0] ?? ids[0])?.kind,
    moving = able.filter(id => device.info(id)?.kind === kind),
    { view, after } = useOutcome('Move');
  const groups = all.filter(
      g =>
        (!LIVE || meshOf(g.id).mtype === kind) &&
        device.takes(g.id) &&
        moving.some(id => device.info(id)?.group !== g.id),
    ),
    [g, setG] = useState(groups[0]?.id ?? ''),
    used = moving.filter(id => device.info(id)?.group !== g),
    name = groups.find(x => x.id === g)?.name;
  if (view) return view;
  if (!groups.length)
    return (
      <Dialog title={`Move ${names(ids)}`}>
        <p>There is no other device group of this type that you may add devices to.</p>
      </Dialog>
    );
  const why = (id: string) =>
      moving.includes(id)
        ? 'already in this group'
        : able.includes(id)
          ? 'another type of device'
          : 'you may not move it',
    go = async () => {
      if (!used.length) fail('Choose another group');
      const who = names(used);
      return after(await device.move(used, g), who, w => `Moved ${w} to ${name}`);
    };
  return (
    <Dialog title={`Move ${names(ids)}`} ok="Move" onOk={go}>
      <Choice
        label="Device group"
        value={g}
        onChange={setG}
        options={groups.map(x => [x.id, x.name] as const)}
        hint="The people and rules of the new group apply right away"
      />
      <Targets all={ids} used={used} why={why} always />
    </Dialog>
  );
}
export function RemoveDialog({ ids }: { ids: string[] }) {
  const [busy, setBusy] = useState(false),
    used = useHeld(ids, id => may(id, 'remove'), busy),
    agents = useHeld(used, id => may(id, 'uninstall'), busy),
    on = used.filter(id => (device.info(id)?.conn ?? 0) !== 0).length,
    [agent, setAgent] = useState(false),
    [sure, setSure] = useState(''),
    { view, after } = useOutcome('Remove devices'),
    many = used.length > 1;
  if (view) return view;
  const go = async () => {
    if (!used.length) fail('There is nothing to remove');
    if (many && sure !== used.join()) fail('Confirm that you want to remove these devices');
    const who = names(used);
    setBusy(true);
    try {
      const first = agent ? await device.uninstallAgent(agents) : undefined,
        kept = first?.bad.map(b => ({ ...b, why: `${b.why}. The device was not removed` })) ?? [];
      // A device whose agent stays would come right back, and its history would be gone for nothing.
      const left = used.filter(id => !kept.some(b => b.id === id)),
        o = left.length ? await device.remove(left) : ({ how: 'done', ok: [], bad: [] } satisfies Outcome);
      o.ok.forEach(closeTab);
      return after({ ...o, bad: [...kept, ...o.bad] }, who, w =>
        first ? `Asked the agent to uninstall and removed ${w}` : `Removed ${w}`,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title={`Remove ${names(ids)}?`} danger ok="Remove" busy={busy} onOk={go}>
      <p>The history and notes are deleted. A device with a running agent comes back the next time it connects.</p>
      <Targets all={ids} used={used} always />
      {many && (
        <p>
          {on} online, {used.length - on} offline.
        </p>
      )}
      {agents.length > 0 && (
        <Toggle
          label={
            agents.length > 1
              ? `First uninstall the agent on ${plural(agents.length, 'online device')}`
              : 'First uninstall the agent'
          }
          hint="A device whose agent stays connected is not removed"
          value={agent}
          onChange={setAgent}
        />
      )}
      {many && (
        <Tick
          label={`Yes, remove ${plural(used.length, 'device')}`}
          value={sure === used.join()}
          onChange={v => setSure(v ? used.join() : '')}
        />
      )}
    </Dialog>
  );
}

/* The agent itself */
export function UninstallDialog({ ids }: { ids: string[] }) {
  const [busy, setBusy] = useState(false),
    used = useHeld(ids, id => may(id, 'uninstall'), busy),
    [sure, setSure] = useState(''),
    { view, after } = useOutcome('Uninstall the agent');
  if (view) return view;
  const go = async () => {
    if (!used.length) fail('None of these devices is online');
    if (sure !== used.join()) fail('Confirm that you want to uninstall the agent');
    const who = names(used);
    setBusy(true);
    const o = await device.uninstallAgent(used).finally(() => setBusy(false));
    return after(
      o,
      who,
      w => `Asked ${w} to uninstall the agent. ${used.length > 1 ? 'They are' : 'It is'} disconnected now`,
    );
  };
  return (
    <Dialog title={`Uninstall the agent on ${names(ids)}?`} danger ok="Uninstall" busy={busy} onOk={go}>
      <p>You lose remote access until someone installs the agent on the device again. The device stays in the list.</p>
      <Targets all={ids} used={used} always />
      <Tick
        label={used.length > 1 ? `Yes, uninstall ${plural(used.length, 'agent')}` : 'Yes, uninstall the agent'}
        value={sure === used.join() && !!sure}
        onChange={v => setSure(v ? used.join() : '')}
      />
    </Dialog>
  );
}
type Act = AgentAction | 'file';
const acts: [Act, string, string, (m: May) => boolean, ok: string, did: string][] = [
  [
    'update',
    'Update the agent',
    'The agent checks the server for a newer version and replaces itself.',
    m => m.core && m.full,
    'Update',
    'look for a newer agent',
  ],
  [
    'restart',
    'Restart the agent service',
    'The device drops off for a few seconds.',
    m => m.console,
    'Restart agent',
    'restart the agent',
  ],
  [
    'default',
    'Load the server core',
    'The normal program part of the agent. Use this after trying another one.',
    m => m.core,
    'Load core',
    'load the server core',
  ],
  [
    'clear',
    'Remove the core',
    'Only the connection stays. Desktop, terminal and files stop until a core is loaded.',
    m => m.core,
    'Remove core',
    'remove the core',
  ],
  [
    'recovery',
    'Load the recovery core',
    'A small core with a console, for repairs.',
    m => m.core,
    'Load core',
    'load the recovery core',
  ],
  ['tiny', 'Load the tiny core', 'The smallest core there is.', m => m.core, 'Load core', 'load the tiny core'],
  [
    'file',
    'Load a core from a file',
    'For developers. The file runs with full rights on the device.',
    m => m.core && m.coreFile,
    'Load core',
    'load the core',
  ],
  [
    'soft',
    'Disconnect',
    'The connection is closed properly. The agent connects again by itself.',
    m => m.core,
    'Disconnect',
    'reconnect',
  ],
  [
    'hard',
    'Drop the connection',
    'The socket is closed at once, for an agent that hangs.',
    m => m.core,
    'Drop',
    'reconnect',
  ],
];
export function AgentDialog({ ids, start }: { ids: string[]; start?: Act }) {
  const fits = (id: string, a: (typeof acts)[number]) => {
      const i = device.info(id);
      return !!i && a[3](i.may);
    },
    open = acts.filter(a => ids.some(id => fits(id, a))),
    [act, setAct] = useState<Act>(start ?? open[0]?.[0] ?? 'default'),
    [file, setFile] = useState<File>(),
    [remote, setRemote] = useState(false),
    [path, setPath] = useState(''),
    now = acts.find(a => a[0] === act)!;
  const used = useFit(ids, id => fits(id, now) && (device.info(id)!.conn & 1) !== 0),
    { view, after } = useOutcome(now[1]);
  if (view) return view;
  const go = async () => {
    if (!used.length) fail('None of these devices is online');
    if (act === 'file' && !(remote ? path : file)) fail('Choose a file first');
    const who = names(used),
      o = await (act === 'file'
        ? device.coreFile(used, remote ? await device.serverFile(path) : file!)
        : device.agent(used, act));
    return after(o, who, w => `Asked ${w} to ${now[5]}`);
  };
  return (
    <Dialog title={`Agent on ${names(ids)}`} ok={now[4]} danger={['clear', 'hard', 'file'].includes(act)} onOk={go}>
      <Choice
        label="Action"
        value={act}
        onChange={setAct}
        options={open.map(a => [a[0], a[1]] as const)}
        hint={now[2]}
      />
      {act === 'file' && (
        <>
          {device.place().serverFiles && (
            <Choice
              label="File from"
              value={remote ? 1 : 0}
              onChange={v => setRemote(v === 1)}
              options={[
                [0, 'This computer'],
                [1, 'The server'],
              ]}
            />
          )}
          {remote ? (
            <div className="field">
              <span>{path ? `Core file: ${path.split('/').pop()}` : 'Core file'}</span>
              <ServerFilePicker ext="js" onPick={setPath} />
            </div>
          ) : (
            <FileInput label="Core file" accept=".js" onPick={f => setFile(f[0])} />
          )}
        </>
      )}
      <Targets all={ids} used={used} always={act === 'clear' || act === 'file'} />
    </Dialog>
  );
}
export function UploadDialog({ ids }: { ids: string[] }) {
  const used = useFit(ids, id => may(id, 'upload')),
    { view, after } = useOutcome('Upload files'),
    win = used.some(id => device.info(id)?.windows),
    other = used.some(id => !device.info(id)?.windows);
  const [files, setFiles] = useState<File[]>([]),
    [windows, setWindows] = useState(() => getPref('_uploadWindows', 'C:\\Temp')),
    [unix, setUnix] = useState(() => getPref('_uploadUnix', '/tmp')),
    [make, setMake] = useState(true),
    [overwrite, setOverwrite] = useState(false);
  if (view) return view;
  if (!used.length)
    return (
      <Dialog title={`Upload files to ${names(ids)}`}>
        <p>Files can only be sent to devices that are online and where your account may use files.</p>
      </Dialog>
    );
  const go = async () => {
    if (!files.length) fail('Choose at least one file');
    if ((win && !windows.trim()) || (other && !unix.trim())) fail('Enter the folder on the device');
    setPref('_uploadWindows', windows);
    setPref('_uploadUnix', unix);
    const who = names(used),
      o = await device.upload(used, files, {
        windows: win ? windows.trim() : '',
        unix: other ? unix.trim() : '',
        make,
        overwrite,
      });
    return after(o, who, w => `${plural(files.length, 'file')} on the way to ${w}`);
  };
  return (
    <Dialog title={`Upload files to ${names(ids)}`} ok="Upload" onOk={go}>
      <FileInput label="Files" multiple onPick={setFiles} />
      {win && (
        <Field label="Folder on Windows">
          <input className="mono" value={windows} onChange={e => setWindows(e.target.value)} />
        </Field>
      )}
      {other && (
        <Field label={win ? 'Folder on Linux, BSD and macOS' : 'Folder on the device'}>
          <input className="mono" value={unix} onChange={e => setUnix(e.target.value)} />
        </Field>
      )}
      <Tick
        label="Create the folder if it is missing"
        hint="The folders above it have to exist"
        value={make}
        onChange={setMake}
      />
      <Tick label="Replace files with the same name" value={overwrite} onChange={setOverwrite} />
      <p className="muted">
        Each device fetches the files from the server by itself. Its events show when a file arrived.
      </p>
      <Targets all={ids} used={used} />
    </Dialog>
  );
}

async function look(ids: string[]) {
  const on = ids.filter(id => may(id, 'details') && device.info(id)!.conn & 1),
    bad = (await Promise.allSettled(on.map(device.refreshReport))).filter(r => r.status === 'rejected').length;
  if (!on.length) toast(ids.length > 1 ? 'None of these devices is online' : 'The device is offline', 'bad');
  else if (bad) toast(`${plural(bad, 'device')} could not be reached`, 'bad');
  else toast(`Asked ${names(on)} to look again`, 'ok');
}
export function bulkItems(ids: string[]): Item[] {
  const go = (n: ReactNode) => () => openDialog(n),
    any = (f: keyof May) => ids.some(id => may(id, f)),
    when = (on: boolean, ...items: Item[]) => (on ? items : []);
  const blocks: Item[][] = [
    [
      { label: 'Power', disabled: !canPower(ids), run: go(<PowerDialog ids={ids} />) },
      { label: 'Run commands', disabled: !any('run') && !any('shellConsole'), run: go(<RunDialog ids={ids} />) },
      { label: 'Send a message', disabled: !any('message') && !any('push'), run: go(<NotifyDialog ids={ids} />) },
      ...when(any('openUrl'), { label: 'Open a web address', run: go(<OpenUrlDialog ids={ids} />) }),
      ...when(
        ids.some(id => may(id, 'console') && on(id, 'windows', 'linux', 'mac')),
        { label: 'Open a file or folder', run: go(<OpenFileDialog ids={ids} />) },
      ),
      ...when(any('upload'), { label: 'Upload files', run: go(<UploadDialog ids={ids} />) }),
      ...when(any('mqtt'), { label: 'Send an MQTT message', run: go(<MqttDialog ids={ids} />) }),
    ],
    [
      ...when(any('edit'), { label: 'Edit tags', run: go(<TagsDialog ids={ids} />) }),
      ...when(any('move'), { label: 'Move to a group', run: go(<MoveDialog ids={ids} />) }),
      ...when(any('event'), { label: 'Add an event', run: go(<EventDialog ids={ids} />) }),
    ],
    [
      ...when(any('core'), { label: 'Agent actions', run: go(<AgentDialog ids={ids} />) }),
      ...when(any('details'), { label: 'Refresh details', run: () => void look(ids) }),
    ],
    [
      ...when(any('uninstall'), { label: 'Uninstall the agent', danger: true, run: go(<UninstallDialog ids={ids} />) }),
      ...when(any('remove'), { label: 'Remove', danger: true, run: go(<RemoveDialog ids={ids} />) }),
    ],
  ];
  return blocks.filter(b => b.length).flatMap((b, i) => (i ? ['line' as const, ...b] : b));
}
export const TagList = ({ tags }: { tags: string[] }) => (
  <span className="tags">
    {tags.map(t => (
      <Tag key={t} tone={t === 'critical' ? 'warn' : undefined}>
        {t}
      </Tag>
    ))}
  </span>
);
