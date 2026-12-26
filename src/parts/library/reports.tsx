import { useEffect, useState } from 'react';
import { Download, FileChartColumn, Printer } from 'lucide-react';
import { Button, Empty, Field, PageHead, Panel, saveText, Select, Toggle } from '../../ui/kit.tsx';
import { raw, fullAdmin } from '../../live/core.ts';
import { LIVE } from '../../mode.ts';
import type { Msg } from '../../live/api.ts';
import { clock, dateLanguage, dateTime } from '../../format.ts';
import { library, csv } from './index.ts';
import { labels } from './labels.ts';
import { protocolName } from './recordings.tsx';
/** What a date and time field takes: the time on this computer's clock. */
const local = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const saved = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem('_next-report') ?? '{}');
  } catch {
    return {};
  }
};
const names = ['Remote sessions', 'Data transferred', 'Sign-ins', 'Database records'];
const about = [
  'Who connected to which device, for how long and, if you like, how much data was sent.',
  'How much data people and devices sent and received through the server.',
  'Successful and failed sign-ins, with the address and browser they came from.',
  'How many records of each kind the server keeps in its database.',
];
const titles: Record<string, string> = {
  time: 'Time',
  device: 'Device',
  session: 'Session',
  user: 'User',
  devgroup: 'Device group',
  guest: 'Guest',
  length: 'Length',
  bytesin: 'Bytes in',
  bytesout: 'Bytes out',
  os: 'Operating system',
  ip: 'IP address',
  browser: 'Browser',
  msg: 'Message',
  twofactor: 'Second factor',
};
export function reportValue(v: unknown, format?: string, tz?: string): string {
  if (v == null) return '';
  if (format === 'datetime' || format === 'time') {
    try {
      if (format === 'datetime' && (!tz || tz === Intl.DateTimeFormat().resolvedOptions().timeZone))
        return dateTime(v as string);
      return new Date(v as string).toLocaleString(undefined, {
        timeZone: tz || undefined,
        timeStyle: 'short',
        ...(format === 'datetime' ? { dateStyle: 'medium' } : {}),
      });
    } catch {
      return String(v);
    }
  }
  if (format === 'seconds') return clock(Number(v));
  if (format === 'protocol') return protocolName(Number(v));
  if (format === 'node') return raw.nodes.get(String(v))?.name ?? String(v);
  if (format === 'mesh') return raw.meshes.find(x => x._id === v)?.name ?? String(v);
  if (format === 'nodemesh') {
    const a = String(v).split('/');
    return [reportValue(a.slice(3, 6).join('/'), 'mesh'), reportValue(a.slice(0, 3).join('/'), 'node')]
      .filter(Boolean)
      .join(' / ');
  }
  if (format === 'user')
    return (raw.me._id === v ? raw.me : raw.users.find(x => x._id === v))?.name ?? String(v).split('/').at(-1) ?? '';
  if (format === 'msg')
    return (
      (
        {
          107: 'Successful login',
          108: 'Incorrect second factor',
          109: 'Locked account',
          110: 'Invalid login attempt',
        } as Record<string, string>
      )[String(v)] ?? String(v)
    );
  if (format === '2fa')
    return (
      (
        {
          '': 'None',
          backup: 'Backup codes',
          fido: 'FIDO key',
          sms: 'SMS message',
          hwotp: 'Hardware OTP',
          messenger: 'Messaging',
          push: 'Push notification',
          otp: 'One-time password',
          cookie: 'Remember device',
          tokenlogin: 'Login token',
          ipaddr: 'IP address',
          sso: 'Single sign-on',
        } as Record<string, string>
      )[String(v)] ?? String(v)
    );
  if (format === 'records')
    return (
      (
        {
          node: 'Devices',
          mesh: 'Device groups',
          user: 'Users',
          sysinfo: 'Device information',
          iploc: 'IP locations',
          note: 'Notes',
          ifinfo: 'Network interfaces',
          cfile: 'Configuration files',
          lastconnect: 'Last connections',
          power: 'Power transitions',
          events: 'Events',
          serverstats: 'Server statistics',
          ugrp: 'User groups',
          deviceshare: 'Device sharing',
          logintoken: 'Login tokens',
          smbios: 'SMBIOS',
          pmt: 'Push notifications',
          meshcentral: 'Devices, users and groups',
        } as Record<string, string>
      )[String(v)] ?? String(v)
    );
  return String(v);
}
export function Reports() {
  const [type, setType] = useState(() => {
      const t = saved().type;
      return t && names.includes(t) && (t !== names[3] || !LIVE || fullAdmin()) ? t : names[0];
    }),
    [period, setPeriod] = useState(saved().period ?? 'Last 7 days'),
    [group, setGroup] = useState(saved().group ?? 'User'),
    [mesh, setMesh] = useState('All groups'),
    [traffic, setTraffic] = useState(false),
    [tz, setTz] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone),
    [start, setStart] = useState(() => local(Date.now() - 7 * 864e5)),
    [end, setEnd] = useState(() => local(Date.now() + 60000)),
    [data, setData] = useState<Msg>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [sort, setSort] = useState(''),
    [down, setDown] = useState(false);
  useEffect(() => {
    localStorage.setItem('_next-report', JSON.stringify({ type, period, group }));
  }, [type, period, group]);
  const groups = labels(raw.meshes.map(m => ({ id: m._id, name: m.name })));
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      Intl.DateTimeFormat(undefined, { timeZone: tz });
      const to = period === 'Custom' ? +new Date(end) / 1000 : Date.now() / 1000,
        from =
          period === 'Custom'
            ? +new Date(start) / 1000
            : to - (period === 'Last day' ? 1 : period === 'Last 7 days' ? 7 : 30) * 86400;
      if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to)
        throw new Error('Choose a start before the end');
      setData(
        await library.report({
          type: names.indexOf(type) + 1,
          groupBy: { User: 1, Device: 2, Day: 3 }[group],
          start: Math.floor(from),
          end: Math.floor(to),
          tz,
          tf: new Date().getTimezoneOffset(),
          l: dateLanguage(),
          devGroup: groups.get(mesh) ?? null,
          showTraffic: traffic,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const columns: Msg[] = data?.columns ?? [],
    rows: { group: string; entry: Msg }[] = Object.entries(data?.groups ?? {}).flatMap(([g, v]) =>
      ((v as Msg).entries ?? []).map((entry: Msg) => ({ group: g, entry })),
    );
  if (sort)
    rows.sort(
      (a, b) =>
        (typeof a.entry[sort] === 'number'
          ? a.entry[sort] - b.entry[sort]
          : String(a.entry[sort] ?? '').localeCompare(String(b.entry[sort] ?? ''), undefined, { numeric: true })) *
        (down ? -1 : 1),
    );
  const val = (v: unknown, f?: string) => reportValue(v, f, tz);
  const totals = new Map<string, Record<string, number>>();
  for (const { entry } of rows)
    for (const c of columns.filter(c => c.sumBy != null)) {
      const k = c.sumBy === true ? 'Total' : String(entry[c.sumBy]);
      const t = totals.get(k) ?? {};
      t[c.id] = (t[c.id] ?? 0) + (Number(entry[c.id]) || 0);
      totals.set(k, t);
    }
  const exportRows = [
    ['Group', ...columns.map(c => titles[c.title] ?? c.title)],
    ...rows.map(r => [
      r.group === '0' ? '' : val(r.group, data?.groupFormat),
      ...columns.map(c => val(r.entry[c.id], c.format)),
    ]),
  ];
  return (
    <div className="page">
      <PageHead page="reports" title="Reports" sub="Sessions, traffic, sign-ins and database records" />
      <Panel flush>
        <div className="library-tools library-options">
          <Field label="Report">
            <Select
              label="Report"
              value={type}
              onChange={v => {
                setType(v);
                if (v === names[2] && group === 'Device') setGroup('User');
              }}
              options={names.filter((_, i) => i !== 3 || !LIVE || fullAdmin())}
            />
          </Field>
          {type !== names[3] && (
            <>
              <Field label="Period">
                <Select
                  label="Period"
                  value={period}
                  onChange={setPeriod}
                  options={['Last day', 'Last 7 days', 'Last 30 days', 'Custom']}
                />
              </Field>
              {period === 'Custom' && (
                <>
                  <Field label="Start">
                    <input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} />
                  </Field>
                  <Field label="End">
                    <input type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} />
                  </Field>
                </>
              )}
              <Field label="Time zone">
                <input value={tz} onChange={e => setTz(e.target.value)} />
              </Field>
            </>
          )}
          {(type === names[0] || type === names[2]) && (
            <Field label="Group by">
              <Select
                label="Group by"
                value={group}
                onChange={setGroup}
                options={type === names[0] ? ['User', 'Device', 'Day'] : ['User', 'Day']}
              />
            </Field>
          )}
          {type === names[0] && (
            <>
              <Field label="Device group">
                <Select
                  label="Device group"
                  value={mesh}
                  onChange={setMesh}
                  options={['All groups', ...groups.keys()]}
                />
              </Field>
              <Toggle label="Show traffic" value={traffic} onChange={setTraffic} />
            </>
          )}
          <Button disabled={busy} kind="primary" icon={FileChartColumn} onClick={() => void run()}>
            {busy ? 'Running…' : 'Run report'}
          </Button>
        </div>
        {error && (
          <p className="failed" role="alert">
            {error}
          </p>
        )}
      </Panel>
      {!data && !busy && !error && (
        <Panel>
          <Empty icon={FileChartColumn} title={type}>
            <p>{about[names.indexOf(type)]}</p>
            <p>Choose the options above, then run the report.</p>
          </Empty>
        </Panel>
      )}
      {data && (
        <div className="library-report">
          <Panel
            flush
            title={type}
            action={
              <>
                <Button icon={Download} onClick={() => saveText('report.csv', csv(exportRows))}>
                  Download CSV
                </Button>
                <Button icon={Printer} onClick={() => window.print()}>
                  Print
                </Button>
              </>
            }
          >
            <div className="library-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Group</th>
                    {columns.map(c => (
                      <th key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSort(c.id);
                            setDown(!down);
                          }}
                        >
                          {titles[c.title] ?? c.title}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.group === '0' ? '' : val(r.group, data.groupFormat)}</td>
                      {columns.map(c => (
                        <td key={c.id}>{val(r.entry[c.id], c.format)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  {[...totals].map(([g, total]) => (
                    <tr key={g}>
                      <th>
                        {g === 'Total'
                          ? 'Total'
                          : val(g, columns.find(c => columns.some(sum => sum.sumBy === c.id) && c.format)?.format)}
                      </th>
                      {columns.map(c => (
                        <td key={c.id}>{total[c.id] === undefined ? '' : val(total[c.id], c.format)}</td>
                      ))}
                    </tr>
                  ))}
                </tfoot>
              </table>
              {!rows.length && <p className="library-note">No entries in this period.</p>}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
