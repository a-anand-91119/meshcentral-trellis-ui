import type { Entry, Progress } from '../../backend.ts';
import type { Msg } from '../../live/api.ts';
import { unavailable, type Files } from './api.ts';

const unsupported = (): never => {
  throw new Error('This operation is unavailable over SFTP.');
};
const pathOf = (parts: string[]) => {
  if (parts.some(n => !n || n === '.' || n === '..' || /[/\\\0]/.test(n))) throw new Error('Invalid file name.');
  return '/' + parts.join('/');
};
const block = 16384 - 4;
const editLimit = 1024 * 1024;

// The relay keeps one open file handle and sends no request ID on binary blocks.
export function sftp(ws: WebSocket, close: () => void): Files {
  let id = 0,
    queue = Promise.resolve(),
    pending: ((r: Msg) => void) | undefined;
  function serial<T>(run: () => Promise<T>) {
    const result = queue.then(run);
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  function send(m: Msg | Uint8Array<ArrayBuffer>) {
    if (ws.readyState !== WebSocket.OPEN) throw new Error('SFTP disconnected.');
    ws.send(m instanceof Uint8Array ? m : JSON.stringify(m));
  }
  function next(m: Msg | Uint8Array<ArrayBuffer>, match: (r: Msg) => boolean, probe?: Msg) {
    return new Promise<Msg>((resolve, reject) => {
      send(m);
      const timer = window.setTimeout(() => {
        fail('The file server stopped responding.');
        ws.close();
      }, 30000);
      const check =
        probe &&
        window.setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN) send(probe);
        }, 1000);
      const clear = () => {
        clearTimeout(timer);
        clearTimeout(check);
        pending = undefined;
        ws.removeEventListener('close', ended);
      };
      const fail = (reason: string) => {
        clear();
        reject(new Error(reason));
      };
      const ended = () => fail('SFTP disconnected. Check the path and access permissions.');
      ws.addEventListener('close', ended);
      pending = r => {
        if (!match(r)) return;
        clear();
        resolve(r);
      };
    });
  }
  ws.addEventListener('message', ({ data }) => {
    if (!pending) return;
    if (data instanceof ArrayBuffer && new Uint8Array(data)[0] === 1) return pending({ bytes: data });
    try {
      pending(JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)));
    } catch {
      /* relay status */
    }
  });
  async function list(path: string[]): Promise<Entry[]> {
    const reqid = ++id;
    const r = await next({ action: 'ls', reqid, path: pathOf(path) }, m => m.reqid === reqid && Array.isArray(m.dir));
    return r.dir.map((f: Msg) => ({
      name: f.n,
      day: f.d.slice(0, 10),
      at: Date.parse(f.d),
      ...(f.t === 2 ? { dir: [] } : { size: f.s }),
    }));
  }
  async function verify(path: string[], done: (items: Entry[]) => boolean) {
    for (const ms of [60, 200, 500, 1000]) {
      await new Promise(resolve => setTimeout(resolve, ms));
      if (done(await list(path))) return;
    }
    throw new Error(
      'The change was not confirmed. Check permissions and make sure folders are empty before deleting them.',
    );
  }
  async function upload(path: string[], file: File, progress: Progress, signal?: AbortSignal) {
    signal?.throwIfAborted();
    pathOf([file.name]);
    const reqid = ++id;
    const exchange = async (msg: Msg | Uint8Array<ArrayBuffer>, expected: string) => {
      const r = await next(msg, m => m.reqid === reqid);
      if (r.action !== expected) throw new Error('Could not write the file. Check permissions and free space.');
    };
    await exchange({ action: 'upload', path: pathOf(path), name: file.name, size: file.size, reqid }, 'uploadstart');
    try {
      for (let at = 0; at < file.size;) {
        signal?.throwIfAborted();
        const bytes = new Uint8Array(await file.slice(at, at + 32768).arrayBuffer());
        signal?.throwIfAborted();
        // A zero prefix escapes both control messages and leading zero bytes.
        const data = new Uint8Array(bytes.length + 1);
        data.set(bytes, 1);
        await exchange(data, 'uploadack');
        at += bytes.length;
        progress(at / file.size);
      }
      signal?.throwIfAborted();
      await exchange({ action: 'uploaddone', reqid }, 'uploaddone');
      progress(1);
    } catch (e) {
      if (ws.readyState === WebSocket.OPEN) send({ action: 'uploadcancel', reqid });
      throw e;
    }
  }
  async function download(path: string[], e: Entry, progress: Progress, signal?: AbortSignal, limit = Infinity) {
    signal?.throwIfAborted();
    const cmd = { action: 'download', id: ++id };
    const start = await next({ ...cmd, sub: 'start', path: pathOf([...path, e.name]) }, m => m.id === cmd.id);
    if (start.sub !== 'start') throw new Error('Cannot open this file for reading.');
    const chunks: BlobPart[] = [];
    try {
      let bytes = 0;
      const directory = pathOf(path);
      for (;;) {
        signal?.throwIfAborted();
        // 1.3.3 omits the final frame when a read returns zero bytes. Only
        // accept a silent end if a fresh listing confirms the received length.
        const probe = { action: 'ls', reqid: ++id, path: directory };
        const confirmsEnd = (m: Msg) =>
          m.reqid === probe.reqid && Array.isArray(m.dir) && m.dir.some((f: Msg) => f.n === e.name && f.s === bytes);
        const r = await next(
          { ...cmd, sub: bytes ? 'ack' : 'startack', ack: 1 },
          m => !!m.bytes || m.id === cmd.id || confirmsEnd(m),
          probe,
        );
        if (r.reqid === probe.reqid) break;
        if (!r.bytes) throw new Error('The download was interrupted.');
        const data = new Uint8Array(r.bytes as ArrayBuffer);
        if (data.length < 4 || data.length > block + 4 || (data.length === 4 && !(data[3] & 1)))
          throw new Error('Invalid file block.');
        chunks.push(data.subarray(4));
        bytes += data.length - 4;
        if (bytes > limit) throw new Error('This file is too large to edit. Download it instead.');
        if (data[3] & 1) break;
        if (e.size) progress(Math.min(0.99, bytes / e.size));
      }
      signal?.throwIfAborted();
      progress(1);
      return new Blob(chunks);
    } finally {
      if (ws.readyState === WebSocket.OPEN) send({ ...cmd, sub: 'stop' });
    }
  }
  async function readBytes(p: string[], name: string) {
    const e = (await list(p)).find(f => f.name === name);
    if (!e || e.dir || (e.size ?? Infinity) > editLimit) throw new Error('This file cannot be edited.');
    const blob = await download(p, e, () => {}, undefined, editLimit);
    return new Uint8Array(await blob.arrayBuffer());
  }
  return {
    can: unavailable,
    stops: true,
    close,
    paste: unsupported,
    zip: unsupported,
    unzip: unsupported,
    find: unsupported,
    open: unsupported,
    list: p => serial(() => list(p)),
    make: (p, name, folder) =>
      serial(async () => {
        if ((await list(p)).some(e => e.name === name)) throw new Error('That name is already in use.');
        send({ action: folder ? 'mkdir' : 'mkfile', path: pathOf([...p, name]) });
        await verify(p, items => items.some(e => e.name === name && !!e.dir === folder));
      }),
    rename: (p, from, to) =>
      serial(async () => {
        pathOf([from, to]);
        send({ action: 'rename', path: pathOf(p), oldname: from, newname: to });
        await verify(p, items => items.some(e => e.name === to) && !items.some(e => e.name === from));
      }),
    remove: (p, names) =>
      serial(async () => {
        pathOf(names);
        send({ action: 'rm', path: pathOf(p), delfiles: names, rec: true });
        await verify(p, items => !items.some(e => names.includes(e.name)));
      }),
    editable: e =>
      !e.dir &&
      (e.size ?? Infinity) <= editLimit &&
      (!e.size || /\.(txt|md|conf|ini|csv|log|js|ts|css|html|sh|xml|json|ya?ml|py|env)$/i.test(e.name)),
    bytes: (p, name) => serial(() => readBytes(p, name)),
    store: (p, name, data) => serial(() => upload(p, new File([data], name), () => {})),
    read: (p, name) =>
      serial(async () => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readBytes(p, name))),
    write: (p, name, text) => serial(() => upload(p, new File([text], name), () => {})),
    upload: (p, f, progress, signal) => serial(() => upload(p, f, progress, signal)),
    download: (p, e, progress, signal) =>
      serial(async () => {
        const file = await download(p, e, progress, signal);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = e.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }),
  };
}
