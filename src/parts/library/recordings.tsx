import { useCallback, useEffect, useState } from 'react';
import { Download, Film, Play, RefreshCw, Info } from 'lucide-react';
import { bytes, clock, dateTime, plural } from '../../format.ts';
import { get, go, openDialog, set, toast, useStore } from '../../store.ts';
import { Button, Dialog, Empty, Facts, IconButton, PageHead, Panel, Select, Tag } from '../../ui/kit.tsx';
import { LIVE } from '../../mode.ts';
import { type Msg } from '../../live/api.ts';
import { feature, site } from '../../live/core.ts';
import { tail, userKey } from '../../live/map.ts';
import { library } from './index.ts';
export const protocolName = (p: number) =>
  ({
    1: 'Terminal',
    2: 'Desktop',
    5: 'Files',
    6: 'Admin PowerShell',
    8: 'User shell',
    9: 'User PowerShell',
    100: 'AMT WSMAN',
    101: 'AMT redirection',
    200: 'Messenger',
    201: 'RDP',
    202: 'SSH',
    203: 'SFTP',
    204: 'VNC',
  })[p] ?? 'Other session';
const limits: Record<string, string> = {
  'Latest 100': '100',
  'Latest 1000': '1000',
  'Latest 5000': '5000',
  'All recordings': 'All',
};
/** The server only answers questions about recordings when session recording is set up in config.json. */
export const recordingOn = () => !LIVE || feature(0x08000000);
export function Recordings() {
  const { devices, recordings } = useStore(s => s),
    [raw, setRaw] = useState<Msg[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(LIVE),
    [q, setQ] = useState(''),
    [kind, setKind] = useState('All types'),
    [limit, setLimit] = useState('1000'),
    [sort, setSort] = useState('Newest first'),
    [page, setPage] = useState(0),
    [picked, setPicked] = useState<string[]>([]);
  const load = useCallback(async () => {
    if (!LIVE || !recordingOn()) return;
    setBusy(true);
    try {
      setRaw(await library.recordings(limit === 'All' ? undefined : +limit));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [limit]);
  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setTimeout>;
    const off = library.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 500);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [load]);
  useEffect(() => {
    if (!LIVE) return;
    set({
      recordings: raw.map(r => ({
        id: encodeURIComponent(r.filename).replaceAll('-', '%2D'),
        device: r.nodeid ? tail(r.nodeid) : '',
        user: r.userids?.map((x: string) => tail(x)).join(', ') ?? '',
        kind: r.protocol === 2 ? 'desktop' : r.protocol === 5 ? 'files' : 'terminal',
        min: (Date.now() - +new Date(r.startTime)) / 60000,
        length: r.lengthTime ?? 0,
        size: (r.size ?? 0) / 1e6,
      })),
    });
  }, [raw]);
  const all: Msg[] = LIVE
    ? raw.map(r => ({ ...r, id: encodeURIComponent(r.filename).replaceAll('-', '%2D') }))
    : recordings.map(r => ({
        ...r,
        name: devices.find(d => d.id === r.device)?.name,
        protocol: r.kind === 'desktop' ? 2 : r.kind === 'files' ? 5 : 1,
        startTime: Date.now() - r.min * 60000,
        lengthTime: r.length,
        size: r.size * 1e6,
        present: 1,
        userids: [r.user],
      }));
  const filtered = all
    .filter(
      r =>
        (kind === 'All types' || protocolName(r.protocol) === kind) &&
        `${r.name} ${r.meshname} ${r.userids?.join(' ')} ${r.filename}`.toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Device'
        ? String(a.name).localeCompare(String(b.name))
        : sort === 'Largest first'
          ? b.size - a.size
          : (+new Date(b.startTime) - +new Date(a.startTime)) * (sort === 'Oldest first' ? -1 : 1),
    );
  const rows = filtered.slice(page * 50, page * 50 + 50);
  const download = (r: Msg) => {
    void library.download(r).catch((e: Error) => toast(e.message, 'bad'));
  };
  const openLocal = () => {
    if (!get().recordings.some(r => r.id === 'local'))
      set(s => ({
        recordings: [
          ...s.recordings,
          { id: 'local', device: '', user: '', kind: 'desktop', min: 0, length: 0, size: 0 },
        ],
      }));
    go('player-local');
  };
  if (LIVE && !site('recordings')) return <Empty icon={Film} title="You do not have permission to view recordings" />;
  const pages = Math.ceil(filtered.length / 50),
    narrowed = !!q || kind !== 'All types';
  return (
    <div className="page">
      <PageHead
        page="recordings"
        title="Recordings"
        sub={
          all.length
            ? `${plural(filtered.length, 'session')}, ${bytes(filtered.reduce((n, r) => n + (r.size ?? 0), 0))}`
            : 'Play back recorded sessions'
        }
      >
        <Button icon={Play} onClick={openLocal}>
          Open file
        </Button>
        <IconButton icon={RefreshCw} label="Refresh recordings" onClick={() => void load()} />
      </PageHead>
      <Panel flush>
        {all.length > 0 && (
          <div className="library-tools">
            <input
              type="search"
              placeholder="Filter device, user or filename"
              aria-label="Filter recordings"
              value={q}
              onChange={e => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
            <Select
              label="Session type"
              value={kind}
              onChange={v => {
                setKind(v);
                setPage(0);
              }}
              options={['All types', ...new Set(all.map(r => protocolName(r.protocol)))]}
            />
            <Select
              label="Sort"
              value={sort}
              onChange={setSort}
              options={['Newest first', 'Oldest first', 'Device', 'Largest first']}
            />
            <Select
              label="How many to load"
              value={Object.keys(limits).find(k => limits[k] === limit)}
              onChange={v => {
                setLimit(limits[v]);
                setPage(0);
              }}
              options={Object.keys(limits)}
            />
            {picked.length > 0 && (
              <Button
                icon={Download}
                onClick={() => all.filter(r => picked.includes(r.id) && r.present).forEach(download)}
              >
                Download {picked.length} selected
              </Button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="failed">
            {error}
          </p>
        )}
        {rows.length > 0 && (
          <div className="library-scroll" aria-busy={busy}>
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select page"
                      checked={!!rows.length && rows.every(r => picked.includes(r.id))}
                      onChange={e => setPicked(e.target.checked ? rows.map(r => r.id) : [])}
                    />
                  </th>
                  <th>Device</th>
                  <th>Type</th>
                  <th className="hide-s">Recorded by</th>
                  <th className="hide-m">When</th>
                  <th>Length</th>
                  <th className="hide-s">Size</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.name ?? r.filename}`}
                        checked={picked.includes(r.id)}
                        onChange={e => setPicked(p => (e.target.checked ? [...p, r.id] : p.filter(x => x !== r.id)))}
                      />
                    </td>
                    <td>
                      <a href={`#device-${r.nodeid ? tail(r.nodeid) : r.device}-overview`}>{r.name ?? r.filename}</a>
                      {!r.present && <Tag tone="warn">Not on server</Tag>}
                    </td>
                    <td>{protocolName(r.protocol)}</td>
                    <td className="hide-s">
                      {r.userids?.map((u: string) => (
                        <a key={u} href={`#user-${u.startsWith('user/') ? userKey(u) : u}`}>
                          {u.startsWith('user/') ? tail(u) : u}{' '}
                        </a>
                      ))}
                    </td>
                    <td className="hide-m">{dateTime(r.startTime)}</td>
                    <td>{r.lengthTime != null ? clock(r.lengthTime) : 'Unknown'}</td>
                    <td className="hide-s">{bytes(r.size ?? 0)}</td>
                    <td>
                      <div className="row">
                        <IconButton
                          icon={Info}
                          label="Recording details"
                          onClick={() =>
                            openDialog(
                              <Dialog title="Recording details">
                                <Facts
                                  rows={[
                                    ['Device', r.name],
                                    ['Device group', r.meshname],
                                    [
                                      'People',
                                      r.userids?.map((u: string) => (u.startsWith('user/') ? tail(u) : u)).join(', '),
                                    ],
                                    ['Session', protocolName(r.protocol)],
                                    ['Started', dateTime(r.startTime)],
                                    ['Duration', r.lengthTime != null ? clock(r.lengthTime) : 'Unknown'],
                                    ['Size', bytes(r.size ?? 0)],
                                    ['Status', r.present ? 'Available on server' : 'File no longer on server'],
                                    ['Shared session', r.multiplex ? 'Yes' : 'No'],
                                  ]}
                                />
                              </Dialog>,
                            )
                          }
                        />
                        <IconButton
                          icon={Play}
                          label="Play recording"
                          disabled={!r.present}
                          onClick={() => go(`player-${r.id}`)}
                        />
                        <IconButton
                          icon={Download}
                          label="Download recording"
                          disabled={!r.present}
                          onClick={() => download(r)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {busy && !all.length && (
          <p className="library-note" role="status">
            Loading recordings…
          </p>
        )}
        {!busy &&
          !error &&
          !rows.length &&
          (!recordingOn() ? (
            <Empty icon={Film} title="This server does not record sessions">
              <p>
                An administrator can turn it on with sessionRecording in the server's config.json. You can still open a
                recording from your computer.
              </p>
            </Empty>
          ) : narrowed && all.length ? (
            <Empty icon={Film} title="No recordings match">
              <p>Try a different name or session type.</p>
              <Button
                onClick={() => {
                  setQ('');
                  setKind('All types');
                }}
              >
                Clear filters
              </Button>
            </Empty>
          ) : (
            <Empty icon={Film} title="No recordings yet">
              <p>Sessions the server records will show up here. You can also open a recording from your computer.</p>
            </Empty>
          ))}
        {pages > 1 && (
          <div className="library-tools">
            <Button disabled={!page} onClick={() => setPage(p => p - 1)}>
              Previous
            </Button>
            <span className="muted">
              Page {page + 1} of {pages}
            </span>
            <Button disabled={(page + 1) * 50 >= filtered.length} onClick={() => setPage(p => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}
