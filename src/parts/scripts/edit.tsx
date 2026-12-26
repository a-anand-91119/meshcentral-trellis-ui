import { useRef, useState } from 'react';
import { bytes, plural } from '../../format.ts';
import { toast } from '../../store.ts';
import { Dialog, Field } from '../../ui/kit.tsx';
import { Choice, FileInput, Tick } from '../device/bits.tsx';
import { freeName, rename, same, save, taken, textOf, type Script, type Spot } from './store.ts';
import { badName, baseOf, describe, kindOf, KINDS, LIMIT, sizeOf, withDescription, type Ext } from './text.ts';

const unix = (t: string) => t.replace(/\r\n?/g, '\n'),
  fail = (why: string): never => {
    throw new Error(why);
  };
const shared = (p?: Spot) =>
  p && !p.mine
    ? `Everybody who may use the files of ${p.name} can read, change and run it. Do not write passwords into it.`
    : 'It is kept in your own files. Do not write passwords into it: the commands of every run are written to the event log.';
const start: Record<Ext, string> = { ps1: '', bat: '@echo off\n', sh: '#!/bin/sh\n', agentconsole: '' };

/** Edits a script, or makes one. The description is the first comment of the file, so both fields show the same text. */
export function EditDialog({
  s,
  text: given,
  places,
  first,
  done,
}: {
  s?: Script;
  text: string;
  places: Spot[];
  first?: Spot;
  done: () => void;
}) {
  const [opened] = useState(() => unix(given)),
    [name, setName] = useState(''),
    [ext, setExt] = useState<Ext>(s?.ext ?? 'ps1'),
    [place, setPlace] = useState((s?.place ?? first ?? places[0])?.name),
    [t, setT] = useState(s ? opened : start.ps1),
    [stale, setStale] = useState(false),
    rows = useRef<HTMLDivElement>(null);
  const at = s?.place ?? places.find(p => p.name === place),
    windows = ext === 'ps1' || ext === 'bat',
    ends = s ? /\r\n/.test(given) : windows,
    out = () => (ends ? t.replace(/\n/g, '\r\n') : t),
    size = sizeOf(out()),
    lines = t.split('\n').length,
    edited = s ? t !== opened : t !== start[ext] || !!name.trim();
  const turn = (to: Ext) => {
    const about = describe(t, ext),
      bare = withDescription(t, ext, '');
    setT(withDescription(bare.trim() === start[ext].trim() ? start[to] : bare, to, about));
    setExt(to);
  };
  const keep = async () => {
    if (s) {
      if (!edited) return;
      if (!stale && !(await same(s))) {
        setStale(true);
        return false;
      }
      await save(s.place, s.file, out(), true);
    } else {
      const n = name.trim().replace(new RegExp(`\\.${ext}$`, 'i'), ''),
        why = badName(n);
      if (why) fail(why);
      await save(at!, `${n}.${ext}`, out());
    }
    toast(`${s?.name ?? name.trim()} saved`, 'ok');
    done();
  };
  return (
    <Dialog
      wide
      title={s ? s.name : 'New script'}
      ok={stale ? 'Save anyway' : 'Save'}
      danger={stale}
      onOk={keep}
      unsaved={edited}
      note={`${plural(lines, 'line')}, ${bytes(size)}`}
    >
      {!s && (
        <div className="scripts-new">
          <Field label="Name">
            <input
              value={name}
              maxLength={120}
              onChange={e => setName(e.target.value)}
              placeholder="Restart the print service"
            />
          </Field>
          <Choice label="Runs in" value={ext} onChange={turn} options={KINDS.map(k => [k.ext, k.label] as const)} />
          {places.length > 1 && (
            <Choice
              label="Kept in"
              value={place!}
              onChange={setPlace}
              options={places.map(p => [p.name, p.mine ? `${p.name}, only you` : `${p.name}, shared`] as const)}
            />
          )}
        </div>
      )}
      {ext !== 'agentconsole' && (
        <Field label="What it does" hint="Written into the script as its first comment">
          <input
            value={describe(t, ext)}
            maxLength={200}
            onChange={e => setT(withDescription(t, ext, e.target.value))}
            placeholder="One sentence for whoever runs it next"
          />
        </Field>
      )}
      <div className="field">
        <span id="scripts-commands">Commands</span>
        <div className="scripts-code">
          <div ref={rows} aria-hidden>
            {Array.from({ length: lines }, (_, i) => (
              <i key={i}>{i + 1}</i>
            ))}
          </div>
          <textarea
            className="mono"
            aria-labelledby="scripts-commands"
            rows={14}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={t}
            onChange={e => setT(e.target.value)}
            onScroll={e => {
              rows.current!.scrollTop = e.currentTarget.scrollTop;
            }}
          />
        </div>
      </div>
      {ext === 'agentconsole' && (
        <p className="muted">
          The agent takes everything here as one command, the same as in the Console of a device. It has no comments.
        </p>
      )}
      {size > LIMIT && (
        <p className="failed" role="alert">
          A script can hold {LIMIT.toLocaleString()} bytes at most.
        </p>
      )}
      {stale && (
        <p className="failed" role="alert">
          Somebody changed or removed this script since you opened it. Saving replaces what they did.
        </p>
      )}
      <p className="muted">{shared(at)}</p>
    </Dialog>
  );
}
export function RenameDialog({ s, done }: { s: Script; done: () => void }) {
  const [name, setName] = useState(s.name);
  return (
    <Dialog
      title={`Rename ${s.name}`}
      ok="Rename"
      onOk={async () => {
        const n = name.trim(),
          why = badName(n);
        if (why) fail(why);
        if (n !== s.name) {
          await rename(s, `${n}.${s.ext}`);
          toast(`Renamed to ${n}`, 'ok');
          done();
        }
      }}
    >
      <Field label="Name">
        <input value={name} maxLength={120} onChange={e => setName(e.target.value)} />
      </Field>
    </Dialog>
  );
}
/** A copy in another place. It is a file of its own: later changes to one do not reach the other. */
export function CopyDialog({ s, text, places, done }: { s: Script; text: string; places: Spot[]; done: () => void }) {
  const to = places.filter(p => p.id !== s.place.id),
    [name, setName] = useState(to[0].name),
    p = to.find(x => x.name === name)!,
    there = taken(p, s.file),
    [over, setOver] = useState(false);
  return (
    <Dialog
      title={`Copy ${s.name}`}
      ok="Copy"
      onOk={async () => {
        if (there && !over) fail('Choose what happens to the script that is there');
        await save(p, s.file, text, over);
        toast(`Copied to ${p.name}`, 'ok');
        done();
      }}
    >
      <Choice
        label="Copy to"
        value={name}
        onChange={v => {
          setName(v);
          setOver(false);
        }}
        options={to.map(x => [x.name, x.mine ? `${x.name}, only you` : `${x.name}, shared`] as const)}
      />
      {there && <Tick label={`Replace the script of the same name in ${p.name}`} value={over} onChange={setOver} />}
      <p className="muted">{shared(p)} The copy is a file of its own: changing one does not change the other.</p>
    </Dialog>
  );
}
export function UploadDialog({ places, first, done }: { places: Spot[]; first?: Spot; done: () => void }) {
  const [list, setList] = useState<File[]>([]),
    [place, setPlace] = useState((first ?? places[0]).name),
    [over, setOver] = useState(false),
    [bad, setBad] = useState<{ name: string; why: string }[]>([]),
    p = places.find(x => x.name === place)!,
    twice = list.filter(f => taken(p, f.name));
  const go = async () => {
    if (!list.length) fail('Choose a file first');
    const miss: typeof bad = [];
    let ok = 0;
    for (const f of list)
      try {
        const why = !kindOf(f.name)
          ? 'Its name has to end with .ps1, .bat, .sh or .agentconsole'
          : badName(baseOf(f.name));
        if (why) fail(why);
        await save(p, f.name, await textOf(f), over);
        ok++;
      } catch (e) {
        miss.push({ name: f.name, why: (e as Error).message });
      }
    if (ok) {
      toast(`${plural(ok, 'script')} uploaded to ${p.name}`, 'ok');
      done();
    }
    setBad(miss);
    setList(list.filter(f => miss.some(m => m.name === f.name)));
    if (miss.length) return false;
  };
  return (
    <Dialog title="Upload scripts" ok="Upload" onOk={go}>
      <FileInput
        label="Files"
        multiple
        accept=".ps1,.bat,.sh,.agentconsole"
        onPick={f => {
          setList(f);
          setBad([]);
        }}
        hint="PowerShell .ps1, command prompt .bat, Unix shell .sh or agent console .agentconsole"
      />
      {places.length > 1 && (
        <Choice
          label="Keep in"
          value={place}
          onChange={setPlace}
          options={places.map(x => [x.name, x.mine ? `${x.name}, only you` : `${x.name}, shared`] as const)}
        />
      )}
      {twice.length > 0 && (
        <Tick
          label={`Replace ${twice.length > 1 ? `${twice.length} scripts that are` : `${twice[0].name}, which is`} already there`}
          value={over}
          onChange={setOver}
        />
      )}
      {bad.length > 0 && (
        <div role="alert">
          <h3>Not uploaded</h3>
          <ul className="device-missed">
            {bad.map(b => (
              <li key={b.name}>
                <b>{b.name}</b>
                <small>{b.why}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted">{shared(p)}</p>
    </Dialog>
  );
}
export const duplicate = (s: Script, text: string) => {
  const file = freeName(s.place, s.name, s.ext);
  return save(s.place, file, text).then(() => toast(`${baseOf(file)} added`, 'ok'));
};
