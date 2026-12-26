import { useMemo, useState, useSyncExternalStore } from 'react';
import { ListFilter, MoreHorizontal, Pause, Play, Radio, Search } from 'lucide-react';
import { dateTimeExact } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import { raw } from '../../live/core.ts';
import { get, openDialog, watch } from '../../store.ts';
import { Button, Dialog, Empty, IconButton, Menu, Select, Toggle } from '../../ui/kit.tsx';
import { copy, failure, run, saveCsv } from './bits.tsx';
import { server } from './index.ts';
import { coverAll } from './secrets.ts';
import { asText, sourceGroups, sourceName } from './words.ts';

interface Line {
  id: number;
  time: number;
  source: string;
  parts: unknown[];
  text: string;
}
const KEEP = 10000,
  limits = ['100', '250', '500', '1000', '10000'];
/* The lines are collected from the moment the Server pages are first opened, also while another page is shown. They stay in memory until they are cleared,
   and go when somebody else signs in or this account may not trace any more. Passwords and keys are covered before a line is kept. */
let kept: Line[] = [],
  fresh: Line[] = [],
  count = 0,
  sources: string[] | undefined,
  paused = false,
  owner = '',
  state = { lines: kept, sources, paused };
const watching = new Set<() => void>();
const draw = () => {
  state = { lines: kept, sources, paused };
  watching.forEach(f => f());
};
function show() {
  if (paused || !fresh.length) return;
  kept = [...fresh.reverse(), ...kept].slice(0, KEEP);
  fresh = [];
  draw();
}
const drop = () => {
  fresh = [];
  kept = [];
  draw();
};
let started = false;
/** Called by the Server page. Does its work once. */
export function collectTrace() {
  if (started || !server.may().trace) return;
  started = true;
  owner = String(raw.me._id ?? '');
  // The rights are asked again only after a change, not with every line.
  watch(() => {
    if (
      (kept.length || fresh.length) &&
      (get().link === 'out' || String(raw.me._id ?? '') !== owner || !server.may().trace)
    )
      drop();
    owner = String(raw.me._id ?? '');
  });
  // A busy server sends hundreds of lines a second. They are drawn a few times a second.
  let waiting = 0;
  server.listen(m => {
    const e: Msg = m.action === 'event' ? m.event : m;
    if (e?.action === 'traceinfo') {
      sources = server.traceSources();
      draw();
    }
    if (m.action !== 'trace') return;
    const parts = (Array.isArray(m.args) ? m.args : m.args == null ? [] : [m.args]).map(p => coverAll(p));
    fresh.push({
      id: count++,
      time: +new Date(m.time),
      source: String(m.source),
      parts,
      text: parts.map(asText).join(', '),
    });
    if (fresh.length > KEEP) fresh.shift();
    waiting ||= window.setTimeout(() => {
      waiting = 0;
      show();
    }, 250);
  });
  sources = server.traceSources();
  draw();
}

/** Sent to the server as a whole list. Every administrator shares the same one. The server answers with an event to all of them. */
const trace = (wanted: string[]) =>
  server.call({ action: 'traceinfo', traceSources: wanted }, 'traceinfo', {
    event: true,
    match: m => [...(m.traceSources ?? [])].sort().join() === [...wanted].sort().join(),
  });

export function Trace() {
  const {
      lines,
      sources,
      paused: held,
    } = useSyncExternalStore(
      f => {
        watching.add(f);
        return () => {
          watching.delete(f);
        };
      },
      () => state,
    ),
    on = sources ?? [];
  const [search, setSearch] = useState(''),
    [only, setOnly] = useState('All sources'),
    [limit, setLimit] = useState('250'),
    [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  const hold = (v: boolean) => {
    paused = v;
    show();
    draw();
  };

  const seen = useMemo(() => [...new Set(lines.map(l => l.source))].sort(), [lines]),
    wanted = search.trim().toLowerCase();
  const found = lines.filter(
      l =>
        (only === 'All sources' || sourceName(l.source) === only) && (!wanted || l.text.toLowerCase().includes(wanted)),
    ),
    shown = found.slice(0, Number(limit));
  const choose = () => openDialog(<Sources start={on} />),
    clear = () => {
      drop();
      setOpened(new Set());
    };
  const toggle = (id: number) =>
    setOpened(old => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <div className="toolbar server-filters">
        <Button icon={Radio} onClick={choose}>
          {on.length ? `Tracing ${on.length === 1 ? sourceName(on[0]) : `${on.length} sources`}` : 'Start tracing'}
        </Button>
        {(on.length > 0 || !sources) && <Button onClick={() => run(trace([]))}>Stop</Button>}
        <div className="search slim">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label="Search in the lines"
            placeholder="Search"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {seen.length > 1 && (
          <Select
            label="Show one source"
            value={only}
            onChange={setOnly}
            options={['All sources', ...seen.map(sourceName)]}
          />
        )}
        <Select
          label="Lines to show"
          value={`Last ${limit}`}
          onChange={v => setLimit(v.slice(5))}
          options={limits.map(l => `Last ${l}`)}
        />
        <span className="grow" />
        <IconButton
          icon={held ? Play : Pause}
          label={held ? 'Go on' : 'Hold new lines back'}
          on={held}
          onClick={() => hold(!held)}
        />
        <Menu
          className="btn plain icon"
          align="right"
          label="More"
          items={[
            {
              label: 'Copy the lines shown',
              disabled: !shown.length,
              run: () => copy(shown.map(l => `${dateTimeExact(l.time)}\t${l.source}\t${l.text}`).join('\n')),
            },
            {
              label: 'Download as CSV',
              disabled: !shown.length,
              run: () =>
                saveCsv('server-trace.csv', [
                  ['time', 'source', 'message'],
                  ...shown.map(l => [new Date(l.time).toISOString(), l.source, l.text]),
                ]),
            },
            'line',
            { label: 'Clear', disabled: !lines.length, run: clear },
          ]}
        >
          <MoreHorizontal size={16} />
        </Menu>
      </div>
      <div className="panel flush fill server-trace">
        {shown.length ? (
          <div className="server-lines-box" role="log" aria-label="Trace lines, newest first" tabIndex={0}>
            {shown.map(l => (
              <TraceLine key={l.id} line={l} open={opened.has(l.id)} onOpen={() => toggle(l.id)} />
            ))}
          </div>
        ) : lines.length ? (
          <Empty icon={ListFilter} title="No line matches">
            <p>{lines.length} lines are hidden by the search or the source.</p>
            <Button
              onClick={() => {
                setSearch('');
                setOnly('All sources');
              }}
            >
              Show all
            </Button>
          </Empty>
        ) : on.length ? (
          <Empty icon={Radio} title="Waiting for the first line">
            <p>
              Lines appear here as soon as the server does something in{' '}
              {on.length === 1 ? 'this source' : 'one of these sources'}. They are collected while this window is open,
              also on other pages.
            </p>
          </Empty>
        ) : (
          <Empty icon={Radio} title={sources ? 'Tracing is off' : 'Nothing traced here yet'}>
            <p>
              {!sources && 'The server did not say whether somebody else is tracing. '}Follow what the server does while
              it happens, for example to find out why a device or a person cannot connect.
            </p>
            <Button kind="primary" onClick={choose}>
              Choose what to trace
            </Button>
          </Empty>
        )}
        {(lines.length > 0 || held) && (
          <footer className="muted" role="status">
            {held
              ? 'New lines are held back'
              : on.length
                ? 'Tracing is on for the whole server until somebody stops it'
                : 'Tracing is off'}
            <span className="grow" />
            {shown.length < found.length ? `${shown.length} of ${found.length} lines` : `${found.length} lines`}
          </footer>
        )}
      </div>
    </>
  );
}

function TraceLine({ line, open, onOpen }: { line: Line; open: boolean; onOpen: () => void }) {
  const clock = new Date(line.time),
    exact = `${clock.toLocaleTimeString(undefined, { hour12: false })}.${String(clock.getMilliseconds()).padStart(3, '0')}`;
  return (
    <div className={open ? 'open' : ''}>
      <button type="button" aria-expanded={open} onClick={onOpen}>
        <time title={dateTimeExact(line.time)}>{exact}</time>
        <b>{sourceName(line.source)}</b>
        <span>{line.text || 'No details'}</span>
      </button>
      {open && (
        <pre>{line.parts.map(p => (typeof p === 'object' ? JSON.stringify(p, null, 2) : String(p))).join('\n')}</pre>
      )}
    </div>
  );
}

/** Sources whose lines hold addresses, sign-in headers or the content of sign-in tokens. */
const touchy = ['webrequest', 'httpheaders', 'cookie', 'email', 'relay'];
function Sources({ start }: { start: string[] }) {
  const [on, setOn] = useState(start),
    all = sourceGroups.flatMap(g => g.sources.map(([id]) => id)),
    risky = on.filter(id => touchy.includes(id)).map(sourceName);
  const turn = (id: string, v: boolean) => setOn(old => (v ? [...old, id] : old.filter(x => x !== id)));
  return (
    <Dialog
      wide
      title="What to trace"
      ok={on.length ? 'Trace these' : start.length ? 'Turn tracing off' : undefined}
      onOk={() =>
        trace(on).catch(e => {
          failure(e);
          throw e;
        })
      }
    >
      <p className="muted">
        Tracing costs the server some work, so stop it when you are done. The choice counts for every full
        administrator, in every domain, and all of them get the lines.
      </p>
      <div className="cols">
        {sourceGroups.map(g => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            {g.sources.map(([id, label]) => (
              <Toggle key={id} label={label} value={on.includes(id)} onChange={v => turn(id, v)} />
            ))}
          </section>
        ))}
      </div>
      <div className="row">
        <Button onClick={() => setOn(all)}>All</Button>
        <Button onClick={() => setOn([])}>None</Button>
      </div>
      {risky.length > 0 && (
        <div className="callout warn">
          <div>
            {risky.join(', ')}: these lines can hold sign-in keys and passwords. This page covers what it recognizes,
            but the server sends them in full to every full administrator, also to those who use its own pages.
          </div>
        </div>
      )}
    </Dialog>
  );
}
