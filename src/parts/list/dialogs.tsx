import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, CircleAlert, CircleHelp, Info, TriangleAlert } from 'lucide-react';
import type { Msg } from '../../live/api.ts';
import { allows, FULL } from '../../live/core.ts';
import { plural } from '../../format.ts';
import { closeDialog, openDialog, toast, useStore } from '../../store.ts';
import { Button, Dialog, Field, IconButton, saveText, Segmented, Select, Toggle } from '../../ui/kit.tsx';
import { eventsMessageId } from '../library/messages.ts';
import type { Extras, Row } from './api.ts';
import { COLUMNS, columnOf } from './columns.tsx';
import { toAmt, toCsv, toJson } from './export.ts';
import { list } from './index.ts';
import { still } from './open.tsx';
import { getPicture, PICTURE, setCols, setPicture, setSearch, useCols, type Picture } from './settings.ts';
import { SESSIONS } from './words.ts';
import { encodings, near, qualities, rates, scalings } from '../../viewers/prefs.ts';

/** The row as it is now, so an open dialog follows what the device reports. */
function useRow(id: string): Row | undefined {
  useStore(s => s.rev);
  const d = useStore(s => s.devices.find(x => x.id === id));
  return d && { d, n: list.record(d) };
}

/** Every session on a device: who, what, how many. Own sessions can be ended, others need full rights. */
export function SessionsDialog({ id }: { id: string }) {
  const r = useRow(id),
    [busy, setBusy] = useState(''),
    [failed, setFailed] = useState('');
  if (!r)
    return (
      <Dialog title="Sessions">
        <p>This device is gone.</p>
      </Dialog>
    );
  const s: Msg = r.n.sessions ?? {},
    all = SESSIONS.flatMap(([kind, label]) =>
      kind === 'kvm' && s.multidesk
        ? []
        : Object.entries((s[kind] ?? {}) as Record<string, number>).map(([k, count]) => ({ kind, label, k, count })),
    ),
    full = list.rights(id) >>> 0 === FULL;
  const end = (kind: string, k: string) => {
    setBusy(kind + k);
    setFailed('');
    list
      .endSession(r.d, kind, k)
      .catch((e: Error) => setFailed(e.message))
      .finally(() => setBusy(''));
  };
  return (
    <Dialog title={`Connected to ${r.d.name}`}>
      {!all.length && <p className="muted">Nobody is connected.</p>}
      <ul className="list-people">
        {all.map(({ kind, label, k, count }) => {
          const mine = k.split('/').slice(0, 3).join('/') === list.myId(),
            name = k === 'busy' ? 'The device is busy' : list.person(k, r.n);
          return (
            <li key={kind + k}>
              <div>
                <b>{name}</b>
                <small className="muted">
                  {label}
                  {count > 1 && `, ${count} sessions`}
                  {mine && ', you'}
                </small>
              </div>
              {k !== 'busy' && kind !== 'registry' && (mine || full) && (
                <Button disabled={!!busy} onClick={() => end(kind, k)} aria-label={`End ${label} session of ${name}`}>
                  {busy === kind + k && <span className="spinner small" />}End
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
    </Dialog>
  );
}
export function HelpDialog({ id }: { id: string }) {
  const r = useRow(id),
    help = Object.entries((r?.n.sessions?.help ?? {}) as Record<string, string>),
    [busy, setBusy] = useState(''),
    [failed, setFailed] = useState('');
  const dismiss = (app: string) => {
    setBusy(app);
    setFailed('');
    list
      .dismissHelp(r!.d, app)
      .then(
        () => {
          toast('Help request closed', 'ok');
          if (help.length < 2) closeDialog();
        },
        (e: Error) => setFailed(e.message),
      )
      .finally(() => setBusy(''));
  };
  return (
    <Dialog title={r ? `Help requested on ${r.d.name}` : 'Help requested'}>
      {!help.length && <p className="muted">Nobody is asking for help now.</p>}
      <ul className="list-people">
        {help.map(([app, text]) => (
          <li key={app}>
            <div>
              <b>{app}</b>
              <span className="list-text">{String(text)}</span>
            </div>
            {(list.rights(id) & 8) !== 0 && (
              <Button disabled={!!busy} onClick={() => dismiss(app)}>
                {busy === app && <span className="spinner small" />}Mark as done
              </Button>
            )}
          </li>
        ))}
      </ul>
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
    </Dialog>
  );
}
/** Texts the agent wants administrators to see. Some come as a number with values. */
const messageText = (m: Msg) => {
  const t = m.msgid != null && eventsMessageId[m.msgid];
  return t ? t.replace(/\{(\d+)\}/g, (_, i) => String(m.msgargs?.[i] ?? m.msgArgs?.[i] ?? '')) : String(m.msg ?? m);
};
export function MessagesDialog({ id }: { id: string }) {
  const r = useRow(id),
    all = Object.entries((r?.n.sessions?.msg ?? {}) as Record<string, Msg>);
  return (
    <Dialog title={r ? `Messages from ${r.d.name}` : 'Messages'}>
      {!all.length && <p className="muted">There are no messages now.</p>}
      <ul className="list-people">
        {all.map(([k, m]) => {
          const icon = Number(m?.icon ?? 1),
            I = icon === 3 || icon === 2 ? TriangleAlert : icon === 4 ? CircleAlert : icon === 5 ? CircleHelp : Info;
          return (
            <li key={k}>
              <I size={17} aria-hidden className={icon === 2 || icon === 3 ? 'warn' : ''} />
              <div>
                <span className="list-text">{messageText(m)}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

type Format = 'csv' | 'json' | 'amt';
export function ExportDialog({ rows, some }: { rows: Row[]; some: boolean }) {
  const [as, setAs] = useState<Format>('csv'),
    [full, setFull] = useState(false),
    withAmt = rows.filter(r => r.n.intelamt).length,
    detailed = full && as !== 'amt';
  const mayDetail = rows.some(r => allows(list.rights(r.d.id), 'details'));
  const save = async () => {
    const now = still(rows.map(r => r.d.id)),
      gone = rows.length - now.length;
    if (!now.length) throw new Error('These devices are not in the list any more.');
    const text = detailed
      ? await list.details(
          now.map(r => r.d.id),
          as,
        )
      : as === 'csv'
        ? toCsv(now)
        : as === 'json'
          ? toJson(now)
          : toAmt(now);
    if (!text) throw new Error('The server sent no information for these devices.');
    saveText(as === 'amt' ? 'computerlist.json' : `devices${detailed ? '-details' : ''}.${as}`, text);
    if (gone) toast(`${plural(gone, 'device')} left out, not in the list any more`);
  };
  return (
    <Dialog
      title={some ? `Export ${plural(rows.length, 'selected device')}` : `Export ${plural(rows.length, 'device')}`}
      ok="Download"
      onOk={save}
    >
      <Segmented<Format>
        label="Format"
        value={as}
        onChange={setAs}
        options={[
          { id: 'csv', label: 'CSV' },
          { id: 'json', label: 'JSON' },
          ...(withAmt ? [{ id: 'amt' as const, label: 'Intel AMT list' }] : []),
        ]}
      />
      {as === 'amt' ? (
        <p>
          {plural(withAmt, 'device')} with Intel AMT, as a computer list for MeshCommander. Passwords are not included.
        </p>
      ) : (
        <>
          {mayDetail && (
            <Toggle
              label="Include hardware and software details"
              hint="Everything the agents have reported. This takes longer."
              value={full}
              onChange={setFull}
            />
          )}
          <p className="muted">
            {as === 'csv'
              ? 'One line for each device. Opens in any spreadsheet.'
              : 'The records as the server keeps them.'}
          </p>
        </>
      )}
    </Dialog>
  );
}

/** Each example can be tried with a click. */
const SEARCHES: [string, string, string?][] = [
  ['name', 'Part of the name', 'kiosk'],
  ['user:', 'Signed-in user, also u:', 'user:anna'],
  ['ip:', 'Local or public address', 'ip:192.168'],
  ['group:', 'Device group, also g:', 'group:office'],
  ['tag:', 'Tag, also t:. Alone it finds devices without tags', 'tag:pos'],
  ['atag:', 'Tag of the agent, also a:', 'atag:lab'],
  ['os:', 'Operating system', 'os:windows 11'],
  ['desc:', 'Description', 'desc:front desk'],
  ['amt:', 'Intel AMT. A number finds one state, 2 is active', 'amt:2'],
  ['c:', 'How it is connected: agent, cira, amt, relay, mqtt, local', 'c:agent'],
  ['wsc:', 'Windows security: ok, any (some problem), noav, noupdate, nofirewall', 'wsc:any'],
  ['*', 'Devices with a star', '*'],
];
export function SearchHelp() {
  const run = (q: string) => {
    setSearch(q);
    closeDialog();
  };
  return (
    <Dialog title="Search devices">
      <p>Type part of a name, or one of these words. Capital letters do not matter.</p>
      <table className="list-help">
        <tbody>
          {SEARCHES.map(([w, what, ex]) => (
            <tr key={w}>
              <th scope="row">{w}</th>
              <td>{what}</td>
              <td>
                {ex && (
                  <button type="button" className="textlink" onClick={() => run(ex)}>
                    {ex}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Combine them with <b>and</b>, <b>or</b> or a comma. Put <b>!</b> in front for the opposite.{' '}
        <button type="button" className="textlink" onClick={() => run('os:windows and !wsc:ok')}>
          os:windows and !wsc:ok
        </button>
      </p>
    </Dialog>
  );
}

/** Which columns, in which order. Applied at once. */
export function ColumnsDialog() {
  const cols = useCols(),
    on = cols.filter(c => columnOf.has(c)),
    off = COLUMNS.filter(c => !cols.includes(c.id)),
    desc = cols.includes('desc');
  const put = (ids: string[]) => setCols([...(desc ? ['desc'] : []), ...ids]),
    move = (i: number, by: number) => {
      const l = [...on];
      [l[i], l[i + by]] = [l[i + by], l[i]];
      put(l);
    };
  const line = (id: string, i: number) => {
    const c = columnOf.get(id)!;
    return (
      <li key={id}>
        <label>
          <input
            type="checkbox"
            checked={i >= 0}
            onChange={() => put(i >= 0 ? on.filter(x => x !== id) : [...on, id])}
          />
          <span>
            {c.label}
            {c.hint && <small className="muted">{c.hint}</small>}
          </span>
        </label>
        {i >= 0 && (
          <>
            <IconButton icon={ArrowUp} label={`Move ${c.label} up`} disabled={i === 0} onClick={() => move(i, -1)} />
            <IconButton
              icon={ArrowDown}
              label={`Move ${c.label} down`}
              disabled={i === on.length - 1}
              onClick={() => move(i, 1)}
            />
          </>
        )}
      </li>
    );
  };
  return (
    <Dialog title="Columns">
      <Toggle
        label="Description under the name"
        value={desc}
        onChange={v => setCols([...(v ? ['desc'] : []), ...on])}
      />
      <h3>Shown</h3>
      <ul className="list-cols">{on.map(line)}</ul>
      {!on.length && <p className="muted">Only the name is shown.</p>}
      <h3>Not shown</h3>
      <ul className="list-cols">{off.map(c => line(c.id, -1))}</ul>
      <div>
        <Button onClick={() => setCols(null)}>Back to the usual columns</Button>
      </div>
    </Dialog>
  );
}

const KEYS: [string, string[]][] = [
  ['Search the list', ['any letter']],
  ['Clear the selection, then the search', ['Esc']],
  ['Find a device, person or page', ['Ctrl', 'K']],
  ['Show the names the systems report', ['Ctrl', '`']],
  ['Close dialogs and sessions, back to the list', ['Shift', 'Esc']],
  ['This list', ['?']],
];
const IN_LIST: [string, string[]][] = [
  ['Move', ['↑', '↓']],
  ['Fold or open a section', ['←', '→']],
  ['Open', ['Enter']],
  ['Open in a new tab', ['Shift', 'Enter']],
  ['Select', ['Space']],
  ['Select a range', ['Shift', '↑ ↓']],
  ['Select all', ['Ctrl', 'A']],
  ['Menu', ['Shift', 'F10']],
];
export function KeysDialog() {
  const mac = /Mac/.test(navigator.userAgent),
    table = (rows: [string, string[]][]) => (
      <dl className="list-keys">
        {rows.map(([what, keys]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>
              {keys.map(k => (
                <kbd key={k}>{mac && k === 'Ctrl' && what !== 'Show the names the systems report' ? '⌘' : k}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    );
  return (
    <Dialog title="Keyboard shortcuts">
      <h3>On the devices page</h3>
      {table(KEYS)}
      <h3>With a device in the list focused</h3>
      {table(IN_LIST)}
    </Dialog>
  );
}

/** A dialog the server administrator wrote in the server's configuration. All texts are shown as plain text. */
export function CustomDialog({
  of: x,
  name,
  from,
  done,
}: {
  of: Extras['dialogs'][string];
  name: string;
  /** Asked when it is sent, with the devices selected by then. */ from: () => Msg;
  done: (clear: boolean) => void;
}) {
  const fields = Object.entries(x.elements ?? {}),
    [v, setV] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        fields.map(([k, f]) => [k, f.type === 'droplist' ? (Object.keys(f.options ?? {})[0] ?? '') : '']),
      ),
    );
  const put = (k: string, t: string) => setV({ ...v, [k]: t });
  return (
    <Dialog
      title={String(x.title ?? 'Action')}
      ok="OK"
      onOk={async () => {
        list.customEvent({ section: 'dialogs', element: name, src: from(), values: v, logmsg: x.logmsg });
        done(!!x.deselectdevices);
      }}
    >
      {x.text && <p className="list-text">{String(x.text)}</p>}
      {fields.map(([k, f]): ReactNode => (
        <Field key={k} label={String(f.name ?? k)}>
          {f.type === 'textarea' ? (
            <textarea rows={4} value={v[k]} onChange={e => put(k, e.target.value)} />
          ) : f.type === 'droplist' ? (
            <Select
              value={String(f.options?.[v[k]] ?? '')}
              options={Object.values(f.options ?? {}).map(String)}
              onChange={t => put(k, Object.entries(f.options ?? {}).find(([, l]) => String(l) === t)?.[0] ?? '')}
            />
          ) : (
            <input value={v[k]} onChange={e => put(k, e.target.value)} />
          )}
        </Field>
      ))}
    </Dialog>
  );
}
/** Buttons that say nothing about a selection work without one, like on the stock page. */
export const fits = (b: { selection?: string }, n: number) =>
  b.selection === 'one' ? n === 1 : b.selection === 'many' ? n > 0 : true;
export function customButton(x: Extras, id: string, picked: string[], clear: () => void) {
  const b = x.buttons[id],
    dialog = /^dialog:(.+)$/.exec(b.action ?? '')?.[1];
  const from = () => {
    const now = still(picked).map(r => r.n._id as string);
    if (!fits(b, now.length)) throw new Error('The selected devices are not in the list any more.');
    return { section: 'devicesbarbuttons', element: id, selectedDevices: now };
  };
  if (dialog && x.dialogs[dialog])
    return openDialog(
      <CustomDialog
        of={x.dialogs[dialog]}
        name={dialog}
        from={from}
        done={c => {
          if (c || b.deselectdevices) clear();
        }}
      />,
    );
  try {
    list.customEvent({ ...from(), logmsg: b.logmsg });
    toast(`${b.name} sent`, 'ok');
    if (b.deselectdevices) clear();
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
}

/** Picture settings of the small screens. They are kept apart from those of a full session. */
export function PictureDialog({ apply }: { apply: (p: Picture) => void }) {
  const [p, setP] = useState(getPicture),
    pick = (l: [string, number][], v: number) =>
      l.find(
        x =>
          x[1] ===
          near(
            l.map(y => y[1]),
            v,
          ),
      )![0],
    qs = qualities(true).map((q): [string, number] => [`${q}%`, q]);
  const line = (label: string, l: [string, number][], k: keyof Picture) => (
    <Field label={label}>
      <Select
        value={pick(l, Number(p[k]))}
        options={l.map(x => x[0])}
        onChange={t => setP({ ...p, [k]: l.find(x => x[0] === t)![1] })}
      />
    </Field>
  );
  return (
    <Dialog
      title="Picture of the small screens"
      ok="Apply"
      onOk={() => {
        setPicture(p);
        apply(p);
      }}
    >
      <div className="two">
        {line('Quality', qs, 'quality')}
        {line('Size of the picture', scalings, 'scaling')}
        {line('Refresh', rates, 'framerate')}
        {line('Format', encodings, 'agentencoding')}
      </div>
      <p className="muted">
        Lower values use less of the network and of the devices. A full session has its own settings.
      </p>
      <div>
        <Button onClick={() => setP(PICTURE)}>Usual settings</Button>
      </div>
    </Dialog>
  );
}
