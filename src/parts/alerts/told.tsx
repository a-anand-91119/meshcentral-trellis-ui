import { useRef, useState, type ReactNode } from 'react';
import { savePrefs } from '../../live/prefs.ts';
import { closeDialog, toast } from '../../store.ts';
import { Button, Dialog, Panel, Segmented, Tag } from '../../ui/kit.tsx';
import { BIT, eventWords, sends, type EventId, type Place, type WayId } from './api.ts';
import { alerts } from './index.ts';

export interface Column {
  way: WayId;
  name: string;
  ready: boolean;
}
const events: EventId[] = ['on', 'off', 'help', 'amt'],
  WIDE = '*';
const eventsOf = (way: WayId) => events.filter(e => BIT[way][e] || (way === 'web' && e === 'help'));

/** Saves one after the other. A box shows the new state while its change is on the way, and falls back to the server's when that fails. */
function useSaver() {
  const [want, setWant] = useState<Record<string, number>>({}),
    [state, setState] = useState<'' | 'saving' | 'saved' | 'failed'>(''),
    next = useRef(new Map<string, { bits: number; run: (bits: number) => Promise<unknown> }>()),
    busy = useRef(false);
  const work = async () => {
    if (busy.current) return;
    busy.current = true;
    let bad = '';
    setState('saving');
    for (let job = [...next.current][0]; job; job = [...next.current][0]) {
      const [key, { bits, run }] = job;
      next.current.delete(key);
      try {
        await run(bits);
      } catch (e) {
        bad = (e as Error).message;
      }
      if (!next.current.has(key)) setWant(({ [key]: _, ...rest }) => rest);
    }
    busy.current = false;
    setState(bad ? 'failed' : 'saved');
    if (bad) toast(bad, 'bad');
  };
  return {
    want,
    state,
    save: (key: string, bits: number, run: (bits: number) => Promise<unknown>) => {
      next.current.set(key, { bits, run });
      setWant(w => ({ ...w, [key]: bits }));
      void work();
    },
  };
}

export function Told({
  places,
  columns,
  wide,
  locked,
  action,
}: {
  places: Place[];
  columns: Column[];
  wide: number;
  locked: boolean;
  action: ReactNode;
}) {
  const { want, state, save } = useSaver(),
    [one, setOne] = useState<WayId>('web'),
    all = want[WIDE] ?? wide,
    bitsOf = (p: Place) => want[p.key] ?? p.bits,
    groups = places.filter(p => !p.device),
    singles = places.filter(p => p.device);
  const set = (p: Place, bit: number, on: boolean) =>
      save(p.key, on ? bitsOf(p) | bit : bitsOf(p) & ~bit, bits => alerts.save(p.on, bits)),
    setWide = (bit: number, on: boolean) =>
      save(WIDE, on ? all | bit : all & ~bit, bits => savePrefs({ notifications: String(bits) }));
  const cells = (draw: (way: WayId, e: EventId, label: string) => ReactNode) =>
    columns.flatMap(c =>
      eventsOf(c.way).map((e, i) => (
        <td key={c.way + e} data-way={c.way} data-event={eventWords[e]} className={i ? '' : 'first'}>
          {draw(c.way, e, `${eventWords[e]}, ${c.name.toLowerCase()}`)}
        </td>
      )),
    );
  const none = (
      <span className="muted" title="The server does not send this" aria-label="Not available">
        -
      </span>
    ),
    always = (
      <small className="muted" title="Always shown while this interface is open">
        Always
      </small>
    );
  const fixed = (label: string, why: string) => (
    <input type="checkbox" checked disabled readOnly aria-label={`${label}. ${why}`} title={why} />
  );
  const everywhere = (way: WayId, e: EventId, label: string) => {
    if (way === 'web')
      return e === 'help' ? (
        always
      ) : (
        <input
          type="checkbox"
          aria-label={`${label}, every device`}
          checked={!!(all & BIT.web[e]!)}
          disabled={locked}
          onChange={x => setWide(BIT.web[e]!, x.target.checked)}
        />
      );
    const bit = BIT[way][e]!,
      list = groups.filter(g => sends(g.kind, way, e)),
      on = list.filter(g => bitsOf(g) & bit).length;
    if (!list.length) return none;
    return (
      <input
        type="checkbox"
        aria-label={`${label}, every device group`}
        ref={x => {
          if (x) x.indeterminate = on > 0 && on < list.length;
        }}
        checked={on === list.length}
        disabled={locked}
        onChange={() => {
          const yes = on < list.length;
          list.filter(g => !(bitsOf(g) & bit) === yes).forEach(g => set(g, bit, yes));
        }}
      />
    );
  };
  const cell = (p: Place) => (way: WayId, e: EventId, name: string) => {
    const label = `${name}, ${p.name}`;
    if (way === 'web' && e === 'help') return p.kind === undefined || p.kind === 2 ? always : none;
    if (!sends(p.kind, way, e)) return none;
    const bit = BIT[way][e]!;
    if (way === 'web' && all & bit) return fixed(label, 'On for every device');
    if (way === 'web' && e === 'amt')
      return (
        <span
          className="muted"
          title="Only for all devices together, in the first row"
          aria-label="Only for all devices together"
        >
          -
        </span>
      );
    const above = p.device && places.find(g => g.key === p.group);
    if (above && bitsOf(above) & bit) return fixed(label, `On for ${above.name}`);
    return (
      <input
        type="checkbox"
        aria-label={label}
        checked={!!(bitsOf(p) & bit)}
        disabled={locked}
        onChange={x => set(p, bit, x.target.checked)}
      />
    );
  };
  const row = (p: Place) => (
    <tr key={p.key}>
      <th scope="row">
        <span className="alerts-row">
          {p.href ? <a href={p.href}>{p.name}</a> : p.name}
          {p.key in want && <span className="spinner small" aria-hidden />}
        </span>
        {p.kind === 1 && !p.device && <small>Intel AMT only, no agent</small>}
        {p.device && p.groupName && <small>In {p.groupName}</small>}
        {p.device && bitsOf(p) > 0 && !locked && (
          <button
            type="button"
            className="textlink alerts-clear"
            onClick={() => save(p.key, 0, bits => alerts.save(p.on, bits))}
            aria-label={`Clear the settings of ${p.name}`}
          >
            Clear
          </button>
        )}
      </th>
      {p.missing ? (
        <td colSpan={99} className="muted alerts-gone">
          It has settings of its own, but{' '}
          {p.name.includes('page') ? 'they can only be changed while it is in the list.' : 'nothing is sent about it.'}
        </td>
      ) : (
        cells(cell(p))
      )}
    </tr>
  );
  return (
    <Panel
      title="What I am told about"
      flush
      action={
        <div className="row">
          <span role="status" className="muted alerts-state">
            {state === 'saving' ? (
              <>
                <span className="spinner small" aria-hidden /> Saving
              </>
            ) : state === 'saved' ? (
              'Saved'
            ) : (
              ''
            )}
          </span>
          {action}
        </div>
      }
    >
      <div className="alerts-told">
        {columns.length > 1 && (
          <div className="alerts-pick">
            <Segmented<WayId>
              label="Way"
              value={one}
              onChange={setOne}
              options={columns.map(c => ({ id: c.way, label: c.name }))}
            />
          </div>
        )}
        <div className="scroll">
          <table className={`alerts-table one-${columns.some(c => c.way === one) ? one : 'web'}`}>
            <thead>
              <tr className="alerts-names">
                <td />
                {columns.map(c => (
                  <th key={c.way} scope="colgroup" colSpan={eventsOf(c.way).length} data-way={c.way} className="first">
                    {c.name}
                    {!c.ready && <Tag tone="warn">Not ready</Tag>}
                  </th>
                ))}
              </tr>
              <tr>
                <td>Tell me when a device</td>
                {columns.flatMap(c =>
                  eventsOf(c.way).map((e, i) => (
                    <th key={c.way + e} scope="col" data-way={c.way} className={i ? '' : 'first'}>
                      {eventWords[e]}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              <tr className="alerts-all">
                <th scope="row">
                  All devices{WIDE in want && <span className="spinner small" aria-hidden />}
                  <small data-way="web">
                    {columns.length > 1 && <span className="alerts-for">In the browser: </span>}also in groups that are
                    added later
                  </small>
                  {columns.length > 1 && (
                    <small data-way="mail">
                      <span className="alerts-for">
                        {columns
                          .slice(1)
                          .map(c => c.name)
                          .join(' and ')}
                        :{' '}
                      </span>
                      every group below, not later ones
                    </small>
                  )}
                </th>
                {cells(everywhere)}
              </tr>
              {groups.map(row)}
              {singles.length > 0 && (
                <tr className="alerts-head">
                  <td colSpan={99}>Single devices, on top of their group</td>
                </tr>
              )}
              {singles.map(row)}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

export function PickDevice({
  taken,
  onPick,
}: {
  taken: string[];
  onPick: (d: { id: string; name: string; group: string }) => void;
}) {
  const [q, setQ] = useState(''),
    all = alerts.devices().filter(d => !taken.includes(d.id)),
    words = q.toLowerCase().trim(),
    hits = all.filter(d => `${d.name} ${d.group}`.toLowerCase().includes(words));
  return (
    <Dialog title="Alerts for one device">
      <p className="muted">It gets a line of its own in the table. What is on for its group counts for it anyway.</p>
      <input
        type="search"
        aria-label="Search devices"
        placeholder="Search devices"
        value={q}
        onChange={e => setQ(e.target.value)}
      />
      <div className="alerts-devices">
        {hits.slice(0, 100).map(d => (
          <Button
            key={d.id}
            kind="quiet"
            onClick={() => {
              onPick(d);
              closeDialog();
            }}
          >
            <span>{d.name}</span>
            <small>{d.group}</small>
          </Button>
        ))}
        {!hits.length && (
          <p className="muted">{all.length ? 'No device matches.' : 'There is no other device to choose.'}</p>
        )}
        {hits.length > 100 && <p className="muted">{hits.length - 100} more. Type to narrow the list.</p>}
      </div>
    </Dialog>
  );
}
