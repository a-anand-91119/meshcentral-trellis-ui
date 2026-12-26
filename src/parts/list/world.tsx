import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { Minus, Plus } from 'lucide-react';
import { IconButton } from '../../ui/kit.tsx';
import { toLat, toLon, toX, toY } from './spots.ts';

/* Country outlines are Natural Earth data shipped with the app, so nothing is requested from outside. Pictures of streets are, and only when `streets` is set. */
const UNIT = 1000;
interface Shape {
  name: string;
  path: string;
  middle: [number, number];
  size: number;
}
let shapes: Shape[] | undefined;
export function countries(): Shape[] {
  if (shapes) return shapes;
  const p = geoMercator()
      .scale(UNIT / (2 * Math.PI))
      .translate([UNIT / 2, UNIT / 2]),
    draw = geoPath(p),
    all = feature(
      world as never,
      (world as never as { objects: { countries: never } }).objects.countries,
    ) as unknown as { features: { properties?: { name?: string } }[] };
  return (shapes = all.features.flatMap(f => {
    const path = draw(f as never);
    if (!path) return [];
    const b = draw.bounds(f as never),
      c = draw.centroid(f as never);
    return [
      {
        name: f.properties?.name ?? '',
        path,
        middle: [c[0] / UNIT, c[1] / UNIT] as [number, number],
        size: Math.min(0.5, Math.max((b[1][0] - b[0][0]) / UNIT, (b[1][1] - b[0][1]) / UNIT)),
      },
    ];
  }));
}
export interface View {
  x: number;
  y: number;
  z: number;
}
export interface WorldRef {
  show(points: { lat: number; lon: number }[], z?: number): void;
  around(x: number, y: number, size: number): void;
  zoom(by: number): void;
}
export interface Frame {
  view: View;
  /** World to picture. */ at(lat: number, lon: number): { x: number; y: number };
  /** And back, from a point of the window. */ from(e: { clientX: number; clientY: number }): {
    lat: number;
    lon: number;
  };
  wide: number;
  high: number;
}
const MIN = 0.4;

export function World({
  ref,
  streets,
  children,
  onPlace,
  onMenu,
  placing,
  label,
  start,
}: {
  ref?: Ref<WorldRef>;
  streets?: boolean;
  children: (f: Frame) => ReactNode;
  onPlace?: (lat: number, lon: number) => void;
  onMenu?: (at: { x: number; y: number }, lat: number, lon: number) => void;
  placing?: boolean;
  label: string;
  start?: { lat: number; lon: number }[];
}) {
  const box = useRef<HTMLDivElement>(null),
    [size, setSize] = useState<{ w: number; h: number }>(),
    [view, setView] = useState<View>({ x: 0.5, y: 0.4, z: 1 }),
    max = streets ? 18 : 10,
    fresh = useRef(true);
  const scale = 256 * 2 ** view.z,
    w = size?.w ?? 1,
    h = size?.h ?? 1,
    land = useMemo(
      () =>
        countries().map((c, i) => (
          <path key={i} d={c.path}>
            <title>{c.name}</title>
          </path>
        )),
      [],
    );
  const clamp = (v: View): View => {
    const z = Math.max(MIN, Math.min(max, v.z));
    return { x: Math.max(0, Math.min(1, v.x)), y: Math.max(0.02, Math.min(0.98, v.y)), z };
  };
  const fit = (x0: number, x1: number, y0: number, y1: number, most: number) =>
    setView(
      clamp({
        x: (x0 + x1) / 2,
        y: (y0 + y1) / 2,
        z: Math.min(
          most,
          Math.log2(
            Math.min(Math.max(40, w - 110) / Math.max(1e-9, x1 - x0), Math.max(40, h - 110) / Math.max(1e-9, y1 - y0)) /
              256,
          ),
        ),
      }),
    );
  /** Asked for before the size is known. It is done as soon as it is. */
  const early = useRef<[points: { lat: number; lon: number }[], z?: number]>(undefined);
  const show = (points: { lat: number; lon: number }[], z = 9) => {
    if (!size) {
      early.current = [points, z];
      return;
    }
    if (!points.length) return setView({ x: 0.5, y: 0.4, z: Math.max(MIN, Math.log2(w / 256)) });
    const xs = points.map(p => toX(p.lon)),
      ys = points.map(p => toY(p.lat));
    fit(
      xs.reduce((a, b) => Math.min(a, b)),
      xs.reduce((a, b) => Math.max(a, b)),
      ys.reduce((a, b) => Math.min(a, b)),
      ys.reduce((a, b) => Math.max(a, b)),
      z,
    );
  };
  const zoomAt = (by: number, px = w / 2, py = h / 2) =>
    setView(v => {
      const z = Math.max(MIN, Math.min(max, v.z + by)),
        a = 256 * 2 ** v.z,
        b = 256 * 2 ** z;
      return clamp({ z, x: v.x + (px - w / 2) / a - (px - w / 2) / b, y: v.y + (py - h / 2) / a - (py - h / 2) / b });
    });
  useImperativeHandle(ref, () => ({
    show,
    around: (x, y, s) => fit(x - s / 2, x + s / 2, y - s / 2, y + s / 2, 8),
    zoom: by => zoomAt(by),
  }));
  useLayoutEffect(() => {
    const el = box.current!,
      ro = new ResizeObserver(() => {
        if (el.clientWidth && el.clientHeight) setSize({ w: el.clientWidth, h: el.clientHeight });
      });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (size && fresh.current) {
      fresh.current = false;
      show(...(early.current ?? ([start ?? [], 6] as const)));
    }
  }, [size]);
  useEffect(() => {
    if (view.z > max) setView(clamp(view));
  }, [max]);
  const zoomer = useRef(zoomAt);
  zoomer.current = zoomAt;
  useEffect(() => {
    const el = box.current!,
      wheel = (e: WheelEvent) => {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        zoomer.current(
          -(e.deltaMode ? e.deltaY * 40 : e.deltaY) / (e.ctrlKey ? 80 : 260),
          e.clientX - r.left,
          e.clientY - r.top,
        );
      };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  /* One finger or the mouse moves the map, two fingers zoom. */
  const hands = useRef(new Map<number, { x: number; y: number }>()),
    moved = useRef(false);
  const spot = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect(),
      px = e.clientX - r.left,
      py = e.clientY - r.top;
    return { px, py, lat: toLat(view.y + (py - h / 2) / scale), lon: toLon(view.x + (px - w / 2) / scale) };
  };
  const down = (e: React.PointerEvent) => {
    if (e.button || (e.target as Element).closest('button, input, .list-over')) return;
    hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (hands.current.size === 1) moved.current = false;
  };
  const move = (e: React.PointerEvent) => {
    const old = hands.current.get(e.pointerId);
    if (!old) return;
    const others = [...hands.current].filter(([id]) => id !== e.pointerId).map(x => x[1]),
      now = { x: e.clientX, y: e.clientY };
    if (others[0]) {
      const o = others[0],
        a = Math.hypot(old.x - o.x, old.y - o.y),
        b = Math.hypot(now.x - o.x, now.y - o.y),
        r = box.current!.getBoundingClientRect();
      if (a > 5) zoomAt(Math.log2(b / a), (now.x + o.x) / 2 - r.left, (now.y + o.y) / 2 - r.top);
      moved.current = true;
    } else {
      if (!moved.current && Math.hypot(now.x - old.x, now.y - old.y) < 4) return;
      if (!moved.current) {
        moved.current = true;
        box.current!.setPointerCapture(e.pointerId);
      }
      setView(v => clamp({ ...v, x: v.x - (now.x - old.x) / scale, y: v.y - (now.y - old.y) / scale }));
    }
    hands.current.set(e.pointerId, now);
  };
  const up = (e: React.PointerEvent) => {
    if (!hands.current.delete(e.pointerId)) return;
    if (!moved.current && !hands.current.size && placing && onPlace) {
      const s = spot(e);
      onPlace(s.lat, s.lon);
    }
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== box.current) return;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (by) {
      e.preventDefault();
      setView(v => clamp({ ...v, x: v.x + (by[0] * 80) / scale, y: v.y + (by[1] * 80) / scale }));
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomAt(0.7);
    } else if (e.key === '-') {
      e.preventDefault();
      zoomAt(-0.7);
    } else if (e.key === 'Enter' && placing && onPlace) {
      e.preventDefault();
      onPlace(toLat(view.y), toLon(view.x));
    }
  };
  const frame: Frame = {
      view,
      wide: w,
      high: h,
      from: spot,
      at: (lat, lon) => ({ x: (toX(lon) - view.x) * scale + w / 2, y: (toY(lat) - view.y) * scale + h / 2 }),
    },
    unit = scale / UNIT;
  return (
    <div
      className={`list-world ${placing ? 'placing' : ''} ${streets ? 'streets' : ''}`}
      ref={box}
      tabIndex={0}
      role="application"
      aria-label={`${label}. Arrow keys move it, plus and minus zoom.${placing ? ' Enter chooses the middle.' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={keys}
      onContextMenu={e => {
        if (!onMenu || (e.target as Element).closest('.list-over')) return;
        e.preventDefault();
        const s = spot(e);
        onMenu({ x: e.clientX, y: e.clientY }, s.lat, s.lon);
      }}
    >
      {size &&
        (streets ? (
          <Tiles view={view} w={w} h={h} />
        ) : (
          <svg className="list-land" width={w} height={h} aria-hidden>
            <g transform={`translate(${w / 2 - view.x * scale} ${h / 2 - view.y * scale}) scale(${unit})`}>{land}</g>
          </svg>
        ))}
      {size && children(frame)}
      {placing && <i className="list-cross" aria-hidden />}
      <div className="list-zoom list-over">
        <IconButton icon={Plus} label="Zoom in" onClick={() => zoomAt(1)} />
        <IconButton icon={Minus} label="Zoom out" onClick={() => zoomAt(-1)} />
      </div>
      {streets && (
        <small className="list-credit list-over">
          ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap contributors
          </a>
        </small>
      )}
    </div>
  );
}
/** 256 pixel pictures of openstreetmap.org, in the nearest whole zoom level. */
function Tiles({ view, w, h }: { view: View; w: number; h: number }) {
  const z = Math.max(0, Math.min(19, Math.round(view.z))),
    n = 2 ** z,
    px = 256 * 2 ** (view.z - z),
    x0 = view.x * n * px - w / 2,
    y0 = view.y * n * px - h / 2,
    out: ReactNode[] = [];
  for (let y = Math.max(0, Math.floor(y0 / px)); y <= Math.min(n - 1, Math.floor((y0 + h) / px)); y++)
    for (let x = Math.max(0, Math.floor(x0 / px)); x <= Math.min(n - 1, Math.floor((x0 + w) / px)); x++)
      out.push(
        <img
          key={`${z}/${x}/${y}`}
          src={`https://tile.openstreetmap.org/${z}/${x}/${y}.png`}
          alt=""
          draggable={false}
          referrerPolicy="strict-origin-when-cross-origin"
          style={{ left: x * px - x0, top: y * px - y0, width: px + 0.5, height: px + 0.5 }}
        />,
      );
  return (
    <div className="list-tiles" aria-hidden>
      {out}
    </div>
  );
}
