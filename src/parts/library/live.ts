import type { Entry, Progress } from '../../backend.ts';
import { ask, base, listen, type Msg } from '../../live/api.ts';
import { withKey } from '../../live/door.ts';
import { noSecrets } from '../people/api.ts';
import type { LibraryApi, ServerSource } from './api.ts';
import { labels } from './labels.ts';

let serial = 0;
const tagged = (action: string, options: Msg = {}) => {
  const tag = `library-${++serial}`;
  return ask({ action, ...options, tag }, r => r.action === action && r.tag === tag);
};
export const downloadUrl = (url: string) => {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  a.click();
};
class ServerFiles implements ServerSource {
  private tree: Msg = {};
  private pending = 0;
  can = { zip: false, unzip: false, open: false };
  readonly careful = true;
  /** Shown name to the server's own key. Only the top level has names of its own, and several groups may share one. */
  private named(folder: Msg) {
    const all = Object.entries((folder.f ?? {}) as Record<string, Msg>);
    return folder === this.tree
      ? labels(all.map(([id, e]) => ({ id, name: e.n ?? id })))
      : new Map(all.map(([k]) => [k, k]));
  }
  keys(path: string[]) {
    let folder = this.tree;
    return path.map(name => {
      const key = this.named(folder).get(name);
      if (!key) throw new Error('This folder no longer exists');
      folder = folder.f[key];
      return key;
    });
  }
  private at(path: string[]): Msg {
    return this.keys(path).reduce((t, k) => t.f[k], this.tree);
  }
  private refresh = async () => {
    this.pending++;
    try {
      this.tree = (await ask({ action: 'files' })).filetree;
    } finally {
      this.pending--;
    }
  };
  private entries(at: Msg): Entry[] {
    return [...this.named(at)].map(([name, key]) => {
      const e = at.f[key] as Msg;
      return {
        name,
        ...(e.t !== 3 ? { dir: [] } : {}),
        size: e.s,
        day: '',
        ...(e.t === 3 && e.d ? { at: +new Date(e.d) } : {}),
      };
    });
  }
  list = async (path: string[]): Promise<Entry[]> => {
    await this.refresh();
    return this.entries(this.at(path));
  };
  peek = (path: string[]) => {
    try {
      return this.entries(this.at(path));
    } catch {
      return undefined;
    }
  };
  private async op(path: string[], fields: Msg, verify: () => boolean | Promise<boolean>, tries = 4) {
    this.pending++;
    try {
      const changed = await ask(
        { action: 'fileoperation', path: this.keys(path), ...fields },
        r => r.action === 'files',
        tries > 4 ? 120000 : undefined,
      );
      this.tree = changed.filetree;
      for (let attempt = 0; attempt < tries; attempt++) {
        await this.refresh();
        if (await verify()) return;
        await new Promise(done => setTimeout(done, attempt < 4 ? 120 : 500));
      }
      throw new Error('The server did not confirm the change. Check your permissions and available space.');
    } finally {
      this.pending--;
    }
  }
  make = (p: string[], name: string, folder: boolean) =>
    folder
      ? this.op(p, { fileop: 'createfolder', newfolder: name }, () => !!this.at(p).f?.[name])
      : this.refresh().then(() => {
          if (this.at(p).f?.[name]) throw new Error(`${name} is already in this folder.`);
          return this.upload(p, new File([], name), () => {});
        }); // an upload also creates the group's own folder when there is none yet
  // The server would replace a file that already has the new name, without a word. Looking first leaves only the moment between the two requests.
  rename = async (p: string[], from: string, to: string) => {
    const keys = this.keys(p).join('/');
    await this.refresh();
    if (this.keys(p).join('/') !== keys) throw new Error('This folder has changed. Open it again');
    if (!this.at(p).f?.[from]) throw new Error(`${from} is no longer in this folder`);
    if (this.at(p).f[to]) throw new Error(`${to} is already in this folder`);
    return this.op(
      p,
      { fileop: 'rename', oldname: from, newname: to },
      () => !!this.at(p).f?.[to] && !this.at(p).f?.[from],
    );
  };
  remove = async (p: string[], names: string[], inside = false) => {
    await this.refresh();
    const is = (n: string) => this.at(p).f?.[n] as Msg | undefined,
      full = names.filter(n => !inside && is(n)?.t !== 3 && Object.keys(is(n)?.f ?? {}).length),
      rest = names.filter(n => is(n) && !full.includes(n)),
      files = rest.filter(n => is(n)!.t === 3 || !inside),
      folders = rest.filter(n => !files.includes(n));
    for (const [delfiles, rec] of [
      [files, false],
      [folders, true],
    ] as [string[], boolean][])
      if (delfiles.length) await this.op(p, { fileop: 'delete', delfiles, rec }, () => delfiles.every(n => !is(n)));
    if (full.length)
      throw new Error(
        `${full.join(', ')} ${full.length > 1 ? 'are not empty, so they were' : 'is not empty, so it was'} not deleted.`,
      );
  };
  paste = (from: string[], names: string[], to: string[], cut: boolean) => {
    if (names.some(n => this.at(from).f?.[n]?.t !== 3))
      return Promise.reject(new Error('Only files can be copied or moved on this server'));
    // The server copies a file onto itself and then deletes it, so this never reaches it.
    if (this.keys(from).join('/') === this.keys(to).join('/'))
      return Promise.reject(new Error('The files are already in this folder'));
    const sizes = names.map(n => this.at(from).f[n].s),
      before = names.map(n => this.at(to).f?.[n]?.d);
    return this.op(
      to,
      { fileop: cut ? 'move' : 'copy', scpath: this.keys(from), names },
      () =>
        names.every((n, i) => {
          const now = this.at(to).f?.[n];
          return now && now.s === sizes[i] && now.d !== before[i] && (!cut || !this.at(from).f?.[n]);
        }),
      30,
    );
  };
  zip = async () => {
    throw new Error('The server does not provide archives');
  };
  unzip = this.zip;
  open() {}
  editable = (e: Entry) =>
    !e.dir &&
    (e.size ?? 0) < 204800 &&
    /\.(txt|log|json|csv|xml|html?|css|js|ts|ini|conf|cfg|sh|ps1|bat|cmd|md|yaml|yml)$/i.test(e.name);
  bytes = async (p: string[], name: string) => {
    const r = await tagged('fileoperation', { fileop: 'get', path: this.keys(p), file: name });
    return Uint8Array.from(atob(r.data), c => c.charCodeAt(0));
  };
  store = async (p: string[], name: string, file: Uint8Array) => {
    if (file.length >= 204800) throw new Error('Text files must be smaller than 200 KB');
    const data = btoa(Array.from(file, c => String.fromCharCode(c)).join(''));
    await this.op(p, { fileop: 'set', file: name, data }, async () => {
      const now = await this.bytes(p, name);
      return now.length === file.length && now.every((b, i) => b === file[i]);
    });
  };
  read = async (p: string[], name: string) =>
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await this.bytes(p, name));
  write = (p: string[], name: string, text: string) => this.store(p, name, new TextEncoder().encode(text));
  upload = async (p: string[], file: File, progress: Progress) => {
    const link = this.keys(p).join('/');
    const form = new FormData();
    form.append('link', encodeURIComponent(link));
    form.append('files', file);
    await new Promise<void>((done, fail) => {
      const x = new XMLHttpRequest();
      x.open('POST', base + 'uploadfile.ashx');
      x.upload.onprogress = e => {
        if (e.lengthComputable) progress((e.loaded / e.total) * 0.95);
      };
      x.onerror = () => fail(new Error('Upload connection failed'));
      x.onload = () => (x.status >= 200 && x.status < 300 ? done() : fail(new Error(`Upload failed (${x.status})`)));
      x.send(form);
    });
    await this.refresh();
    if (this.at(p).f?.[file.name]?.s !== file.size)
      throw new Error('The file was not stored. Check the storage quota.');
    progress(1);
  };
  download = async (p: string[], e: Entry, progress: Progress) => {
    downloadUrl(base + 'downloadfile.ashx?link=' + encodeURIComponent([...this.keys(p), e.name].join('/')));
    progress(1);
  };
  find(p: string[], pattern: string, hit: (p: string[]) => void) {
    let stopped = false;
    const re = new RegExp(
      '^' +
        pattern
          .replace(/[.+^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')
          .replace(/\?/g, '.') +
        '$',
      'i',
    );
    const walk = (t: Msg, path: string[]) => {
      for (const [n, k] of this.named(t)) {
        if (stopped) return;
        if (re.test(n)) hit([...path, n]);
        walk(t.f[k], [...path, n]);
      }
    };
    return {
      done: this.refresh().then(() => walk(this.at(p), p)),
      stop: () => {
        stopped = true;
      },
    };
  }
  subscribe = (hit: () => void) =>
    listen(m => {
      if (m.action === 'files' && this.pending === 0) {
        this.tree = m.filetree;
        hit();
      }
    });
  quota = (p: string[]) => {
    if (!p.length) return;
    const t = this.at(p.slice(0, 1));
    let used = 0;
    const walk = (t: Msg) => {
      if (t.t === 3) used += t.s ?? 0;
      else Object.values(t.f ?? {}).forEach(v => walk(v as Msg));
    };
    walk(t);
    return t.maxbytes ? { used, max: t.maxbytes } : undefined;
  };
  publicLink = (p: string[], name: string) => {
    const keys = this.keys(p),
      parts = keys[0]?.split('/');
    if (parts?.[0] !== 'user' || keys[1]?.toLowerCase() !== 'public') return;
    return withKey('userfiles/' + [parts[2], ...keys.slice(2), name].map(encodeURIComponent).join('/') + '?download=1');
  };
}
export const live: LibraryApi = {
  files: () => new ServerFiles(),
  download: async r => downloadUrl(base + 'recordings.ashx?file=' + encodeURIComponent(r.filename)),
  events: async options =>
    ((await tagged('events', options)).events ?? []).map((e: Msg) => ({
      ...noSecrets(e),
      ...(options.nodeid && !e.nodeid ? { nodeid: options.nodeid } : {}),
      ...(options.userid && !e.userid ? { userid: options.userid } : {}),
    })),
  recordings: async limit => {
    const r = await tagged('recordings', { limit });
    /* 1 = the folder is not there, which is normal until the first session has been recorded. */ if (
      r.error &&
      r.error !== 1
    )
      throw new Error('The server cannot read the recordings database');
    return r.events ?? [];
  },
  report: async options => (await ask({ action: 'report', ...options })).data,
  subscribe: hit =>
    listen(m => {
      if (m.action === 'event') hit(m.event);
    }),
};
