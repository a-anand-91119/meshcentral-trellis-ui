import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { plural } from '../../format.ts';
import { get, toast } from '../../store.ts';
import { Dialog, Field } from '../../ui/kit.tsx';
import type { May, Miss, Outcome } from './api.ts';
import { device } from './index.ts';

/** A select whose choices have a value of their own. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <span className="select">
        <select value={String(value)} onChange={e => onChange(options.find(([v]) => String(v) === e.target.value)![0])}>
          {options.map(([v, l]) => (
            <option key={v} value={String(v)}>
              {l}
            </option>
          ))}
        </select>
        <ChevronDown size={14} aria-hidden />
      </span>
    </Field>
  );
}
export const Tick = ({
  label,
  value,
  onChange,
  disabled,
  hint,
}: {
  label: ReactNode;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  hint?: string;
}) => (
  <label className="device-tick">
    <input type="checkbox" checked={value} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    <span>
      {label}
      {hint && <small>{hint}</small>}
    </span>
  </label>
);

export const nameOf = (id: string) => get().devices.find(d => d.id === id)?.name ?? 'this device';
export const names = (ids: string[]) => (ids.length === 1 ? nameOf(ids[0]) : plural(ids.length, 'device'));
export const may = (id: string, what: keyof May) => device.info(id)?.may[what] === true;
export const able = (ids: string[], what: keyof May) => ids.filter(id => may(id, what));
/** Why an action leaves a device out, when the action has no better reason of its own. */
export const whyNot = (id: string) => {
  const i = device.info(id);
  return !i
    ? 'no longer there'
    : i.kind === 2 && !(i.conn & 1)
      ? 'offline'
      : 'not possible there, or not allowed for you';
};
/** Names are not unique, so the group and the start of the id go with them. */
const place = (id: string) => {
  const i = device.info(id),
    g = i && get().groups.find(x => x.id === i.group)?.name;
  return i ? [g, `id ${i.id.slice(0, 8)}`].filter(Boolean).join(', ') : '';
};
const Which = ({ id, why }: { id: string; why?: string }) => (
  <li>
    <b>{nameOf(id)}</b>
    <small>{[place(id), why && `Left out: ${why}`].filter(Boolean).join('. ')}</small>
  </li>
);
/** Which devices an action is for, and which of the chosen ones it leaves out and why. `always` also tells a single device apart from others with its name. */
export function Targets({
  all,
  used,
  why = whyNot,
  always,
}: {
  all: string[];
  used: string[];
  why?: (id: string) => string;
  always?: boolean;
}) {
  const out = all.filter(id => !used.includes(id)),
    twin = all.length === 1 && get().devices.filter(d => d.name === nameOf(all[0])).length > 1;
  if (all.length === 1)
    return out.length ? (
      <p className="muted">Not possible right now: {why(all[0])}.</p>
    ) : always || twin ? (
      <p className="muted">{place(all[0])}</p>
    ) : null;
  return (
    <details className="device-targets">
      <summary>
        {used.length ? plural(used.length, 'device') : 'None of these devices'}
        {out.length > 0 && <span>, {out.length} left out</span>}
      </summary>
      <ul>
        {used.map(id => (
          <Which key={id} id={id} />
        ))}
        {out.map(id => (
          <Which key={id} id={id} why={why(id)} />
        ))}
      </ul>
    </details>
  );
}
/** Shows how a request about several devices ended. When all went well it says so and the dialog closes, otherwise it lists the ones that failed and why. */
export function useOutcome(title: string) {
  const [end, setEnd] = useState<{ text: string; bad: Miss[] }>(),
    here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  /** `who` are the devices in words, taken before the request: a removed one has no name any more. */
  const after = (o: Outcome, who: string, say: (who: string, o: Outcome) => string) => {
    const text = o.ok.length ? say(o.bad.length ? plural(o.ok.length, 'device') : who, o) : '';
    if (!o.bad.length) {
      if (text) toast(text, 'ok');
      return true;
    }
    if (o.bad.length === 1 && !o.ok.length) fail(`${o.bad[0].why}.`);
    if (here.current) setEnd({ text, bad: o.bad });
    else
      toast(
        `${title}: ${text ? `${text}. ` : ''}It did not work for ${o.bad.length > 3 ? plural(o.bad.length, 'device') : o.bad.map(b => b.name).join(', ')}`,
        'bad',
      );
    return false;
  };
  const view = end && (
    <Dialog key="end" title={title}>
      {end.text && <p>{end.text}.</p>}
      <div>
        <h3>{end.text ? 'Not done' : 'Nothing was done'}</h3>
        <ul className="device-missed">
          {end.bad.map(b => (
            <li key={b.id}>
              <b>{b.name}</b>
              <small>{b.why}</small>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
  return { view, after };
}
export const fail = (text: string): never => {
  throw new Error(text);
};
export const said = (p: Promise<unknown>, text: string) =>
  p.then(() => {
    toast(text, 'ok');
  });
export const copy = (text: string, what = 'Copied') =>
  navigator.clipboard.writeText(text).then(
    () => toast(what, 'ok'),
    () => toast('The browser did not allow copying. Select the text instead.', 'bad'),
  );
export const splitTags = (tags: string) => [
  ...new Set(
    tags
      .split(',')
      .map(t => t.trim())
      .filter(Boolean),
  ),
];

/** Browsers only allow a new tab during the click, so it opens empty and gets its address when the server has answered. */
export async function openLater(address: Promise<string>) {
  const w = window.open('', '_blank');
  if (w) w.opener = null;
  try {
    const url = await address;
    if (!/^https?:\/\//.test(url)) fail('The server gave an address that cannot be opened');
    if (w) w.location.replace(url);
    else fail('The browser blocked the new tab. Allow pop-ups for this page and try again.');
  } catch (e) {
    w?.close();
    throw e;
  }
}
/** For addresses only a program on this computer understands, and for downloads. */
export function follow(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.click();
}
export const FileInput = ({
  label,
  onPick,
  multiple,
  accept,
  hint,
}: {
  label: string;
  onPick: (f: File[]) => void;
  multiple?: boolean;
  accept?: string;
  hint?: string;
}) => (
  <Field label={label} hint={hint}>
    <input
      type="file"
      className="device-file"
      multiple={multiple}
      accept={accept}
      onChange={e => onPick([...(e.target.files ?? [])])}
    />
  </Field>
);
