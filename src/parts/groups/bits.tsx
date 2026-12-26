import { useState, type ReactNode } from 'react';
import { ChevronDown, Copy, Download } from 'lucide-react';
import { toast } from '../../store.ts';
import { Button, Field, IconButton } from '../../ui/kit.tsx';
import type { Link } from './links.ts';
import { groups } from './service.ts';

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
}: {
  label: ReactNode;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) => (
  <label className="groups-tick">
    <input type="checkbox" checked={value} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    <span>{label}</span>
  </label>
);
/** Resolves after telling the person, so a dialog can wait for it. */
export const done = (p: Promise<unknown>, text: string) => p.then(() => toast(text, 'ok'));
export const fail = (text: string) => {
  throw new Error(text);
};
export const copy = (text: string, what = 'Copied') =>
  navigator.clipboard.writeText(text).then(
    () => toast(what, 'ok'),
    () => toast('The browser did not allow copying. Select the text instead.', 'bad'),
  );
export function saveFile(name: string, content: Blob | string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/** One file: a button that downloads it and one that copies its address. */
export function FileRow({ label, link, hint }: { label: string; link: Link; hint?: string }) {
  const href = groups.download(link.path),
    body = (
      <>
        <Download size={15} aria-hidden />
        Download
      </>
    );
  return (
    <div className="groups-file">
      <div>
        <b>{label}</b>
        {hint && <small className="muted">{hint}</small>}
      </div>
      <IconButton
        icon={Copy}
        label={`Copy the address of ${label}`}
        onClick={() => void copy(link.url, 'Address copied')}
      />
      {href ? (
        <a className="btn plain" href={href} download aria-label={`Download ${label}`}>
          {body}
        </a>
      ) : (
        <Button aria-label={`Download ${label}`} onClick={() => toast('Downloads work in the live version')}>
          {body}
        </Button>
      )}
    </div>
  );
}
/** A button that shows it is busy, and the reason when it fails. */
export function Act({
  children,
  run,
  kind,
}: {
  children: ReactNode;
  run: () => Promise<unknown>;
  kind?: 'primary' | 'plain' | 'quiet';
}) {
  const [busy, setBusy] = useState(false),
    [bad, setBad] = useState('');
  return (
    <>
      <Button
        kind={kind}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setBad('');
          run()
            .catch((e: Error) => setBad(e.message))
            .finally(() => setBusy(false));
        }}
      >
        {busy && <span className="spinner small" />}
        {children}
      </Button>
      {bad && (
        <p className="failed groups-wide" role="alert">
          {bad}
        </p>
      )}
    </>
  );
}
