import { useMemo, useRef, useState } from 'react';
import { Globe, MapPinOff, Maximize2, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import { setPref, usePref } from '../live/prefs.ts';
import { plural } from '../format.ts';
import { openDialog, toast } from '../store.ts';
import { Button, Dialog, IconButton, Status, type Item } from '../ui/kit.tsx';
import { report } from '../ui/soon.tsx';
import { PopupMenu } from '../viewers/popup.tsx';
import type { Row } from '../parts/list/api.ts';
import { nameOf } from '../parts/list/columns.tsx';
import { list } from '../parts/list/index.ts';
import { may, openRow, still } from '../parts/list/open.tsx';
import { GroupPick, LocationDialog, mayPlace, PlaceDialog, savePlace, useGroupPick } from '../parts/list/place.tsx';
import { readPlace, sources, spotOf, toX, toY, type Spot } from '../parts/list/spots.ts';
import { countries, World, type Frame, type WorldRef } from '../parts/list/world.tsx';
import { DeviceIcon } from '../parts/brand/device.tsx';

interface Pin {
  r: Row;
  s: Spot;
}
interface Hit {
  label: string;
  hint?: string;
  go(): void;
}
const CELL = 46;
/** Devices with the same public address would hide each other, so estimated places are spread by a few metres. */
const spread = (s: Spot, id: string): Spot => {
  if (s.from !== 'address') return s;
  let h = 0;
  for (const c of id) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
  return { ...s, lat: s.lat + h / 1e11, lon: s.lon + (h << 7) / 1e11 };
};

/** Devices on a map. Nothing is requested from outside unless somebody turns on the street map. */
export default function DeviceMap({ rows: all, real, inGroup }: { rows: Row[]; real: boolean; inGroup?: boolean }) {
  const map = useRef<WorldRef>(null),
    [group, setGroup] = useGroupPick(),
    streets = usePref('_mapOutside') === '1';
  const [open, setOpen] = useState<string[]>([]),
    [moving, setMoving] = useState<{ r: Row; lat: number; lon: number }>(),
    [busy, setBusy] = useState(false),
    [menu, setMenu] = useState<{ at: { x: number; y: number }; items: Item[] }>();
  const [q, setQ] = useState(''),
    [found, setFound] = useState<Hit[]>();
  const rows = useMemo(() => (group ? all.filter(r => r.d.group === group) : all), [all, group]);
  const pins = useMemo(
      () =>
        rows.flatMap((r): Pin[] => {
          const s = spotOf(r.n);
          return s ? [{ r, s: spread(s, r.n._id) }] : [];
        }),
      [rows],
    ),
    missing = rows.length - pins.length;
  const chosen = pins.filter(p => open.includes(p.r.d.id)),
    one = chosen.length === 1 ? chosen[0] : undefined;

  const save = () => {
    if (!moving) return;
    setBusy(true);
    void report(
      savePlace(moving.r.d.id, moving).then(() => {
        setOpen([moving.r.d.id]);
        setMoving(undefined);
      }),
      'Location saved',
    ).finally(() => setBusy(false));
  };
  const start = (p: Pin) => {
    if (!still([p.r.d.id]).length || !mayPlace(p.r.d.id))
      return toast('Your account may not move this device any more', 'bad');
    setMoving({ r: p.r, lat: p.s.lat, lon: p.s.lon });
    setOpen([]);
  };
  const outside = () =>
    streets
      ? setPref('_mapOutside', null)
      : openDialog(
          <Dialog
            title="Use the street map of openstreetmap.org?"
            ok="Use it"
            onOk={() => {
              setPref('_mapOutside', '1');
            }}
          >
            <p>
              Your browser then loads map pictures from openstreetmap.org, and sends it the places you search for. That
              service sees your address and which area you look at. Names of devices are not sent.
            </p>
            <p>You can turn it off again at any time. The choice is kept in this browser.</p>
          </Dialog>,
        );
  const places = (): Hit[] => {
    const t = q.trim().toLowerCase(),
      at = readPlace(q);
    if (!t) return [];
    return [
      ...(at
        ? [
            {
              label: `${at.lat.toFixed(4)}, ${at.lon.toFixed(4)}`,
              hint: 'Coordinates',
              go: () => map.current?.show([at], 9),
            },
          ]
        : []),
      ...pins
        .filter(p => nameOf(p.r, real).toLowerCase().includes(t))
        .slice(0, 6)
        .map(p => ({
          label: nameOf(p.r, real),
          hint: 'Device',
          go: () => {
            map.current?.show([p.s], 9);
            setOpen([p.r.d.id]);
          },
        })),
      ...countries()
        .filter(c => c.name.toLowerCase().includes(t))
        .slice(0, 6)
        .map(c => ({
          label: c.name,
          hint: 'Country',
          go: () => map.current?.around(c.middle[0], c.middle[1], c.size),
        })),
    ];
  };
  const ask = async () => {
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&q=${encodeURIComponent(q.trim())}`,
        { credentials: 'omit' },
      );
      if (!r.ok) throw new Error();
      const hits = (await r.json()) as { display_name: string; lat: string; lon: string; boundingbox?: string[] }[];
      if (!hits.length) toast('OpenStreetMap knows no place with this name');
      setFound(
        hits.map(x => {
          const b = x.boundingbox?.map(Number);
          return {
            label: x.display_name,
            hint: 'OpenStreetMap',
            go: () =>
              map.current?.show(
                b?.length === 4 && b.every(isFinite)
                  ? [
                      { lat: b[0], lon: b[2] },
                      { lat: b[1], lon: b[3] },
                    ]
                  : [{ lat: Number(x.lat), lon: Number(x.lon) }],
                15,
              ),
          };
        }),
      );
    } catch {
      toast('The place search of OpenStreetMap could not be reached', 'bad');
    }
  };
  const hits = found ?? places(),
    run = (h: Hit) => {
      h.go();
      setQ('');
      setFound(undefined);
    };
  const onMenu = (at: { x: number; y: number }, lat: number, lon: number) =>
    setMenu({
      at,
      items: [
        { label: 'Show all devices', run: () => map.current?.show(pins.map(p => p.s)) },
        { label: 'Center here', run: () => map.current?.show([{ lat, lon }], undefined) },
        ...(all.some(r => mayPlace(r.d.id))
          ? [{ label: 'Place a device here', run: () => openDialog(<PlaceDialog rows={all} at={{ lat, lon }} />) }]
          : []),
        'line',
        { label: 'Reload devices', run: () => void report(list.load({}), 'Devices loaded') },
      ],
    });

  return (
    <>
      <div className="toolbar list-mapbar">
        <span className="search list-places">
          <Search size={15} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={e => {
              setQ(e.target.value);
              setFound(undefined);
            }}
            placeholder="Country, device or coordinates"
            aria-label="Find a place on the map"
            data-typing
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setQ('');
                setFound(undefined);
              }
              if (e.key === 'Enter' && hits[0]) run(hits[0]);
              else if (e.key === 'Enter' && streets && q.trim()) void ask();
            }}
          />
          {q.trim() && (
            <ul className="menu list-hits">
              {hits.map((h, i) => (
                <li key={i}>
                  <button type="button" onClick={() => run(h)}>
                    <span className="clip">{h.label}</span>
                    <small className="muted">{h.hint}</small>
                  </button>
                </li>
              ))}
              {!hits.length && !streets && (
                <li className="muted">Nothing matches. Turn on the street map to search for towns and streets.</li>
              )}
              {streets && !found && (
                <li>
                  <button type="button" onClick={() => void ask()}>
                    <span>Search OpenStreetMap for “{q.trim()}”</span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </span>
        {!inGroup && <GroupPick label="Device group" value={group} onChange={setGroup} />}
        <Button icon={Globe} on={streets} onClick={outside}>
          Street map
        </Button>
        <IconButton icon={Maximize2} label="Show all devices" onClick={() => map.current?.show(pins.map(p => p.s))} />
        <span className="grow" />
        {missing > 0 && (
          <span className="muted num" title="Right-click the map to place one by hand">
            <MapPinOff size={13} aria-hidden /> {plural(missing, 'device')} without a location
          </span>
        )}
      </div>
      <div className="mapbox list-map">
        <World
          ref={map}
          streets={streets}
          label={`Map with ${plural(pins.length, 'device')}`}
          start={pins.map(p => p.s)}
          placing={!!moving}
          onPlace={(lat, lon) => moving && setMoving({ ...moving, lat, lon })}
          onMenu={onMenu}
        >
          {f => (
            <>
              {!moving &&
                clusters(pins, 256 * 2 ** f.view.z).map(c => {
                  const p = f.at(c.lat, c.lon),
                    n = c.pins.length;
                  if (p.x < -40 || p.y < -40 || p.x > f.wide + 40 || p.y > f.high + 40) return null;
                  const up = c.pins.filter(x => x.r.d.online || x.r.n.mtype === 3).length,
                    on = c.pins.some(x => open.includes(x.r.d.id)),
                    name = n === 1 ? nameOf(c.pins[0].r, real) : plural(n, 'device');
                  return (
                    <button
                      key={c.pins[0].r.d.id}
                      type="button"
                      className={`list-pin ${n > 1 ? 'many' : ''} ${up ? '' : 'off'} ${on ? 'on' : ''}`}
                      style={
                        {
                          left: p.x,
                          top: p.y,
                          ...(n > 1 ? { '--list-pin': `${26 + Math.sqrt(n) * 3}px` } : {}),
                        } as React.CSSProperties
                      }
                      title={n === 1 ? name : `${n} devices, ${up} online`}
                      aria-label={n === 1 ? `${name}, ${up ? 'online' : 'offline'}` : `${n} devices, ${up} online`}
                      onClick={() => setOpen(c.pins.map(x => x.r.d.id))}
                    >
                      {n > 1 ? n : <DeviceIcon d={c.pins[0].r.d} size={13} />}
                    </button>
                  );
                })}
              {moving && (
                <Mover
                  f={f}
                  lat={moving.lat}
                  lon={moving.lon}
                  label={nameOf(moving.r, real)}
                  put={(lat, lon) => setMoving({ ...moving, lat, lon })}
                />
              )}
            </>
          )}
        </World>
        {moving && (
          <div className="list-moving" role="region" aria-label="Move a device">
            <span>
              <b>{nameOf(moving.r, real)}</b> Drag it, or click its place on the map.
            </span>
            <Button kind="primary" disabled={busy} onClick={save}>
              {busy && <span className="spinner small" />}Save
            </Button>
            <Button onClick={() => setMoving(undefined)}>Cancel</Button>
          </div>
        )}
        {chosen.length > 0 && !moving && (
          <div className="maplist panel" role="region" aria-label="Chosen devices">
            <header>
              <h2>{one ? nameOf(one.r, real) : plural(chosen.length, 'device')}</h2>
              {one && (
                <>
                  <IconButton
                    icon={ZoomIn}
                    label="Zoom in on this device"
                    onClick={() => map.current?.show([one.s], 19)}
                  />
                  <IconButton
                    icon={ZoomOut}
                    label="Zoom out from this device"
                    onClick={() => map.current?.show([one.s], 2)}
                  />
                </>
              )}
              <IconButton icon={X} label="Close" onClick={() => setOpen([])} />
            </header>
            {one ? (
              <One p={one} move={() => start(one)} />
            ) : (
              <>
                {chosen.slice(0, 200).map(({ r }) => (
                  <button type="button" key={r.d.id} onClick={() => setOpen([r.d.id])}>
                    <Status d={r.d} />
                    <DeviceIcon d={r.d} />
                    <span className="clip">{nameOf(r, real)}</span>
                  </button>
                ))}
                {chosen.length > 200 && <p className="muted">Zoom in to see the rest.</p>}
                <Button
                  onClick={() =>
                    map.current?.show(
                      chosen.map(p => p.s),
                      15,
                    )
                  }
                >
                  Zoom in
                </Button>
              </>
            )}
          </div>
        )}
        {!pins.length && !moving && (
          <div className="list-nowhere">
            <MapPinOff size={20} aria-hidden />
            <b>No device has a location</b>
            <p>
              The server places devices by their public address. You can also right-click the map to place one by hand.
            </p>
          </div>
        )}
      </div>
      {menu && <PopupMenu at={menu.at} items={menu.items} onClose={() => setMenu(undefined)} />}
    </>
  );
}
function One({ p, move }: { p: Pin; move: () => void }) {
  const m = may(p.r),
    edit = mayPlace(p.r.d.id),
    go = (v: string) => () => openRow(p.r, v, { start: true });
  return (
    <>
      <p className="muted">
        {p.r.d.online ? 'Online' : 'Offline'}. {sources[p.s.from]}.
      </p>
      <div className="list-ways">
        <Button onClick={go('overview')}>Overview</Button>
        {m.desktop && <Button onClick={go('desktop')}>Desktop</Button>}
        {m.terminal && <Button onClick={go('terminal')}>Terminal</Button>}
        {m.files && <Button onClick={go('files')}>Files</Button>}
        {m.amt && <Button onClick={go('amt')}>Intel AMT</Button>}
      </div>
      {edit && (
        <div className="list-ways">
          <Button kind="quiet" onClick={move}>
            Move on the map
          </Button>
          <Button kind="quiet" onClick={() => openDialog(<LocationDialog id={p.r.d.id} />)}>
            Coordinates
          </Button>
          {p.s.from === 'hand' && (
            <Button kind="quiet" onClick={() => void report(savePlace(p.r.d.id, null), 'Location removed')}>
              Remove location
            </Button>
          )}
        </div>
      )}
    </>
  );
}
/** The marker that is being moved. It can be dragged. */
function Mover({
  f,
  lat,
  lon,
  label,
  put,
}: {
  f: Frame;
  lat: number;
  lon: number;
  label: string;
  put: (lat: number, lon: number) => void;
}) {
  const p = f.at(lat, lon),
    held = useRef(false);
  return (
    <span
      className="list-pin on moving"
      style={{ left: p.x, top: p.y }}
      onPointerDown={e => {
        e.stopPropagation();
        held.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (!held.current) return;
        const s = f.from(e);
        put(s.lat, s.lon);
      }}
      onPointerUp={e => {
        e.stopPropagation();
        held.current = false;
      }}
    >
      {label}
    </span>
  );
}

/** Markers that would touch each other become one, at the middle of its devices. */
function clusters(pins: Pin[], scale: number): { lat: number; lon: number; pins: Pin[] }[] {
  type Cluster = { x: number; y: number; lat: number; lon: number; pins: Pin[] };
  const cells = new Map<string, Cluster[]>(),
    out: Cluster[] = [];
  for (const p of pins) {
    const x = toX(p.s.lon) * scale,
      y = toY(p.s.lat) * scale,
      cx = Math.floor(x / CELL),
      cy = Math.floor(y / CELL);
    let near: Cluster | undefined;
    for (let i = -1; i < 2 && !near; i++)
      for (let j = -1; j < 2 && !near; j++)
        near = cells.get(`${cx + i} ${cy + j}`)?.find(c => Math.hypot(c.x - x, c.y - y) < CELL);
    // Two that are just too far apart can still start in the same cell.
    if (!near) {
      const c = { x, y, lat: p.s.lat, lon: p.s.lon, pins: [p] },
        k = `${cx} ${cy}`,
        l = cells.get(k);
      out.push(c);
      if (l) l.push(c);
      else cells.set(k, [c]);
    } else {
      const n = near.pins.push(p);
      near.lat += (p.s.lat - near.lat) / n;
      near.lon += (p.s.lon - near.lon) / n;
    }
  }
  return out;
}
