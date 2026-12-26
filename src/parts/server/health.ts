import { dateOnly } from '../../format.ts';
import type { Msg } from '../../live/api.ts';

export type Tone = 'ok' | 'warn' | 'bad';
const DAY = 86400000;

/** Where copies of a backup go. `most` is how many are kept there; older ones are deleted to make room. */
export interface Copies {
  id: 'drive' | 'webdav' | 's3';
  name: string;
  most?: number;
}
/** What the configuration says about automatic backups. Whether they really happen is another matter: the server does not say.
    `known` is false when this account may not read it. */
export interface Plan {
  known: boolean;
  on: boolean;
  /** Hours between two backups. 0 when it never makes one by itself. */ every: number;
  hour?: number;
  keep: number;
  locked: boolean;
  copies: Copies[];
}
export const noPlan: Plan = { known: false, on: false, every: 24, keep: 10, locked: false, copies: [] };

/** config.json accepts any mix of capitals, so names are compared without them. */
function field(o: unknown, name: string): unknown {
  if (!o || typeof o !== 'object') return undefined;
  const key = Object.keys(o).find(k => k.toLowerCase() === name);
  return key === undefined ? undefined : (o as Msg)[key];
}
/** Takes only the backup schedule out of config.json. Everything else in that file, passwords included, is dropped here. Reads it the way the server does. */
export function readPlan(config: string): Plan {
  let all: unknown;
  try {
    all = JSON.parse(config);
  } catch {
    return noPlan;
  }
  const b = field(field(all, 'settings'), 'autobackup'),
    every = field(b, 'backupintervalhours'),
    hour = field(b, 'backuphour'),
    keep = field(b, 'keeplastdaysbackup'),
    password = field(b, 'zippassword');
  const daily = hour != null,
    copies: Copies[] = [];
  for (const [id, key, name, least] of [
    ['webdav', 'webdav', 'WebDAV', 2],
    ['s3', 's3', 'S3', 1],
    ['drive', 'googledrive', 'Google Drive', 0],
  ] as const) {
    const place = field(b, key),
      most = field(place, 'maxfiles');
    if (place && typeof place === 'object')
      copies.push({ id, name, most: typeof most === 'number' && most >= least ? most : undefined });
  }
  return {
    known: true,
    on: b !== false && b !== 'false' && (daily || every !== -1),
    copies,
    every: daily || typeof every !== 'number' ? 24 : every >= 1 ? every : 0,
    hour: !daily ? undefined : typeof hour === 'number' && hour >= 0 && hour <= 23 ? hour : 0,
    keep: typeof keep === 'number' ? keep : 10,
    locked: password != null && String(password) !== '',
  };
}
export function planText(p: Plan): string {
  if (!p.on) return 'Switched off';
  if (p.hour !== undefined) return `Every day at ${String(p.hour).padStart(2, '0')}:00`;
  return !p.every
    ? 'Never by itself'
    : p.every === 24
      ? 'Every day'
      : p.every % 24 === 0
        ? `Every ${p.every / 24} days`
        : p.every === 1
          ? 'Every hour'
          : `Every ${p.every} hours`;
}
/** "WebDAV and S3". Google Drive only counts once somebody allowed the server to use it. */
export const copiesOf = (p: Plan, drive: Msg | null) => p.copies.filter(c => c.id !== 'drive' || drive?.state === 3);
export const listed = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export function certificate(expires: number, now = Date.now()): { value: string; note: string; tone: Tone } {
  const days = Math.floor((expires - now) / DAY);
  const note =
    days < 0
      ? 'Expired. Browsers and agents will refuse to connect.'
      : days > 730
        ? `${Math.floor(days / 365)} years left`
        : days === 1
          ? '1 day left'
          : `${days} days left`;
  return { value: dateOnly(expires), note, tone: days < 7 ? 'bad' : days < 21 ? 'warn' : 'ok' };
}

/** 266400 seconds is "3 d 2 h". */
export function howLong(seconds: number): string {
  const m = Math.floor(seconds / 60),
    h = Math.floor(m / 60);
  return m < 1
    ? 'less than a minute'
    : h < 1
      ? `${m} min`
      : h < 24
        ? `${h} h ${m % 60} min`
        : `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Later than: "1.4.0" is newer than "1.3.10". */
export function newer(a: string, b: string): boolean {
  const x = a.split(/[.-]/).map(Number),
    y = b.split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** One of the two versions the makers offer, and how it relates to the one that runs. `blocked` says why the server cannot install it. */
export interface Release {
  tag: 'stable' | 'latest';
  label: string;
  version?: string;
  state: 'newer' | 'same' | 'older' | 'unknown';
  blocked?: string;
}
export function releases(tags: Msg): Release[] {
  const current = String(tags.current ?? '');
  return (['stable', 'latest'] as const).map(tag => {
    const label = tag === 'stable' ? 'Stable' : 'Latest',
      version = tags[tag];
    if (typeof version !== 'string' || version === 'Unknown' || !current) return { tag, label, state: 'unknown' };
    const needed = tags[tag + 'EnginesNode']?.replace(/^>=\s*([\d.]+)$/, '$1 or newer');
    const blocked =
      tags[tag + 'UpdateOk'] === false
        ? `Needs Node.js ${needed ?? 'in a newer version'}, this server has ${tags.hostNodeVersion ?? 'an older one'}`
        : undefined;
    return {
      tag,
      label,
      version,
      blocked,
      state: version === current ? 'same' : newer(version, current) ? 'newer' : 'older',
    };
  });
}
/** With a fixed version in "selfUpdate" the server names that one as the latest and asks nobody. */
export const pinned = (tags: Msg): string | undefined =>
  tags.latest && !tags.hostNodeVersion && !tags.stable ? String(tags.latest) : undefined;
