import { bytes, dateOnly, timeOnly, weekday } from '../../format.ts';

/* Round numbers and round times for the axes. */
export type Unit = 'count' | 'bytes' | 'rate' | 'load';
/** `first` marks the first measurement after the server started. */
export interface Point {
  time: number;
  value: number;
  first?: boolean;
}
export interface Tick {
  at: number;
  label: string;
}

export const show = (v: number, unit: Unit): string =>
  unit === 'bytes'
    ? bytes(Math.round(v))
    : unit === 'rate'
      ? `${bytes(Math.round(v))}/s`
      : unit === 'load'
        ? v.toFixed(2)
        : Math.round(v).toLocaleString();

/** The unit a chart of these sizes is drawn in: 1 for bytes, 1024 for KB and so on. */
const sizeOf = (top: number) => 1024 ** Math.max(1, Math.min(4, Math.floor(Math.log2(Math.max(top, 1)) / 10)));
const axis = (v: number, unit: Unit) => {
  if (unit === 'count') return v >= 10000 ? `${+(v / 1000).toFixed(1)}k` : String(v);
  if (unit === 'load') return String(+v.toFixed(2));
  if (v === 0) return '0';
  const k = Math.max(1, Math.floor(Math.log2(v) / 10 + 1e-9)),
    text = `${+(v / 1024 ** k).toFixed(2)} ${['', 'KB', 'MB', 'GB', 'TB'][k]}`;
  return unit === 'rate' ? `${text}/s` : text;
};

/** Always from zero up to a round number a little above the highest value. */
export function valueAxis(
  highest: number,
  unit: Unit,
  parts: number,
  log: boolean,
): { place: (v: number) => number; ticks: Tick[] } {
  const size = unit === 'bytes' || unit === 'rate' ? sizeOf(highest) : 1,
    max = highest / size;
  const rough = Math.max(max / parts, unit === 'count' ? 1 : unit === 'load' ? 0.05 : 0.01),
    power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10]
      .map(k => k * power)
      .find(k => k >= rough * 0.999 && (unit !== 'count' || Number.isInteger(k)))!,
    top = Math.max(1, Math.ceil(max / step - 1e-9)) * step * size;
  if (!log) {
    const count = Math.round(top / (step * size));
    return {
      place: v => v / top,
      ticks: Array.from({ length: count + 1 }, (_, i) => i * step * size).map(v => ({
        at: v / top,
        label: axis(v, unit),
      })),
    };
  }
  const base = unit === 'bytes' || unit === 'rate' ? 1024 : unit === 'load' ? 0.1 : 1,
    place = (v: number) => Math.log1p(Math.max(0, v) / base) / Math.log1p(top / base);
  const marks = [0];
  for (let v = base; v <= top; v *= unit === 'bytes' || unit === 'rate' ? 1024 : 10) marks.push(v);
  return { place, ticks: marks.map(v => ({ at: place(v), label: axis(v, unit) })) };
}

const MIN = 60000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
/** Full hours or midnights in local time, as many as fit. */
export function timeAxis(from: number, to: number, most: number): Tick[] {
  const steps = [
      MIN,
      2 * MIN,
      5 * MIN,
      10 * MIN,
      15 * MIN,
      30 * MIN,
      HOUR,
      2 * HOUR,
      3 * HOUR,
      4 * HOUR,
      6 * HOUR,
      12 * HOUR,
      DAY,
      2 * DAY,
      3 * DAY,
      5 * DAY,
      7 * DAY,
      10 * DAY,
    ],
    step = steps.find(s => (to - from) / s <= most) ?? 15 * DAY;
  const out: Tick[] = [],
    day = new Date(from);
  day.setHours(0, 0, 0, 0);
  const label = (t: number) => {
    const d = new Date(t),
      midnight = !d.getHours() && !d.getMinutes();
    return step < DAY && !midnight
      ? timeOnly(t)
      : (to - from) / DAY <= 8
        ? `${weekday(t)} ${d.getDate()}`
        : dateOnly(t).replace(/,?\s*\b\d{4}\b/, '');
  };
  for (let i = 0; i < 2000; i++) {
    // Stepping by calendar day keeps the marks at midnight when the clock changes.
    const d = new Date(day);
    if (step >= DAY) d.setDate(d.getDate() + i * (step / DAY));
    else d.setTime(+day + i * step);
    const t = +d;
    if (t > to) break;
    if (t >= from) out.push({ at: t, label: label(t) });
  }
  return out;
}

/** The server measures every 5 minutes and later throws out every other old one, so the usual distance depends on the age. */
export function usualStep(age: number): number {
  const h = age / HOUR;
  return (h < 3 ? 5 : h < 8 ? 10 : h < 24 ? 20 : h < 48 ? 40 : h < 72 ? 80 : 160) * MIN;
}

/** Cuts a series wherever measurements are further apart than `limit` allows, so no line is drawn over time the server was off. */
export function runs<T extends { time: number }>(points: T[], limit: (a: T, b: T) => boolean): T[][] {
  const out: T[][] = [];
  points.forEach((p, i) => {
    if (i && !limit(points[i - 1], p)) out.at(-1)!.push(p);
    else out.push([p]);
  });
  return out;
}
export function nearest(points: Point[], time: number): Point | undefined {
  let a = 0,
    b = points.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (points[m].time < time) a = m;
    else b = m;
  }
  return points.length
    ? Math.abs(points[a].time - time) <= Math.abs(points[b].time - time)
      ? points[a]
      : points[b]
    : undefined;
}
