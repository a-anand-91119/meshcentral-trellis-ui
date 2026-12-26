import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ExternalLink, MoreHorizontal, X } from 'lucide-react';
import type { Device } from '../../data/types.ts';
import { ago, plural, since } from '../../format.ts';
import { useRaw } from '../../live/core.ts';
import { openDevice } from '../../store.ts';
import { Button, IconButton, Menu, OsIcon, Status, type Item } from '../../ui/kit.tsx';
import { report } from '../../ui/soon.tsx';
import { bulkItems } from '../device/actions.tsx';
import { list } from '../list/index.ts';

/** `under` takes the place of the columns that do not fit on a phone. */
export const Name = ({ d, view = 'overview', under }: { d: Device; view?: string; under?: string }) => (
  <div className="health-name">
    <Status d={d} />
    <OsIcon os={d.os} />
    <div>
      <a href={`#device-${d.id}-${view}`} className="clip">
        {d.name}
      </a>
      {under && <small className="health-under">{under}</small>}
    </div>
  </div>
);
export const seen = (d: Device) => {
  if (d.online) return 'Online';
  const m = since(d);
  return isFinite(m) && (m > 0 || d.seenAt) ? ago(m) : 'Offline';
};

/** What can be done with the chosen devices. The first few are buttons. */
export function Bulk({ ids, clear, view }: { ids: string[]; clear: () => void; view?: string }) {
  const items = bulkItems(ids),
    first = innerWidth < 620 ? [] : items.slice(0, 3),
    rest: Item[] = [
      ...(ids.length === 1
        ? [
            {
              label: view === 'software' ? 'Open its software' : 'Open',
              icon: ExternalLink,
              run: () => openDevice(ids[0], view),
            },
            'line' as const,
          ]
        : []),
      ...items.slice(first.length),
    ];
  if (!ids.length) return null;
  return (
    <div className="bulk" role="region" aria-label="Actions for the chosen devices">
      <b className="num">{ids.length} selected</b>
      {first.map(
        i =>
          typeof i === 'object' &&
          'label' in i && (
            <Button key={i.label} kind="quiet" disabled={i.disabled} onClick={i.run}>
              {i.label}
            </Button>
          ),
      )}
      <Menu className="btn quiet icon" label="More actions" align="right" items={rest}>
        <MoreHorizontal size={16} />
      </Menu>
      <IconButton icon={X} label="Clear selection" onClick={clear} />
    </div>
  );
}
/** Some servers hand out the device list in pages. Nothing is known about the devices of the other pages, so that is said. */
export function Pages() {
  const page = useRaw(() => list.page()),
    [busy, setBusy] = useState(false);
  if (!page || (page.total <= page.limit && !page.filter)) return null;
  const { total, skip, limit, filter } = page,
    to = (at: number, words = filter) => {
      setBusy(true);
      void report(list.load({ skip: at, filter: words })).finally(() => setBusy(false));
    };
  return (
    <div className="health-pages" role="note" aria-busy={busy}>
      <div>
        <b>
          {total ? `Devices ${skip + 1} to ${Math.min(total, skip + limit)} of ${total}` : 'No devices'}
          {filter && ` found with “${filter}”`}
        </b>
        <small>This server hands out its devices in pages. This page only knows about these.</small>
      </div>
      {filter && (
        <Button disabled={busy} onClick={() => to(0, '')}>
          All devices
        </Button>
      )}
      <IconButton
        icon={ChevronLeft}
        label="Previous devices"
        disabled={busy || !skip}
        onClick={() => to(Math.max(0, skip - limit))}
      />
      <IconButton
        icon={ChevronRight}
        label="Next devices"
        disabled={busy || skip + limit >= total}
        onClick={() => to(skip + limit)}
      />
    </div>
  );
}
export const Progress = ({
  done,
  total,
  text,
  children,
}: {
  done: number;
  total: number;
  text: string;
  children?: ReactNode;
}) => (
  <div className="health-progress">
    <div>
      <span role="status">{text}</span>
      <div
        className="track"
        role="progressbar"
        aria-label={text}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
    {children}
  </div>
);
/** A column header that sorts. */
export function Head({
  id,
  sort,
  set,
  children,
  className,
}: {
  id: string;
  sort: { by: string; up: boolean };
  set: (s: { by: string; up: boolean }) => void;
  children: ReactNode;
  className?: string;
}) {
  const on = sort.by === id;
  return (
    <th className={className} aria-sort={on ? (sort.up ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => set({ by: id, up: on ? !sort.up : true })}>
        {children}
        {on && (sort.up ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />)}
      </button>
    </th>
  );
}
export const devices = (n: number) => plural(n, 'device');
