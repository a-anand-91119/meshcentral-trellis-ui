import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Copy, Download, Wrench } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { openDialog } from '../../store.ts';
import { Button, IconButton, saveText, Select, Tag } from '../../ui/kit.tsx';
import { AgentDialog } from './actions.tsx';
import type { Line, Talk, Through } from './api.ts';
import { copy } from './bits.tsx';
import { device, useInfo } from './index.ts';

const labels: Record<Through, string> = { agent: 'Agent', push: 'Push message', mqtt: 'MQTT' };
/** What the server lets through each way, and how much of each console is kept. */
const longest: Record<Through, number> = { agent: 65535, mqtt: 4096, push: 3000 },
  LINES = 2000,
  SIZE = 2e6,
  CONSOLES = 12;
/** One console per device. It goes on listening when its tab is not shown, so nothing is lost on the way back. Only in memory: consoles can show passwords. */
interface Log {
  lines: Line[];
  talk: Talk;
  known: string[];
  draw: Set<() => void>;
  watch: (f: () => void) => () => void;
}
const logs = new Map<string, Log>();
function logOf(id: string): Log {
  const old = logs.get(id);
  if (old) return old;
  for (const [k, l] of logs)
    if (logs.size >= CONSOLES && !l.draw.size) {
      l.talk.stop();
      logs.delete(k);
    }
  const draw = new Set<() => void>(),
    log: Log = {
      lines: [],
      known: [],
      draw,
      talk: undefined as unknown as Talk,
      watch: f => {
        draw.add(f);
        return () => {
          draw.delete(f);
        };
      },
    };
  logs.set(id, log);
  log.talk = device.talk(id, l => {
    const list = /Available commands:\s*([\s\S]+?)\.?\s*$/i.exec(l.text)?.[1];
    if (list) log.known = list.split(/[\s,]+/).filter(Boolean);
    say(log, l);
  });
  log.lines = [{ from: 'note', text: log.talk.greeting }];
  return log;
}
function say(log: Log, l?: Line) {
  const all = l ? [...log.lines, l].slice(-LINES) : [];
  let size = 0,
    from = all.length;
  while (from > 0 && (size += all[from - 1].text.length) < SIZE) from--;
  log.lines = from < all.length ? all.slice(from) : all.slice(-1).map(x => ({ ...x, text: x.text.slice(-SIZE) }));
  log.draw.forEach(f => f());
}

/** Commands stay in memory only: they can hold passwords. */
const typed = new Map<string, string[]>();
/* Agent console */
export function Console({ d }: { d: Device }) {
  const i = useInfo(d.id),
    log = logOf(d.id),
    lines = useSyncExternalStore(log.watch, () => log.lines);
  const [cmd, setCmd] = useState(''),
    past = useRef<string[]>(typed.get(d.id) ?? []),
    at = useRef(-1),
    box = useRef<HTMLPreElement>(null),
    low = useRef(true),
    input = useRef<HTMLInputElement>(null);
  const ways: Through[] = [
      ...(d.online ? ['agent' as const] : []),
      ...(i?.may.pushConsole ? ['push' as const] : []),
      ...(i?.may.mqtt ? ['mqtt' as const] : []),
    ],
    [want, setWant] = useState<Through>('agent'),
    through = ways.includes(want) ? want : ways[0],
    core = i?.may.core && i.agent;
  useEffect(() => {
    const el = box.current;
    if (el && low.current) el.scrollTop = el.scrollHeight;
  }, [lines]);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const c = cmd.trim();
    if (!c || !through) return;
    if (c.length > longest[through])
      return say(log, {
        from: 'note',
        text: `At most ${longest[through].toLocaleString()} characters can go this way.`,
      });
    past.current = [c, ...past.current.filter(x => x !== c)].slice(0, 50);
    typed.set(d.id, past.current);
    at.current = -1;
    setCmd('');
    low.current = true;
    if (c === 'clear' || c === 'cls') return say(log);
    say(log, { from: 'me', text: `${through === 'agent' ? '' : `${labels[through]} `}> ${c}` });
    log.talk.send(c, through);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      at.current = Math.max(-1, Math.min(past.current.length - 1, at.current + (e.key === 'ArrowUp' ? 1 : -1)));
      setCmd(past.current[at.current] ?? '');
    }
    if (e.key === 'Escape') {
      setCmd('');
      at.current = -1;
    }
    if (e.key === 'Tab' && cmd.trim() && !e.shiftKey) {
      e.preventDefault();
      if (!log.known.length) {
        if (through) log.talk.send('help', through);
        return;
      }
      const fits = log.known.filter(k => k.toLowerCase().startsWith(cmd.toLowerCase()));
      if (fits.length === 1) setCmd(`${fits[0]} `);
      else if (fits.length) {
        let n = cmd.length;
        while (fits.every(f => f[n] && f[n].toLowerCase() === fits[0][n]?.toLowerCase())) n++;
        setCmd(fits[0].slice(0, n));
        say(log, { from: 'note', text: fits.join(', ') });
      }
    }
  };
  const text = () => lines.map(l => l.text).join('\n');
  return (
    <div className="console">
      <div className="fm-bar">
        {core && (
          <span className="hide-s">
            <Tag>{i.agent!.core ?? 'No core'}</Tag>
          </span>
        )}
        {ways.length > 1 && (
          <span className="device-through">
            <Select
              label="Send through"
              value={labels[through]}
              onChange={v => setWant(ways.find(w => labels[w] === v)!)}
              options={ways.map(w => labels[w])}
            />
          </span>
        )}
        {core && d.online && (
          <Button icon={Wrench} onClick={() => openDialog(<AgentDialog ids={[d.id]} start="default" />)}>
            Agent actions
          </Button>
        )}
        <span className="grow" />
        <IconButton icon={Copy} label="Copy console text" onClick={() => void copy(text())} />
        <IconButton
          icon={Download}
          label="Download console text"
          onClick={() => saveText(`${d.name}-console.txt`, text())}
        />
        <Button kind="quiet" onClick={() => say(log)}>
          Clear
        </Button>
      </div>
      <pre
        ref={box}
        role="log"
        aria-label="Console output"
        tabIndex={0}
        onScroll={e => {
          const el = e.currentTarget;
          low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        onClick={() => {
          if (!getSelection()?.toString()) input.current?.focus();
        }}
      >
        {lines.map((l, n) => (
          <div key={n} className={l.from === 'me' ? 'cmd' : l.from === 'note' ? 'muted' : ''}>
            {l.from === 'mqtt' && 'MQTT: '}
            {l.text}
          </div>
        ))}
      </pre>
      <form onSubmit={send}>
        <input
          ref={input}
          className="mono"
          aria-label="Console command"
          placeholder={through ? 'Type a command, Tab completes it' : 'Available when the device is online'}
          value={cmd}
          disabled={!through}
          maxLength={through && longest[through]}
          onChange={e => setCmd(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onKeyDown={keys}
        />
        <Button type="submit" kind="primary" disabled={!through}>
          Send
        </Button>
      </form>
    </div>
  );
}
