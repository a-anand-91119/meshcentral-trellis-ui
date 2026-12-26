import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { dateTime, timeOnly } from '../../format.ts';
import { nearest, runs, show, timeAxis, valueAxis, type Point, type Unit } from './scale.ts';

const RIGHT = 8,
  TOP = 8,
  BOTTOM = 22;

/** One measure over time. The reading above the chart follows the pointer or the arrow keys. */
export function LineChart({
  title,
  data,
  unit = 'load',
  step,
  gap,
  from,
  to,
  height = 168,
  log = false,
  note,
  at,
  onAt,
}: {
  title: string;
  data: Point[];
  unit?: Unit;
  height?: number;
  log?: boolean;
  note?: string;
  /** Usual time between two measurements, in ms. */
  step: number;
  /** True when the line must not go on from one measurement to the next. Without it, that is so when three are missing. */
  gap?: (a: Point, b: Point) => boolean;
  from?: number;
  to?: number;
  /** The moment being read. Pass both to let several charts read the same moment. */
  at?: number | null;
  onAt?: (time: number | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null),
    [w, setW] = useState(320),
    [own, setOwn] = useState<number | null>(null),
    reading = useId();
  useEffect(() => {
    const size = new ResizeObserver(() => {
      if (box.current?.clientWidth) setW(box.current.clientWidth);
    });
    size.observe(box.current!);
    return () => size.disconnect();
  }, []);

  const start = from ?? data[0]?.time ?? 0,
    end = Math.max(start + step, to ?? data.at(-1)?.time ?? 0),
    off = gap ?? ((a: Point, b: Point) => b.time - a.time > step * 3.5);
  const plot = height - TOP - BOTTOM;
  const { path, holes, x, y, ticks, low, high, LEFT } = useMemo(() => {
    let low = Infinity,
      high = 0;
    for (const p of data) {
      low = Math.min(low, p.value);
      high = Math.max(high, p.value);
    }
    const scale = valueAxis(high, unit, height > 140 ? 4 : 2, log),
      LEFT = 14 + Math.max(...scale.ticks.map(t => t.label.length)) * 6.2;
    const x = (t: number) => LEFT + ((t - start) / (end - start)) * (w - LEFT - RIGHT),
      y = (v: number) => TOP + (1 - scale.place(v)) * plot,
      parts = runs(data, off);
    // A single measurement between two gaps is drawn as a short dash: it stands for the time before it.
    const path = parts
      .map(r =>
        r.length > 1
          ? r.map((p, i) => `${i ? 'L' : 'M'}${x(p.time).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')
          : `M${(x(r[0].time) - Math.max(4, x(step) - x(0))).toFixed(1)} ${y(r[0].value).toFixed(1)}H${x(r[0].time).toFixed(1)}`,
      )
      .join('');
    const holes = parts.slice(1).map((r, i) => [parts[i].at(-1)!.time, r[0].time] as const);
    return { path, holes, x, y, ticks: scale.ticks, low, high, LEFT };
  }, [data, unit, w, height, log, start, end]);

  const time = at === undefined ? own : at,
    set = onAt ?? setOwn,
    last = data.at(-1);
  if (!last)
    return (
      <div ref={box} className="chart server-chart">
        <p className="muted">No measurements yet.</p>
      </div>
    );
  const hole = time !== null && holes.some(([a, b]) => time > a && time < b),
    point = time === null ? last : hole ? undefined : nearest(data, time);
  const when =
    time === null
      ? Date.now() - last.time < 25000
        ? 'now'
        : Date.now() - last.time < 12 * 3600000
          ? `at ${timeOnly(last.time)}`
          : dateTime(last.time)
      : end - start < 12 * 3600000
        ? timeOnly(point?.time ?? time)
        : dateTime(point?.time ?? time);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return set(null);
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i = data.indexOf(point ?? last),
      next = e.key === 'Home' ? 0 : e.key === 'End' ? data.length - 1 : i + (e.key === 'ArrowLeft' ? -1 : 1);
    set(data[Math.max(0, Math.min(data.length - 1, next))].time);
  };
  const read = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    set(Math.max(start, Math.min(end, start + ((e.clientX - r.left - LEFT) / (w - LEFT - RIGHT)) * (end - start))));
  };
  return (
    <div ref={box} className="chart server-chart">
      <p className="num" id={reading}>
        <b>{point ? show(point.value, unit) : 'No data'}</b> <span className="muted">{when}</span>
        {show(low, unit) !== show(high, unit) && (
          <span className="muted server-range">
            {show(low, unit)} to {show(high, unit)}
          </span>
        )}
      </p>
      <svg
        width={w}
        height={height}
        role="img"
        tabIndex={0}
        aria-label={`${title} over time, between ${show(low, unit)} and ${show(high, unit)}. Use the arrow keys to read single measurements.`}
        aria-describedby={reading}
        onPointerMove={read}
        onPointerDown={read}
        onPointerLeave={() => set(null)}
        onBlur={() => set(null)}
        onKeyDown={keys}
      >
        {holes
          .filter(([a, b]) => x(b) - x(a) > 3)
          .map(([a, b]) => (
            <rect key={a} className="server-off" x={x(a)} y={TOP} width={x(b) - x(a)} height={plot} />
          ))}
        {ticks.map(t => {
          const v = TOP + (1 - t.at) * plot;
          return (
            <g key={t.label}>
              <line x1={LEFT} x2={w - RIGHT} y1={v} y2={v} />
              <text x={LEFT - 8} y={v} dy="0.35em" textAnchor="end">
                {t.label}
              </text>
            </g>
          );
        })}
        {timeAxis(start, end, Math.max(2, Math.floor((w - LEFT) / 92))).map(t => {
          const p = x(t.at);
          return (
            <text key={t.at} x={p} y={height - 5} textAnchor={p < LEFT + 22 ? 'start' : p > w - 26 ? 'end' : 'middle'}>
              {t.label}
            </text>
          );
        })}
        <path d={path} />
        {time !== null && point && (
          <>
            <line className="cross" x1={x(point.time)} x2={x(point.time)} y1={TOP} y2={TOP + plot} />
            <circle cx={x(point.time)} cy={y(point.value)} r={4.5} />
          </>
        )}
      </svg>
      {note && <p className="muted">{note}</p>}
    </div>
  );
}
