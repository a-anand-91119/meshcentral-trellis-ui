/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import type { Entry, FileSource, Progress } from '../backend.ts';
import { bytes } from '../format.ts';
import { ask, type Msg } from './api.ts';
import { withKey } from './door.ts';
import { may } from './may.ts';
import { nodeOf } from './core.ts';
import { guests, openTunnel, type Tunnel } from './relay.ts';

const MB = 1024 * 1024,
  ahead = 8,
  textLimit = 204800;
/** Up to this size the browser compares the beginning of a file with what is on the device, to go on where an upload stopped. It has to hold all of it at once. */
export const hashLimit = 128 * MB;
const binary =
  /\.(exe|dll|sys|msi|zip|gz|xz|7z|rar|tar|iso|img|png|jpe?g|gif|webp|bmp|ico|pdf|docx?|xlsx?|pptx?|mp[34]|mov|avi|mkv|wav|db|sqlite|mdf|ldf|bin|dat|pst|ost)$/i;
const day = (d?: string) => {
  const t = new Date(d ?? NaN);
  return isNaN(+t)
    ? ''
    : `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
const kinds: Record<string, string> = {
  REMOVABLE: 'Removable',
  FIXED: 'Local disk',
  REMOTE: 'Network drive',
  CDROM: 'Disc drive',
  RAMDISK: 'RAM disk',
};
const rest = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export function save(name: string, data: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** Text that a person chose to stop. Pages do not show it as a failure. */
export const stopped = 'Stopped';
/** The same, with something the person should know about what is left. */
class Halt extends Error {
  constructor(readonly note?: string) {
    super(stopped);
  }
}
/** The last word about an archive. */
const closing = (m: Msg) =>
  m.action === 'dialogmessage' && (m.msg === null || m.msg === undefined || m.msg === 'unziperror');
/** More arrived than the file holds. */
class Surplus extends Error {}
/** What a folder says that is not there, or that the agent may not open. */
export const shutFolder = 'This folder cannot be opened';
const stamp = (e: Entry) => `${e.size} ${e.at}`,
  lost = 'The connection to the device closed',
  GB4 = 2 ** 32;

/** Takes "." and ".." out of a path, so that one folder has one spelling. */
export const tidy = (path: string[]) =>
  path.reduce<string[]>((p, x) => (!x || x === '.' ? p : x === '..' ? p.slice(0, -1) : [...p, x]), []);
export type Names = 'windows' | 'mac' | undefined;
/** The same text for all spellings of a name that a system takes for one file. */
export function fold(name: string, names: Names): string {
  if (!names) return name;
  const plain = names === 'windows' && !/^[a-z]:$/i.test(name) ? name.replace(/[. ]+$/, '') || name : name; // Windows drops dots and spaces at the end
  return plain.normalize('NFC').toLowerCase();
}

type Lane = 'list' | 'up' | 'down' | 'pack';
type Job<T> = (done: (v: T) => void, fail: (e: Error) => void) => () => void;
const within = (a: number | undefined, x: number | undefined, b: number | undefined) =>
  a === undefined || x === undefined || b === undefined ? a === x : x >= Math.min(a, b) && x <= Math.max(a, b);
const few = (names: string[]) =>
  names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '');

/** Files on a device. The agent handles one listing, one upload, one download and one archive at a time, so each kind takes turns.
    It does not say how most changes went, so what is in the folder before and after decides. */
export class FilesLink implements FileSource {
  readonly stops = true;
  readonly careful = true;
  readonly roomy = 256 * MB;
  recorded = false;
  private tunnel?: Tunnel;
  private hear = new Set<(m: Msg) => void>();
  private bits?: (d: Uint8Array) => void;
  private ends = new Set<(e: Error) => void>();
  private lines: Partial<Record<Lane, { busy: boolean; wait: (() => void)[] }>> = {};
  /** An archive the agent has not said the last word about, although nobody waits for it any more. */
  private owed?: string;
  private working = 0;
  private serial = Date.now() % 1e6;
  private knock = 0;
  private over = false;
  private stop = new AbortController();
  private windows: boolean;
  constructor(
    readonly device: string,
    private names: Names,
    private on: { ready(): void; note(t: string, ms?: number, waiting?: boolean): void; closed(): void },
  ) {
    this.windows = names === 'windows';
  }

  /** Agents on phones know only some of the requests. */
  get can(): NonNullable<FileSource['can']> {
    const m = may(this.device),
      id = Number(nodeOf(this.device).agent?.id) || 0,
      all = m.files,
      phone = id === 14 || id === 46,
      some = all && !phone;
    return {
      paste: some,
      zip: some,
      unzip: some,
      find: some,
      open: some,
      file: some,
      edit: some,
      go: some,
      make: all && id !== 14,
      rename: all && id !== 14,
    };
  }
  private need(what?: keyof NonNullable<FileSource['can']>) {
    if (!may(this.device).files) throw new Error('Your permissions do not allow files on this device.');
    if (what && !this.can[what]) throw new Error('The agent on this device cannot do this.');
  }

  async start(ask: boolean) {
    // The session counts as open once the agent answers a first request. Until then it may be asking the person at the device.
    const first = this.listen(m => {
      if (m.dir === undefined) return;
      first();
      clearInterval(this.knock);
      this.on.ready();
    });
    const hello = () => {
      this.tunnel?.send(
        new TextEncoder().encode(JSON.stringify({ action: 'ls', reqid: 0, path: this.windows ? '' : '/' })),
      );
    };
    this.tunnel = await openTunnel(
      this.device,
      5,
      ask ? { consent: 32 } : null,
      {
        open: recorded => {
          this.recorded = recorded;
          this.knock = window.setInterval(hello, 2500);
          setTimeout(hello);
        },
        note: this.on.note,
        closed: () => {
          this.fail();
          this.on.closed();
        },
        busy: () => this.working > 0,
        data: d => {
          if (d[0] === 123) {
            let m: Msg;
            try {
              m = JSON.parse(new TextDecoder().decode(d));
            } catch {
              return this.bits?.(d);
            }
            this.hear.forEach(f => f(m));
          } else this.bits?.(d);
        },
      },
      this.stop.signal,
    );
  }
  close() {
    this.fail();
    this.stop.abort();
  }
  get direct() {
    return !!this.tunnel?.direct;
  }
  private fail() {
    this.over = true;
    clearInterval(this.knock);
    const all = [...this.ends];
    this.ends.clear();
    all.forEach(f => f(new Error(lost)));
  }
  private send(m: Msg) {
    this.bytesOut(new TextEncoder().encode(JSON.stringify(m)));
  }
  private bytesOut(d: Uint8Array<ArrayBuffer>) {
    if (this.over) throw new Error(lost);
    if (!this.tunnel?.send(d)) {
      this.fail();
      throw new Error(lost);
    }
  }
  /** The way Windows writes a path. The parts of the agent that open and unpack things take no other. */
  private own(p: string) {
    return this.windows ? p.replaceAll('/', '\\') : p;
  }
  /** The agent cuts these off the ends of names, and so does Windows with dots and spaces. It would then work on another file, or on a whole folder. */
  private sure(names: string[]) {
    const odd = names.find(x => (this.windows ? /[. ]$/.test(x) : /^\\|\\$/.test(x)));
    if (odd)
      throw new Error(
        `“${odd}” cannot be used here. The agent would take it for another name, because of the ${this.windows ? 'sign at its end' : 'backslash'}. Rename it on the device first.`,
      );
  }
  /** Signs that would make Windows write somewhere else, or not at all. */
  private fits(name: string) {
    const bad = this.windows && /[<>:"|?*\\/]/.exec(name);
    if (bad) throw new Error(`Windows does not allow ${bad[0]} in a name, so ${name} was not written.`);
  }
  private full(path: string[], name?: string) {
    const p = tidy(name === undefined ? path : [...path, name]);
    this.sure(p);
    return this.windows ? (p.length === 1 ? p[0] + '/' : p.join('/')) : '/' + p.join('/');
  }
  private named(list: Entry[], name: string) {
    return list.find(e => e.name === name) ?? list.find(e => fold(e.name, this.names) === fold(name, this.names));
  }

  /** Runs `run` after what came before it in the same lane, or with `first` before everything that still waits. Nothing starts any more once the connection is closed. */
  private turn<T>(lane: Lane, run: () => Promise<T>, signal?: AbortSignal, first = false): Promise<T> {
    const go = async () => {
      if (signal?.aborted) throw new Error(stopped);
      if (this.over) throw new Error(lost);
      if (lane !== 'list') this.working++;
      try {
        return await run();
      } finally {
        if (lane !== 'list') this.working--;
      }
    };
    const line = (this.lines[lane] ??= { busy: false, wait: [] });
    return new Promise<T>((ok, no) => {
      const begin = () => {
        line.busy = true;
        void Promise.resolve()
          .then(go)
          .then(ok, no)
          .finally(() => {
            const next = line.wait.shift();
            if (next) next();
            else line.busy = false;
          });
      };
      if (!line.busy) begin();
      else if (first) line.wait.unshift(begin);
      else line.wait.push(begin);
    });
  }
  /** One exchange with the agent. It always ends: with an answer, or when the connection closes. */
  private job<T>(work: Job<T>): Promise<T> {
    return new Promise<T>((ok, no) => {
      let end: (() => void) | undefined,
        over = false;
      const finish =
          <A>(f: (a: A) => void) =>
          (a: A) => {
            if (over) return;
            over = true;
            this.ends.delete(stop);
            end?.();
            f(a);
          },
        stop = finish(no);
      if (this.over) return stop(new Error(lost));
      this.ends.add(stop);
      try {
        end = work(finish(ok), stop);
        if (over) end();
      } catch (e) {
        stop(e as Error);
      }
    });
  }
  private listen(f: (m: Msg) => void) {
    this.hear.add(f);
    return () => {
      this.hear.delete(f);
    };
  }

  async list(path: string[], ms = 20000) {
    const want = tidy(path).length ? this.full(path) : this.windows ? '' : '/';
    return this.turn('list', () =>
      this.job<Entry[]>((done, fail) => {
        const reqid = ++this.serial,
          stop = this.listen(m => {
            if (m.dir === undefined || m.reqid !== reqid) return;
            if (!m.dir) return fail(new Error(shutFolder));
            done(
              (m.dir as Msg[]).map(e => ({
                name: this.windows && e.t === 1 ? String(e.n).replace(/[\\/]+$/, '') : e.n,
                dir: e.t === 3 ? undefined : [],
                drive: e.t === 1,
                size: e.t === 1 ? e.s || undefined : e.s,
                free: e.f || undefined,
                kind: kinds[e.dt],
                day: day(e.d),
                at: Date.parse(e.d) || undefined,
              })),
            );
          });
        const late = setTimeout(() => fail(new Error('No answer from the device')), ms);
        try {
          this.send({ action: 'ls', reqid, path: want });
        } catch (e) {
          fail(e as Error);
        }
        return () => {
          stop();
          clearTimeout(late);
        };
      }),
    );
  }
  /** The agent does not confirm these, so the folder is read again afterwards to see what really happened. It reads a folder only after it is done with the change. */
  private async change(
    m: Msg,
    path: string[],
    check: (now: Entry[]) => boolean | Promise<boolean>,
    failed: (now: Entry[]) => string | Promise<string>,
    wait = 15000,
  ) {
    const until = Date.now() + wait;
    let now: Entry[] = [];
    this.send(m);
    for (let i = 1; ; i++) {
      now = await this.list(path, Math.max(5000, until - Date.now()));
      if (await check(now)) return;
      if (i > 6 || Date.now() > until) throw new Error(await failed(now));
      await rest(150 * i);
    }
  }
  async make(path: string[], name: string, folder: boolean) {
    this.need(folder ? 'make' : 'file');
    this.fits(name);
    const old = this.named(await this.list(path), name);
    if (old) throw new Error(`${old.name} is already in this folder.`); // the agent would empty a file that is there
    await this.change(
      { action: folder ? 'mkdir' : 'mkfile', reqid: 1, path: this.full(path, name) },
      path,
      n => n.some(e => e.name === name && !!e.dir === folder),
      () => `${name} was not created. The agent may not have access here.`,
    );
  }
  async rename(path: string[], from: string, to: string) {
    this.need('rename');
    this.fits(to);
    this.sure([from, to]);
    const list = await this.list(path),
      old = this.named(list, to);
    if (!list.some(e => e.name === from)) throw new Error(`${from} is no longer there.`);
    if (old && old.name !== from) throw new Error(`${old.name} is already in this folder.`); // some systems would replace it without asking
    await this.change(
      { action: 'rename', path: this.full(path), oldname: from, newname: to },
      path,
      n => n.some(e => e.name === to) && !n.some(e => e.name === from),
      () => `${from} was not renamed.`,
    );
  }
  /** Folders that have something in them stay unless `inside` is set. */
  async remove(path: string[], names: string[], inside = false) {
    this.need();
    this.sure(names);
    const left = (n: Entry[]) => n.filter(e => names.includes(e.name));
    const filled = async (n: Entry[]) => {
      const all: string[] = [];
      for (const e of left(n))
        if (e.dir && (await this.list([...path, e.name]).catch(() => [])).length) all.push(e.name);
      return all;
    };
    await this.change(
      { action: 'rm', reqid: 1, path: this.full(path), delfiles: names, rec: inside },
      path,
      n => !left(n).length,
      async n => {
        const full = inside ? [] : await filled(n),
          others = left(n)
            .map(e => e.name)
            .filter(x => !full.includes(x));
        const kept =
          full.length > 1 ? 'are not empty, so they were not deleted.' : 'is not empty, so it was not deleted.';
        return [
          full.length ? `${few(full)} ${kept}` : '',
          others.length
            ? `${few(others)} could not be deleted. A file may be in use, or the agent may not have access.`
            : '',
        ]
          .filter(Boolean)
          .join(' ');
      },
      inside ? 30 * 60000 : 15000,
    );
  }
  /** The device's own checksum of a file. Undefined when it gives none. */
  private sum(path: string[], name: string) {
    return this.job<string | undefined>(done => {
      const reqid = ++this.serial,
        stop = this.listen(m => {
          if (m.action === 'uploadhash' && m.reqid === reqid) done(m.hash || undefined);
        }),
        late = setTimeout(() => done(undefined), 60000);
      this.send({ action: 'uploadhash', reqid, path: this.full(path), name, tag: {} });
      return () => {
        stop();
        clearTimeout(late);
      };
    });
  }
  async paste(from: string[], names: string[], to: string[], cut: boolean) {
    this.need('paste');
    this.sure(names);
    const key = (p: string[]) =>
      tidy(p)
        .map(x => fold(x, this.names))
        .join('/');
    if (key(from) === key(to)) throw new Error('These files are already in this folder.');
    const source = await this.list(from),
      before = await this.list(to),
      again = await this.list(from),
      what = names.map(n => source.find(e => e.name === n));
    if (what.some(e => !e)) throw new Error('Some of these files are no longer there.');
    const files = what as Entry[];
    if (files.some(e => e.dir))
      throw new Error('The agent can only copy and move files, not folders. Zip the folder first.');
    const inWay = files.find(w => this.named(before, w.name)?.dir);
    if (inWay) throw new Error(`There is a folder called ${inWay.name} there.`);
    // The agent empties the file it writes to before it reads the other one. If both are one file, reached through a link for example, it would be lost.
    const itself = files.filter(w => {
      const t = this.named(before, w.name),
        w2 = again.find(e => e.name === w.name);
      return t && w2 && within(w.at, t.at, w2.at) && within(w.size, t.size, w2.size);
    });
    if (itself.length)
      throw new Error(
        `${few(itself.map(e => e.name))} ${itself.length > 1 ? 'are' : 'is'} already there with the same size and date, and may be the very same file. Nothing was ${cut ? 'moved' : 'copied'}.`,
      );
    const proven = new Set<string>();
    let late: Entry[] = source;
    const sure = async (w: Entry, now: Entry[]) => {
      const t = this.named(now, w.name),
        old = this.named(before, w.name);
      if (!t || t.dir) return false;
      if (proven.has(w.name)) return true;
      if (!within(w.size, t.size, late.find(e => e.name === w.name)?.size ?? w.size)) return false;
      if (!old || t.at !== old.at || t.size !== old.size) {
        proven.add(w.name);
        return true;
      }
      if (cut || (w.size ?? 0) > 64 * MB) return false;
      const [a, b] = [await this.sum(from, w.name), await this.sum(to, t.name)];
      if (a && a === b) proven.add(w.name);
      return proven.has(w.name);
    };
    const open = async (now: Entry[]) => {
        const l: string[] = [];
        for (const w of files) if (!(await sure(w, now))) l.push(w.name);
        return l;
      },
      stays = () => (cut ? files.filter(w => late.some(e => e.name === w.name)).map(w => w.name) : []);
    await this.change(
      { action: cut ? 'move' : 'copy', reqid: 1, scpath: this.full(from), dspath: this.full(to), names },
      to,
      async now => {
        late = await this.list(from);
        return !stays().length && !(await open(now)).length;
      },
      async now => {
        const bad = await open(now),
          stay = stays().filter(n => !bad.includes(n));
        return [
          bad.length
            ? `It is not certain that ${few(bad)} arrived whole. Look at the folder before you try again.`
            : '',
          stay.length
            ? `${few(stay)} ${stay.length > 1 ? 'were' : 'was'} copied, but the original could not be removed.`
            : '',
        ]
          .filter(Boolean)
          .join(' ');
      },
      30 * 60000,
    );
  }

  /** Archives report how they are going, and close with an empty message. `look` runs when nothing more came a few seconds after the start, and gives a reason to end. */
  private pack(
    m: Msg,
    name: string,
    progress?: Progress,
    signal?: AbortSignal,
    begun?: () => void,
    look?: () => Promise<string | undefined>,
  ) {
    if (this.owed)
      throw new Error(`The device is still busy with ${this.owed}. Try again when it is done, or connect again.`);
    let last = false; // the agent's closing message has no name, so the next archive would take a late one for its own
    return this.job<void>((done, fail) => {
      const zip = m.action === 'zip',
        again = 'Connect again before you try once more.';
      let part = 0,
        over = false,
        late = setTimeout(() => quit(`The device did not start on ${name}. ${again}`), 20000),
        early = 0,
        quiet = 0;
      // Without this the agent takes itself for busy and never answers another request of this kind. It only knows it for making archives.
      const quit = (why: string) => {
        if (zip)
          try {
            this.send({ action: 'cancel' });
          } catch {
            /* it is gone */
          }
        fail(new Error(why));
      };
      const calm = () => {
        clearTimeout(late);
        clearTimeout(quiet);
        if (signal?.aborted)
          late = setTimeout(
            () => fail(new Error(`The device did not say that it stopped working on ${name}. ${again}`)),
            60000,
          );
        else if (zip)
          late = setTimeout(
            () => quit(`The device has sent nothing about ${name} for two minutes. It may not be complete. ${again}`),
            120000,
          );
        else quiet = window.setTimeout(() => progress?.(part, 'no word from the device for two minutes'), 120000); // it says nothing while it unpacks, however long that takes
      };
      const stop = this.listen(x => {
        if (x.action !== 'dialogmessage') return;
        if (closing(x)) last = true;
        clearTimeout(early);
        begun?.();
        calm();
        if (x.msg === 'zipping' && look)
          early = window.setTimeout(
            () =>
              void look().then(
                why => {
                  if (why && !over && !signal?.aborted) {
                    last = true;
                    quit(why);
                  }
                },
                () => undefined,
              ),
            4000,
          );
        if (x.msg === 'zippingFile') {
          part = Math.min(0.99, (parseInt(x.progress) || 0) / 100);
          progress?.(part, signal?.aborted ? 'stopping' : String(x.file ?? ''));
        } else if (x.msg === 'unzipping') progress?.(part, 'unpacking');
        else if (x.msg === 'unziperror')
          fail(
            new Error(
              `${name} could not be unpacked${typeof x.error === 'string' && x.error ? `: ${x.error}` : ''}. Some files may have been written.`,
            ),
          );
        else if (x.msg === null || x.msg === undefined) {
          if (signal?.aborted) fail(new Halt());
          else {
            progress?.(1);
            done();
          }
        }
      });
      // The agent finishes at least the file it is on, and only then says that it stopped. Unpacking cannot be stopped at all.
      const halt = () => {
        if (!zip)
          return fail(new Halt(`The device goes on unpacking ${name}. Other archives have to wait until it is done.`));
        progress?.(part, 'stopping');
        calm();
        try {
          this.send({ action: 'cancel' });
        } catch (e) {
          fail(e as Error);
        }
      };
      signal?.addEventListener('abort', halt);
      this.send(m);
      return () => {
        over = true;
        stop();
        clearTimeout(late);
        clearTimeout(early);
        clearTimeout(quiet);
        signal?.removeEventListener('abort', halt);
        if (last || this.over) return;
        this.owed = name;
        const end = this.listen(x => {
          if (closing(x)) {
            end();
            this.owed = undefined;
          }
        });
      };
    });
  }
  zip(path: string[], names: string[], to: string, progress?: Progress, signal?: AbortSignal) {
    return this.turn(
      'pack',
      async () => {
        this.need('zip');
        this.fits(to);
        this.sure([...names, to]);
        const list = await this.list(path),
          old = this.named(list, to),
          gone = names.filter(n => !list.some(e => e.name === n));
        let begun = false;
        if (old) throw new Error(`${old.name} is already there, so nothing was zipped.`);
        if (gone.length)
          throw new Error(`${few(gone)} ${gone.length > 1 ? 'are' : 'is'} no longer there, so nothing was zipped.`);
        const large = 'The agent cannot make archives of more than 4 GB.';
        if (list.reduce((n, e) => n + (!e.dir && names.includes(e.name) ? (e.size ?? 0) : 0), 0) >= GB4)
          throw new Error(`${large} Choose fewer files.`);
        if (signal?.aborted) throw new Halt();
        const made = async () => (await this.list(path)).find(e => e.name === to && !e.dir),
          none = `${to} was not created. The agent may not have access here.`;
        try {
          await this.pack(
            { action: 'zip', path: this.full(path), files: names, output: to },
            to,
            progress,
            signal,
            () => {
              begun = true;
            },
            async () => ((await made()) ? undefined : none),
          );
        } catch (e) {
          const why = (e as Error).message;
          if (this.over && begun) throw new Error(`${why}. An unfinished ${to} may still be there.`);
          // Agents often leave the unfinished file behind. It is this job's own: the name was free when it began.
          if (why === stopped && begun && (await made())) await this.remove(path, [to]);
          throw e;
        }
        const now = await made();
        if (!now?.size) throw new Error(none);
        if (now.size >= GB4) throw new Error(`${to} is probably damaged. ${large}`);
      },
      signal,
    );
  }
  /** `into` is a full path, and becomes a folder if there is none. Files of the same name in it are replaced. */
  unzip(
    path: string[],
    name: string,
    progress?: Progress,
    into: string[] = [...path, name.replace(/\.zip$/i, '')],
    signal?: AbortSignal,
  ) {
    return this.turn(
      'pack',
      async () => {
        this.need('unzip');
        if (!(await this.list(path)).some(e => e.name === name)) throw new Error(`${name} is no longer there.`);
        await this.pack(
          {
            action: 'unzip',
            input: this.own(this.full(path, name)),
            dest: this.own(this.full(into).replace(/\/*$/, '/')),
          },
          name,
          progress,
          signal,
        );
        if (!(await this.list(into).catch(() => [])).length)
          throw new Error(
            `Nothing was unpacked from ${name}. It may be empty, or hold nothing but empty files, which the agent leaves out.`,
          );
      },
      signal,
    );
  }
  open(path: string[], name: string, folder = false) {
    this.need('open');
    this.send({ action: 'open', reqid: 1, path: this.own(this.full(path, name)), dir: folder });
  }

  editable = (e: Entry) => !e.dir && this.can.edit !== false && (e.size ?? 0) <= textLimit && !binary.test(e.name);
  /** Reads a file block by block and resolves to its size. Blocks carry no name, but they come in order: what arrives before the agent says that this file starts belongs to one that was stopped. */
  private pull(
    path: string[],
    name: string,
    block: (d: Uint8Array<ArrayBuffer>) => unknown,
    step: (got: number) => void,
    signal?: AbortSignal,
    size = 0,
    first = false,
  ) {
    return this.turn(
      'down',
      () =>
        this.job<number>((done, fail) => {
          // The agent answers each "ack" with one block, and those after the end with nothing. Asking for some ahead keeps a slow connection busy, where one at a time, as in the stock page, brings 16 KB for each way there and back.
          const extra = this.tunnel?.direct ? 0 : Math.min(ahead * 4, Math.ceil(size / 16380)) - 1;
          let line = Promise.resolve();
          const id = ++this.serial,
            tell = (sub: string) => this.send({ action: 'download', sub, id });
          let got = 0,
            started = false,
            quiet = 0;
          const quit = (why: string) => {
              try {
                tell('stop');
              } catch {
                /* it is gone */
              }
              fail(new Error(why));
            },
            calm = () => {
              clearTimeout(quiet);
              quiet = window.setTimeout(() => quit(`The device stopped sending ${name}. It was not saved.`), 60000);
            };
          const stop = this.listen(m => {
            if (m.action !== 'download' || m.id !== id) return;
            if (m.sub === 'start') {
              started = true;
              calm();
              tell('startack');
              for (let i = 0; i < extra; i++) tell('ack');
            } else if (m.sub === 'cancel')
              fail(new Error(`${name} could not be read. The agent may not have access to it.`));
          });
          this.bits = d => {
            if (!started) return;
            if (d.length < 4 || d[0] !== 1 || d[1] || d[2] || d[3] > 1)
              return quit(`${name} did not arrive as it should. It was not saved.`);
            calm();
            const last = d[3] === 1;
            line = line
              .then(async () => {
                if (d.length > 4) {
                  got += d.length - 4;
                  await block(d.slice(4) as Uint8Array<ArrayBuffer>);
                  step(got);
                }
                if (last) done(got);
                else tell('ack');
              })
              .catch((e: Error) => quit(e.message));
          };
          const halt = () => quit(stopped);
          signal?.addEventListener('abort', halt);
          calm();
          this.send({ action: 'download', sub: 'start', id, path: this.full(path, name) });
          return () => {
            stop();
            clearTimeout(quiet);
            this.bits = undefined;
            signal?.removeEventListener('abort', halt);
          };
        }),
      signal,
      first,
    );
  }
  /** The agent marks a read that failed halfway as the end of the file, so only the size tells. A file may grow or shrink while it is read. */
  private async whole(path: string[], name: string, got: number, listed: number) {
    if (got === listed) return;
    const now = (await this.list(path)).find(e => e.name === name)?.size ?? listed;
    if (got < Math.min(listed, now))
      throw new Error(`Only ${bytes(got)} of ${bytes(now)} arrived, so ${name} was not saved.`);
    if (now && listed && got > Math.max(listed, now))
      throw new Surplus(
        `${bytes(got)} of ${name} arrived, but it holds ${bytes(now)}, so it was not saved. Try again.`,
      ); // some system files always say they are empty
  }
  /** Agents have sent a part of a file twice. That shows in the size, and a second try is usually good. */
  private async twice<T>(run: (first?: boolean) => Promise<T>, again: () => unknown): Promise<T> {
    try {
      return await run(true);
    } catch (e) {
      if (!(e instanceof Surplus)) throw e;
      await again();
      return run();
    }
  }
  async download(
    path: string[],
    e: Entry,
    progress: Progress,
    signal?: AbortSignal,
    to?: FileSystemWritableFileStream,
  ) {
    const size = e.size ?? 0,
      step = (got: number) => progress(size ? Math.min(0.99, got / size) : 0.5);
    let parts: BlobPart[] = [],
      kept: Uint8Array<ArrayBuffer>[] = [],
      held = 0;
    const keep = (d: Uint8Array<ArrayBuffer>) => {
      kept.push(d);
      held += d.length;
      if (held > 2 * this.roomy) throw new Error(`${e.name} grew too large to hold in the browser.`);
      if (kept.length > 500) {
        parts.push(new Blob(kept));
        kept = [];
      }
    }; // the browser may keep these on disk
    const fetch = async (first?: boolean) => {
        const got = await this.pull(path, e.name, to ? d => to.write(d) : keep, step, signal, first ? size : 0);
        await this.whole(path, e.name, got, size);
        return got;
      },
      again = async () => {
        parts = [];
        kept = [];
        held = 0;
        await to?.seek(0);
        await to?.truncate(0);
      };
    try {
      this.need();
      const got = await this.twice(fetch, again);
      if (to) await to.close();
      else save(e.name, new Blob([...parts, ...kept]));
      progress(1);
      return got;
    } catch (x) {
      await to?.abort().catch(() => undefined);
      throw x;
    }
  }
  /** Leaves a file to the browser's own download, which can hold any size. The server does not tell this page how that goes. */
  async hand(path: string[], name: string) {
    this.need();
    const c = guests.get(this.device)?.auth ?? (await ask({ action: 'authcookie' })).cookie,
      form = document.createElement('form'),
      frame = document.createElement('iframe'),
      part = (id?: string) => String(id ?? '').split('/')[2] ?? '';
    frame.name = `down${Date.now()}${++this.serial}`;
    frame.hidden = form.hidden = true;
    form.method = 'post';
    form.action = withKey('devicefile.ashx');
    form.target = frame.name; // posted, so that the pass stays out of addresses
    for (const [k, v] of Object.entries({
      c,
      m: part(nodeOf(this.device).meshid),
      n: this.device,
      f: this.full(path, name),
    })) {
      const i = document.createElement('input');
      i.type = 'hidden';
      i.name = k;
      i.value = v;
      form.append(i);
    }
    document.body.append(frame, form);
    const gone = () => {
      frame.remove();
      form.remove();
    };
    // A download leaves the frame as it was. Only a refusal loads a page into it.
    return new Promise<void>((ok, no) => {
      setTimeout(() => {
        frame.onload = () => {
          gone();
          no(new Error(`The server did not hand over ${name}. It may not be readable there.`));
        };
        form.submit();
      }, 50);
      setTimeout(ok, 4000);
      setTimeout(gone, 120000);
    });
  }
  /** What the folder said about files that were opened to be edited, just before they were read. */
  private seen = new Map<string, string>();
  /** The agent sends one file at a time, and takes one. */
  waits = (way: 'up' | 'down') => !!this.lines[way]?.busy;
  unchanged = async (path: string[], name: string) => {
    const e = (await this.list(path)).find(x => x.name === name);
    return !!e && stamp(e) === this.seen.get(this.full(path, name));
  };
  private async small(path: string[], name: string) {
    this.need('edit');
    const e = (await this.list(path)).find(x => x.name === name),
      parts: Uint8Array<ArrayBuffer>[] = [],
      big = `${name} is too large to edit here. Download it instead.`;
    if (!e) throw new Error(`${name} is no longer there.`);
    if ((e.size ?? 0) > textLimit) throw new Error(big);
    this.seen.set(this.full(path, name), stamp(e));
    await this.twice(
      async first =>
        this.whole(
          path,
          name,
          await this.pull(
            path,
            name,
            d => {
              parts.push(d);
              if (parts.length * 16380 > textLimit + 2 * 16380) throw new Error(big);
            },
            () => undefined,
            undefined,
            first ? e.size : 0,
            true,
          ),
          e.size ?? 0,
        ),
      () => {
        parts.length = 0;
      },
    );
    return new Blob(parts);
  }
  bytes = async (path: string[], name: string) => new Uint8Array(await (await this.small(path, name)).arrayBuffer());
  read = async (path: string[], name: string) => (await this.small(path, name)).text();
  store = (path: string[], name: string, data: Uint8Array<ArrayBuffer>) =>
    this.put(path, new File([data], name), () => undefined, undefined, undefined, true);
  write = (path: string[], name: string, text: string) => this.store(path, name, new TextEncoder().encode(text));

  private looks = new Map<string, Promise<Entry[]>>();
  /** A look at the folder that begins after now. Files that finish close together share one. */
  private soon(path: string[]) {
    const key = this.full(path),
      old = this.looks.get(key);
    if (old) return old;
    const p = rest(300).then(() => {
      this.looks.delete(key);
      return this.list(path, 60000);
    });
    this.looks.set(key, p);
    return p;
  }
  upload(path: string[], file: File, progress: Progress, signal?: AbortSignal, known?: Entry) {
    return this.put(path, file, progress, signal, known);
  }
  private async put(
    path: string[],
    file: File,
    progress: Progress,
    signal?: AbortSignal,
    known?: Entry,
    first = false,
  ) {
    this.need();
    this.fits(file.name);
    this.sure([file.name]);
    const r = await this.push(path, file, progress, signal, known, first);
    if (r === 'same') return r;
    // The agent says when it closed the file, not how much of it is there.
    const there = this.named(
      await this.soon(path).catch((e: Error) => {
        throw new Error(`${file.name} was sent, but could not be checked: ${e.message}`);
      }),
      file.name,
    );
    if (!there || (there.size ?? 0) !== file.size)
      throw new Error(
        there
          ? `${file.name} is not complete on the device: ${bytes(there.size ?? 0)} of ${bytes(file.size)}.`
          : `${file.name} was sent, but it is not in the folder.`,
      );
    progress(1);
    return r;
  }
  private push(path: string[], file: File, progress: Progress, signal?: AbortSignal, known?: Entry, first = false) {
    return this.turn(
      'up',
      async () => {
        let begun = false; // from then on the file on the device is not the old one any more
        try {
          return await this.job<string>((done, fail) => {
            const reqid = ++this.serial,
              target = { reqid, path: this.full(path), name: file.name };
            let at = 0,
              busy = false,
              closing = false,
              over = false,
              quiet = 0,
              part = 0,
              open = false,
              end: Error | undefined;
            const sizes: number[] = []; // blocks on their way, so progress counts only what arrived
            const calm = () => {
              clearTimeout(quiet);
              quiet = window.setTimeout(() => fail(new Error('The device stopped answering')), 60000);
            };
            const tell = (m: Msg) => {
              try {
                this.send(m);
              } catch (e) {
                fail(e as Error);
              }
            };
            const finish = () => {
              if (!closing) {
                closing = true;
                tell({ action: 'uploaddone', reqid });
              }
            };
            /** What is on the device after an upload that did not get to its end. */
            const left = () =>
              part
                ? 'What had arrived is still there.'
                : known
                  ? 'The old file is gone.'
                  : 'Nothing is left of it on the device.';
            /** Ends this upload on the device too, and waits until it has. Answers to blocks that were already on their way come before that, so the next upload does not get them. The agent deletes what it cancels, so an upload that went on from an earlier one is closed instead. */
            const quit = (e: Error) => {
              if (end) return;
              end = e;
              over = true;
              clearTimeout(quiet);
              tell({ action: part ? 'uploaddone' : 'uploadcancel', reqid });
              quiet = window.setTimeout(() => fail(e), 5000);
            };
            const next = async () => {
              if (busy) return;
              busy = true;
              while (sizes.length < ahead && at < file.size && !closing && !over) {
                const size = this.tunnel?.direct ? 16384 : 65536,
                  data = await file
                    .slice(at, at + size)
                    .arrayBuffer()
                    .then(
                      b => new Uint8Array(b),
                      () => null,
                    );
                if (over) return;
                if (!data?.length) return quit(new Error(`${file.name} could not be read on this computer. ${left()}`));
                at += data.length;
                sizes.push(data.length);
                let out = data;
                if (data[0] === 0 || data[0] === 123) {
                  out = new Uint8Array(data.length + 1);
                  out.set(data, 1);
                } // a leading 0 marks data that could pass for a message
                try {
                  this.bytesOut(out);
                } catch (e) {
                  return fail(e as Error);
                }
              }
              busy = false;
              if (at >= file.size && !sizes.length) finish();
            };
            const begin = (from: number) => {
              at = part = from;
              begun = true;
              calm();
              tell({ action: 'upload', ...target, size: file.size, ...(from ? { append: true } : {}) });
            };
            const stop = this.listen(m => {
              if (m.reqid !== undefined && m.reqid !== reqid) return;
              if (end) {
                if (m.action === 'uploadcancel' || m.action === 'uploaddone') fail(end);
                return;
              }
              if (m.action === 'uploadhash') {
                if (begun || over) return;
                if (m.hash && m.hash.toUpperCase() === m.tag?.h) {
                  if (m.tag.skip) {
                    progress(1);
                    done('same');
                  } else begin(m.tag.s);
                } else begin(0);
              } else if (m.action === 'uploadstart') {
                calm();
                open = true;
                if (file.size > at) void next();
                else finish();
              } else if (m.action === 'uploadack') {
                calm();
                sizes.shift();
                progress(Math.min(0.99, (at - sizes.reduce((a, b) => a + b, 0)) / Math.max(1, file.size)));
                if (at >= file.size && !sizes.length) finish();
                else void next();
              } else if (m.action === 'uploaddone') done('');
              else if (m.action === 'uploaderror' && !open && m.reqid === reqid)
                fail(
                  new Error(
                    `${file.name} could not be saved. The agent may not have access to this folder, or the file may be in use.`,
                  ),
                ); // nothing was changed yet
              else if (m.action === 'uploaderror' && open)
                quit(new Error(`${file.name} could not be written to its end. The disk may be full. ${left()}`));
              else if (m.action === 'uploadcancel')
                fail(new Error(`The device ended the upload of ${file.name}. ${left()}`));
            });
            const halt = () => {
              over = true;
              if (!begun) return fail(new Halt());
              quit(new Halt(part || known ? `${file.name} was stopped. ${left()}` : undefined));
            };
            signal?.addEventListener('abort', halt);
            // A file of this name that is no larger may be the beginning of this one, or the same.
            const s = known?.dir ? 0 : (known?.size ?? 0);
            if (s && s <= file.size && s <= hashLimit)
              void file
                .slice(0, s)
                .arrayBuffer()
                .then(b => crypto.subtle.digest('SHA-384', b))
                .then(
                  h => {
                    if (!over) {
                      quiet = window.setTimeout(() => {
                        if (!begun) begin(0);
                      }, 60000);
                      tell({
                        action: 'uploadhash',
                        ...target,
                        tag: {
                          h: Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0'))
                            .join('')
                            .toUpperCase(),
                          s,
                          skip: s === file.size,
                        },
                      });
                    }
                  },
                  () => {
                    if (!over) begin(0);
                  },
                );
            else begin(0);
            return () => {
              over = true;
              clearTimeout(quiet);
              stop();
              signal?.removeEventListener('abort', halt);
            };
          });
        } catch (e) {
          const why = (e as Error).message;
          throw begun && (this.over || why === 'The device stopped answering')
            ? new Error(`${why}. ${file.name} is not complete on the device.`)
            : e;
        }
      },
      signal,
      first,
    );
  }
  private search = Promise.resolve();
  find(path: string[], pattern: string, hit: (path: string[]) => void) {
    // The agent knows one search at a time, and gives what is left of the last one the number of the next. So a new one waits until the last has ended on the device.
    const reqid = ++this.serial,
      before = this.search;
    let over = false,
      sent = false,
      release = () => {},
      end: () => void = () => {
        over = true;
      };
    this.search = new Promise<void>(r => {
      release = r;
    });
    // On Windows it puts the folder into a line of PowerShell, where some signs mean something else and letters outside English arrive wrongly. Then the search starts at the last folder above with a plain name, and what lies elsewhere is left out here.
    const odd = this.windows ? path.findIndex((x, i) => i > 0 && /[[\]$`]|[^\x20-\x7e]/.test(x)) : -1,
      top = odd < 0 ? path : path.slice(0, odd),
      below = path.slice(top.length).map(x => x.toLowerCase());
    const begin = async () => {
        await before;
        this.need('find');
        const where = !path.length ? (this.windows ? '' : '/') : this.full(top);
        if (!over) await run(where);
      },
      run = (where: string) =>
        this.job<void>(ok => {
          // The same for what is looked for. What comes back is right, so it is checked here. Only * and ? are wildcards, while both systems know [ ] as well.
          const plain = /[[\]`]|[^\x20-\x7e]/g,
            wild = pattern
              .split(',')
              .map(x => x.trim())
              .filter(Boolean),
            filter = this.windows
              ? wild.map(x => `'${x.replace(plain, '?').replaceAll("'", "''")}'`).join(',')
              : pattern.replace(/[[\]\\]/g, '\\$&');
          const strict =
            this.windows && pattern.search(plain) >= 0
              ? wild.map(
                  x =>
                    new RegExp(
                      `^${x
                        .normalize('NFC')
                        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
                        .replaceAll('*', '.*')
                        .replaceAll('?', '.')}$`,
                      'i',
                    ),
                )
              : undefined;
          this.working++;
          const stop = this.listen(m => {
            if (m.action !== 'findfile' || m.reqid !== reqid) return;
            if (m.r === null || m.r === undefined) return ok();
            if (over) return;
            const found = String(m.r)
              .split(this.windows ? /[\\/]+/ : /\/+/)
              .filter(Boolean);
            if (below.some((x, i) => found[i]?.toLowerCase() !== x)) return;
            found.splice(0, below.length);
            if (!strict || strict.some(x => x.test(found.at(-1)!.normalize('NFC')))) hit([...path, ...found]);
          });
          end = () => {
            if (over) return;
            over = true;
            try {
              this.send({ action: 'cancelfindfile', reqid });
            } catch {
              /* it is gone */
            }
            show();
            setTimeout(ok, 10000);
          };
          sent = true;
          this.send({ action: 'findfile', reqid, path: where, filter });
          return () => {
            this.working--;
            stop();
          };
        }),
      done = begin().finally(release);
    // Whoever stopped it need not wait for the device.
    let show = () => {};
    const shown = new Promise<void>(r => {
      show = r;
    });
    return {
      from: below.length ? top.at(-1) : undefined,
      done: Promise.race([done, shown]),
      stop: () => {
        if (sent) end();
        else {
          over = true;
          show();
        }
      },
    };
  }
}
