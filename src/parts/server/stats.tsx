import { useEffect, useMemo, useState } from 'react';
import { Activity, ChartLine, MoreHorizontal, Table2 } from 'lucide-react';
import { dateTime, dateTimeExact } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import { Button, Empty, Menu, Panel, Segmented, Select } from '../../ui/kit.tsx';
import { Choice, saveCsv } from './bits.tsx';
import { LineChart } from './chart.tsx';
import { server } from './index.ts';
import { show, usualStep, type Point, type Unit } from './scale.ts';
import type { Now } from './state.ts';
import { Traffic } from './traffic.tsx';

const MIN = 60000,
  HOUR = 60 * MIN;
const periods = [
  { id: '0', label: 'Live' },
  { id: '3', label: '3 hours' },
  { id: '8', label: '8 hours' },
  { id: '24', label: '1 day' },
  { id: '168', label: '7 days' },
  { id: '720', label: '30 days' },
] as const;
type Period = (typeof periods)[number]['id'];
const measures = ['Connections', 'Memory', 'Processor', 'Data in', 'Data out'] as const;
type Measure = (typeof measures)[number];

/** The server marks its first measurement after a start. It later throws out old ones, marked ones too, so long gaps count as well. */
const wasOff = (a: Point, b: Point) => !!b.first || b.time - a.time > usualStep(Date.now() - a.time) * 2.2 + MIN;

interface Series {
  title: string;
  hint?: string;
  unit: Unit;
  data: Point[];
}
interface Kind {
  title: string;
  hint?: string;
  unit: Unit;
  get: (r: Msg) => unknown;
}

const connections: [string, string][] = [
  ['ca', 'Devices online'],
  ['cu', 'People signed in'],
  ['us', 'Open browser sessions'],
  ['rs', 'Remote sessions'],
  ['am', 'Reached through Intel AMT only'],
  ['amc', 'Intel AMT connected over the internet'],
];
const memory: [string, string, string][] = [
  ['rss', 'Whole server program', 'All memory the program takes from the system'],
  ['heapUsed', 'Data in use', 'Heap used'],
  ['heapTotal', 'Reserved for data', 'Heap allocated'],
  ['external', 'Files and network', 'Memory outside the heap'],
];
const channels: [string, string][] = [
  ['AgentCtrl', 'Agents'],
  ['http', 'Web pages'],
  ['CIRA', 'Intel AMT over the internet'],
  ['LMS', 'Intel AMT through the agent'],
];
const sessions: [string, string][] = [
  ['2', 'Remote desktop'],
  ['1', 'Terminal'],
  ['5', 'Files'],
  ['0', 'Other remote sessions'],
  ['10', 'Web RDP'],
  ['11', 'Web SSH'],
  ['12', 'Web VNC'],
];

function kinds(measure: Measure): Kind[] {
  if (measure === 'Connections')
    return connections.map(([k, title]) => ({ title, unit: 'count', get: r => r.conn?.[k] }));
  if (measure === 'Memory')
    return [
      { title: 'Whole system', hint: 'Memory in use on the server', unit: 'bytes', get: r => r.system },
      ...memory.map(([k, title, hint]): Kind => ({ title, hint, unit: 'bytes', get: r => r.mem?.[k] })),
    ];
  if (measure === 'Processor')
    return [
      {
        title: 'Processor load',
        hint: 'A load of 1 keeps one processor core busy',
        unit: 'load',
        get: r => r.cpu?.[0],
      },
    ];
  const way = measure === 'Data in' ? 'In' : 'Out';
  // The server counts bytes since the last measurement. Dividing by that time gives a number that can be compared.
  const rate = (read: (t: Msg) => unknown) => (r: Msg) => {
    const n = r.traffic && read(r.traffic);
    return typeof n === 'number' ? Math.max(0, n) / ((r.traffic.delta || 5 * MIN) / 1000) : undefined;
  };
  return [
    ...channels.map(([k, title]): Kind => ({ title, unit: 'rate', get: rate(t => t[k + way]) })),
    ...sessions.map(([k, title]): Kind => ({ title, unit: 'rate', get: rate(t => t['relay' + way]?.[k]) })),
    {
      title: 'Shared remote desktop',
      hint: 'Sessions the server records or shares between people',
      unit: 'rate',
      get: rate(t => t.desktopMultiplex?.[way.toLowerCase()]),
    },
  ];
}
const toSeries = (records: Msg[], measure: Measure): Series[] =>
  kinds(measure)
    .map(k => ({
      title: k.title,
      hint: k.hint,
      unit: k.unit,
      data: records.flatMap(r => {
        const value = k.get(r);
        return typeof value === 'number' && Number.isFinite(value)
          ? [{ time: +new Date(r.time), value, first: r.first === true }]
          : [];
      }),
    }))
    .filter(s => s.data.length);

/** The numbers the overview gets every 10 seconds, in the shape of the recorded ones. */
const fromLive = (m: Msg): Msg => {
  const s = m.values?.ServerState ?? {},
    free = m.availablemem ?? m.freemem;
  return {
    time: m.time,
    conn: {
      ca: s.AgentSessions,
      cu: s.ConnectedUsers,
      us: s.UsersSessions,
      rs: s.RelaySessions,
      am: s.ConnectedIntelAMT,
      amc: s.ConnectedIntelAMTCira,
    },
    cpu: m.cpuavg,
    system: typeof free === 'number' ? m.totalmem - free : undefined,
  };
};
const byTime = (a: Msg, b: Msg) => +new Date(a.time) - +new Date(b.time);

export function Statistics({ now }: { now: Now }) {
  const [period, setPeriod] = useState<Period>('24'),
    [measure, setMeasure] = useState<Measure>('Connections'),
    [view, setView] = useState<'charts' | 'table'>('charts');
  const [loaded, setLoaded] = useState<{ hours: number; events: Msg[] }>(),
    [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(''),
    [turn, setTurn] = useState(0);
  const [picked, setPicked] = useState(''),
    [log, setLog] = useState(false),
    [at, setAt] = useState<number | null>(null),
    hours = Number(period),
    isLive = hours === 0;

  useEffect(() => {
    if (isLive) return;
    let here = true;
    setLoading(true);
    setFailed('');
    server
      .call({ action: 'servertimelinestats', hours }, 'servertimelinestats', {
        ms: 30000,
        match: m => Array.isArray(m.events),
      })
      .then(
        r => {
          if (here) setLoaded({ hours, events: [...(r.events as Msg[])].sort(byTime) });
        },
        (e: Error) => {
          if (here) setFailed(e.message);
        },
      )
      .finally(() => {
        if (here) setLoading(false);
      });
    const stop = server.listen(m => {
      if (m.action === 'event' && m.event?.action === 'servertimelinestats' && m.event.data)
        setLoaded(old => old && { ...old, events: [...old.events, m.event.data as Msg] });
    });
    return () => {
      here = false;
      stop();
    };
  }, [hours, isLive, turn, now.visit]);

  // A server that is part of a cluster puts its name on every measurement.
  // The answer does not say for how many hours it is, and time goes on while the page is open. So only what lies in the period is used.
  const minute = Math.floor(Date.now() / MIN),
    span = loaded?.hours ?? hours;
  const events = useMemo(
    () => (loaded?.events ?? []).filter(r => +new Date(r.time) > (minute - span * 60) * MIN),
    [loaded, minute, span],
  );
  const servers = [...new Set(events.map(r => String(r.s ?? '')))],
    chosen = servers.includes(picked) ? picked : (servers.at(-1) ?? '');
  const records = useMemo(
    () => (isLive ? now.history.map(fromLive) : events.filter(r => String(r.s ?? '') === chosen)),
    [isLive, isLive && now.history, events, chosen],
  );
  const series = useMemo(() => toSeries(records, measure), [records, measure]);
  const active = series.filter(s => s.data.some(p => p.value > 0)),
    quiet = series.filter(s => !active.includes(s)),
    gaps = active.some(s => s.data.some((p, i) => i > 0 && wasOff(s.data[i - 1], p)));

  const to = Date.now(),
    first = Math.min(...series.map(s => s.data[0].time)),
    begin = to - span * HOUR;
  const late = !isLive && Number.isFinite(first) && first - begin > usualStep(to - first) * 3,
    from = isLive ? undefined : late ? first : begin;
  const busy = loading && loaded?.hours !== hours,
    stepOf = isLive ? 10000 : 5 * MIN;
  const table = (of = series) => {
    const times = [...new Set(of.flatMap(s => s.data.map(p => p.time)))].sort((a, b) => b - a),
      values = of.map(s => new Map(s.data.map(p => [p.time, p.value])));
    return times.map(t => ({ t, row: values.map(v => v.get(t)) }));
  };
  const unitName = { count: 'count', bytes: 'bytes', rate: 'bytes per second', load: 'load' };
  /** The live numbers do not say which server of a cluster they are from. */
  const csv = (name: string, of: Series[]) =>
    saveCsv(name, [
      ['time', ...(!isLive && chosen ? ['server'] : []), ...of.map(s => `${s.title} (${unitName[s.unit]})`)],
      ...table(of)
        .reverse()
        .map(({ t, row }) => [
          new Date(t).toISOString(),
          ...(!isLive && chosen ? [chosen] : []),
          ...row.map(v => v ?? ''),
        ]),
    ]);
  const everything = () =>
    csv(
      'server-statistics-all.csv',
      measures.flatMap(m => toSeries(records, m).map(s => ({ ...s, title: `${m}: ${s.title}` }))),
    );

  return (
    <>
      <div className="toolbar server-filters">
        <Segmented label="Period" options={[...periods]} value={period} onChange={setPeriod} />
        <Select label="Measurement" options={measures} value={measure} onChange={v => setMeasure(v as Measure)} />
        {!isLive && servers.length > 1 && (
          <Choice
            label="Server"
            value={chosen}
            onChange={setPicked}
            options={servers.map(id => ({ id, label: id || 'No name' }))}
          />
        )}
        {loading && <span className="spinner small" role="status" aria-label="Loading" />}
        <span className="grow" />
        <Segmented
          label="Show as"
          options={[
            { id: 'charts', label: 'Charts', icon: ChartLine },
            { id: 'table', label: 'Table', icon: Table2 },
          ]}
          value={view}
          onChange={setView}
        />
        <Menu
          className="btn plain icon"
          align="right"
          label="More"
          items={[
            { label: 'Logarithmic scale', checked: log, run: () => setLog(!log) },
            'line',
            { label: 'Refresh', disabled: isLive, run: () => setTurn(t => t + 1) },
            {
              label: 'Download this as CSV',
              disabled: !series.length,
              run: () => csv('server-statistics.csv', series),
            },
            { label: 'Download everything as CSV', disabled: !records.length, run: everything },
          ]}
        >
          <MoreHorizontal size={16} />
        </Menu>
      </div>
      {failed && (
        <p className="failed" role="alert">
          {failed}
        </p>
      )}
      {!series.length ? (
        !busy &&
        !failed && (
          <Nothing
            measure={measure}
            live={isLive}
            any={isLive ? now.history.length > 0 : events.length > 0}
            onLive={() => setPeriod('0')}
          />
        )
      ) : view === 'table' ? (
        <Panel flush>
          <div className="scroll server-table">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  {series.map(s => (
                    <th key={s.title} className="end">
                      {s.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table()
                  .slice(0, 1000)
                  .map(({ t, row }) => (
                    <tr key={t}>
                      <td className="num server-when">{dateTimeExact(t)}</td>
                      {row.map((v, i) => (
                        <td key={i} className="num end">
                          {v === undefined ? '' : show(v, series[i].unit)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <div className={`server-charts ${active.length === 1 ? 'one' : ''}`} aria-busy={busy}>
          {active.map(s => (
            <Panel key={s.title} title={s.title} action={s.hint && <span className="muted hide-s">{s.hint}</span>}>
              <LineChart
                title={s.title}
                data={s.data}
                unit={s.unit}
                log={log}
                step={stepOf}
                gap={isLive ? undefined : wasOff}
                from={from}
                to={isLive ? undefined : to}
                at={at}
                onAt={setAt}
                height={active.length === 1 ? 300 : 168}
              />
            </Panel>
          ))}
        </div>
      )}
      {series.length > 0 && view === 'charts' && (
        <div className="server-notes muted">
          {quiet.length > 0 && (
            <p>
              {active.length ? 'Zero the whole time' : 'Everything was zero in this period'}:{' '}
              {quiet.map(s => s.title).join(', ')}.
            </p>
          )}
          {isLive ? (
            <p>One measurement every 10 seconds, since you opened the Server page.</p>
          ) : (
            late && <p>The first measurement is from {dateTime(first)}.</p>
          )}
          {!isLive && gaps && (
            <p>
              The line is cut where the server was started again. Shaded parts have no measurements, for example because
              the server was off.
            </p>
          )}
        </div>
      )}
      <Traffic />
    </>
  );
}

function Nothing({
  measure,
  live,
  any,
  onLive,
}: {
  measure: Measure;
  live: boolean;
  any: boolean;
  onLive: () => void;
}) {
  const [title, text] = !any
    ? [
        'No measurements in this period',
        live
          ? 'The first numbers arrive within 10 seconds.'
          : 'The server measures itself every 5 minutes. Choose a longer period, or wait a little if it was just started.',
      ]
    : live
      ? ['Not part of the live numbers', 'The server only reports this every 5 minutes. Choose a period to see it.']
      : measure === 'Processor'
        ? [
            'No processor history',
            'With this kind of database the server does not keep the processor load. You can follow it live.',
          ]
        : ['Nothing recorded', 'The server did not record this in the period you chose.'];
  return (
    <Panel>
      <Empty icon={Activity} title={title}>
        <p>{text}</p>
        {any && !live && measure === 'Processor' && <Button onClick={onLive}>Show live</Button>}
      </Empty>
    </Panel>
  );
}
