export function ago(min: number): string {
  if (!isFinite(min)) return 'never';
  if (min < 1) return 'now';
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}
export function hours(h: number): string {
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`;
}
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec)),
    p = (v: number) => String(v).padStart(2, '0');
  return s >= 3600
    ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
    : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
}
export function bytes(b: number): string {
  if (b < 1024) return `${b} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  do {
    b /= 1024;
    i++;
  } while (b >= 1024 && i < 3);
  return `${b < 10 ? b.toFixed(1) : Math.round(b)} ${u[i]}`;
}
export const gb = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)} TB` : `${Math.round(v)} GB`);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** One cell of a CSV file. A leading quote keeps spreadsheets from running names and messages as formulas. */
export const csvCell = (v: unknown) => {
  const t = String(v ?? '');
  return `"${(typeof v !== 'number' && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`;
};
export const csv = (rows: unknown[][]) => rows.map(r => r.map(csvCell).join(',')).join('\r\n');
/** Minutes since a device was last seen or an event happened, counted from now when the clock time is known. */
export const since = (x: { seen?: number; seenAt?: number; min?: number; at?: unknown }) => {
  const at = x.seenAt ?? (typeof x.at === 'number' ? x.at : undefined);
  return at === undefined ? (x.seen ?? x.min ?? 0) : Math.max(0, (Date.now() - at) / 60000);
};

/* Dates follow the choice on the account page. parts/account/duties.tsx passes it in, so nothing here depends on the server. */
export interface DateChoice {
  /** A language tag such as "en-GB". The browser's own when missing. */ locale?: string;
  clock?: '12' | '24';
  /** 0 is Sunday. */ firstDay?: number;
}
let choice: DateChoice = {};
export function setDates(c: DateChoice) {
  let locale: string | undefined;
  try {
    locale = c.locale ? new Intl.DateTimeFormat(c.locale).resolvedOptions().locale : undefined;
  } catch {
    /* a tag this browser does not know */
  }
  choice = { ...c, locale };
}
/** The language dates are written in, for texts the server makes. */
export const dateLanguage = () => choice.locale ?? navigator.language;
type When = Date | number | string | null | undefined;
const show = (v: When, o: Intl.DateTimeFormatOptions, c = choice) => {
  const d = v instanceof Date ? v : new Date(v ?? NaN);
  return isNaN(+d)
    ? ''
    : d.toLocaleString(c.locale, {
        ...o,
        ...(c.clock && (o.timeStyle || o.hour)
          ? ({ hourCycle: c.clock === '12' ? 'h12' : 'h23' } as Intl.DateTimeFormatOptions)
          : {}),
      });
};
/** "24 Dec 2026, 23:40", in the order and clock this person chose. Empty for no date. Times are in ms. */
export const dateTime = (v: When, c?: DateChoice) => show(v, { dateStyle: 'medium', timeStyle: 'short' }, c);
/** The same with seconds, for logs. */
export const dateTimeExact = (v: When) => show(v, { dateStyle: 'medium', timeStyle: 'medium' });
export const dateOnly = (v: When) => show(v, { dateStyle: 'medium' });
export const timeOnly = (v: When) => show(v, { timeStyle: 'short' });
export const weekday = (v: When, form: 'short' | 'long' = 'short') => show(v, { weekday: form });
/** The first day of a week, 0 for Sunday: what was chosen, or what is usual for the date format. */
export function firstDay(): number {
  if (choice.firstDay !== undefined) return choice.firstDay;
  try {
    const l = new Intl.Locale(choice.locale ?? navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1) % 7;
  } catch {
    return 1;
  }
}
