import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDown,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  ChevronDown,
  CircleHelp,
  Folder,
  MessageSquareWarning,
  Monitor,
  MoreHorizontal,
  SquareTerminal,
  Star,
  Users,
} from 'lucide-react';
import { Status } from '../../ui/kit.tsx';
import type { Row } from './api.ts';
import { columnOf, nameOf, type About, type Column } from './columns.tsx';
import { list } from './index.ts';
import { may } from './open.tsx';
import type { Section } from './sections.ts';
import { setSort } from './settings.ts';
import { SESSIONS } from './words.ts';
import { DeviceIcon } from '../brand/device.tsx';

export type Mark = 'sessions' | 'help' | 'messages';
/** What the table tells the page. `el` is where a menu should open. */
export interface TableEvents {
  open(r: Row, view: string, tab: boolean): void;
  mark(r: Row, m: Mark): void;
  menu(r: Row, at: { x: number; y: number }): void;
  sectionMenu(s: Section, at: { x: number; y: number }): void;
  pick(ids: string[], on: boolean): void;
  star(r: Row): void;
  fold(keys: string[], shut: boolean): void;
}
interface Props {
  sections: Section[];
  cols: string[];
  /** Columns that do not fit are left out instead of scrolling. */ fit: boolean;
  real: boolean;
  about: About;
  sort: number;
  picked: ReadonlySet<string>;
  starred: ReadonlySet<string>;
  live: ReadonlySet<string>;
  folded: Record<string, true>;
  /** Every device that is not in a folded section, once. */ everyone: string[];
  on: TableEvents;
}

const CHUNK = 40,
  HIGH = 46;
const kinds: Record<number, string> = {
  1: 'Desktop computer',
  2: 'Laptop',
  3: 'Phone',
  4: 'Server',
  5: 'Storage',
  6: 'Router',
  7: 'Small board',
  8: 'Virtual machine',
};
const center = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: Math.max(8, r.left + 24), y: r.top + Math.min(r.height, HIGH) - 6 };
};

const levels = [BatteryWarning, BatteryLow, BatteryMedium, BatteryFull];
/** Shown on cards. The table has a column for it. */
export function Battery({ n }: { n: Row['n'] }) {
  const b = n.sessions?.battery,
    level = typeof b?.level === 'number' && b.level >= 0 && b.level <= 100 ? b.level : undefined;
  if (level === undefined) return null;
  const plugged = b.state === 'ac',
    I = plugged ? BatteryCharging : levels[level < 10 ? 0 : level < 35 ? 1 : level < 75 ? 2 : 3],
    text = `${plugged ? 'Plugged in' : 'On battery'}, ${Math.round(level)}%`;
  return (
    <span
      className={`list-battery ${!plugged && level < 10 ? 'list-warn' : ''}`}
      role="img"
      aria-label={text}
      title={text}
    >
      <I size={16} aria-hidden />
    </span>
  );
}
/** Who else is on the device, and what it is trying to say. */
/** `short` leaves out names, where there is little room. */
export function Marks({ r, live, short }: { r: Row; live: boolean; short?: boolean }) {
  const s = r.n.sessions;
  if (!s && !live) return null;
  const me = list.myId(),
    who = new Set<string>();
  for (const [k] of SESSIONS)
    for (const id of Object.keys(s?.[k] ?? {})) if (id === 'busy' || !(live && id === me)) who.add(id);
  const names = [...who],
    text = !names.length
      ? 'Connected'
      : names.length > 1
        ? `${names.length} people`
        : names[0] === 'busy'
          ? 'Busy'
          : names[0] === me
            ? 'You'
            : list.person(names[0], r.n);
  const about = names.length
    ? `Connected: ${names.map(k => (k === 'busy' ? 'busy' : list.person(k, r.n))).join(', ')}`
    : 'You are connected';
  return (
    <span className="list-marks">
      {(live || names.length > 0) && (
        <button
          type="button"
          tabIndex={-1}
          className="tag live"
          data-act="sessions"
          title={about}
          aria-label={short ? about : undefined}
        >
          {short ? (
            <>
              <Users size={13} />
              {names.length > 1 && names.length}
            </>
          ) : (
            text
          )}
        </button>
      )}
      {s?.help != null && (
        <button
          type="button"
          tabIndex={-1}
          className="tag warn"
          data-act="help"
          aria-label={`Help requested on ${r.d.name}`}
          title="Help requested"
        >
          <CircleHelp size={13} />
        </button>
      )}
      {s?.msg != null && (
        <button
          type="button"
          tabIndex={-1}
          className="tag warn"
          data-act="messages"
          aria-label={`Messages from ${r.d.name}`}
          title="Messages from the device"
        >
          <MessageSquareWarning size={13} />
        </button>
      )}
    </span>
  );
}

interface LineProps {
  r: Row;
  k: string;
  cols: Column[];
  desc: boolean;
  real: boolean;
  about: About;
  picked: boolean;
  star: boolean;
  live: boolean;
  near: boolean;
}
/** One device. Far from view only its text is there, so the browser's own search finds it. */
const Line = memo(function Line({ r, k, cols, desc, real, about, picked, star, live, near }: LineProps) {
  const name = nameOf(r, real),
    sub = desc ? r.d.desc : '',
    m = near ? may(r) : undefined,
    base = {
      role: 'row',
      'data-key': k,
      'aria-level': 2,
      'aria-selected': picked,
      tabIndex: -1,
      className: `list-row ${picked ? 'picked' : ''} ${r.d.online || r.n.mtype === 3 ? '' : 'dim'}`,
    } as const;
  if (!m)
    return (
      <div {...base}>
        <span role="gridcell" className="list-far">
          {[name, sub, ...cols.map(c => c.text(r, about))].join(' ')}
        </span>
      </div>
    );
  return (
    <div {...base}>
      <span role="gridcell" className="list-check" data-act="pick">
        <input type="checkbox" tabIndex={-1} aria-label={`Select ${name}`} checked={picked} readOnly />
      </span>
      <div role="gridcell" className="list-name">
        <Status d={r.d} />
        <span className="list-os" title={kinds[r.n.icon] ?? undefined}>
          <DeviceIcon d={r.d} />
        </span>
        <div>
          <a
            href={`#device-${r.d.id}-overview`}
            tabIndex={-1}
            className="clip"
            title={r.n.rname && r.n.rname !== r.n.name ? `${r.n.name}, system name ${r.n.rname}` : undefined}
          >
            {name}
          </a>
          {sub && (
            <small className="clip" title={sub}>
              {sub}
            </small>
          )}
        </div>
        <Marks r={r} live={live} />
      </div>
      {cols.map(c => (
        <div key={c.id} role="gridcell" className={`list-cell ${c.num ? 'num' : ''}`}>
          {c.cell ? (
            c.cell(r, about)
          ) : (
            <span className="clip" title={c.text(r, about) || undefined}>
              {c.text(r, about)}
            </span>
          )}
        </div>
      ))}
      <div role="gridcell" className="list-acts">
        <Act act="desktop" off={!m.desktop} label={`Desktop of ${name}`}>
          <Monitor size={16} />
        </Act>
        <Act act="terminal" off={!m.terminal} label={`Terminal on ${name}`}>
          <SquareTerminal size={16} />
        </Act>
        <Act act="files" off={!m.files} label={`Files on ${name}`}>
          <Folder size={16} />
        </Act>
        <Act act="star" label={star ? `Remove star from ${name}` : `Star ${name}`} on={star}>
          <Star size={16} />
        </Act>
        <Act act="menu" label={`More for ${name}`}>
          <MoreHorizontal size={16} />
        </Act>
      </div>
    </div>
  );
});
export const Act = ({
  act,
  label,
  on,
  off,
  children,
}: {
  act: string;
  label: string;
  on?: boolean;
  off?: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    tabIndex={-1}
    disabled={off}
    data-act={act}
    className={`btn quiet icon ${act === 'star' ? `star ${on ? 'on' : ''}` : ''}`}
    aria-label={label}
    title={label}
    aria-pressed={on}
  >
    {children}
  </button>
);

/** True while an element is in view or close to it. */
export function useNear(first: boolean) {
  const ref = useRef<HTMLDivElement>(null),
    [near, setNear] = useState(first);
  useEffect(() => {
    const io = new IntersectionObserver(e => setNear(e[e.length - 1].isIntersecting), {
      root: ref.current!.closest('.body'),
      rootMargin: '700px 0px',
    });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  return [ref, near] as const;
}
type Shared = Omit<LineProps, 'r' | 'k' | 'picked' | 'star' | 'live' | 'near'>;
const same = (a: Row[], b: Row[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const Chunk = memo(
  function Chunk({
    rows,
    at,
    first,
    shared,
    picked,
    starred,
    live,
  }: {
    rows: Row[];
    at: string;
    first: boolean;
    shared: Shared;
    picked: ReadonlySet<string>;
    starred: ReadonlySet<string>;
    live: ReadonlySet<string>;
  }) {
    const [ref, near] = useNear(first);
    return (
      <div ref={ref} role="rowgroup" className="list-chunk" style={{ height: rows.length * HIGH }}>
        {rows.map(r => (
          <Line
            key={r.d.id}
            r={r}
            k={`${at} ${r.d.id}`}
            {...shared}
            near={near}
            picked={picked.has(r.d.id)}
            star={starred.has(r.d.id)}
            live={live.has(r.d.id)}
          />
        ))}
      </div>
    );
  },
  (a, b) =>
    a.at === b.at &&
    a.first === b.first &&
    a.shared === b.shared &&
    a.starred === b.starred &&
    a.live === b.live &&
    a.picked === b.picked &&
    same(a.rows, b.rows),
);

export function Table({
  sections,
  cols: ids,
  fit,
  real,
  about,
  sort,
  picked,
  starred,
  live,
  folded,
  everyone,
  on,
}: Props) {
  const box = useRef<HTMLDivElement>(null),
    head = useRef<HTMLDivElement>(null),
    [wide, setWide] = useState(1200),
    [active, setActive] = useState(''),
    anchor = useRef('');
  useLayoutEffect(() => {
    const el = box.current!,
      ro = new ResizeObserver(() => setWide(el.clientWidth));
    setWide(el.clientWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const small = wide < 620,
    acts = small ? 44 : 176,
    desc = ids.includes('desc');
  const cols = useMemo(() => {
    const want = ids.map(c => columnOf.get(c)).filter(c => c !== undefined);
    if (!fit && !small) return want;
    let left = wide - 40 - acts - (small ? 190 : 250);
    return want.filter(c => {
      if (left < c.width) return false;
      left -= c.width;
      return true;
    });
  }, [ids, fit, small, wide, acts]);
  const shared = useMemo<Shared>(() => ({ cols, desc, real, about }), [cols, desc, real, about]);
  const style = {
    '--list-cols': `40px minmax(${small ? 150 : 230}px, 1fr) ${cols.map(c => `${c.width}px`).join(' ')} ${acts}px`,
    '--list-min': `${cols.reduce((n, c) => n + c.width, 40 + acts + (small ? 150 : 230))}px`,
  } as CSSProperties;

  /* Every line in the order it is shown, for the keyboard and for ranges. A device with two tags is there twice. */
  const lines = useMemo(
    () =>
      sections.flatMap((s, i): { k: string; s: Section; r?: Row }[] => [
        ...(s.title ? [{ k: `s${i}`, s }] : []),
        ...(folded[s.key] && s.title ? [] : s.rows.map(r => ({ k: `s${i} ${r.d.id}`, s, r }))),
      ]),
    [sections, folded],
  );
  const place = useMemo(() => new Map(lines.map((l, i) => [l.k, i])), [lines]),
    focus = place.has(active) ? active : (lines[0]?.k ?? '');
  const elOf = (k: string) => box.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(k)}"]`);
  // One line takes part in the tab order. Set by hand, so moving does not draw every row again.
  useEffect(() => {
    const el = elOf(focus);
    if (el) el.tabIndex = 0;
    return () => {
      if (el) el.tabIndex = -1;
    };
  }, [focus, lines, cols]);
  const move = (k: string) => {
    setActive(k);
    const el = elOf(k);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  };
  const range = (a: string, b: string) => {
    const [i, j] = [place.get(a) ?? 0, place.get(b) ?? 0].sort((x, y) => x - y);
    return lines.slice(i, j + 1).flatMap(l => (l.r ? [l.r.d.id] : []));
  };
  const lineOf = (t: EventTarget) => {
    const el = (t as Element).closest?.('[data-key]'),
      l = el && lines[place.get(el.getAttribute('data-key')!) ?? -1];
    return l ? { el, l } : undefined;
  };

  const click = (e: React.MouseEvent) => {
    const hit = lineOf(e.target);
    if (!hit) return;
    const { l } = hit,
      btn = (e.target as Element).closest('[data-act]'),
      act = btn?.getAttribute('data-act');
    setActive(l.k);
    if (!l.r) {
      if (act === 'menu') on.sectionMenu(l.s, center(btn!));
      else on.fold([l.s.key], !folded[l.s.key]);
      return;
    }
    const r = l.r,
      id = r.d.id;
    if (act === 'pick') {
      const set = !picked.has(id);
      on.pick(e.shiftKey && place.has(anchor.current) ? range(anchor.current, l.k) : [id], set);
      anchor.current = l.k;
      return;
    }
    if (act === 'star') return on.star(r);
    if (act === 'menu') return on.menu(r, center(btn!));
    if (act === 'sessions' || act === 'help' || act === 'messages') return on.mark(r, act);
    if (!act && getSelection()?.toString() && !(e.target as Element).closest('a')) return; // the click ended a text selection
    if (e.metaKey || e.ctrlKey) {
      if ((e.target as Element).closest('a')) return;
    }
    e.preventDefault();
    on.open(r, act ?? 'overview', e.shiftKey || e.metaKey || e.ctrlKey);
  };
  const keys = (e: React.KeyboardEvent) => {
    const hit = lineOf(e.target);
    if (!hit) return;
    const { l } = hit,
      i = place.get(l.k)!,
      mod = e.metaKey || e.ctrlKey;
    let to = -1;
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      return l.r ? on.menu(l.r, center(hit.el!)) : on.sectionMenu(l.s, center(hit.el!));
    }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      return on.pick(everyone, true);
    }
    if (mod || e.altKey) return;
    switch (e.key) {
      case 'ArrowDown':
        to = i + 1;
        break;
      case 'ArrowUp':
        to = i - 1;
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = lines.length - 1;
        break;
      case 'PageDown':
        to = Math.min(lines.length - 1, i + 10);
        break;
      case 'PageUp':
        to = Math.max(0, i - 10);
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (!l.s.title) return;
        e.preventDefault();
        const shut = e.key === 'ArrowLeft';
        if (shut && l.r) return move(`s${sections.indexOf(l.s)}`);
        if (!l.r && !!folded[l.s.key] !== shut) on.fold([l.s.key], shut);
        return;
      }
      case 'Enter':
        e.preventDefault();
        if (l.r) on.open(l.r, 'overview', e.shiftKey);
        else on.fold([l.s.key], !folded[l.s.key]);
        return;
      case ' ':
        e.preventDefault();
        if (l.r) {
          on.pick([l.r.d.id], !picked.has(l.r.d.id));
          anchor.current = l.k;
        } else on.fold([l.s.key], !folded[l.s.key]);
        return;
      default:
        return;
    }
    e.preventDefault();
    const next = lines[to];
    if (!next) return;
    if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))
      on.pick(
        [l.r?.d.id, next.r?.d.id].filter(x => x !== undefined),
        true,
      );
    move(next.k);
  };
  const menu = (e: React.MouseEvent) => {
    const hit = lineOf(e.target);
    if (!hit || e.shiftKey) return;
    e.preventDefault();
    setActive(hit.l.k);
    const at = { x: e.clientX, y: e.clientY };
    hit.l.r ? on.menu(hit.l.r, at) : on.sectionMenu(hit.l.s, at);
  };
  const middle = (e: React.MouseEvent) => {
    const hit = lineOf(e.target);
    if (e.button === 1 && hit?.l.r && !(e.target as Element).closest('a')) {
      e.preventDefault();
      on.open(hit.l.r, 'overview', true);
    }
  };

  let drawn = 0;
  return (
    <div className="panel flush list-table" style={style}>
      <div className="list-head" ref={head}>
        <div className="list-line" aria-hidden={false}>
          <span className="list-check">
            <PickAll everyone={everyone} picked={picked} pick={on.pick} />
          </span>
          <Head label="Device" n={2} sort={sort} />
          {cols.map(c => (
            <Head key={c.id} label={c.short ?? c.label} title={c.hint ?? c.label} n={c.sort} sort={sort} />
          ))}
          <span />
        </div>
      </div>
      <div
        className="list-body"
        ref={box}
        role="treegrid"
        aria-label="Devices"
        aria-multiselectable
        aria-rowcount={lines.length}
        onScroll={e => {
          head.current!.scrollLeft = e.currentTarget.scrollLeft;
        }}
        onClick={click}
        onKeyDown={keys}
        onContextMenu={menu}
        onAuxClick={middle}
      >
        {sections.map((s, i) => {
          const shut = !!s.title && !!folded[s.key],
            up = s.rows.reduce((n, r) => n + (r.d.online || r.n.mtype === 3 ? 1 : 0), 0),
            chunks: Row[][] = [];
          if (!shut) for (let x = 0; x < s.rows.length; x += CHUNK) chunks.push(s.rows.slice(x, x + CHUNK));
          return (
            <div key={s.key || i} role="presentation">
              {s.title && (
                <div
                  role="row"
                  data-key={`s${i}`}
                  aria-level={1}
                  aria-expanded={!shut}
                  tabIndex={-1}
                  className="list-section"
                >
                  <div role="gridcell">
                    <span className="fold">
                      <ChevronDown size={14} aria-hidden style={{ rotate: shut ? '-90deg' : undefined }} />
                      <b className="clip">{s.title}</b>
                    </span>
                    {s.note && <span className="muted list-note">{s.note}</span>}
                    <span className="muted num">
                      {s.rows.length ? `${up} of ${s.rows.length} online` : 'No devices yet'}
                    </span>
                    <span className="grow" />
                    <Act act="menu" label={`Actions for ${s.title}`}>
                      <MoreHorizontal size={16} />
                    </Act>
                  </div>
                </div>
              )}
              {chunks.map((rows, c) => (
                <Chunk
                  key={c}
                  rows={rows}
                  at={`s${i}`}
                  first={drawn++ === 0}
                  shared={shared}
                  picked={picked}
                  starred={starred}
                  live={live}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
/** Takes the devices that can be seen. Those in folded sections stay out. */
export function PickAll({
  everyone,
  picked,
  pick,
}: {
  everyone: string[];
  picked: ReadonlySet<string>;
  pick: TableEvents['pick'];
}) {
  const box = useRef<HTMLInputElement>(null),
    chosen = everyone.reduce((n, id) => n + (picked.has(id) ? 1 : 0), 0);
  useEffect(() => {
    if (box.current) box.current.indeterminate = chosen > 0 && chosen < everyone.length;
  }, [chosen, everyone.length]);
  return (
    <input
      ref={box}
      type="checkbox"
      aria-label="Select all"
      disabled={!everyone.length}
      checked={chosen > 0 && chosen === everyone.length}
      onChange={e => pick(everyone, e.target.checked)}
    />
  );
}
function Head({ label, title, n, sort }: { label: string; title?: string; n?: number; sort: number }) {
  if (n === undefined)
    return (
      <span className="clip" title={title}>
        {label}
      </span>
    );
  return (
    <button
      type="button"
      className="clip"
      title={`Sort by ${(title ?? label).toLowerCase()}`}
      aria-pressed={sort === n}
      onClick={() => setSort(n)}
    >
      {label}
      {sort === n && <ArrowDown size={12} aria-hidden />}
    </button>
  );
}
