import type { Entry, FileSource, Progress } from '../backend.ts';
import type { Device } from '../data/types.ts';
import { remoteFiles, serverFiles } from '../data/files.ts';

const today = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

/** A folder tree in memory behind the same contract as a real device. */
class SampleFiles implements FileSource {
  constructor(
    private root: Entry[],
    readonly careful = false,
  ) {}
  private at = (path: string[]) => path.reduce<Entry[]>((l, name) => l.find(e => e.name === name)?.dir ?? l, this.root);
  private one = (path: string[], name: string) => this.at(path).find(e => e.name === name)!;
  private put = (path: string[], e: Entry) => {
    const l = this.at(path),
      i = l.findIndex(x => x.name === e.name);
    if (i >= 0) l.splice(i, 1);
    l.push(e);
  };
  private fresh(path: string[], name: string) {
    const l = this.at(path);
    let n = name,
      i = 2;
    while (l.some(e => e.name === n)) n = name.replace(/(\.[^.]*)?$/, ` (${i++})$1`);
    return n;
  }
  private async pace(size: number, progress: Progress) {
    for (let p = 0; p < 1; p += Math.max(0.03, 0.18 - size / 9e8)) {
      progress(p);
      await new Promise(r => setTimeout(r, 160));
    }
    progress(1);
  }

  list = async (path: string[]) => [...this.at(path)];
  make = async (path: string[], name: string, folder: boolean) =>
    this.put(path, { name: this.fresh(path, name), day: today(), ...(folder ? { dir: [] } : { size: 0, text: '' }) });
  rename = async (path: string[], from: string, to: string) => {
    this.one(path, from).name = to;
  };
  remove = async (path: string[], names: string[], inside?: boolean) => {
    const l = this.at(path),
      full = this.careful && !inside ? names.filter(n => this.one(path, n).dir?.length) : [];
    for (const n of names)
      if (!full.includes(n))
        l.splice(
          l.findIndex(e => e.name === n),
          1,
        );
    if (full.length)
      throw new Error(
        `${full.join(', ')} ${full.length > 1 ? 'are not empty, so they were' : 'is not empty, so it was'} not deleted.`,
      );
  };
  paste = async (from: string[], names: string[], to: string[], cut: boolean) => {
    for (const n of names) {
      const e = this.one(from, n);
      if (cut) {
        const l = this.at(from);
        l.splice(l.indexOf(e), 1);
        this.put(to, e);
      } else this.put(to, { ...structuredClone(e), name: this.fresh(to, n) });
    }
  };
  zip = async (path: string[], names: string[], to: string) =>
    this.put(path, {
      name: this.fresh(path, to),
      size: names.reduce((n, x) => n + (this.one(path, x).size ?? 4e5), 0) * 0.6,
      day: today(),
    });
  unzip = async (path: string[], name: string, _progress?: Progress, into?: string[]) =>
    into
      ? void into.reduce((l, n) => {
          let e = l.find(x => x.name === n);
          if (!e?.dir) l.push((e = { name: n, dir: [], day: today() }));
          return e.dir!;
        }, this.root)
      : this.put(path, { name: this.fresh(path, name.replace(/\.zip$/i, '')), dir: [], day: today() });
  open() {}
  editable = (e: Entry) => e.text !== undefined;
  read = async (path: string[], name: string) => this.one(path, name).text ?? '';
  write = async (path: string[], name: string, text: string) => {
    const e = this.one(path, name);
    e.text = text;
    e.size = new Blob([text]).size;
  };
  upload(path: string[], file: File, progress: Progress) {
    this.put(path, { name: file.name, size: file.size, day: today() });
    return this.pace(file.size, progress);
  }
  download = (_path: string[], e: Entry, progress: Progress) => this.pace(e.size ?? 0, progress);
  find(path: string[], pattern: string, hit: (path: string[]) => void) {
    const re = new RegExp(
      '^' +
        pattern
          .replace(/[.+^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')
          .replace(/\?/g, '.') +
        '$',
      'i',
    );
    const walk = (l: Entry[], p: string[]) =>
      l.forEach(e => {
        if (pattern && re.test(e.name)) hit([...p, e.name]);
        if (e.dir) walk(e.dir, [...p, e.name]);
      });
    walk(this.at(path), path);
    return { done: Promise.resolve(), stop() {} };
  }
}
export const sampleFiles = (d: Device): FileSource => new SampleFiles(remoteFiles(d.os), true);
export const sampleServerFiles = (): FileSource => new SampleFiles(serverFiles(), true);
