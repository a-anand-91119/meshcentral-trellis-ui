import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { MonitorOff, MonitorPlay, Play, SlidersHorizontal, X } from 'lucide-react';
import { desktopOf } from '../../live/links.ts';
import { LiveScreen, useDesktop } from '../../live/screen.tsx';
import { LIVE } from '../../mode.ts';
import { connect, disconnect, get, openDialog, useStore } from '../../store.ts';
import { Button, Dialog, Empty, IconButton, Segmented, Status, Toggle } from '../../ui/kit.tsx';
import { RemoteScreen } from '../../viewers/screen.tsx';
import type { Row } from './api.ts';
import { nameOf } from './columns.tsx';
import { PictureDialog } from './dialogs.tsx';
import { list } from './index.ts';
import { allowed, may, openRow, still } from './open.tsx';
import type { Section } from './sections.ts';
import { getPicture, setSameSize, setSize, useSameSize, useSize, type Picture } from './settings.ts';

/** Small screens only watch. The words tell live/backend.ts so, and tell these sessions apart from full ones. */
const SMALL = 'Agent, view only, small picture',
  HANDS = 'Agent, small picture',
  small = (method?: string) => method === SMALL || method === HANDS;
const MANY = 8,
  TOO_MANY = 32;
export const watchable = (r: Row) => (r.n.conn & 1) !== 0 && ((r.n.agent?.caps ?? 0) & 1) !== 0 && may(r).desktop;
const mine = () =>
  Object.entries(get().sessions)
    .filter(([, s]) => small(s.desktop?.method))
    .map(([id]) => id);
function start(ids: string[], hands: boolean) {
  if (!ids.length || !allowed()) return;
  const look = getPicture();
  for (const r of still(ids)) {
    const id = r.d.id;
    if (!watchable(r) || get().sessions[id]?.desktop) continue;
    connect(id, 'desktop', hands && list.input(r.d) ? HANDS : SMALL);
    if (LIVE) desktopOf(id)?.setLook(look);
  }
}
const apply = (p: Picture) => {
  if (LIVE) for (const id of mine()) desktopOf(id)?.setLook(p);
};

/** Asked before many devices are used at once. Every way of closing it that is not "Connect all" counts as no. */
function ManyDialog({ count, yes, no }: { count: number; yes: () => void; no: () => void }) {
  const said = useRef(false);
  useEffect(
    () => () => {
      if (!said.current) no();
    },
    [],
  );
  return (
    <Dialog
      title={`Connect to ${count} desktops?`}
      danger
      ok="Connect all"
      onOk={() => {
        said.current = true;
        yes();
      }}
    >
      <p>This uses the network and the processor of every one of these devices.</p>
    </Dialog>
  );
}
interface Props {
  sections: Section[];
  /** Only these, when the wall was opened for a selection. None of them in the list means nothing to show, not everything. */ only?: ReadonlySet<string>;
  everything: () => void;
  real: boolean;
  auto: boolean;
  setAuto: (on: boolean) => void;
  /** The list is not settled yet, so nothing connects by itself. */ held: boolean;
}
/** The desktops of all devices in the list, or of the selected ones. Everything opened here is closed when the page is left. */
export function Wall({ sections, only, everything, real, auto, setAuto, held }: Props) {
  const [hands, setHands] = useState(false),
    sessions = useStore(s => s.sessions),
    size = useSize(),
    same = useSameSize(),
    tried = useRef(new Set<string>()),
    noAll = list.flags().noConnectAll;
  const shown = sections
      .map(s => ({ ...s, rows: s.rows.filter(r => watchable(r) && (!only || only.has(r.d.id))) }))
      .filter(s => s.rows.length),
    rows = [...new Map(shown.flatMap(s => s.rows).map(r => [r.d.id, r])).values()],
    ids = rows.map(r => r.d.id),
    key = ids.join();
  const idle = ids.filter(id => !sessions[id]?.desktop),
    open = ids.filter(id => small(sessions[id]?.desktop?.method)),
    canAuto = !noAll && ids.length < TOO_MANY,
    now = useRef({ idle, canAuto }),
    here = useRef(true),
    asking = useRef(false);
  now.current = { idle, canAuto };

  // Devices that left the list, for example because of the filter, are disconnected.
  useEffect(() => {
    const now = new Set(ids);
    for (const id of mine()) if (!now.has(id)) disconnect(id, 'desktop');
    for (const id of tried.current) if (!now.has(id)) tried.current.delete(id);
  }, [key]);
  // Each device is tried once, so one that refuses is not asked again and again.
  useEffect(() => {
    if (auto && !canAuto) setAuto(false);
    else if (auto && !held) begin(true);
  }, [auto, canAuto, key, held]);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      for (const id of mine()) disconnect(id, 'desktop');
    };
  }, []);

  /** The only way to many connections at once, so the question cannot be skipped. What is connected is what is on the wall when it is answered. */
  function begin(byItself: boolean) {
    const next = () => now.current.idle.filter(id => !byItself || !tried.current.has(id)),
      run = () => {
        if (!here.current || (byItself && !now.current.canAuto)) return;
        const l = next();
        l.forEach(id => tried.current.add(id));
        start(l, hands);
      };
    if (asking.current) return;
    if (next().length <= MANY) return run();
    asking.current = true;
    openDialog(
      <ManyDialog
        count={next().length}
        yes={() => {
          asking.current = false;
          run();
        }}
        no={() => {
          asking.current = false;
          if (byItself) setAuto(false);
        }}
      />,
    );
  }
  const full = (r: Row) => {
    if (small(get().sessions[r.d.id]?.desktop?.method)) disconnect(r.d.id, 'desktop');
    openRow(r, 'desktop', { start: true });
  };
  // A session is opened for watching or for control, so the ones that are open begin again.
  const control = (on: boolean) => {
    setHands(on);
    const l = open.filter(id => {
      const r = rows.find(x => x.d.id === id);
      return !!r && (!on || list.input(r.d));
    });
    l.forEach(id => disconnect(id, 'desktop'));
    start(l, on);
  };
  const stop = (id: string) => {
    tried.current.add(id);
    disconnect(id, 'desktop');
  };
  const selected = only && (
    <span className="list-only">
      Selected only
      <button type="button" className="textlink" onClick={everything}>
        Show all
      </button>
    </span>
  );
  if (!ids.length)
    return (
      <Empty icon={MonitorOff} title="No desktops to show">
        <p>
          {only
            ? 'None of the selected devices is in the list and online with a desktop you may watch.'
            : 'Devices appear here while they are online and have a desktop you may watch.'}
        </p>
        {only && <Button onClick={everything}>Show all desktops</Button>}
      </Empty>
    );
  return (
    <>
      <div className="toolbar list-wallbar">
        {!noAll && (
          <>
            <Button icon={MonitorPlay} disabled={!idle.length} onClick={() => begin(false)}>
              Connect all
            </Button>
            <Button
              disabled={!open.length}
              onClick={() => {
                ids.forEach(id => tried.current.add(id));
                setAuto(false);
                open.forEach(id => disconnect(id, 'desktop'));
              }}
            >
              Disconnect all
            </Button>
            {canAuto ? (
              <Toggle
                label="Connect automatically"
                value={auto}
                onChange={v => {
                  tried.current.clear();
                  setAuto(v);
                }}
              />
            ) : (
              <span className="muted">Automatic connection is off for {TOO_MANY} or more devices</span>
            )}
          </>
        )}
        {ids.some(id => list.input(rows.find(r => r.d.id === id)!.d)) && (
          <Toggle label="Mouse and keyboard" value={hands} onChange={control} />
        )}
        {selected}
        <span className="grow" />
        <span className="muted num">
          {open.length} of {ids.length} connected
        </span>
        <Segmented
          label="Size"
          value={String(size)}
          onChange={v => setSize(Number(v))}
          options={[
            { id: '0', label: 'S' },
            { id: '1', label: 'M' },
            { id: '2', label: 'L' },
          ]}
        />
        <Segmented
          label="Shape"
          value={same ? 'same' : 'own'}
          onChange={v => setSameSize(v === 'same')}
          options={[
            { id: 'same', label: 'Same size' },
            { id: 'own', label: 'Fit each screen' },
          ]}
        />
        <IconButton
          icon={SlidersHorizontal}
          label="Picture settings"
          onClick={() => openDialog(<PictureDialog apply={apply} />)}
        />
      </div>
      {shown.map((s, i) => (
        <section key={s.key || i} className="block" aria-label={s.title || 'Desktops'}>
          {s.title && (
            <h2>
              {s.title} <span className="muted num">{s.rows.length}</span>
            </h2>
          )}
          <div
            className={`screens list-screens ${same ? '' : 'own'}`}
            style={
              {
                '--list-tile': `${[170, 250, 380][size]}px`,
                '--list-high': `${[110, 160, 240][size]}px`,
              } as CSSProperties
            }
          >
            {s.rows.map(r => (
              <Tile
                key={r.d.id}
                r={r}
                name={nameOf(r, real)}
                own={!same}
                full={() => full(r)}
                go={() => start([r.d.id], hands)}
                stop={() => stop(r.d.id)}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
function Tile({
  r,
  name,
  own,
  full,
  go,
  stop,
}: {
  r: Row;
  name: string;
  own: boolean;
  full: () => void;
  go: () => void;
  stop: () => void;
}) {
  const id = r.d.id,
    s = useStore(x => x.sessions[id]?.desktop),
    link = useDesktop(id),
    use = s?.method === HANDS,
    [w, setW] = useState(0),
    size = link?.canvas;
  useEffect(() => {
    if (size?.width && size.height) setW(size.width / size.height);
  }, [size?.width, size?.height, link?.version]);
  return (
    <figure style={own ? ({ '--list-shape': w || 1.6 } as CSSProperties) : undefined}>
      <div className="shot">
        {s &&
          (!LIVE ? (
            <RemoteScreen device={r.d} />
          ) : s.state === 'open' ? (
            <LiveScreen id={id} input={use} quiet />
          ) : (
            <span className="list-wait">
              <span className="spinner" />
              {s.note && <small>{s.note}</small>}
            </span>
          ))}
        {!(use && s?.state === 'open') && (
          <button
            type="button"
            onClick={s ? full : go}
            aria-label={s ? `Open the desktop of ${name}` : `Connect to ${name}`}
            title={s ? 'Open the full desktop' : undefined}
          >
            {!s && (
              <>
                <Play size={18} aria-hidden />
                Connect
              </>
            )}
          </button>
        )}
      </div>
      <figcaption>
        <Status d={r.d} />
        <a
          className="clip grow"
          href={`#device-${id}-desktop`}
          onClick={e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            full();
          }}
        >
          {name}
        </a>
        {small(s?.method) && <IconButton icon={X} label={`Disconnect ${name}`} onClick={stop} />}
      </figcaption>
    </figure>
  );
}
