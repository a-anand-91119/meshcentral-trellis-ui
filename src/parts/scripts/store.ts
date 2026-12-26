import { useCallback, useEffect, useState } from 'react';
import type { Entry } from '../../backend.ts';
import { bytes } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { onPrefs } from '../../live/prefs.ts';
import { useStore } from '../../store.ts';
import { device } from '../device/index.ts';
import { library } from '../library/index.ts';
import type { ServerSource } from '../library/api.ts';
import { baseOf, describe, kindOf, LIMIT, sizeOf, type Ext } from './text.ts';

/* Scripts are files in a folder "Scripts" of the server's storage: under My files, and under every device group whose files this account may use.
   parts/library answers from a server or from the sample, so nothing here depends on which. */
const FOLDER = 'Scripts',
  AT_ONCE = 4;
/** `id` is the server's own name for the place. A group can be renamed, and another one can take its old name, while a dialog is open. */
export interface Spot {
  id: string;
  name: string;
  mine: boolean;
}
export interface Script {
  key: string;
  place: Spot;
  file: string;
  name: string;
  ext: Ext;
  shell: 1 | 2 | 3 | 4;
  size: number;
  /** ms */ at?: number;
  /** YYYY-MM-DD, where no time is known. */ day?: string;
  about?: string;
}
export interface Shelf {
  places: Spot[];
  scripts: Script[];
  /** Files in these folders that are no scripts. */ others: number;
}
let source: ServerSource | undefined;
const files = () => (source ??= library.files());
/** Descriptions, kept until the file changes. */
const known = new Map<string, string>();
onPrefs(() => {
  known.clear();
  source = undefined;
});
const stamp = (s: Script) => `${s.key}\n${s.size}\n${s.at ?? s.day}`,
  lost = (p: Spot) => new Error(`${p.name} is not available to your account any more`);
const idOf = (name: string) => files().keys?.([name])[0] ?? name,
  nameOf = (p: Spot) => files().peek!([])?.find(e => e.dir && idOf(e.name) === p.id)?.name;
/** Where a place is now. Fails when it is gone, so nothing ends up in another group. */
const dir = (p: Spot) => {
  const n = nameOf(p);
  if (n === undefined) throw lost(p);
  return [n, FOLDER];
};
export const allowed = () => device.place().serverFiles;
/** What the server says without words becomes a sentence. */
const plainly = (e: Error) => {
  throw /^No answer from/.test(e.message)
    ? new Error('The server did not do this. Your account may no longer be allowed to change these files.')
    : e;
};

function read(): Shelf {
  const src = files(),
    places = (src.peek!([]) ?? [])
      .filter(e => e.dir)
      .map((e): Spot => ({
        id: idOf(e.name),
        name: e.name,
        mine: src.keys ? idOf(e.name).startsWith('user/') : /^my files$/i.test(e.name),
      }))
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name));
  let others = 0;
  const scripts = places.flatMap(place =>
    (src.peek!(dir(place)) ?? []).flatMap((e: Entry): Script[] => {
      const k = !e.dir && kindOf(e.name);
      if (!k) {
        others++;
        return [];
      }
      const s: Script = {
        key: `${place.id}/${e.name}`,
        place,
        file: e.name,
        name: baseOf(e.name),
        ext: k.ext,
        shell: k.shell,
        size: e.size ?? 0,
        at: e.at,
        day: e.day || undefined,
      };
      return [{ ...s, about: known.get(stamp(s)) }];
    }),
  );
  return { places, scripts, others };
}
const utf8 = (d: Uint8Array) => {
  let t: string;
  try {
    t = new TextDecoder('utf-8', { fatal: true }).decode(d);
  } catch {
    t = '\0';
  }
  if (t.includes('\0')) throw new Error('This file is not plain UTF-8 text. Save it as UTF-8 and upload it again.');
  return t;
};
/** The text as it is in the file, without a mark at its start that would become part of the first command. */
export async function open(s: Script): Promise<string> {
  const src = files();
  return src.bytes ? utf8(await src.bytes(dir(s.place), s.file).catch(plainly)) : src.read(dir(s.place), s.file);
}
export const textOf = async (f: File) => utf8(new Uint8Array(await f.arrayBuffer()));

/** The list, read again whenever the server says that files changed. `again` is for changes made here. */
export function useShelf() {
  const [shelf, setShelf] = useState<Shelf>(),
    [failed, setFailed] = useState(''),
    [turn, setTurn] = useState(0),
    again = useCallback(() => setTurn(t => t + 1), []),
    may = useRaw(allowed),
    groups = useStore(s => s.groups);
  useEffect(() => files().subscribe?.(again), [again]);
  useEffect(() => {
    if (!may) {
      setShelf(undefined);
      return;
    }
    let on = true;
    void (async () => {
      try {
        await files().list([]);
        if (!on) return;
        setShelf(read());
        setFailed('');
      } catch (e) {
        if (on) setFailed((e as Error).message);
        return;
      }
      // The descriptions are in the files, so every file is read once.
      const left = read().scripts.filter(s => s.about === undefined);
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          for (let s; on && (s = left.shift());) {
            known.set(
              stamp(s),
              s.size && s.size <= LIMIT && s.ext !== 'agentconsole'
                ? await open(s).then(
                    t => describe(t.replace(/\r\n?/g, '\n'), s!.ext).trim(),
                    () => '',
                  )
                : '',
            );
            if (on) setShelf(read());
          }
        }),
      );
    })();
    return () => {
      on = false;
    };
  }, [turn, may, groups]); // rights in a group decide whether its files are there, and the server does not say so by itself
  return { may, shelf: may ? shelf : undefined, failed, again };
}
export const names = (p: Spot) => (nameOf(p) === undefined ? [] : (files().peek!(dir(p)) ?? [])).map(e => e.name);
/** Names that differ only in capitals are one file on a Windows server. */
export const taken = (p: Spot, file: string) => names(p).some(n => n.toLowerCase() === file.toLowerCase());
export function freeName(p: Spot, name: string, ext: Ext) {
  let n = `${name}.${ext}`;
  for (let i = 1; taken(p, n); i++) n = `${name} copy${i > 1 ? ` ${i}` : ''}.${ext}`;
  return n;
}
/** Whether a script is still the one that was opened. */
export async function same(s: Script) {
  await files().list([]);
  const e = files().peek!(dir(s.place))?.find(x => x.name === s.file);
  return !!e && e.size === s.size && e.at === s.at;
}

/** Puts a script into a place, and makes the folder for the first one. The server stores such files whatever the quota says, so the quota is looked at here. */
export async function save(p: Spot, file: string, text: string, replace = false) {
  const src = files(),
    size = sizeOf(text),
    data = new TextEncoder().encode(text);
  if (!text.trim()) throw new Error('There are no commands in it yet');
  if (size > LIMIT)
    throw new Error(`A script can hold ${LIMIT.toLocaleString()} bytes at most. This one has ${size.toLocaleString()}`);
  await src.list([]);
  if (!src.peek!(dir(p))) {
    await src.make([dir(p)[0]], FOLDER, true).catch(plainly);
    await src.list([]);
  }
  const old = src.peek!(dir(p))?.find(e => e.name.toLowerCase() === file.toLowerCase());
  if (old && !replace) throw new Error(`${p.name} already has a script called ${old.name}`);
  const q = src.quota?.([dir(p)[0]]);
  if (q && q.used - (old?.size ?? 0) + size > q.max)
    throw new Error(
      `This script needs ${bytes(size)}, but ${bytes(q.used)} of ${bytes(q.max)} in ${p.name} are in use already. Delete something on the Files page first`,
    );
  if (src.store) await src.store(dir(p), old?.name ?? file, data).catch(plainly);
  else if (old) await src.write(dir(p), old.name, text);
  else await src.upload(dir(p), new File([data], file), () => undefined);
}
/** The list is read again first: the server replaces a file that already has the new name, and does not say so. */
export async function rename(s: Script, file: string) {
  await files().list([]);
  if (!names(s.place).includes(s.file))
    throw new Error('Somebody renamed or deleted this script. Look at the list again');
  if (file.toLowerCase() !== s.file.toLowerCase() && taken(s.place, file))
    throw new Error(`${s.place.name} already has a script called ${file}`);
  await files().rename(dir(s.place), s.file, file).catch(plainly);
}
export const remove = async (s: Script) => {
  await files().list([]);
  await files().remove(dir(s.place), [s.file]).catch(plainly);
};
