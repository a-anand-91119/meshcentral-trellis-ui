import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Download } from 'lucide-react';
import { toast } from '../../store.ts';
import { Button, Dialog, saveText, Select } from '../../ui/kit.tsx';
import { csv } from '../../format.ts';

export const failure = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'bad');
export const run = (p: Promise<unknown>) => {
  void p.catch(failure);
};
/** Web addresses only. Plugins and Google Drive send addresses of their own. */
export const safeUrl = (value: unknown) => {
  try {
    const u = new URL(String(value));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined;
  } catch {
    return undefined;
  }
};
export const copy = (text: string) =>
  run(
    navigator.clipboard.writeText(text).then(
      () => toast('Copied', 'ok'),
      () => {
        throw new Error('The browser did not allow copying');
      },
    ),
  );

/** A spreadsheet reads a cell that starts with = + - or @ as a formula. Text from devices must never become one. */
export const saveCsv = (name: string, rows: unknown[][]) => saveText(name, csv(rows));

/** The kit's select shows plain text. This one keeps an id behind each line, also when two lines read the same. */
export function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
}) {
  const lines = options.map((o, i) => ({
    id: o.id,
    text: options.findIndex(p => p.label === o.label) === i ? o.label : `${o.label} (${i + 1})`,
  }));
  return (
    <Select
      label={label}
      value={lines.find(o => o.id === value)?.text ?? lines[0]?.text ?? ''}
      options={lines.map(o => o.text)}
      onChange={text => {
        const o = lines.find(l => l.text === text);
        if (o) onChange(o.id);
      }}
    />
  );
}

/** One thing you can do: what it is called, what happens, and the button. */
export function Action({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) {
  return (
    <div className="setting server-action">
      <div>
        <b>{title}</b>
        <small>{text}</small>
      </div>
      <div className="row">{children}</div>
    </div>
  );
}

/** Loads something when a dialog opens. */
export function useLoaded<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [value, setValue] = useState<T>(),
    [failed, setFailed] = useState(''),
    [turn, setTurn] = useState(0);
  useEffect(() => {
    let here = true;
    load().then(
      v => {
        if (here) {
          setValue(v);
          setFailed('');
        }
      },
      (e: Error) => {
        if (here) setFailed(e.message);
      },
    );
    return () => {
      here = false;
    };
  }, [...deps, turn]);
  return { value, failed, again: () => setTurn(t => t + 1) };
}
/** For something that is already shown but could not be read again. */
export const Stale = ({ failed }: { failed: string }) =>
  failed ? (
    <p className="failed" role="alert">
      Could not read it again: {failed}. This is what it was before.
    </p>
  ) : null;
export const Loading = ({ failed }: { failed: string }) =>
  failed ? (
    <p className="failed" role="alert">
      {failed}
    </p>
  ) : (
    <p className="muted" role="status">
      Loading…
    </p>
  );

/** Text from the server, to read, copy or save. */
export function TextDialog({ title, file, text }: { title: string; file: string; text: string }) {
  return (
    <Dialog wide title={title}>
      <pre className="output server-text" tabIndex={0}>
        {text}
      </pre>
      <TextTools file={file} text={text} />
    </Dialog>
  );
}
export function TextTools({ file, text, children }: { file: string; text: string; children?: ReactNode }) {
  return (
    <div className="row">
      <Button icon={Copy} onClick={() => copy(text)}>
        Copy
      </Button>
      <Button icon={Download} onClick={() => saveText(file, text)}>
        Download
      </Button>
      {children}
    </div>
  );
}
