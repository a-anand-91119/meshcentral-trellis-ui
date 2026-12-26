import type { RegistrySource } from '../backend.ts';
import type { RegEntry, RegistryEditor, RegItem } from '../parts/device/api.ts';
import type { Msg } from './api.ts';
import { openTunnel, type Tunnel } from './relay.ts';

const hex = (v: unknown) => {
  const list = Array.isArray(v)
    ? v
    : v && typeof v === 'object'
      ? Array.isArray((v as Msg).data)
        ? ((v as Msg).data as number[])
        : Object.values(v)
      : null;
  return list?.map(b => (Number(b) & 255).toString(16).padStart(2, '0')).join(' ');
};
/** Values arrive as text. Binary ones are the JSON of a byte buffer, in one of two shapes. */
function shown(type: string, v: unknown): string {
  if (type === 'REG_BINARY') {
    try {
      const h = hex(typeof v === 'string' && v[0] === '{' ? JSON.parse(v) : v);
      if (h !== undefined) return h;
    } catch {
      /* already text */
    }
  }
  return Array.isArray(v) ? v.join('\n') : String(v ?? '').replace(/\r\n/g, '\n');
}
/** One value out of the text of a .reg file. Lines of a REG_MULTI_SZ, or undefined when it is not there. */
export function linesOf(reg: string, key: string, name: string): string[] | undefined {
  const all = reg.split(/\r?\n/),
    from = all.findIndex(l => l.toLowerCase() === `[${key.toLowerCase()}]`),
    start = `${name ? `"${name.replace(/[\\"]/g, '\\$&')}"` : '@'}=hex(7):`;
  if (from < 0) return undefined;
  for (let i = from + 1; i < all.length && all[i][0] !== '['; i++)
    if (all[i].toLowerCase().startsWith(start.toLowerCase())) {
      let t = all[i].slice(start.length);
      while (t.endsWith('\\')) t = t.slice(0, -1) + (all[++i] ?? '').trim();
      const b = t
        .split(',')
        .filter(Boolean)
        .map(x => parseInt(x, 16));
      let out = '';
      for (let j = 0; j + 1 < b.length; j += 2) out += String.fromCharCode(b[j] | (b[j + 1] << 8));
      return out.replace(/\0{1,2}$/, '').split('\0');
    }
  return undefined;
}
const at = (path: string[]) => ({ hive: path[0], path: path.slice(1).join('\\') });

/** A Windows registry, through the agent. */
export class RegistryLink implements RegistrySource, RegistryEditor {
  private tunnel?: Tunnel;
  private hear = new Set<(m: Msg) => void>();
  private drop = new Set<() => void>();
  private serial = 0;
  private over = false;
  private stop = new AbortController();
  constructor(
    readonly device: string,
    private on: { ready(): void; note(t: string, ms?: number, waiting?: boolean): void; closed(): void },
  ) {}
  async start() {
    // The person at the device may have to allow it first. Until then the agent takes nothing, so the session counts as open with its first answer.
    let late = 0;
    const wait = (on: boolean) => {
      clearTimeout(late);
      if (on)
        late = window.setTimeout(() => {
          this.on.note('The device does not answer. Its agent may be too old for this.');
          this.end();
          this.stop.abort();
          this.on.closed();
        }, 20000);
    };
    const first = () => {
      this.hear.delete(first);
      wait(false);
      this.on.ready();
    };
    this.hear.add(first);
    this.drop.add(() => wait(false));
    this.tunnel = await openTunnel(
      this.device,
      4,
      null,
      {
        open: () => {
          wait(true);
          setTimeout(() => this.tunnel?.send(JSON.stringify({ action: 'listroots', reqid: 'first' })));
        },
        note: (t, ms, waiting) => {
          this.on.note(t, ms, waiting);
          if (this.hear.has(first)) wait(!waiting);
        },
        closed: () => {
          this.end();
          this.on.closed();
        },
        data: d => {
          let m: Msg;
          try {
            m = JSON.parse(new TextDecoder().decode(d));
          } catch {
            return;
          }
          this.hear.forEach(f => f(m));
        },
      },
      this.stop.signal,
    );
  }
  private end() {
    this.over = true;
    const all = [...this.drop];
    this.drop.clear();
    all.forEach(f => f());
  }
  close() {
    this.end();
    this.stop.abort();
  }
  private ask(m: Msg, ms = 20000) {
    const reqid = `r${++this.serial}`;
    return new Promise<Msg>((done, fail) => {
      const end = () => {
          this.hear.delete(f);
          this.drop.delete(gone);
          clearTimeout(late);
        },
        late = setTimeout(() => {
          end();
          fail(new Error('No answer from the device'));
        }, ms);
      const gone = () => {
        end();
        fail(new Error('The connection was closed'));
      };
      const f = (r: Msg) => {
        if (r.reqid !== reqid) return;
        end();
        if (r.error) fail(new Error(String(r.error)));
        else done(r);
      };
      this.hear.add(f);
      this.drop.add(gone);
      if (this.over || !this.tunnel?.send(JSON.stringify({ ...m, reqid }))) gone();
    });
  }
  async list(path: string[]) {
    if (!path.length) return { keys: ((await this.ask({ action: 'listroots' })).roots ?? []) as string[], values: [] };
    const r = await this.ask({ action: 'list', ...at(path) }),
      type = (v: Msg) => String(v.type ?? '');
    return {
      keys: ((r.subkeys ?? []) as string[]).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      values: ((r.values ?? []) as Msg[])
        .map((v): RegEntry => ({
          name: v.name || '(Default)',
          raw: typeof v.rawname === 'string' ? v.rawname : v.name === '(Default)' ? '' : (v.name ?? ''),
          type: type(v),
          data: shown(type(v), v.value),
        }))
        .sort((a, b) => (a.raw && b.raw ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.raw ? 1 : -1)),
    };
  }
  makeKey = (path: string[], name: string) => this.ask({ action: 'createkey', ...at(path), name });
  setValue = (path: string[], name: string, type: string, data: string) =>
    this.ask({
      action: 'setvalue',
      ...at(path),
      name,
      type,
      value:
        type === 'REG_BINARY'
          ? data.replace(/\s+/g, '')
          : type === 'REG_MULTI_SZ'
            ? data.replace(/\r?\n/g, '\r\n')
            : data,
    });
  /** The agent reads values of several lines from the output of a program that loses letters such as ü. An export has them as they are. It holds everything below the key too, so it is only made when needed. */
  exact = async (path: string[], v: RegEntry): Promise<RegEntry> => {
    if (v.type !== 'REG_MULTI_SZ') return v;
    const lines = linesOf(await this.export(path), path.join('\\'), v.raw);
    if (!lines) throw new Error('This value could not be read exactly');
    return { ...v, data: lines.join('\n') };
  };
  /** Copying a large key and removing the old one takes the device a while. The agent does that well, but it empties binary values and garbles those with several lines, so values are copied here, compared, and only then removed. */
  rename = async (i: RegItem, newName: string): Promise<unknown> => {
    if (i.kind === 'key')
      return this.ask({ action: 'rename', item: { kind: i.kind, ...at(i.path), name: i.name }, newName }, 120000);
    const find = async (raw: string) => {
        const v = (await this.list(i.path)).values.find(x => x.raw.toLowerCase() === raw.toLowerCase());
        return v && this.exact(i.path, v);
      },
      old = await find(i.name);
    if (!old) throw new Error('This value is gone');
    // Names are the same in any case, so there is no room for a copy.
    if (i.name.toLowerCase() === newName.toLowerCase())
      throw new Error('Only the case is different. Windows sees that as the same name.');
    if (!['REG_SZ', 'REG_EXPAND_SZ', 'REG_MULTI_SZ', 'REG_DWORD', 'REG_QWORD', 'REG_BINARY'].includes(old.type))
      throw new Error(`Values of the type ${old.type} cannot be renamed here`);
    if (old.type.endsWith('_SZ') && old.type !== 'REG_MULTI_SZ' && old.data.includes('\n'))
      throw new Error('This text has line breaks, which the device cannot copy');
    if (await find(newName)) throw new Error('There is already a value with that name');
    await this.setValue(i.path, newName, old.type, old.data);
    const now = await find(newName);
    if (now?.type !== old.type || now.data !== old.data) {
      await this.remove([{ ...i, name: newName }]);
      throw new Error('The device could not copy this value exactly, so it keeps its name');
    }
    return this.remove([i]);
  };
  remove = (items: RegItem[]) =>
    this.ask({ action: 'delete', items: items.map(i => ({ kind: i.kind, ...at(i.path), name: i.name })) }, 120000);
  export = async (path: string[]) => String((await this.ask({ action: 'export', ...at(path) }, 120000)).content ?? '');
}
