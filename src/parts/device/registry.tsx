import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  CornerLeftUp,
  Download,
  Folder,
  KeyRound,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  TextCursorInput,
  Trash2,
  TriangleAlert,
  Unplug,
} from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { clock, plural } from '../../format.ts';
import { connect, disconnect, openDialog, toast, useStore } from '../../store.ts';
import { Button, Dialog, Empty, Field, IconButton, Segmented, saveText } from '../../ui/kit.tsx';
import { Connecting, report } from '../../ui/soon.tsx';
import { useTimer } from '../../viewers/timer.ts';
import type { RegEntry, RegistryEditor, RegType } from './api.ts';
import { Choice, fail, said } from './bits.tsx';
import { device } from './index.ts';

const types: [RegType, string][] = [
  ['REG_SZ', 'Text (REG_SZ)'],
  ['REG_EXPAND_SZ', 'Text with variables (REG_EXPAND_SZ)'],
  ['REG_MULTI_SZ', 'Several lines (REG_MULTI_SZ)'],
  ['REG_DWORD', 'Number, 32 bit (REG_DWORD)'],
  ['REG_QWORD', 'Number, 64 bit (REG_QWORD)'],
  ['REG_BINARY', 'Binary (REG_BINARY)'],
];
const short: Record<string, string> = {
  HKLM: 'HKEY_LOCAL_MACHINE',
  HKCU: 'HKEY_CURRENT_USER',
  HKU: 'HKEY_USERS',
  HKCR: 'HKEY_CLASSES_ROOT',
  HKCC: 'HKEY_CURRENT_CONFIG',
};
/** Accepts what people paste: short names, slashes, "Computer\" in front, brackets from a .reg file. */
export const parsePath = (t: string) => {
  const p = t
    .trim()
    .replace(/^\[|\]$/g, '')
    .split(/[\\/]+/)
    .map(x => x.trim())
    .filter(Boolean);
  if (/^computer$/i.test(p[0] ?? '')) p.shift();
  if (p[0]) {
    const h = p[0].replace(/:$/, '').toUpperCase();
    p[0] = short[h] ?? h;
  }
  return p;
};
const shorten = (t: string) => {
  const one = t.replaceAll('\n', ' ¶ ');
  return one.length > 300 ? `${one.slice(0, 300)}…` : one;
};
const isNumber = (t: string) => t === 'REG_DWORD' || t === 'REG_QWORD';
const shown = (v: RegEntry) => {
  if (!isNumber(v.type) || !/^(0x[\da-f]+|\d+)$/i.test(v.data)) return shorten(v.data);
  const n = BigInt(v.data);
  return `0x${n.toString(16).padStart(v.type === 'REG_DWORD' ? 8 : 16, '0')} (${n})`;
};
/** What the device gets, or the reason it cannot be that type. */
export function checkValue(type: string, text: string, hex: boolean): string {
  if (type === 'REG_BINARY') {
    const b = text.replace(/0x|[\s,-]/gi, '');
    if (!/^([\da-f]{2})*$/i.test(b)) fail('Binary data is written as pairs of hexadecimal digits, such as 0a ff 10');
    return b.toLowerCase();
  }
  if (!isNumber(type)) return text;
  const t = text.trim().replace(/^0x/i, ''),
    base16 = hex || /^\s*0x/i.test(text);
  if (!(base16 ? /^[\da-f]+$/i : /^\d+$/).test(t)) fail(base16 ? 'Enter a hexadecimal number' : 'Enter a whole number');
  const n = BigInt(base16 ? `0x${t}` : t);
  if (n >= (type === 'REG_DWORD' ? 1n << 32n : 1n << 64n))
    fail(`That number does not fit in ${type === 'REG_DWORD' ? 32 : 64} bits`);
  return n.toString();
}
const keyName = (n: string) => {
  const t = n.trim();
  if (!t) fail('Enter a name');
  if (t.includes('\\')) fail('A key name cannot hold a backslash');
  return t;
};

function ValueDialog({
  v,
  taken,
  save,
}: {
  v?: RegEntry;
  taken: string[];
  save: (name: string, type: string, data: string) => Promise<unknown>;
}) {
  const [name, setName] = useState(v?.raw ?? ''),
    [type, setType] = useState(v?.type ?? 'REG_SZ'),
    [hex, setHex] = useState(false),
    [data, setData] = useState(v?.data ?? ''),
    odd = !types.some(t => t[0] === type);
  const swap = (h: boolean) => {
    try {
      const n = BigInt(checkValue(type, data || '0', hex));
      setData(h ? n.toString(16) : n.toString());
    } catch {
      /* left as typed */
    }
    setHex(h);
  };
  const go = async () => {
    const raw = v ? v.raw : name.trim();
    if (!v && taken.includes(raw.toLowerCase()))
      fail(raw ? 'There is already a value with that name' : 'The default value exists already. Edit it instead.');
    await save(raw, type, checkValue(type, data, hex));
  };
  if (odd)
    return (
      <Dialog title={v!.name}>
        <p>Values of the type {type} can be read and deleted here, not changed.</p>
        <pre className="output">{v!.data}</pre>
      </Dialog>
    );
  return (
    <Dialog title={v ? `Edit ${v.name}` : 'New value'} ok="Save" onOk={go}>
      {!v && (
        <Field label="Name" hint="Leave empty for the default value of the key">
          <input value={name} onChange={e => setName(e.target.value)} autoFocus />
        </Field>
      )}
      <Choice
        label="Type"
        value={type as RegType}
        onChange={setType}
        options={types}
        hint={v && type !== v.type ? `It is ${v.type} now` : undefined}
      />
      {isNumber(type) && (
        <Segmented
          label="Written as"
          value={hex ? 'hex' : 'dec'}
          onChange={x => swap(x === 'hex')}
          options={[
            { id: 'dec', label: 'Decimal' },
            { id: 'hex', label: 'Hexadecimal' },
          ]}
        />
      )}
      <Field
        label="Data"
        hint={
          type === 'REG_MULTI_SZ'
            ? 'One text per line. Empty lines are dropped.'
            : type === 'REG_BINARY'
              ? 'Pairs of hexadecimal digits'
              : type === 'REG_EXPAND_SZ'
                ? 'Variables such as %SystemRoot% are filled in when a program reads it'
                : undefined
        }
      >
        {isNumber(type) ? (
          <input className="mono" autoFocus={!!v} value={data} onChange={e => setData(e.target.value)} />
        ) : (
          <textarea
            className="mono"
            rows={type === 'REG_SZ' || type === 'REG_EXPAND_SZ' ? 3 : 7}
            autoFocus={!!v}
            value={data}
            onChange={e => setData(e.target.value)}
          />
        )}
      </Field>
    </Dialog>
  );
}
function NameDialog({
  title,
  ok,
  name = '',
  note,
  save,
}: {
  title: string;
  ok: string;
  name?: string;
  note?: string;
  save: (n: string) => Promise<unknown>;
}) {
  const [n, setN] = useState(name);
  return (
    <Dialog title={title} ok={ok} onOk={() => save(n)}>
      <Field label="Name">
        <input autoFocus value={n} onChange={e => setN(e.target.value)} />
      </Field>
      {note && <p className="muted">{note}</p>}
    </Dialog>
  );
}

export function Registry({ d }: { d: Device }) {
  const session = useStore(s => s.sessions[d.id]?.registry),
    sec = useTimer(session?.since),
    source = session ? device.registry(d.id) : null;
  if (!session)
    return (
      <div className="viewer">
        <div className="stage idle light">
          <div className="offcard">
            <KeyRound size={24} aria-hidden />
            <h2>{d.online ? 'Open the registry' : `${d.name} is offline`}</h2>
            <p>
              {d.online
                ? `Browse and edit registry keys on ${d.name}.`
                : 'The registry can be opened when the device is online.'}
            </p>
            <Button kind="primary" icon={Play} disabled={!d.online} onClick={() => connect(d.id, 'registry', 'Agent')}>
              Connect
            </Button>
          </div>
        </div>
      </div>
    );
  return source ? <Editor d={d} source={source} sec={sec} /> : <Connecting d={d} kind="registry" light />;
}

type Seen = { keys: string[]; values: RegEntry[] };
const PAGE = 500;
function Editor({ d, source, sec }: { d: Device; source: RegistryEditor; sec: number }) {
  const [seen, setSeen] = useState<Record<string, Seen>>({}),
    [path, setPath] = useState<string[]>([]),
    [open, setOpen] = useState(() => new Set<string>()),
    [failed, setFailed] = useState(''),
    [busy, setBusy] = useState(''),
    [pick, setPick] = useState<string[]>([]),
    [more, setMore] = useState<Record<string, number>>({}),
    last = useRef(0);
  const id = path.join('\\'),
    now = seen[id],
    root = path.length < 2,
    chosen = now?.values.filter(v => pick.includes(v.raw)) ?? [],
    one = chosen.length === 1 ? chosen[0] : undefined;
  const load = async (p: string[]) => {
    const n = ++last.current;
    setBusy(p.join('\\'));
    try {
      const r = await source.list(p);
      setSeen(s => ({ ...s, [p.join('\\')]: r }));
      if (n === last.current) setFailed('');
      return r;
    } catch (e) {
      if (n === last.current) setFailed((e as Error).message);
      return null;
    } finally {
      if (n === last.current) setBusy('');
    }
  };
  useEffect(() => {
    void load([]).then(r => {
      if (r?.keys[0]) setOpen(new Set());
    });
  }, [source]);
  const visit = async (p: string[], toggle = true) => {
    const key = p.join('\\'),
      shut = toggle && open.has(key) && key === id;
    setPath(p);
    setPick([]);
    setOpen(o => {
      const n = new Set(o);
      if (shut) n.delete(key);
      else p.forEach((_, i) => n.add(p.slice(0, i + 1).join('\\')));
      return n;
    });
    if (!seen[key]) {
      if (!(await load(p))) return;
    } else setFailed('');
    if (!toggle) for (let i = 1; i < p.length; i++) if (!seen[p.slice(0, i).join('\\')]) await load(p.slice(0, i));
  };
  /** The device answers a path in any case. The tree needs the names as they are. */
  const goTo = async (text: string) => {
    const p = parsePath(text),
      exact: string[] = [];
    if (!p.length) return visit([], false);
    for (const part of p) {
      const up = seen[exact.join('\\')] ?? (await load([...exact])),
        name = up?.keys.find(k => k.toLowerCase() === part.toLowerCase());
      if (!name) {
        toast(
          up ? `There is no key ${part}${exact.length ? ` in ${exact.join('\\')}` : ''}` : 'That key cannot be read',
          'bad',
        );
        if (exact.length) await visit(exact, false);
        return;
      }
      exact.push(name);
    }
    await visit(exact, false);
  };
  const again = async (p = path) => {
    setPick([]);
    await load(p);
  };
  const forget = (key: string) =>
    setSeen(s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== key && !k.startsWith(`${key}\\`))));
  const go = (n: React.ReactNode) => () => openDialog(n),
    up = path.slice(0, -1),
    leaf = path.at(-1) ?? '';
  const edit = async (from?: RegEntry) => {
    let v = from;
    if (v?.type === 'REG_MULTI_SZ') {
      setBusy(id);
      try {
        v = await source.exact(path, v);
      } catch (e) {
        toast((e as Error).message, 'bad');
        return;
      } finally {
        setBusy('');
      }
    }
    openDialog(
      <ValueDialog
        v={v}
        taken={now?.values.map(x => x.raw.toLowerCase()) ?? []}
        save={(name, type, data) =>
          said(
            source.setValue(path, name, type, data).then(() => again()),
            v ? 'Value saved' : 'Value created',
          )
        }
      />,
    );
  };
  const newKey = go(
    <NameDialog
      title="New key"
      ok="Create"
      note={`Inside ${id}`}
      save={async n => {
        const name = keyName(n);
        await said(source.makeKey(path, name), 'Key created');
        await load(path);
        await visit([...path, name], false);
      }}
    />,
  );
  const renameKey = go(
    <NameDialog
      title={`Rename ${leaf}`}
      ok="Rename"
      name={leaf}
      note="Windows cannot rename keys. The device copies the key with everything in it and then deletes the old one."
      save={async n => {
        const name = keyName(n);
        if (name === leaf) return;
        await said(source.rename({ kind: 'key', path: up, name: leaf }, name), 'Key renamed');
        forget(id);
        await load(up);
        await visit([...up, name], false);
      }}
    />,
  );
  const removeKey = go(
    <Dialog
      title={`Delete ${leaf}?`}
      danger
      ok="Delete"
      onOk={async () => {
        await said(source.remove([{ kind: 'key', path: up, name: leaf }]), 'Key deleted');
        forget(id);
        await visit(up, false);
        await load(up);
      }}
    >
      <p>The key and everything in it are deleted at once. This can stop programs or Windows from working.</p>
      <code className="device-wrap">{id}</code>
    </Dialog>,
  );
  const renameValue =
    one &&
    go(
      <NameDialog
        title={`Rename ${one.name}`}
        ok="Rename"
        name={one.raw}
        save={async n => {
          const name = n.trim();
          if (!name) fail('Enter a name');
          if (name === one.raw) return;
          if (now!.values.some(v => v !== one && v.raw.toLowerCase() === name.toLowerCase()))
            fail('There is already a value with that name');
          await said(source.rename({ kind: 'value', path, name: one.raw }, name), 'Value renamed');
          await again();
        }}
      />,
    );
  const removeValues = go(
    <Dialog
      title={one ? `Delete ${one.name}?` : `Delete ${plural(chosen.length, 'value')}?`}
      danger
      ok="Delete"
      onOk={async () => {
        await said(
          source.remove(chosen.map(v => ({ kind: 'value', path, name: v.raw }))),
          one ? 'Value deleted' : 'Values deleted',
        );
        await again();
      }}
    >
      <p>Removing registry values can stop programs from working.</p>
    </Dialog>,
  );
  const save = () => {
    setBusy(id);
    void report(source.export(path).then(t => saveText(`${leaf}.reg`, t))).finally(() => setBusy(''));
  };
  const tree = (p: string[]): React.ReactNode => {
    const key0 = p.join('\\'),
      list = seen[key0],
      cap = more[key0] ?? PAGE;
    return (
      list && (
        <>
          {list.keys.slice(0, cap).map(name => {
            const q = [...p, name],
              key = q.join('\\'),
              isOpen = open.has(key);
            return (
              <div key={key}>
                <button
                  type="button"
                  className={`node ${key === id ? 'on' : ''}`}
                  aria-expanded={isOpen}
                  aria-current={key === id || undefined}
                  style={{ paddingLeft: 8 + p.length * 15 }}
                  onClick={() => void visit(q)}
                >
                  <ChevronRight
                    size={13}
                    style={{
                      visibility: seen[key] && !seen[key].keys.length ? 'hidden' : 'visible',
                      rotate: isOpen ? '90deg' : undefined,
                    }}
                  />
                  <Folder size={15} />
                  <span className="clip">{name}</span>
                </button>
                {isOpen && tree(q)}
              </div>
            );
          })}
          {list.keys.length > cap && (
            <button
              type="button"
              className="node muted"
              style={{ paddingLeft: 28 + p.length * 15 }}
              onClick={() => setMore(m => ({ ...m, [key0]: cap + PAGE }))}
            >
              Show {Math.min(PAGE, list.keys.length - cap)} of {list.keys.length - cap} more
            </button>
          )}
        </>
      )
    );
  };
  const choose = (v: RegEntry, e: React.MouseEvent) =>
    setPick(p => (e.metaKey || e.ctrlKey ? (p.includes(v.raw) ? p.filter(x => x !== v.raw) : [...p, v.raw]) : [v.raw]));
  return (
    <div className="viewer light device-registry">
      <div className="fm-bar">
        <IconButton
          icon={CornerLeftUp}
          label="One key up"
          disabled={!path.length}
          onClick={() => void visit(up, false)}
        />
        <input
          className="mono grow"
          aria-label="Registry path"
          placeholder="HKLM\SOFTWARE"
          key={id}
          defaultValue={id}
          spellCheck={false}
          onKeyDown={e => {
            if (e.key === 'Enter') void goTo(e.currentTarget.value);
          }}
        />
        <span className="device-regtools">
          <Button icon={Plus} disabled={!path.length} onClick={() => edit()}>
            New value
          </Button>
          <Button icon={Folder} disabled={!path.length} onClick={newKey}>
            New key
          </Button>
          <IconButton icon={TextCursorInput} label="Rename key" disabled={root} onClick={renameKey} />
          <IconButton icon={Trash2} label="Delete key" disabled={root} onClick={removeKey} />
          <IconButton
            icon={Download}
            label="Export this key as a .reg file"
            disabled={!path.length || !!busy}
            onClick={save}
          />
          <IconButton icon={RefreshCw} label="Refresh" disabled={!!busy} onClick={() => void again()} />
        </span>
      </div>
      <div className="reg">
        <nav aria-label="Registry keys">{tree([]) ?? <span className="spinner" />}</nav>
        <div className="fm-list">
          {path.length > 0 && (
            <div className={`device-pickbar ${chosen.length ? '' : 'none'}`}>
              {chosen.length ? (
                <b>{one?.name ?? plural(chosen.length, 'value')}</b>
              ) : (
                <span className="muted">Pick a value to change it</span>
              )}
              <span className="grow" />
              <Button kind="quiet" icon={Pencil} disabled={!one} onClick={() => one && edit(one)}>
                Edit
              </Button>
              <Button kind="quiet" icon={TextCursorInput} disabled={!one?.raw} onClick={() => renameValue?.()}>
                Rename
              </Button>
              <Button kind="quiet" icon={Trash2} disabled={!chosen.length} onClick={removeValues}>
                Delete
              </Button>
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody>
              {!failed &&
                now?.values.map(v => (
                  <tr
                    key={v.raw}
                    tabIndex={0}
                    aria-selected={pick.includes(v.raw)}
                    className={`link ${pick.includes(v.raw) ? 'picked' : ''}`}
                    onClick={e => choose(v, e)}
                    onDoubleClick={() => edit(v)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') edit(v);
                      if (e.key === ' ') {
                        e.preventDefault();
                        setPick([v.raw]);
                      }
                      if (e.key === 'Delete' && one) removeValues();
                    }}
                  >
                    <td>{v.name}</td>
                    <td className="mono muted">{v.type}</td>
                    <td className="mono device-wrap">{shown(v)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {failed ? (
            <Empty icon={TriangleAlert} title={failed}>
              <Button onClick={() => void again()}>Try again</Button>
            </Empty>
          ) : !now ? (
            <span className="spinner" />
          ) : (
            !now.values.length && <Empty icon={KeyRound} title={path.length ? 'No values in this key' : 'Pick a key'} />
          )}
        </div>
      </div>
      <div className="vfoot num">
        <span>
          <i className="dot live" /> {clock(sec)}
        </span>
        {busy && (
          <span className="status">
            <span className="spinner small" />
            Asking {d.name}
          </span>
        )}
        {now && path.length > 0 && (
          <span className="hide-s">
            {plural(now.keys.length, 'key')}, {plural(now.values.length, 'value')}
          </span>
        )}
        <span className="grow" />
        <Button kind="quiet" icon={Unplug} onClick={() => disconnect(d.id, 'registry')}>
          Disconnect
        </Button>
      </div>
    </div>
  );
}
