import { memo, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, MoreHorizontal, Star } from 'lucide-react';
import { IconButton, Status } from '../../ui/kit.tsx';
import type { Row } from './api.ts';
import { nameOf } from './columns.tsx';
import type { Section } from './sections.ts';
import { Battery, Marks, PickAll, useNear, type TableEvents } from './table.tsx';
import { DeviceIcon } from '../brand/device.tsx';
import type { Problems } from '../health/problems.ts';

type On = Pick<TableEvents, 'open' | 'mark' | 'menu' | 'pick' | 'star' | 'fold' | 'sectionMenu'>;
const Card = memo(function Card({
  r,
  real,
  picked,
  star,
  live,
  near,
  bad,
  on,
}: {
  r: Row;
  real: boolean;
  picked: boolean;
  star: boolean;
  live: boolean;
  near: boolean;
  /** The worst of its problems. */
  bad?: string;
  on: On;
}) {
  const name = nameOf(r, real);
  if (!near)
    return (
      <div role="listitem" className="card list-card">
        <span className="list-far">
          {name} {r.d.desc}
        </span>
      </div>
    );
  return (
    <div
      role="listitem"
      className={`card list-card ${picked ? 'picked' : ''} ${r.d.online || r.n.mtype === 3 ? '' : 'dim'}`}
      onContextMenu={e => {
        if (e.shiftKey) return;
        e.preventDefault();
        on.menu(r, { x: e.clientX, y: e.clientY });
      }}
      onClick={e => {
        const act = (e.target as Element).closest('[data-act]')?.getAttribute('data-act');
        if (act) return on.mark(r, act as 'sessions');
        if ((e.target as Element).closest('button, input')) return;
        if ((e.metaKey || e.ctrlKey) && (e.target as Element).closest('a')) return;
        e.preventDefault();
        on.open(r, 'overview', e.shiftKey || e.metaKey || e.ctrlKey);
      }}
      onAuxClick={e => {
        if (e.button === 1 && !(e.target as Element).closest('a')) on.open(r, 'overview', true);
      }}
    >
      <input
        type="checkbox"
        aria-label={`Select ${name}`}
        checked={picked}
        onChange={e => on.pick([r.d.id], e.target.checked)}
      />
      <Status d={r.d} />
      <DeviceIcon d={r.d} />
      <div>
        <a className="clip" href={`#device-${r.d.id}-overview`}>
          <b>{name}</b>
        </a>
        <small className={`clip ${bad ? 'list-warn' : ''}`}>{bad ?? r.d.desc}</small>
      </div>
      <Marks r={r} live={live} short />
      <Battery n={r.n} />
      {star && <Star size={14} className="list-starred" aria-label="Starred" />}
      <IconButton
        icon={MoreHorizontal}
        label={`More for ${name}`}
        onClick={e => {
          const b = e.currentTarget.getBoundingClientRect();
          on.menu(r, { x: b.left, y: b.bottom + 4 });
        }}
      />
    </div>
  );
});
interface Props {
  real: boolean;
  picked: ReadonlySet<string>;
  starred: ReadonlySet<string>;
  live: ReadonlySet<string>;
  problems: Problems;
  on: On;
}
const HIGH = 56,
  GAP = 8;
/** A few lines of cards. They are only drawn fully near the part in view, like the rows of the table. */
function Block({
  rows,
  wide,
  first,
  real,
  picked,
  starred,
  live,
  problems,
  on,
}: Props & { rows: Row[]; wide: number; first: boolean }) {
  const [ref, near] = useNear(first),
    lines = Math.ceil(rows.length / wide);
  return (
    <div
      ref={ref}
      role="presentation"
      className="cards"
      style={{ height: lines * (HIGH + GAP) - GAP, gridTemplateColumns: `repeat(${wide}, minmax(0, 1fr))` }}
    >
      {rows.map(r => (
        <Card
          key={r.d.id}
          r={r}
          real={real}
          picked={picked.has(r.d.id)}
          star={starred.has(r.d.id)}
          live={live.has(r.d.id)}
          near={near}
          bad={problems.of(r.d.id)[0]?.text}
          on={on}
        />
      ))}
    </div>
  );
}
export function Cards({
  sections,
  folded,
  everyone,
  ...rest
}: Props & { sections: Section[]; folded: Record<string, true>; everyone: string[] }) {
  const box = useRef<HTMLDivElement>(null),
    [wide, setWide] = useState(4),
    { on, picked } = rest;
  let drawn = 0;
  useLayoutEffect(() => {
    const el = box.current!,
      look = () => setWide(Math.max(1, Math.floor((el.clientWidth + GAP) / (250 + GAP)))),
      ro = new ResizeObserver(look);
    look();
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="list-cards">
      <label className="list-all">
        <PickAll everyone={everyone} picked={picked} pick={on.pick} />
        <span className="muted" aria-hidden>
          Select all
        </span>
      </label>
      {sections.map((s, i) => {
        const shut = !!s.title && !!folded[s.key],
          up = s.rows.reduce((n, r) => n + (r.d.online || r.n.mtype === 3 ? 1 : 0), 0),
          size = wide * 10,
          blocks: Row[][] = [];
        if (!shut) for (let x = 0; x < s.rows.length; x += size) blocks.push(s.rows.slice(x, x + size));
        return (
          <section key={s.key || i} className="block" aria-label={s.title || 'Devices'}>
            {s.title && (
              <h2
                className="list-cardhead"
                onContextMenu={e => {
                  if (e.shiftKey) return;
                  e.preventDefault();
                  on.sectionMenu(s, { x: e.clientX, y: e.clientY });
                }}
              >
                <button type="button" className="fold" aria-expanded={!shut} onClick={() => on.fold([s.key], !shut)}>
                  <ChevronDown size={14} aria-hidden style={{ rotate: shut ? '-90deg' : undefined }} />
                  <span className="clip">{s.title}</span>
                </button>
                {s.note && <span className="muted">{s.note}</span>}
                <span className="muted num">
                  {s.rows.length ? `${up} of ${s.rows.length} online` : 'No devices yet'}
                </span>
                <IconButton
                  icon={MoreHorizontal}
                  label={`Actions for ${s.title}`}
                  onClick={e => {
                    const b = e.currentTarget.getBoundingClientRect();
                    on.sectionMenu(s, { x: b.left, y: b.bottom + 4 });
                  }}
                />
              </h2>
            )}
            {blocks.length > 0 && (
              <div role="list" className="list-blocks">
                {blocks.map((rows, b) => (
                  <Block key={b} rows={rows} wide={wide} first={drawn++ < 3} {...rest} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
