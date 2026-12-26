import { useMemo, useRef, useState } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { dateTime } from '../../format.ts';
import { Button, Dialog, Facts, Field } from '../../ui/kit.tsx';
import type { Spot } from './api.ts';
import { fail, nameOf, said } from './bits.tsx';
import { device, useInfo } from './index.ts';

const W = 720,
  H = 360,
  zooms = [220, 700, 2200, 7000];
/** Where a device is, from every source the server has. Outlines are part of the app, so nothing is asked from a map service. */
export default function PlaceDialog({ id }: { id: string }) {
  const i = useInfo(id),
    spots = i?.spots ?? [],
    best = spots[0],
    mine = spots.find(s => s.from === 'typed'),
    [lat, setLat] = useState(mine ? String(mine.lat) : ''),
    [lon, setLon] = useState(mine ? String(mine.lon) : ''),
    [zoom, setZoom] = useState(best ? 2 : 0),
    svg = useRef<SVGSVGElement>(null);
  const typed: Spot | undefined =
      lat.trim() && lon.trim() && Math.abs(Number(lat)) < 90 && Math.abs(Number(lon)) < 180
        ? { from: 'typed', label: 'Set by hand', lat: Number(lat), lon: Number(lon) }
        : undefined,
    moved = typed && (typed.lat !== mine?.lat || typed.lon !== mine?.lon);
  const [middle, setMiddle] = useState<[number, number]>(best ? [best.lon, best.lat] : [10, 30]);
  const { paths, project } = useMemo(() => {
    const p = geoMercator()
        .center(middle)
        .scale(zooms[zoom])
        .translate([W / 2, H / 2])
        .clipExtent([
          [-10, -10],
          [W + 10, H + 10],
        ]),
      draw = geoPath(p);
    const land = feature(
      world as never,
      (world as never as { objects: { countries: never } }).objects.countries,
    ) as unknown as { features: never[] };
    return { paths: land.features.map(f => draw(f)).filter(Boolean) as string[], project: p };
  }, [middle, zoom]);
  if (!i) return null;
  const at = (e: React.MouseEvent) => {
    const m = svg.current!.getScreenCTM()!.inverse(),
      p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return project.invert!([p.x, p.y])!;
  };
  const save = async () => {
    if (!lat.trim() && !lon.trim()) return void (await said(device.change(id, { userloc: [] }), 'Location cleared'));
    if (!typed) fail('Latitude is between -90 and 90, longitude between -180 and 180');
    await said(device.change(id, { userloc: [typed!.lat, typed!.lon] }), 'Location saved');
  };
  const pins = [...spots.filter(s => s.from !== 'typed' || !moved), ...(moved ? [typed] : [])];
  return (
    <Dialog
      wide
      title={`Location of ${nameOf(id)}`}
      ok={i.may.edit && (moved || (mine && !lat.trim() && !lon.trim())) ? 'Save' : undefined}
      onOk={save}
    >
      <div className="mapbox device-map">
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label={best ? `Map around ${best.lat.toFixed(2)}, ${best.lon.toFixed(2)}` : 'World map'}
          onClick={e => {
            if (!i.may.edit) return;
            const [x, y] = at(e);
            setLon(x.toFixed(4));
            setLat(y.toFixed(4));
          }}
        >
          {paths.map((d, n) => (
            <path key={n} d={d} />
          ))}
          {pins.map(s => {
            const p = project([s.lon, s.lat]);
            return (
              p && (
                <g key={s.from} className="device-pin" transform={`translate(${p[0]} ${p[1]})`}>
                  <circle r={s.from === 'typed' ? 8 : 6} />
                  <text x={12} y={4}>
                    {s.label}
                  </text>
                </g>
              )
            );
          })}
        </svg>
        <div className="device-zoom">
          <Button aria-label="Zoom in" disabled={zoom > 2} onClick={() => setZoom(zoom + 1)}>
            +
          </Button>
          <Button aria-label="Zoom out" disabled={!zoom} onClick={() => setZoom(zoom - 1)}>
            −
          </Button>
          {pins[0] && (
            <Button
              onClick={() => {
                const s = pins.at(-1)!;
                setMiddle([s.lon, s.lat]);
              }}
            >
              Centre
            </Button>
          )}
        </div>
      </div>
      {spots.length > 0 ? (
        <Facts
          rows={spots.map(s => [
            s.label,
            `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}${s.at ? `, ${dateTime(s.at)}` : ''}`,
          ])}
        />
      ) : (
        <p className="muted">
          The server does not know where this device is{i.may.edit ? '. Click the map or enter a place.' : '.'}
        </p>
      )}
      {i.may.edit && (
        <div className="two">
          <Field label="Latitude">
            <input inputMode="decimal" value={lat} onChange={e => setLat(e.target.value)} placeholder="51.5074" />
          </Field>
          <Field label="Longitude" hint={mine ? 'Empty both fields to clear the place set by hand' : undefined}>
            <input inputMode="decimal" value={lon} onChange={e => setLon(e.target.value)} placeholder="-0.1278" />
          </Field>
        </div>
      )}
    </Dialog>
  );
}
