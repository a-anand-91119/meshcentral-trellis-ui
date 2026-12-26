import { bytes, dateTime } from '../../format.ts';
import type { Msg } from '../../live/api.ts';
import { Panel } from '../../ui/kit.tsx';
import { server } from './index.ts';
import { useWatched } from './signins.tsx';

const kinds: Record<string, string> = {
  1: 'Terminal',
  2: 'Remote desktop',
  5: 'Files',
  6: 'Terminal',
  8: 'Terminal',
  9: 'Terminal',
  10: 'RDP in the browser',
  11: 'SSH in the browser',
  12: 'VNC in the browser',
  13: 'SFTP in the browser',
  14: 'Web pages of devices',
  100: 'Intel AMT',
  101: 'Intel AMT',
  200: 'Chat',
  201: 'RDP in the browser',
  202: 'SSH in the browser',
  203: 'SFTP in the browser',
  204: 'VNC in the browser',
};
interface Line {
  name: string;
  count?: number;
  in: number;
  out: number;
}
const add = (list: Line[], name: string, count: number | undefined, into: number, out: number) => {
  const old = list.find(l => l.name === name);
  if (!old) list.push({ name, count, in: into, out });
  else {
    old.count = (old.count ?? 0) + (count ?? 0);
    old.in += into;
    old.out += out;
  }
};
const n = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0);

function lines(t: Msg): Line[] {
  const relays: Line[] = [];
  // Some sessions go through the server, others end in the server itself, such as VNC in the browser.
  for (const way of ['relay', 'localRelay'])
    for (const p of new Set(['Count', 'In', 'Out'].flatMap(x => Object.keys(t[way + x] ?? {}))))
      add(
        relays,
        kinds[p] ?? 'Other remote sessions',
        n(t[`${way}Count`]?.[p]),
        n(t[`${way}In`]?.[p]),
        n(t[`${way}Out`]?.[p]),
      );
  const x = t.desktopMultiplex;
  if (x) add(relays, 'Shared remote desktop', n(x.sessions), n(x.in), n(x.out));
  relays.sort((a, b) => b.in + b.out - a.in - a.out);
  return [
    ...relays,
    { name: 'Agents', in: n(t.AgentCtrlIn), out: n(t.AgentCtrlOut) },
    { name: 'Web pages', count: n(t.httpRequestCount), in: n(t.httpIn), out: n(t.httpOut) },
    { name: 'Intel AMT over the internet', in: n(t.CIRAIn), out: n(t.CIRAOut) },
    { name: 'Intel AMT through the agent', in: n(t.LMSIn), out: n(t.LMSOut) },
  ].filter(l => l.count || l.in || l.out);
}

/** How much went through the server since it started. The charts above only say how much per second. */
export function Traffic() {
  const { value, failed } = useWatched(async () => (await server.call({ action: 'trafficstats' })).stats as Msg, 30),
    all = value ? lines(value) : [],
    sum = (of: 'in' | 'out') => all.reduce((t, l) => t + l[of], 0);
  return (
    <Panel
      flush
      title="Data since the server started"
      action={value?.time && <span className="muted hide-s">{dateTime(value.time)}</span>}
    >
      {!value ? (
        <p className={failed ? 'failed server-pad' : 'muted server-pad'} role={failed ? 'alert' : 'status'}>
          {failed || 'Loading…'}
        </p>
      ) : (
        <div className="scroll">
          <table className="server-traffic">
            <thead>
              <tr>
                <th>What</th>
                <th className="end">Count</th>
                <th className="end">Received</th>
                <th className="end">Sent</th>
              </tr>
            </thead>
            <tbody>
              {all.map(l => (
                <tr key={l.name}>
                  <td>{l.name}</td>
                  <td className="num end">{l.count?.toLocaleString() ?? ''}</td>
                  <td className="num end">{bytes(l.in)}</td>
                  <td className="num end">{bytes(l.out)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Together</td>
                <td />
                <td className="num end">{bytes(sum('in'))}</td>
                <td className="num end">{bytes(sum('out'))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Panel>
  );
}
