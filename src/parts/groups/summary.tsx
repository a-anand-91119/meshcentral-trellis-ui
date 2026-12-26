import { useRaw } from '../../live/core.ts';
import { Panel } from '../../ui/kit.tsx';
import { agentName, powerNames, type Counted, type GroupInfo } from './api.ts';
import { groups } from './service.ts';
import { showDevices } from './show.ts';

type Row = [label: string, count: number, search?: string];
const tally = (list: Counted[], name: (d: Counted) => string | undefined): Row[] => {
  const n = new Map<string, number>();
  for (const d of list) {
    const k = name(d);
    if (k) n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
/** One bar per answer, with its number. Rows the device search can express open the filtered list. */
function Bars({ title, rows, total, group }: { title: string; rows: Row[]; total: number; group: string }) {
  const list = rows.filter(r => r[1] > 0),
    shown =
      list.length > 8 ? [...list.slice(0, 7), ['Others', list.slice(7).reduce((a, r) => a + r[1], 0)] as Row] : list;
  if (!shown.length) return null;
  return (
    <Panel title={title}>
      <ul className="groups-bars">
        {shown.map(([label, n, search]) => {
          const body = (
            <>
              <span>{label}</span>
              <span className="track" aria-hidden>
                <i style={{ width: `${(n / total) * 100}%` }} />
              </span>
              <b className="num">{n}</b>
            </>
          );
          return (
            <li key={label}>
              {search ? (
                <button type="button" title="Show these devices" onClick={() => showDevices(group, search)}>
                  {body}
                </button>
              ) : (
                <div>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
export function Summary({ g }: { g: GroupInfo }) {
  const all = useRaw(() => groups.devices(g.id)),
    n = all.length;
  if (g.kind === 4) return null;
  if (!n)
    return (
      <Panel title="Summary">
        <p className="muted">There are no devices in this group yet.</p>
      </Panel>
    );
  const count = (f: (d: Counted) => boolean) => all.filter(f).length,
    reported = all.filter(d => d.security),
    bad = (d: Counted) => {
      const s = d.security!;
      return [!s.antivirus, !s.updates, !s.firewall].filter(Boolean).length;
    },
    agent = (d: Counted) => !!(d.conn & 1),
    amt = (d: Counted) => !!(d.conn & 6),
    secure = (k: 'antivirus' | 'updates' | 'firewall') => reported.filter(d => !d.security![k]).length;
  return (
    <div className="cols groups-charts">
      <Bars
        group={g.id}
        total={n}
        title="Connection"
        rows={[
          ['Agent', count(d => agent(d) && !amt(d)), g.kind === 2 ? 'c:agent and !c:amt and !c:cira' : undefined],
          ['Intel AMT', count(d => !agent(d) && amt(d)), 'c:amt and !c:agent, c:cira and !c:agent'],
          ['Agent and Intel AMT', count(d => agent(d) && amt(d)), 'c:agent and c:amt, c:agent and c:cira'],
          [
            'Not connected',
            count(d => !agent(d) && !amt(d)),
            g.kind === 3 ? undefined : '!c:agent and !c:amt and !c:cira',
          ],
        ]}
      />
      <Bars
        group={g.id}
        total={n}
        title="Power"
        rows={tally(all, d => (d.conn ? powerNames[d.power] || 'Unknown' : 'Not connected'))}
      />
      {g.kind > 1 && (
        <Bars
          group={g.id}
          total={n}
          title={g.kind === 3 ? 'Systems' : 'Agent types'}
          rows={tally(all, d => (d.agent === undefined ? undefined : agentName(d.agent, g.kind)))}
        />
      )}
      {g.kind === 2 && <Bars group={g.id} total={n} title="Agent versions" rows={tally(all, d => d.version)} />}
      {reported.length > 0 && (
        <Bars
          group={g.id}
          total={reported.length}
          title="Windows security"
          rows={[
            ['All in order', reported.filter(d => !bad(d)).length, 'wsc:ok'],
            ['Antivirus', secure('antivirus'), 'wsc:noav'],
            ['Updates', secure('updates'), 'wsc:noupdate'],
            ['Firewall', secure('firewall'), 'wsc:nofirewall'],
            ['More than one problem', reported.filter(d => bad(d) > 1).length],
          ]}
        />
      )}
    </div>
  );
}
