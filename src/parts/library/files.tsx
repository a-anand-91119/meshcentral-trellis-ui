import { useEffect, useMemo, useState } from 'react';
import { Folder } from 'lucide-react';
import { library } from './index.ts';
import type { ServerSource } from './api.ts';
import { LIVE } from '../../mode.ts';
import { feature, site } from '../../live/core.ts';
import { Button, CopyLine, Empty, Meter, PageHead } from '../../ui/kit.tsx';
import { FileManager } from '../../viewers/files.tsx';
import { bytes } from '../../format.ts';
import type { Entry } from '../../backend.ts';

export function MyFiles() {
  const source = useMemo(() => library.files(), []),
    [rev, setRev] = useState(0),
    [quota, setQuota] = useState<{ used: number; max: number }>(),
    [links, setLinks] = useState<string[]>([]);
  useEffect(() => source.subscribe?.(() => setRev(x => x + 1)), [source]);
  const tracked = useMemo<ServerSource>(
    () => ({
      ...source,
      find: source.find.bind(source),
      open: source.open.bind(source),
      list: async p => {
        const rows = await source.list(p);
        setQuota(source.quota?.(p));
        setLinks(
          rows
            .filter(e => !e.dir)
            .flatMap(e => {
              const link = source.publicLink?.(p, e.name);
              return link ? [link] : [];
            }),
        );
        return rows;
      },
    }),
    [source, rev],
  );
  if (LIVE && (!site('files') || feature(8)))
    return <Empty icon={Folder} title="Server files are unavailable for this account" />;
  return (
    <div className="page tight">
      <PageHead page="files" title="Files" sub="Stored on the server and ready to send to devices" />
      {quota && (
        <Meter label="Storage" value={quota.used / quota.max} text={`${bytes(quota.used)} of ${bytes(quota.max)}`} />
      )}
      <div className="panel flush fill">
        <FileManager source={tracked} place="Server" server />
      </div>
      {links.length > 0 && (
        <section className="panel">
          <h2>Public links</h2>
          <p className="muted">Anyone with these links can download the files.</p>
          {links.map(link => (
            <CopyLine key={link} text={link} />
          ))}
        </section>
      )}
    </div>
  );
}

/** Returns the server's native path, suitable for cmdpath, core upload and upload-to-device. */
export function ServerFilePicker({ ext, onPick }: { ext?: string | string[]; onPick: (path: string) => void }) {
  const source = useMemo(() => library.files(), []),
    [path, setPath] = useState<string[]>([]),
    [rows, setRows] = useState<Entry[]>([]),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    source.list(path).then(
      x => {
        if (active) setRows(x);
      },
      e => {
        if (active) setError(String(e.message));
      },
    );
    return () => {
      active = false;
    };
  }, [source, path]);
  const extensions = (Array.isArray(ext) ? ext : ext ? [ext] : []).map(x => x.toLowerCase().replace(/^\*?\.?/, ''));
  const pick = (name: string) => {
    const display = [...path, name];
    if (!LIVE) return onPick(display.join('/'));
    const keys = source.keys?.(path);
    onPick([...(keys ?? path), name].join('/'));
  };
  return (
    <div className="library-picker">
      <div className="fm-bar">
        <Button disabled={!path.length} onClick={() => setPath(p => p.slice(0, -1))}>
          Up
        </Button>
        <span className="clip">Server / {path.join(' / ')}</span>
      </div>
      {error && (
        <p role="alert" className="failed">
          {error}
        </p>
      )}
      {rows
        .filter(e => e.dir || !extensions.length || extensions.some(x => e.name.toLowerCase().endsWith('.' + x)))
        .map(e => (
          <Button
            key={e.name}
            icon={e.dir ? Folder : undefined}
            onClick={() => (e.dir ? setPath(p => [...p, e.name]) : pick(e.name))}
          >
            {e.name}
          </Button>
        ))}
    </div>
  );
}
