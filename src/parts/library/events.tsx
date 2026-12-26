import { useEffect, useState } from 'react';
import { Download, Filter, Plus, ScrollText } from 'lucide-react';
import { backend } from '../../backend.ts';
import type { LogEvent } from '../../data/types.ts';
import { ago, dateTimeExact, plural, since } from '../../format.ts';
import { LIVE } from '../../mode.ts';
import { openDialog, useStore } from '../../store.ts';
import { Button, Dialog, Empty, Facts, Field, Menu, PageHead, Panel, saveText, Select, Tag } from '../../ui/kit.tsx';
import { library, csv } from './index.ts';
import { toEvent, nodeId, userKey } from '../../live/map.ts';
import { raw } from '../../live/core.ts';
import type { Msg } from '../../live/api.ts';
const eventKind: Record<string, string> = {
  agent: 'Agent',
  relay: 'Session',
  manual: 'Manual entry',
  command: 'Command',
  upload: 'File transfer',
  change: 'Change',
  remove: 'Removal',
  account: 'Account',
};
const filters: Record<string, string> = {
  'All events': '',
  Agent: 'agentlog',
  Sessions: 'relaylog',
  Manual: 'manual',
  Commands: 'runcommands',
  Uploads: 'batchupload',
  Changes: 'changenode',
  Removals: 'removenode',
};
export function EventList({
  device,
  user,
  limit,
  tools,
}: {
  device?: string;
  user?: string;
  limit?: number;
  tools?: boolean;
}) {
  const { events, devices, people } = useStore(s => s),
    [kind, setKind] = useState('All events'),
    [max, setMax] = useState('Last 100'),
    [loaded, setLoaded] = useState<Msg[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [q, setQ] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!LIVE) return;
    let active = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const userid =
      user &&
      (raw.users.find(u => userKey(u._id) === user)?._id ?? (userKey(raw.me._id) === user ? raw.me._id : undefined));
    if (user && !userid) {
      setLoaded([]);
      setError('This person is not in the list of users.');
      return;
    }
    const load = async () => {
      setBusy(true);
      try {
        const rows = await library.events({
          ...(device ? { nodeid: nodeId(device) } : {}),
          ...(userid ? { userid } : {}),
          ...(max === 'No limit' ? {} : { limit: limit ?? Number(max.slice(5)) }),
          ...(filters[kind] ? { filter: filters[kind] } : {}),
        });
        if (active) {
          setLoaded(rows);
          setError('');
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setBusy(false);
      }
    };
    // One request at a time, and a busy server cannot keep pushing the next one back. The whole list is loaded again less often.
    let running = load();
    const wait = max === 'No limit' ? 5000 : 600;
    const off = library.subscribe(e => {
      if (
        timer ||
        e?.nolog ||
        (device && e?.nodeid !== nodeId(device)) ||
        (userid && e?.userid !== userid && e?.account?._id !== userid)
      )
        return;
      timer = setTimeout(() => {
        timer = undefined;
        running = running.then(load);
      }, wait);
    });
    return () => {
      active = false;
      off();
      clearTimeout(timer);
    };
  }, [device, user, max, limit, kind]);
  const mapped: { event: LogEvent; original?: Msg }[] = LIVE
    ? loaded.flatMap(original => {
        const event = toEvent(original);
        return event ? [{ event, original }] : [];
      })
    : events.filter(e => (!device || e.device === device) && (!user || e.user === user)).map(event => ({ event }));
  const sampleKinds: Record<string, string> = {
    Agent: 'agent',
    Sessions: 'relay',
    Manual: 'manual',
    Commands: 'command',
    Uploads: 'upload',
    Changes: 'change',
    Removals: 'remove',
  };
  const list = mapped
    .filter(
      ({ event: e }) =>
        (LIVE || !sampleKinds[kind] || e.kind === sampleKinds[kind]) &&
        (!q || e.text.toLowerCase().includes(q.toLowerCase())) &&
        (!from || (e.at ?? Date.now() - e.min * 60000) >= +new Date(from + 'T00:00')) &&
        (!to || (e.at ?? Date.now() - e.min * 60000) <= +new Date(to + 'T23:59:59.999')),
    )
    .slice(0, limit ?? (max === 'No limit' ? undefined : Number(max.slice(5))));
  const name = (id?: string) => devices.find(d => d.id === id)?.name ?? id ?? '',
    who = (id?: string) => people.find(p => p.id === id)?.name ?? id ?? '',
    when = (e: LogEvent) => (e.at ? dateTimeExact(e.at) : ago(e.min));
  return (
    <div className="library-events">
      {tools && (
        <>
          <div className="library-event-summary">
            <Button
              className="library-filter-toggle"
              icon={Filter}
              on={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              Filters and export
            </Button>
            <span className="muted">{plural(list.length, 'event')}</span>
          </div>
          <div className={`library-tools library-event-controls ${expanded ? 'expanded' : ''}`}>
            <input
              type="search"
              placeholder="Filter event text"
              aria-label="Filter event text"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
            <Select label="Event type" value={kind} onChange={setKind} options={Object.keys(filters)} />
            <Select
              label="Limit"
              value={max}
              onChange={setMax}
              options={['Last 60', 'Last 100', 'Last 120', 'Last 250', 'Last 500', 'Last 1000', 'No limit']}
            />
            <label className="library-date">
              From <input type="date" value={from} onChange={e => setFrom(e.target.value)} />
            </label>
            <label className="library-date">
              To <input type="date" value={to} onChange={e => setTo(e.target.value)} />
            </label>
            {device && (
              <Button icon={Plus} onClick={() => openDialog(<LogDialog device={device} />)}>
                Add entry
              </Button>
            )}
            <Menu
              label="Download these events"
              items={[
                {
                  label: 'Spreadsheet (CSV)',
                  run: () =>
                    saveText(
                      'events.csv',
                      csv([
                        ['Time', 'Type', 'Action', 'User', 'Device', 'Event'],
                        ...list.map(({ event: e, original: o }) => [
                          when(e),
                          o?.etype ?? e.kind,
                          o?.action ?? '',
                          who(e.user),
                          name(e.device),
                          e.text,
                        ]),
                      ]),
                    ),
                },
                {
                  label: 'Everything recorded (JSON)',
                  run: () =>
                    saveText(
                      'events.json',
                      JSON.stringify(
                        list.map(x => x.original ?? x.event),
                        null,
                        2,
                      ),
                    ),
                },
              ]}
            >
              <Download size={15} aria-hidden />
              Download
            </Menu>
            <span className="muted library-count">{plural(list.length, 'event')}</span>
          </div>
        </>
      )}
      {error && (
        <p className="failed" role="alert">
          {error}
        </p>
      )}
      {busy && !loaded.length && (
        <p className="library-note" role="status">
          Loading events…
        </p>
      )}
      {tools && LIVE && (q || from || to) && max !== 'No limit' && loaded.length >= Number(max.slice(5)) && (
        <p className="library-note">
          Searched the {max.toLowerCase()} events. Choose a higher limit to look further back.
        </p>
      )}
      {list.length ? (
        <table className="events">
          <tbody>
            {list.map(({ event: e, original: o }) => (
              <tr key={e.id}>
                <td className="num muted when" title={when(e)}>
                  {ago(since(e))}
                </td>
                <td className="hide-s">
                  <Tag>{eventKind[e.kind]}</Tag>
                </td>
                <td>
                  {!device && e.device && <a href={`#device-${e.device}-overview`}>{name(e.device)}</a>}
                  <button
                    className="btn quiet"
                    type="button"
                    onClick={() =>
                      openDialog(
                        <Dialog title="Event details">
                          <p>{e.text}</p>
                          <Facts
                            rows={[
                              ['When', when(e)],
                              ['Type', eventKind[e.kind]],
                              ['Person', who(e.user)],
                              ['Device', name(e.device)],
                              ['Guest', o?.guestname],
                              ['Remote address', o?.remoteaddr],
                              ['Duration', o?.duration ? `${o.duration} seconds` : undefined],
                            ]}
                          />
                          {o && (
                            <details className="library-fields">
                              <summary>All recorded fields</summary>
                              <Facts
                                rows={Object.entries(o)
                                  .filter(([k, v]) => v != null && !['h', '_id', 'ids', 'domain'].includes(k))
                                  .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])}
                              />
                            </details>
                          )}
                        </Dialog>,
                      )
                    }
                  >
                    {e.text}
                  </button>
                </td>
                <td className="end muted">{!user && e.user && <a href={`#user-${e.user}`}>{who(e.user)}</a>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        !busy && (
          <Empty icon={ScrollText} title={tools ? 'No events match' : 'No events yet'}>
            {tools && <p>Try a different type, date range or search.</p>}
            {tools && (
              <Button
                onClick={() => {
                  setQ('');
                  setFrom('');
                  setTo('');
                  setKind('All events');
                }}
              >
                Clear filters
              </Button>
            )}
          </Empty>
        )
      )}
    </div>
  );
}
function LogDialog({ device }: { device: string }) {
  const [t, setT] = useState('');
  return (
    <Dialog title="Add log entry" ok="Add" onOk={() => (t.trim() ? backend.addEvent(device, t.trim()) : false)}>
      <Field label="What happened">
        <textarea rows={3} autoFocus value={t} onChange={e => setT(e.target.value)} />
      </Field>
    </Dialog>
  );
}
export const Events = () => (
  <div className="page">
    <PageHead page="events" title="Events" sub="Activity from people and devices" />
    <Panel flush>
      <EventList tools />
    </Panel>
  </div>
);
