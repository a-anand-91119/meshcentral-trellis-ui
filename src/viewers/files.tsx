import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowUp,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Disc3,
  Download,
  File as FileIcon,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  FolderUp,
  HardDrive,
  Link,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  Play,
  Power,
  RefreshCw,
  Scissors,
  Search,
  SquarePen,
  TextCursorInput,
  TriangleAlert,
  Trash2,
  Unplug,
  Upload,
} from 'lucide-react';
import { backend, type Entry, type FileSource } from '../backend.ts';
import type { Device } from '../data/types.ts';
import { bytes, clock, dateTime, plural } from '../format.ts';
import { endedWhy, noteEnd } from '../live/links.ts';
import { fold, hashLimit, shutFolder, tidy, type FilesLink, type Names } from '../live/files.ts';
import { nodeOf, useRaw } from '../live/core.ts';
import { getPref, getPrefJson, setPref } from '../live/prefs.ts';
import { LIVE } from '../mode.ts';
import { device } from '../parts/device/index.ts';
import { canSftp } from '../parts/direct/service.ts';
import type { ServerSource } from '../parts/library/api.ts';
import { closeDialog, connect, disconnect, log, openDialog, toast, useStore } from '../store.ts';
import { Button, Dialog, Empty, Field, IconButton, Menu, Select, Split, Tag, Toggle, type Item } from '../ui/kit.tsx';
import { Connecting } from '../ui/soon.tsx';
import { askWhile } from '../ui/leave.ts';
import { EditDialog, wide } from './editor.tsx';
import { hold as holdSession, letGo } from './other.tsx';
import { PopupMenu } from './popup.tsx';
import { allowed } from './rights.ts';
import { TransferList, Transfers } from './transfers.tsx';
import { useTimer } from './timer.ts';

type Sort = 'Name' | 'Size' | 'Date';
/** What was cut or copied. It can only be pasted on the device it came from, and in the same session. */
let clip: { where: string; from: unknown; path: string[]; names: string[]; cut: boolean } | null = null;
/** A file to send, and the folders between it and the open folder. */
interface Sending {
  under: string[];
  file: File;
}

/* The last folder on each device, the way MeshCentral remembers it: the newest 40. */
type Kept = { n: string; p: string }[];
const lastPath = (id: string) =>
  (getPrefJson<Kept>('_devFilePaths', []).find(x => x.n === id)?.p ?? '').split('/').filter(Boolean).slice(0, 200);
const keepPath = (id: string, path: string[]) =>
  setPref(
    '_devFilePaths',
    JSON.stringify(
      [...getPrefJson<Kept>('_devFilePaths', []).filter(x => x.n !== id), { n: id, p: path.join('/') }].slice(-40),
    ),
  );

const units: Record<string, number> = { Bytes: 0, KB: 1, MB: 2, GB: 3 },
  sizeNames = ['Automatic', ...Object.keys(units)];
const inUnit = (n: number, unit: string) =>
  unit in units
    ? `${units[unit] ? (n / 1024 ** units[unit]).toFixed(2) : n.toLocaleString()} ${unit === 'Bytes' ? 'B' : unit}`
    : bytes(n);

function NameDialog({
  title,
  start = '',
  same,
  ok,
  taken,
  ending = '',
  windows,
  onOk,
}: {
  title: string;
  start?: string;
  /** Keeping the name offered means there is nothing to do. */ same?: boolean;
  ok: string;
  taken: (v: string) => boolean;
  /** Added when it is missing. What is checked and used is the whole name. */ ending?: string;
  windows?: boolean;
  onOk: (v: string) => Promise<unknown> | undefined;
}) {
  const [v, setV] = useState(start),
    typed = v.trim(),
    name = typed && ending && !typed.toLowerCase().endsWith(ending) ? typed + ending : typed,
    kept = same && name === start;
  const bad = /[\\/:*?"<>|]/.test(v)
    ? 'A name cannot contain \\ / : * ? " < > |'
    : /^\.\.?$/.test(name) || (windows && /\.$/.test(name))
      ? 'This name is not possible there'
      : !kept && taken(name)
        ? `${name} is already in this folder`
        : undefined;
  // Only the part before the ending is selected, since that is what usually changes.
  return (
    <Dialog title={title} ok={ok} onOk={() => (!name || bad ? false : kept ? undefined : onOk(name))}>
      <Field label="Name" hint={bad ?? (name !== typed ? `Called ${name}` : undefined)}>
        <input
          autoFocus
          value={v}
          onFocus={e => {
            if (v !== start) return;
            const at = start.lastIndexOf('.');
            e.target.setSelectionRange(0, at > 0 ? at : start.length);
          }}
          onChange={e => setV(e.target.value)}
        />
      </Field>
    </Dialog>
  );
}
/** Whether what is inside a folder goes too is for the person to say. */
function RemoveDialog({
  title,
  what,
  place,
  folders,
  links,
  onGo,
}: {
  title: string;
  what: string;
  place: string;
  folders: number;
  /** Whether deleting goes through links. */ links: boolean;
  onGo: (inside: boolean) => Promise<unknown>;
}) {
  const [inside, setInside] = useState(false),
    one = folders === 1;
  return (
    <Dialog title={title} danger ok={inside ? 'Delete everything' : 'Delete'} onOk={() => onGo(inside)}>
      <p>
        This removes {what} from {place}. It does not go to a recycle bin.
      </p>
      {folders > 0 && (
        <>
          <Toggle label={`Also delete everything in ${one ? 'it' : 'them'}`} value={inside} onChange={setInside} />
          {inside ? (
            links && (
              <p className="failed">
                This follows links: what a link in {one ? 'the folder' : 'these folders'} points to is deleted as well.
              </p>
            )
          ) : (
            <p className="muted">{one ? 'A folder' : 'Folders'} with something inside will stay.</p>
          )}
        </>
      )}
    </Dialog>
  );
}
/** How much is in a folder. Nothing when it is not there yet; one that is there and cannot be read is a failure. */
async function inside(source: FileSource, path: string[]): Promise<number> {
  try {
    return (await source.list(path)).length;
  } catch (e) {
    if (!path.length || (e as Error).message !== shutFolder) throw e;
    const up = path.slice(0, -1),
      name = path.at(-1)!.toLowerCase();
    if ((await inside(source, up)) && (await source.list(up)).some(x => x.name.toLowerCase() === name))
      throw new Error(`${path.at(-1)} is there but cannot be opened, so it is not known what would be replaced in it.`);
    return 0;
  }
}
/** Asks where an archive goes, and again when that place has things in it. */
function UnzipDialog({
  source,
  name,
  start,
  read,
  onGo,
}: {
  source: FileSource;
  name: string;
  start: string;
  read: (v: string) => string[] | null;
  onGo: (into: string[]) => void;
}) {
  const [v, setV] = useState(start),
    [full, setFull] = useState<{ at: string; n: number }>(),
    warned = full?.at === v,
    into = read(v);
  const go = async () => {
    if (!into) return false;
    if (!warned) {
      const n = await inside(source, into);
      if (n) {
        setFull({ at: v, n });
        return false;
      }
    }
    onGo(into);
  };
  return (
    <Dialog
      title={`Unzip ${name}`}
      danger={warned}
      ok={warned ? 'Unzip anyway' : 'Unzip'}
      onOk={() => (into ? go() : false)}
    >
      <Field
        label="Into this folder"
        hint={into ? 'It is created if it is not there.' : 'Enter the whole path of a folder'}
      >
        <input autoFocus className="mono" value={v} onChange={e => setV(e.target.value)} />
      </Field>
      <p className="muted">Empty files are left out by the agent.</p>
      {warned && (
        <p className="failed" role="alert">
          This folder already has {plural(full.n, 'item')} in it. Files with the same names are replaced.
        </p>
      )}
    </Dialog>
  );
}
function FindDialog({
  source,
  path,
  place,
  onGo,
}: {
  source: FileSource;
  path: string[];
  place: string;
  onGo: (path: string[], name: string) => void;
}) {
  const [q, setQ] = useState('*.log'),
    [hits, setHits] = useState<string[][]>(),
    [busy, setBusy] = useState(false),
    [full, setFull] = useState(false),
    [from, setFrom] = useState<string>(),
    stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);
  const search = () => {
    if (!q.trim()) return;
    stop.current();
    setHits([]);
    setBusy(true);
    setFull(false);
    let n = 0;
    const f = source.find(path, q.trim(), p => {
      if (++n <= 500) setHits(h => [...(h ?? []), p]);
      else {
        setFull(true);
        f?.stop();
      }
    });
    setFrom(f.from);
    stop.current = f.stop;
    const over = () => {
      if (stop.current === f.stop) setBusy(false);
    };
    f.done.then(over, (e: Error) => {
      over();
      toast(e.message, 'bad');
    });
  };
  return (
    <Dialog
      title="Find files"
      ok={busy ? undefined : 'Search'}
      onOk={() => {
        search();
        return false;
      }}
    >
      <Field label="Name" hint={`Use * and ? as wildcards. Looks in ${path.at(-1) ?? place} and everything below it.`}>
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} />
      </Field>
      <div className="hits">
        {hits?.map(p => (
          <button
            type="button"
            key={p.join('/')}
            onClick={() => {
              onGo(p.slice(0, -1), p.at(-1)!);
              closeDialog();
            }}
          >
            <FileText size={15} />
            <span className="clip" title={p.join('/')}>
              {p.slice(path.length).join(' / ')}
            </span>
          </button>
        ))}
        {busy && from && (
          <p className="muted">
            The agent cannot look into {path.at(-1)} by itself, so it goes through all of {from}. That can take longer.
          </p>
        )}
        {busy ? (
          <p className="muted row">
            Searching{' '}
            <Button kind="quiet" onClick={() => stop.current()}>
              Stop
            </Button>
          </p>
        ) : full ? (
          <p className="muted">Only the first 500 are shown.</p>
        ) : (
          hits && !hits.length && <p className="muted">Nothing matches.</p>
        )}
      </div>
    </Dialog>
  );
}
/** What an upload would run into. Nothing has been written yet. */
function UploadDialog({
  names,
  numbered,
  total,
  again,
  gone,
  onGo,
}: {
  names: string[];
  numbered: string[];
  total: number;
  /** A long upload that cannot be continued. */ again: boolean;
  /** Whether stopping loses the old file. */ gone: boolean;
  onGo: (skip: boolean) => void;
}) {
  const ways = ['Replace them', 'Keep the ones already there'],
    [way, setWay] = useState(ways[0]),
    one = total === 1,
    list = (n: string[]) => (
      <p className="files-names">
        {n.slice(0, 5).join(', ')}
        {n.length > 5 && ` and ${n.length - 5} more`}
      </p>
    ),
    replaces = names.length > 0 && way === ways[0];
  return (
    <Dialog
      title={
        !names.length
          ? 'Some names are the same there'
          : names.length === 1
            ? `${names[0]} is already there`
            : `${plural(names.length, 'file')} are already there`
      }
      danger={replaces}
      ok={one && names.length ? 'Replace' : 'Upload'}
      onOk={() => onGo(!replaces)}
    >
      {names.length > 0 &&
        (one ? (
          <p>Replace the file in this folder with yours?</p>
        ) : (
          <>
            {list(names)}
            <Field label="Files with the same name">
              <Select value={way} onChange={setWay} options={ways} />
            </Field>
          </>
        ))}
      {gone && replaces && (
        <p className="muted">
          {one ? 'The old file is' : 'The old files are'} gone as soon as the upload begins, also if you stop it.
        </p>
      )}
      {again && replaces && (
        <p className="muted">
          Files over {bytes(hashLimit)} are sent from the beginning, also when part of them is there.
        </p>
      )}
      {numbered.length > 0 && (
        <>
          <p>
            On this device these names mean the same file as another one you are uploading. They get a number, so that
            none is lost:
          </p>
          {list(numbered)}
        </>
      )}
    </Dialog>
  );
}

/** Reads what was dropped, including everything inside folders. */
async function dropped(data: DataTransfer): Promise<{ files: Sending[]; folders: string[][] }> {
  const entries = [...data.items].map(i => i.webkitGetAsEntry?.()).filter(e => !!e),
    files: Sending[] = [],
    folders: string[][] = []; // must be read before the first wait
  if (!entries.length) return { files: [...data.files].map(file => ({ under: [], file })), folders };
  const walk = async (e: FileSystemEntry, under: string[]): Promise<void> => {
    if (e.isFile) {
      files.push({ under, file: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)) });
      return;
    }
    const here = [...under, e.name],
      reader = (e as FileSystemDirectoryEntry).createReader();
    folders.push(here);
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!some.length) break;
      for (const x of some) await walk(x, here);
    } // browsers hand them out in batches
  };
  for (const e of entries) await walk(e, []);
  return { files, folders };
}

/** File browser used for remote devices and for files stored on the server. */
export function FileManager({
  source,
  place,
  start = [],
  server,
  deviceId,
  windows,
  names: kind = windows ? 'windows' : undefined,
  labels,
}: {
  source: FileSource & Partial<ServerSource>;
  place: string;
  start?: string[];
  server?: boolean;
  deviceId?: string;
  /** Paths start with a drive. */ windows?: boolean;
  /** Whose rules say when two names are the same file. */ names?: Names;
  /** The names somebody gave the drives. */ labels?: Record<string, string>;
}) {
  const [path, setPath] = useState(start),
    here = useRef(path);
  // The folder on screen stays until the next one has loaded. `shown` names it, so actions never mix the two up.
  const [{ shown, list, failed }, setFolder] = useState<{ shown: string[]; list?: Entry[]; failed?: string }>({
    shown: start,
  });
  const [picked, setPicked] = useState<string[]>([]),
    anchor = useRef('');
  const [sort, setSort] = useState<Sort>(() => getPref('_filesSort', 'Name').replace(' down', '') as Sort),
    [down, setDown] = useState(() => getPref('_filesSort').endsWith(' down')),
    [unit, setUnit] = useState(() => getPref('_filesUnit', sizeNames[0]));
  const [filter, setFilter] = useState(''),
    [typing, setTyping] = useState<string | null>(null),
    [popup, setPopup] = useState<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false),
    [, redraw] = useState(0);
  const transfers = useMemo(() => new Transfers(), [source.list]),
    root = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLInputElement>(null),
    folderUpload = useRef<HTMLInputElement>(null),
    where = deviceId ?? 'server',
    settled = useRef(!start.length);
  const able = (what: keyof NonNullable<FileSource['can']>) => source.can?.[what] !== false;
  here.current = path;
  const load = async () => {
    const p = here.current;
    let next: { list: Entry[]; failed?: string };
    try {
      next = { list: await source.list(p) };
    } catch (e) {
      next = { list: [], failed: (e as Error).message };
    }
    if (here.current !== p) return;
    if (next.failed && !settled.current && p.length) return setPath(p.slice(0, -1)); // the remembered folder is gone, so the nearest one that is left
    settled.current = true;
    setFolder({ shown: p, ...next });
    if (!next.failed && deviceId && LIVE) keepPath(deviceId, p);
  };
  useEffect(() => {
    void load();
  }, [path, source]);
  useEffect(() => {
    const free = askWhile(() => transfers.busy);
    return () => {
      free();
      transfers.stop();
    };
  }, [transfers]);

  const items = (list ?? [])
    .filter(e => e.name.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => {
      if (!a.dir !== !b.dir) return a.dir ? -1 : 1;
      const r =
        sort === 'Size'
          ? (a.size ?? 0) - (b.size ?? 0)
          : sort === 'Date'
            ? a.at && b.at
              ? a.at - b.at
              : a.day.localeCompare(b.day)
            : a.name.localeCompare(b.name, undefined, { numeric: true });
      return down ? -r : r;
    });
  const sel = items.filter(e => picked.includes(e.name)),
    names = sel.map(e => e.name);
  const cd = (p: string[], pick: string[] = []) => {
    settled.current = true;
    setPath(p);
    setPicked(pick);
    setFilter('');
    setTyping(null);
  };
  const same = (a: string, b: string) => fold(a, kind) === fold(b, kind),
    key = (p: string[]) => p.map(x => fold(x, kind)).join('/');
  /** Also counts names that something still running is about to write. */
  const has1 = (name: string) => !!list?.some(e => same(e.name, name)) || transfers.names.has(key([...shown, name]));
  /** Nothing can be stored beside drives, or beside the server's own top folders. */
  const top = !shown.length && (!!server || !list || list.some(e => e.drive)),
    loading = shown !== path,
    still = loading || !!failed;

  /** Waits for a change, says how it went and shows the folder as it now is. */
  const change = async (p: Promise<unknown>, note?: string) => {
    const before = picked; // what was selected meanwhile stays
    try {
      await p;
      if (note) {
        toast(note, 'ok');
        log('upload', note, deviceId);
      }
      setPicked(now => (now === before ? [] : now));
    } finally {
      await load();
    }
  };
  const quietly = (p: Promise<unknown>) => {
    p.catch((e: Error) => toast(e.message, 'bad'));
  };

  const send = async (read: Promise<{ files: Sending[]; folders: string[][] }>) => {
    const to = shown;
    if (top || still) return;
    const { files, folders } = await read;
    if (!files.length && !folders.length) return;
    // What is there now, by folder. `spelled` is how a folder is really written: two that differ only in capitals can be one. Nothing is written until all of this is known.
    const known = new Map<string, Entry[] | null>([['', await source.list(to)]]),
      spelled = new Map<string, string[]>([['', []]]),
      fresh: string[][] = [];
    for (const f of [...folders].sort((a, b) => a.length - b.length)) {
      if (known.has(key(f))) continue;
      const up = key(f.slice(0, -1)),
        hit = known.get(up)?.find(e => same(e.name, f.at(-1)!)),
        here = [...spelled.get(up)!, hit?.name ?? f.at(-1)!];
      if (hit && !hit.dir)
        throw new Error(`${hit.name} is a file there, and a folder in your upload. Rename one of them first.`);
      spelled.set(key(f), here);
      known.set(key(f), hit ? await source.list([...to, ...here]) : null);
      if (!hit) fresh.push(here);
    }
    const used = new Set<string>(),
      numbered: string[] = [];
    const all = files.map(({ under, file }) => {
      const there = known.get(key(under)) ?? [],
        at = (n: string) => key([...under, n]),
        dot = file.name.lastIndexOf('.'),
        cut = dot > 0 ? dot : file.name.length;
      let name = file.name;
      if (used.has(at(name))) {
        for (let i = 2; used.has(at(name)) || there.some(e => same(e.name, name)); i++)
          name = `${file.name.slice(0, cut)} (${i})${file.name.slice(cut)}`;
        numbered.push(name);
      }
      used.add(at(name));
      const old = there.find(e => same(e.name, name)),
        dir = spelled.get(key(under))!,
        full = key([...to, ...dir, name]);
      if (old?.dir)
        throw new Error(`${old.name} is a folder there, and a file in your upload. Rename one of them first.`);
      return {
        dir,
        old,
        full,
        taken: !!old || transfers.names.has(full),
        file: name === file.name ? file : new File([file], name, { type: file.type, lastModified: file.lastModified }),
      };
    });
    const go = async (skip: boolean) => {
      for (const f of fresh)
        await source.make([...to, ...f.slice(0, -1)], f.at(-1)!, true).catch(async (e: Error) => {
          if (!(await source.list([...to, ...f.slice(0, -1)])).some(x => x.dir && same(x.name, f.at(-1)!))) throw e;
        });
      const what = skip ? all.filter(s => !s.taken) : all,
        done = what.map(s => {
          const busy = transfers.names.has(s.full),
            free = transfers.claim(s.full); // after one that is still running, there is nothing left to go on from
          return transfers
            .run([...s.dir, s.file.name].join('/'), s.file.size, 'up', !!source.stops, (p, signal) =>
              source.upload([...to, ...s.dir], s.file, p, signal, busy ? undefined : s.old),
            )
            .finally(free);
        });
      const beat = setInterval(() => {
        if (!document.hidden) void load();
      }, 4000);
      const good = (await Promise.all(done)).filter(Boolean).length;
      clearInterval(beat);
      quietly(change(Promise.resolve(), good ? `Uploaded ${plural(good, 'file')} to ${place}` : undefined));
    };
    const twice = all.filter(s => s.taken),
      again = !!deviceId && twice.some(s => (s.old?.size ?? 0) > hashLimit && s.old!.size! <= s.file.size);
    if (twice.length || numbered.length)
      openDialog(
        <UploadDialog
          names={twice.map(s => s.file.name)}
          numbered={numbered}
          total={files.length}
          again={again}
          gone={!!deviceId}
          onGo={skip => quietly(go(skip))}
        />,
      );
    else quietly(go(false));
  };
  const pickFiles = (l: FileList | null) => {
    const files = [...(l ?? [])].map(file => ({ file, under: file.webkitRelativePath.split('/').slice(0, -1) })),
      folders = new Map<string, string[]>();
    for (const f of files)
      for (let i = 1; i <= f.under.length; i++) folders.set(f.under.slice(0, i).join('/'), f.under.slice(0, i));
    quietly(send(Promise.resolve({ files, folders: [...folders.values()] })));
  };
  const unique = (name: string) => {
    let n = name,
      i = 2;
    while (has1(n)) n = name.replace(/(\.[^.]*)?$/, ` (${i++})$1`);
    return n;
  };
  const paste = () => {
    const c = clip!,
      here = key(tidy(shown)),
      from = key(tidy(c.path));
    // A file moved or copied onto itself can be lost, so this never reaches the other end.
    if (from === here)
      return toast(
        c.cut
          ? 'These files are already in this folder'
          : 'These files are already in this folder. Open another one to paste a copy.',
        'bad',
      );
    if (c.names.some(n => `${here}/`.startsWith(`${key([...tidy(c.path), n])}/`)))
      return toast('A folder cannot be pasted into itself', 'bad');
    const busy = c.names.find(n => transfers.names.has(key([...shown, n])));
    if (busy) return toast(`${busy} is still being written here`, 'bad');
    const twice = c.names.filter(has1),
      go = () => {
        if (c.cut) clip = null;
        return change(source.paste(c.path, c.names, shown, c.cut), `Pasted ${plural(c.names.length, 'item')}`);
      };
    if (twice.length)
      openDialog(
        <Dialog
          title={`Replace ${twice.length === 1 ? twice[0] : plural(twice.length, 'file')}?`}
          danger
          ok="Replace"
          onOk={go}
        >
          <p>
            {twice.length === 1 ? 'A file with this name is' : 'Files with these names are'} already in this folder.
          </p>
        </Dialog>,
      );
    else quietly(go());
  };
  const zip = (name: string) => {
    const at = shown,
      free = transfers.claim(key([...at, name]));
    void transfers
      .run(name, 0, 'pack', !!source.stops, (p, signal) => source.zip(at, names, name, p, signal))
      .finally(free)
      .then(ok => change(Promise.resolve(), ok ? `Created ${name}` : undefined));
  };
  const written = (p: string[]) => (windows ? '' : '/') + p.join('/');
  const unzip = () => {
    const name = names[0],
      at = shown,
      run = (into?: string[]) => {
        void transfers
          .run(name, 0, 'pack', !!source.stops, (p, signal) => source.unzip(at, name, p, into, signal))
          .then(ok => change(Promise.resolve(), ok ? `Unpacked ${name}` : undefined));
      };
    if (!source.careful) return run();
    openDialog(
      <UnzipDialog
        source={source}
        name={name}
        start={written([...at, name.replace(/\.zip$/i, '')])}
        read={v => {
          const p = tidy(v.trim().split(windows ? /[\\/]+/ : /\/+/));
          return p.length && (windows ? /^[a-z]:$/i.test(p[0]) : v.trim().startsWith('/')) ? p : null;
        }}
        onGo={run}
      />,
    );
  };
  const opening = useRef('');
  const edit = async (e: Entry) => {
    const which = key([...shown, e.name]);
    if (opening.current === which) return; // the second click of a double-click
    if (!able('edit')) return toast(`The agent on this device cannot open files here. Download ${e.name} instead.`);
    const small = (e.size ?? 0) <= 204800,
      exact = source.bytes && source.store;
    if (!(exact ? small : source.editable(e)))
      return toast(
        small
          ? `${e.name} is not a text file this can edit. Download it instead.`
          : `${e.name} is too large to edit here. Download it instead.`,
      );
    try {
      opening.current = which;
      if (source.waits?.('down')) toast(`${e.name} opens when the file that is being downloaded has arrived`);
      const at = shown,
        read = async () =>
          exact ? await source.bytes!(at, e.name) : new TextEncoder().encode(await source.read(at, e.name)),
        data = await read();
      if (data.includes(0) && !wide(data))
        return toast(`${e.name} is not a text file this can edit. Download it instead.`);
      const changed = async () => {
        if (source.waits?.('down'))
          return (await source.unchanged!(at, e.name))
            ? ''
            : `${e.name} has another size or date on ${place} than when you opened it. Saving replaces what was changed.`; // instead of waiting for the download
        const now = await read().catch((x: Error) => x);
        return now instanceof Error
          ? `${e.name} could not be read again: ${now.message}`
          : now.length === data.length && now.every((b, i) => b === data[i])
            ? ''
            : `${e.name} was changed on ${place} since you opened it. Saving replaces those changes.`;
      };
      openDialog(
        <EditDialog
          name={e.name}
          data={data}
          plain={!exact}
          changed={changed}
          waits={() => !!source.waits?.('up')}
          onSave={d =>
            change(
              exact ? source.store!(at, e.name, d) : source.write(at, e.name, new TextDecoder().decode(d)),
              `Saved ${e.name}`,
            )
          }
        />,
      );
    } catch (x) {
      toast((x as Error).message, 'bad');
    } finally {
      opening.current = '';
    }
  };
  const open = (e: Entry) => {
    if (loading) return;
    if (e.dir) cd([...shown, e.name]);
    else void edit(e);
  };
  const remove = () => {
    const folders = sel.filter(e => e.dir).length,
      one = sel.length === 1,
      title = `Delete ${one ? names[0] : plural(sel.length, 'item')}?`,
      at = shown,
      go = (inside?: boolean) =>
        change(source.remove(at, names, inside), `Deleted ${plural(names.length, 'item')} on ${place}`),
      what = folders ? (one ? 'the folder' : 'what you selected') : one ? 'the file' : 'the files';
    if (source.careful)
      openDialog(<RemoveDialog title={title} what={what} place={place} folders={folders} links={!server} onGo={go} />);
    else
      openDialog(
        <Dialog title={title} danger ok="Delete" onOk={() => go()}>
          <p>
            This removes{' '}
            {folders
              ? one
                ? 'the folder and everything in it'
                : 'what you selected, and everything in the folders'
              : what}{' '}
            from {place}. It does not go to a recycle bin.
          </p>
        </Dialog>,
      );
  };
  const rename = () =>
    openDialog(
      <NameDialog
        title="Rename"
        same
        windows={windows}
        start={names[0]}
        ok="Rename"
        taken={v => has1(v) && !same(v, names[0])}
        onOk={v => change(source.rename(shown, names[0], v))}
      />,
    );
  const newOne = (folder: boolean) =>
    openDialog(
      <NameDialog
        title={folder ? 'New folder' : 'New file'}
        windows={windows}
        ok="Create"
        taken={has1}
        onOk={v => change(source.make(shown, v, folder))}
      />,
    );
  const take = async () => {
    const at = shown,
      files = sel.filter(e => !e.dir),
      large = files.filter(e => (e.size ?? 0) > (source.roomy ?? Infinity)),
      pick = (window as { showSaveFilePicker?(o: { suggestedName: string }): Promise<FileSystemFileHandle> })
        .showSaveFilePicker;
    setPicked([]);
    const run = (e: Entry, to?: FileSystemWritableFileStream) =>
      void transfers.run(e.name, e.size ?? 0, 'down', !!source.stops, (p, signal) =>
        source.download(at, e, p, signal, to),
      );
    for (const e of files) if (!large.includes(e)) run(e);
    // Too large for the browser's memory: straight into a file where the browser can do that, and else its own download.
    if (large.length === 1 && pick) {
      try {
        return run(large[0], await (await pick.call(window, { suggestedName: large[0].name })).createWritable());
      } catch (x) {
        if ((x as Error).name === 'AbortError') return;
      }
    }
    if (large.length && !source.hand) return toast(`${large[0].name} is too large to download here`, 'bad');
    for (const e of large)
      void transfers
        .run(e.name, e.size ?? 0, 'down', false, async () => {
          await source.hand!(at, e.name);
          return 'browser';
        })
        .then(ok => {
          if (ok)
            toast(`Your browser is downloading ${e.name}. Watch it there, this page cannot see whether it arrives.`);
        });
  };
  const hold = (cut: boolean) => {
    clip = { where, from: source, path: shown, names, cut };
    setPicked([]);
  };
  const start1 = () => {
    const e = sel[0];
    openDialog(
      <Dialog
        title={`Open ${e.name} on ${place}?`}
        ok="Open"
        onOk={() => {
          source.open(shown, e.name, !!e.dir);
          toast(`Asked ${place} to open ${e.name}`);
        }}
      >
        <p>It opens on the screen of the person signed in there.</p>
      </Dialog>,
    );
  };
  // Asked again for every selection: only files in the public folder have an address.
  const address = server && sel.length === 1 && !sel[0].dir ? source.publicLink?.(shown, names[0]) : undefined;
  const link = () => {
    navigator.clipboard?.writeText(new URL(address!, location.href).href).then(
      () => toast('Public link copied', 'ok'),
      () => toast('The browser did not allow copying', 'bad'),
    ) ?? toast('The browser did not allow copying', 'bad');
  };
  const go = () => {
    const p = tidy((typing ?? '').trim().split(windows ? /[\\/]+/ : /\/+/));
    if (server && !deviceId) return;
    if (windows && p.length && !/^[a-z]:$/i.test(p[0])) return toast('Begin with a drive, such as C:', 'bad');
    cd(p); // the agent would start from its own folder
  };
  const mine = clip?.where === where && (!deviceId || clip.from === source) ? clip : null;
  const more: Item[] = [
    { label: 'Cut', icon: Scissors, disabled: !sel.length || top, run: () => hold(true) },
    { label: 'Copy', icon: Copy, disabled: !sel.length || top, run: () => hold(false) },
    {
      label: mine ? `Paste ${plural(mine.names.length, 'item')}` : 'Paste',
      icon: ClipboardPaste,
      disabled: !mine || top || still,
      run: paste,
    },
    'line',
    ...(address ? [{ label: 'Copy public link', icon: Link, run: link } as Item] : []),
    ...(able('zip') && !server
      ? [
          {
            label: 'Zip',
            icon: Archive,
            disabled: !sel.length || top,
            run: () =>
              openDialog(
                <NameDialog
                  title={`Zip ${plural(sel.length, 'item')}`}
                  ok="Zip"
                  ending=".zip"
                  windows={windows}
                  start={unique((names[0].replace(/(.)\.[^.]*$/, '$1') || 'archive') + '.zip')}
                  taken={has1}
                  onOk={v => {
                    zip(v);
                    return undefined;
                  }}
                />,
              ),
          } as Item,
        ]
      : []),
    ...(able('unzip') && !server
      ? [
          {
            label: source.careful ? 'Unzip' : 'Unzip here',
            icon: PackageOpen,
            disabled: top || sel.length !== 1 || !!sel[0]?.dir || !/\.zip$/i.test(names[0]),
            run: unzip,
          } as Item,
        ]
      : []),
    ...(able('open') && !server
      ? [{ label: 'Open on device', icon: Play, disabled: sel.length !== 1, run: start1 } as Item]
      : []),
    ...(able('file')
      ? [{ label: 'New file', icon: FilePlus, disabled: top || still, run: () => newOne(false) } as Item]
      : []),
    ...(able('make')
      ? [
          {
            label: 'Upload a folder',
            icon: FolderUp,
            disabled: top || still,
            run: () => folderUpload.current!.click(),
          } as Item,
        ]
      : []),
    'line',
    { title: 'Show sizes in' },
    ...sizeNames.map((n): Item => ({
      label: n,
      checked: n === unit,
      run: () => {
        setUnit(n);
        setPref('_filesUnit', n);
      },
    })),
  ].slice(able('paste') ? 0 : 4) as Item[];
  const sorter = (k: Sort) => (
    <button
      type="button"
      onClick={() => {
        const d = sort === k ? !down : k !== 'Name';
        setSort(k);
        setDown(d);
        setPref('_filesSort', k + (d ? ' down' : ''));
      }}
    >
      {k}
      {sort === k && <ArrowUp size={12} style={{ rotate: down ? '180deg' : undefined }} />}
    </button>
  );
  const click = (e: Entry, x: React.MouseEvent) => {
    if (x.shiftKey && anchor.current) {
      const a = items.findIndex(i => i.name === anchor.current),
        b = items.indexOf(e);
      if (a >= 0) return setPicked(items.slice(Math.min(a, b), Math.max(a, b) + 1).map(i => i.name));
    }
    anchor.current = e.name;
    setPicked(
      x.metaKey || x.ctrlKey
        ? picked.includes(e.name)
          ? picked.filter(p => p !== e.name)
          : [...picked, e.name]
        : [e.name],
    );
  };
  const keys = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).matches('input:not([type=checkbox]), textarea, select')) return;
    const mod = e.ctrlKey || e.metaKey,
      k = e.key;
    const run =
      k === 'F5'
        ? () => void load()
        : mod && k === 'a'
          ? () => setPicked(items.map(x => x.name))
          : k === 'Escape' && picked.length
            ? () => setPicked([])
            : k === 'F2' && sel.length === 1 && !top && able('rename')
              ? rename
              : k === 'Delete' && sel.length && !top
                ? remove
                : (k === 'Backspace' || (e.altKey && k === 'ArrowUp')) && path.length
                  ? () => cd(path.slice(0, -1))
                  : mod && k === 'c' && sel.length && !top && able('paste') && !getSelection()?.toString()
                    ? () => hold(false)
                    : mod && k === 'x' && sel.length && !top && able('paste')
                      ? () => hold(true)
                      : mod && k === 'v' && mine && !top && !still
                        ? paste
                        : null;
    if (run) {
      e.preventDefault();
      e.stopPropagation();
      run();
    }
  };
  const count = `${sel.length} selected, ${inUnit(
    sel.reduce((n, e) => n + (e.dir ? 0 : (e.size ?? 0)), 0),
    unit,
  )}`;

  return (
    <div
      className={`fm ${over ? 'over' : ''}`}
      ref={root}
      onKeyDown={keys}
      onDragOver={e => {
        e.preventDefault();
        setOver(!top && !still);
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        quietly(send(dropped(e.dataTransfer)));
      }}
    >
      <div className="fm-bar">
        <IconButton
          icon={ArrowUp}
          label="Up one folder"
          disabled={!path.length}
          onClick={() => cd(path.slice(0, -1))}
        />
        {typing === null ? (
          <nav
            className="crumbs"
            aria-label="Path"
            onDoubleClick={() => {
              if (!server && able('go')) setTyping(written(shown));
            }}
          >
            <button type="button" onClick={() => cd([])}>
              {place}
            </button>
            {path.map((p, i) => (
              <span key={i}>
                <ChevronRight size={13} aria-hidden />
                <button type="button" onClick={() => cd(path.slice(0, i + 1))}>
                  {p}
                </button>
              </span>
            ))}
          </nav>
        ) : (
          <form
            className="files-path"
            onSubmit={e => {
              e.preventDefault();
              go();
            }}
          >
            <input
              autoFocus
              aria-label="Folder to open"
              placeholder={windows ? 'C:/Users' : '/home'}
              value={typing}
              onChange={e => setTyping(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') setTyping(null);
              }}
              onBlur={e => {
                if (!e.relatedTarget) setTyping(null);
              }}
            />
            <Button type="submit">Go</Button>
          </form>
        )}
        {!server && able('go') && typing === null && (
          <IconButton icon={TextCursorInput} label="Type a path" onClick={() => setTyping(written(shown))} />
        )}
        <span className="grow" />
        <span className="search slim">
          <Search size={15} aria-hidden />
          <input
            type="search"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter this folder"
            aria-label="Filter this folder"
          />
        </span>
        <IconButton icon={RefreshCw} label="Refresh" onClick={() => void load()} />
      </div>
      <div className="fm-bar">
        <Button kind="primary" icon={Upload} disabled={top || still} onClick={() => upload.current!.click()}>
          Upload
        </Button>
        <input
          ref={upload}
          type="file"
          multiple
          hidden
          onChange={e => {
            pickFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={folderUpload}
          type="file"
          hidden
          {...{ webkitdirectory: '' }}
          onChange={e => {
            pickFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <Button icon={Download} disabled={!sel.some(e => !e.dir)} onClick={() => void take()}>
          Download
        </Button>
        {able('make') && (
          <Button icon={FolderPlus} disabled={top || still} onClick={() => newOne(true)}>
            New folder
          </Button>
        )}
        {able('rename') && (
          <IconButton icon={Pencil} label="Rename" disabled={sel.length !== 1 || top} onClick={rename} />
        )}
        <IconButton icon={Trash2} label="Delete" disabled={!sel.length || top} onClick={remove} />
        {able('edit') && (
          <IconButton
            icon={SquarePen}
            label="Edit"
            disabled={sel.length !== 1 || !!sel[0].dir}
            onClick={() => void edit(sel[0])}
          />
        )}
        <Menu items={more} label="More file actions" className="btn quiet icon">
          <MoreHorizontal size={16} />
        </Menu>
        {able('find') && (
          <Button
            kind="quiet"
            icon={Search}
            disabled={still || (top && !!deviceId)}
            onClick={() =>
              openDialog(<FindDialog source={source} path={shown} place={place} onGo={(p, name) => cd(p, [name])} />)
            }
          >
            Find
          </Button>
        )}
        <span className="grow" />
        {mine && (
          <span className="files-held">
            {plural(mine.names.length, 'item')} {mine.cut ? 'cut' : 'copied'}{' '}
            <Button
              kind="quiet"
              onClick={() => {
                clip = null;
                redraw(n => n + 1);
              }}
            >
              Clear
            </Button>
          </span>
        )}
        <span className="muted">{sel.length ? count : plural(items.length, 'item')}</span>
      </div>
      <div
        className="fm-list"
        aria-busy={loading || !list}
        tabIndex={0}
        aria-label={`Files in ${shown.at(-1) ?? place}`}
        role="region"
      >
        <table>
          <thead>
            <tr>
              <th style={{ width: 38 }}>
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={!!items.length && sel.length === items.length}
                  onChange={e => setPicked(e.target.checked ? items.map(x => x.name) : [])}
                />
              </th>
              <th>{sorter('Name')}</th>
              <th className="end">{sorter('Size')}</th>
              <th className="end hide-s">{sorter('Date')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map(e => {
              const Icon = e.drive
                ? e.kind === 'Disc drive'
                  ? Disc3
                  : HardDrive
                : e.dir
                  ? Folder
                  : source.editable(e)
                    ? FileText
                    : FileIcon;
              return (
                <tr
                  key={e.name}
                  className={`link ${picked.includes(e.name) ? 'picked' : ''} ${mine?.cut && mine.names.includes(e.name) && mine.path.join('/') === shown.join('/') ? 'files-cut' : ''}`}
                  onDoubleClick={() => open(e)}
                  onClick={x => click(e, x)}
                  onContextMenu={x => {
                    x.preventDefault();
                    if (!picked.includes(e.name)) setPicked([e.name]);
                    setPopup({ x: x.clientX, y: x.clientY });
                  }}
                >
                  <td onClick={x => x.stopPropagation()} onDoubleClick={x => x.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${e.name}`}
                      checked={picked.includes(e.name)}
                      onChange={() => {
                        anchor.current = e.name;
                        setPicked(picked.includes(e.name) ? picked.filter(p => p !== e.name) : [...picked, e.name]);
                      }}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="fname"
                      onDoubleClick={x => x.stopPropagation()}
                      onClick={x => {
                        if (x.shiftKey || x.metaKey || x.ctrlKey) return;
                        x.stopPropagation();
                        if (x.detail < 2) open(e);
                      }}
                    >
                      <Icon size={16} aria-hidden />
                      <span className="clip">
                        {e.drive && labels?.[e.name] ? `${labels[e.name]} (${e.name})` : e.name}
                      </span>
                    </button>
                    {e.kind && <span className="muted files-kind">{e.kind}</span>}
                    {e.shared && <Tag>Public</Tag>}
                  </td>
                  <td className="end num muted">
                    {e.drive
                      ? e.size && `${e.free !== undefined ? `${bytes(e.free)} free of ` : ''}${bytes(e.size)}`
                      : e.dir
                        ? ''
                        : inUnit(e.size ?? 0, unit)}
                  </td>
                  <td className="end num muted hide-s">{e.drive ? '' : e.at ? dateTime(e.at) : e.day}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {failed ? (
          <Empty icon={TriangleAlert} title={failed}>
            {path.length > 0 && <Button onClick={() => cd(path.slice(0, -1))}>Up one folder</Button>}
          </Empty>
        ) : !list ? (
          <span className="spinner" />
        ) : (
          !items.length && (
            <Empty icon={Folder} title={filter ? 'Nothing matches' : 'This folder is empty'}>
              {!filter && !top && <p>Drop files here to upload them.</p>}
            </Empty>
          )
        )}
      </div>
      <TransferList of={transfers} />
      {popup && sel.length > 0 && (
        <PopupMenu
          at={popup}
          onClose={() => {
            setPopup(null);
          }}
          items={[
            { label: 'Open', disabled: sel.length !== 1, run: () => open(sel[0]) },
            ...(able('edit')
              ? [
                  {
                    label: 'Edit',
                    icon: SquarePen,
                    disabled: sel.length !== 1 || !!sel[0].dir,
                    run: () => void edit(sel[0]),
                  },
                ]
              : []),
            { label: 'Download', icon: Download, disabled: !sel.some(e => !e.dir), run: () => void take() },
            'line',
            ...(able('paste') ? more.slice(0, 2) : []),
            ...(able('rename')
              ? [{ label: 'Rename', icon: Pencil, disabled: sel.length !== 1 || top, run: rename }]
              : []),
            { label: 'Delete', icon: Trash2, danger: true, disabled: top, run: remove },
          ]}
        />
      )}
    </div>
  );
}

/* An SFTP session. Its connection lives as long as the pane, which stays while the store holds the session. */
type Sftp = FileSource & { close(): void };

export function Files({ d, guest }: { d: Device; guest?: boolean }) {
  const session = useStore(s => s.sessions[d.id]?.files),
    windows = d.os === 'windows',
    may = useRaw(() => allowed(d, guest).files);
  const [sftp, setSftp] = useState<Sftp | null>(null),
    [asking, setAsking] = useState(false),
    gone = useRef(false);
  const viaSftp = useRaw(() => !guest && canSftp(d)),
    agentless = useRaw(() => LIVE && nodeOf(d.id).mtype === 3);
  const other = session?.method === 'SFTP',
    sec = useTimer(session?.since),
    source = other ? sftp : session?.state === 'open' ? backend.files(d.id) : null,
    link = LIVE && !other ? (source as FilesLink | null) : null;
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  useEffect(() => () => sftp?.close(), [sftp]);
  useEffect(() => {
    if (sftp && !other) setSftp(null);
  }, [other]);
  const named = LIVE && !guest && windows && !!source && !other && !d.disks.length;
  useEffect(() => {
    if (named && device.info(d.id)?.may.details) void backend.details(d.id);
  }, [named, d.id]); // brings the names of the drives
  const open = (m: string) => {
    noteEnd(d.id, 'files');
    connect(d.id, 'files', m);
  };
  const startSftp = async () => {
    setAsking(true);
    let over = false;
    try {
      const { openSftp } = await import('../parts/direct/index.tsx');
      const s = await openSftp(d, why => {
        over = true;
        letGo(d.id, 'files', why);
        setSftp(null);
      });
      if (s && (over || gone.current)) s.close();
      else if (s) {
        setSftp(s);
        holdSession(d.id, 'files', 'SFTP');
      }
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setAsking(false);
    }
  };
  if (!session) {
    const ended = endedWhy(d.id, 'files'),
      agent = d.online && !agentless && may,
      there = agent || viaSftp;
    return (
      <div className="viewer">
        <div className="stage idle light">
          <div className="offcard">
            {there ? (
              <>
                <Folder size={24} aria-hidden />
                <h2>Browse files</h2>
                {ended ? (
                  <p role="status">{ended}</p>
                ) : (
                  <p>
                    {agent
                      ? `Upload, download and edit files on ${d.name}.`
                      : agentless
                        ? 'This device has no agent. Files are read over SFTP.'
                        : 'The agent does not offer files to you here. SFTP may work.'}
                  </p>
                )}
                {agent && (
                  <Split
                    icon={Play}
                    label="Connection options"
                    onClick={() => open('Agent')}
                    items={[{ label: 'Ask the user first', run: () => open('Agent, consent given') }]}
                  >
                    {ended ? 'Connect again' : 'Connect'}
                  </Split>
                )}
                {viaSftp && (
                  <Button kind={agent ? 'quiet' : 'primary'} disabled={asking} onClick={() => void startSftp()}>
                    Use SFTP
                  </Button>
                )}
              </>
            ) : (
              <>
                <Power size={24} aria-hidden />
                <h2>{agentless || !may ? 'Files are not available' : `${d.name} is offline`}</h2>
                <p>
                  {agentless
                    ? 'This device has no agent and SFTP is not allowed here.'
                    : !may
                      ? 'The device or your permissions do not allow files.'
                      : 'Files are available when the agent is connected.'}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }
  if (!source) return other ? null : <Connecting d={d} kind="files" light />;
  const id = other ? `${d.id} sftp` : d.id;
  return (
    <div className="viewer light">
      <FileManager
        key={id}
        source={source}
        place={d.name}
        deviceId={id}
        windows={windows && !other}
        names={other ? undefined : windows ? 'windows' : d.os === 'mac' ? 'mac' : undefined}
        labels={other ? undefined : Object.fromEntries(d.disks.filter(x => x.label).map(x => [x.name, x.label!]))}
        start={LIVE ? lastPath(id) : windows && !other ? ['C:', 'Users', 'grace', 'Desktop'] : undefined}
      />
      <div className="vfoot num">
        <span>
          <i className="dot live" /> {clock(sec)}
        </span>
        <span>{session.method}</span>
        {link?.direct && <span>Direct</span>}
        {link?.recorded && (
          <span className="recnote">
            <i className="dot bad" /> The server is recording
          </span>
        )}
        <span className="grow" />
        <Button kind="quiet" icon={Unplug} onClick={() => (other ? letGo(d.id, 'files') : disconnect(d.id, 'files'))}>
          Disconnect
        </Button>
      </div>
    </div>
  );
}
