import type { Msg } from '../../live/api.ts';

/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. Where a device is, from the same fields in the same order. */
export interface Spot {
  lat: number;
  lon: number;
  from: 'address' | 'wifi' | 'gps' | 'hand';
  at?: number;
}
const fields: [string, Spot['from']][] = [
  ['iploc', 'address'],
  ['wifiloc', 'wifi'],
  ['gpsloc', 'gps'],
  ['userloc', 'hand'],
];
export const sources: Record<Spot['from'], string> = {
  address: 'Estimated from its public address',
  wifi: 'Found by wireless networks nearby',
  gps: 'Reported by its GPS receiver',
  hand: 'Set by hand',
};
export function spotOf(n: Msg): Spot | undefined {
  let found: Spot | undefined;
  for (const [field, from] of fields) {
    const v = n[field];
    if (v == null || v === '') continue;
    const [lat, lon, at] = (Array.isArray(v) ? v : String(v).split(',')).map(Number);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    found = { lat, lon, from, ...(at ? { at: at * 1000 } : {}) };
  }
  return found;
}
/** Reads "50.85, 4.35", "50.85 N 4.35 E" and "50°51'0\"N 4°21'0\"E". */
export function readPlace(text: string): { lat: number; lon: number } | undefined {
  const t = text.trim().replace(/[′’]/g, "'").replace(/[″”]/g, '"'),
    part = String.raw`(-?\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*'\s*)?(?:(\d+(?:\.\d+)?)\s*"\s*)?([NSEW])?`;
  const m = new RegExp(`^${part}[\\s,;]+${part}$`, 'i').exec(t);
  if (!m) return undefined;
  const one = (d: string, min = '0', sec = '0', side = '') => {
    const v = Math.abs(Number(d)) + Number(min) / 60 + Number(sec) / 3600;
    return /[SW]/i.test(side) !== d.startsWith('-') ? -v : v;
  };
  let lat = one(m[1], m[2], m[3], m[4]),
    lon = one(m[5], m[6], m[7], m[8]);
  if (/[EW]/i.test(m[4] ?? '') && /[NS]/i.test(m[8] ?? '')) [lat, lon] = [lon, lat];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

/* The flat map used by street maps everywhere: the world is a square from 0 to 1. */
const TOP = 85.0511;
export const toX = (lon: number) => (lon + 180) / 360;
export const toY = (lat: number) => {
  const s = Math.sin((Math.max(-TOP, Math.min(TOP, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const toLon = (x: number) => x * 360 - 180;
export const toLat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
