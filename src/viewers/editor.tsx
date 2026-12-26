/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { useState } from 'react';
import { getPref, setPref } from '../live/prefs.ts';
import { Button, Dialog, Select } from '../ui/kit.tsx';

const encodings = ['UTF-8', 'One byte per character'],
  sizes = ['100%', '125%', '150%', '200%'];
const ends: [string, string][] = [
  ['Windows line endings', '\r\n'],
  ['Linux line endings', '\n'],
  ['Old Mac line endings', '\r'],
];
const utf = (d: Uint8Array) => {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(d);
  } catch {
    return null;
  }
};
const raw = (d: Uint8Array) => {
  let s = '';
  for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192));
  return s;
};
/** Null when a character does not fit in one byte. */
const toRaw = (t: string) => {
  const d = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c > 255) return null;
    d[i] = c;
  }
  return d;
};
/** UTF-16, which many Windows programs write. It is known by its mark, or by every other byte being zero as English text has it. */
export function wide(d: Uint8Array): { text: string; big: boolean; mark: boolean } | null {
  if (d.length < 2 || d.length % 2) return null;
  let first = 0,
    second = 0;
  for (let i = 0; i < d.length; i += 2) {
    if (!d[i]) first++;
    if (!d[i + 1]) second++;
  }
  const mark = (d[0] === 255 && d[1] === 254) || (d[0] === 254 && d[1] === 255),
    big = mark ? d[0] === 254 : !second && first > d.length / 4;
  if (!mark && !big && (first || second <= d.length / 4)) return null;
  try {
    return { text: new TextDecoder(big ? 'utf-16be' : 'utf-16le', { fatal: true }).decode(d), big, mark };
  } catch {
    return null;
  }
}
const toWide = (t: string, big: boolean, mark: boolean) => {
  const s = (mark ? '\ufeff' : '') + t,
    d = new Uint8Array(s.length * 2),
    v = new DataView(d.buffer);
  for (let i = 0; i < s.length; i++) v.setUint16(i * 2, s.charCodeAt(i), !big);
  return d;
};
const unix = (t: string) => t.replace(/\r\n?/g, '\n');

/** Edits a small file. Files that are not valid UTF-8 open byte by byte, so saving never changes what was not touched. */
export function EditDialog({
  name,
  data,
  plain,
  changed,
  waits,
  onSave,
}: {
  name: string;
  data: Uint8Array;
  plain?: boolean;
  /** Asked before saving. A reason to ask the person first, or nothing. */ changed?: () => Promise<string>;
  /** Whether saving has to wait for an upload that runs. */ waits?: () => boolean;
  onSave: (d: Uint8Array<ArrayBuffer>) => Promise<unknown>;
}) {
  const [first] = useState(() => {
    const w = wide(data),
      t = w ? w.text : utf(data);
    return { enc: t === null ? 1 : 0, text: t ?? raw(data), wide: w };
  });
  const [enc, setEnc] = useState(first.enc),
    [t, setT] = useState(() => unix(first.text)),
    [bad, setBad] = useState('');
  // The kind most lines end with. A file that mixes them is changed by saving, so that is said.
  const [count] = useState(() => {
      const n = (x: RegExp) => first.text.match(x)?.length ?? 0,
        win = n(/\r\n/g);
      return [win, n(/\n/g) - win, n(/\r/g) - win];
    }),
    mixed = count.filter(Boolean).length > 1;
  const [end, setEnd] = useState(() => (Math.max(...count) ? count.indexOf(Math.max(...count)) : 1));
  const [wrap, setWrap] = useState(getPref('_editorWrap', '1') === '1'),
    [size, setSize] = useState(getPref('_editorSize', '0'));
  const turn = (name1: string) => {
    const next = encodings.indexOf(name1),
      d = enc ? toRaw(t) : new TextEncoder().encode(t),
      as = d && (next ? raw(d) : utf(d));
    if (as === null)
      return setBad(next ? 'This text cannot be shown byte by byte.' : 'This is not UTF-8 text, so it stays as it is.');
    setBad('');
    setEnc(next);
    setT(as);
  };
  const [start] = useState(end),
    edited = t !== unix(first.text) || enc !== first.enc || end !== start,
    [warned, setWarned] = useState(''),
    [wait, setWait] = useState(false);
  const save = async () => {
    const text = t.replace(/\n/g, ends[end][1]),
      d = !edited
        ? new Uint8Array(data)
        : first.wide
          ? toWide(text, first.wide.big, first.wide.mark)
          : enc
            ? toRaw(text)
            : new TextEncoder().encode(text);
    setWait(!!waits?.());
    if (!d) {
      setBad('Some characters do not fit in one byte. Switch to UTF-8 to keep them.');
      return false;
    }
    if (!warned && changed) {
      const why = await changed();
      if (why) {
        setWarned(why);
        return false;
      }
    }
    return onSave(d);
  };
  return (
    <Dialog
      wide
      title={name}
      danger={!!warned}
      ok={warned ? 'Save anyway' : 'Save'}
      onOk={save}
      unsaved={edited}
      note={wait ? 'Saved after the upload that is running' : `${t.split('\n').length} lines`}
    >
      <div className="row">
        <Button
          on={wrap}
          onClick={() => {
            setWrap(!wrap);
            setPref('_editorWrap', wrap ? '0' : '1');
          }}
        >
          Wrap lines
        </Button>
        <Select
          label="Text size"
          value={sizes[Number(size)] ?? sizes[0]}
          onChange={v => {
            const i = String(sizes.indexOf(v));
            setSize(i);
            setPref('_editorSize', i);
          }}
          options={sizes}
        />
        {first.wide ? (
          <span className="muted">UTF-16</span>
        ) : (
          !plain && <Select label="Encoding" value={encodings[enc]} onChange={turn} options={encodings} />
        )}
        <Select
          label="Line endings"
          value={ends[end][0]}
          onChange={v => setEnd(ends.findIndex(e => e[0] === v))}
          options={ends.map(e => e[0])}
        />
      </div>
      {mixed && (
        <p className="muted" role="note">
          The lines of this file end in different ways. Saving gives all of them {ends[end][0].replace('Old', 'old')}.
        </p>
      )}
      {warned && (
        <p className="failed" role="alert">
          {warned}
        </p>
      )}
      {bad && (
        <p className="failed" role="alert">
          {bad}
        </p>
      )}
      <textarea
        className="mono files-text"
        rows={18}
        autoFocus
        value={t}
        wrap={wrap ? 'soft' : 'off'}
        style={{ fontSize: `calc(13px * ${parseInt(sizes[Number(size)] ?? '100') / 100})` }}
        onChange={x => setT(x.target.value)}
        aria-label={`Contents of ${name}`}
        spellCheck={false}
      />
    </Dialog>
  );
}
