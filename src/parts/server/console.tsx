import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Copy, Download } from 'lucide-react';
import { Button, IconButton, saveText } from '../../ui/kit.tsx';
import { watch } from '../../store.ts';
import { copy, failure } from './bits.tsx';
import { server } from './index.ts';

interface Line {
  from: 'me' | 'server' | 'note';
  text: string;
}
const LIMIT = 3000;
const greeting: Line = { from: 'note', text: 'Commands run on the server right away. Type help to see them all.' };

/* Kept while moving between pages, in memory only: commands can hold passwords. One listener hears everything, for as long as this page is open:
   some commands print for minutes, and a few answers do not say which command they belong to. */
let kept: Line[] = [greeting],
  past: string[] = [],
  known: string[] = [],
  hearing: (() => void) | undefined,
  onHelp = () => {};
const watching = new Set<() => void>();
const put = (lines: Line[]) => {
  kept = lines.slice(-LIMIT);
  watching.forEach(f => f());
};
const add = (from: Line['from'], text: string) => put([...kept, { from, text }]);
/** "Available commands: args, info, … Type help <command> for details." */
const learn = (text: string) => {
  const list = /available commands:([\s\S]*?)(?:type help|$)/i.exec(text)?.[1];
  if (list) {
    known = list.match(/[a-z\d]+/gi) ?? [];
    onHelp();
    onHelp = () => {};
  }
  return !!list;
};
/** Set while the list of commands is only fetched to complete one, so it is not shown. */
let silent = false;
function hear() {
  // What was printed goes when this account may not use the console any more.
  if (!hearing)
    watch(() => {
      if ((kept[0] !== greeting || kept.length > 1 || past.length) && !server.may().console) {
        past = [];
        put([greeting]);
      }
    });
  hearing ??= server.printed(text => {
    if (learn(text) && silent) {
      silent = false;
      return;
    }
    add('server', text.replace(/\r/g, '').replace(/\n+$/, ''));
  });
}
const run = (command: string) => {
  try {
    server.type(command);
  } catch (e) {
    failure(e);
  }
};

export function ServerConsole() {
  const lines = useSyncExternalStore(
      f => {
        watching.add(f);
        return () => {
          watching.delete(f);
        };
      },
      () => kept,
    ),
    [typed, setTyped] = useState(''),
    at = useRef(-1);
  const box = useRef<HTMLPreElement>(null),
    input = useRef<HTMLInputElement>(null),
    low = useRef(true);
  useEffect(hear, []);
  useEffect(() => {
    if (box.current && low.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  useEffect(() => {
    if (matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
  }, []);

  const clear = () => {
    past = [];
    at.current = -1;
    put([]);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const command = typed.trim();
    if (!command) return;
    at.current = -1;
    low.current = true;
    setTyped('');
    if (command === 'cls' || command === 'clear') return clear();
    past = [command, ...past.filter(c => c !== command)].slice(0, 50);
    add('me', `> ${command}`);
    run(command);
  };
  const complete = (start: string) => {
    if (!known.length) {
      silent = true;
      onHelp = () => {
        if (known.length && input.current?.value === start) complete(start);
      };
      run('help');
      return;
    }
    const fits = known.filter(k => k.startsWith(start.toLowerCase()));
    if (fits.length === 1) setTyped(`${fits[0]} `);
    if (fits.length < 2) return;
    let n = start.length;
    while (fits.every(f => f[n] && f[n] === fits[0][n])) n++;
    setTyped(fits[0].slice(0, n));
    add('note', fits.join('  '));
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      at.current = Math.max(-1, Math.min(past.length - 1, at.current + (e.key === 'ArrowUp' ? 1 : -1)));
      setTyped(past[at.current] ?? '');
    }
    if (e.key === 'Escape') {
      setTyped('');
      at.current = -1;
    }
    if (e.key === 'Tab' && !e.shiftKey && typed.trim() && !typed.trim().includes(' ')) {
      e.preventDefault();
      complete(typed.trim());
    }
  };
  const text = () => lines.map(l => l.text).join('\n');

  return (
    <div className="panel flush fill">
      <div className="console">
        <div className="fm-bar">
          <span className="muted hide-s">Up and Down bring back earlier commands. Tab completes a command.</span>
          <span className="grow" />
          <IconButton icon={Copy} label="Copy everything shown" onClick={() => copy(text())} />
          <IconButton
            icon={Download}
            label="Download everything shown"
            onClick={() => saveText('server-console.txt', text())}
          />
          <Button kind="quiet" title="Removes everything shown and the earlier commands" onClick={clear}>
            Clear
          </Button>
        </div>
        <pre
          ref={box}
          role="log"
          aria-label="Server console output"
          tabIndex={0}
          onScroll={e => {
            const el = e.currentTarget;
            low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          onClick={() => {
            if (!getSelection()?.toString()) input.current?.focus();
          }}
        >
          {lines.map((l, i) => (
            <div key={i} className={l.from === 'me' ? 'cmd' : l.from === 'note' ? 'server-note' : ''}>
              {l.text}
            </div>
          ))}
        </pre>
        <form onSubmit={submit}>
          <input
            ref={input}
            className="mono"
            aria-label="Server command"
            placeholder="Type a command"
            value={typed}
            maxLength={65535}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={e => setTyped(e.target.value)}
            onKeyDown={keys}
          />
          <Button type="submit" kind="primary" disabled={!typed.trim()}>
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}
