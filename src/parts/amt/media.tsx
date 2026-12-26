import { ImageFile } from './file.tsx';
import { useEffect, useRef, useState } from 'react';
import type { Device } from '../../data/types.ts';
import { Button, Field, Select } from '../../ui/kit.tsx';
import { amt } from './service.ts';
import type { Media } from './api.ts';

export function Images({ d }: { d: Device }) {
  const [media, setMedia] = useState<Media>({ start: 0, server: false }),
    [files, setFiles] = useState<string[]>(),
    [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false);
  const stop = useRef<() => void>(undefined),
    generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
      stop.current?.();
    },
    [],
  );
  useEffect(() => {
    if (media.server) amt.images(d).then(setFiles, e => setStatus(e.message));
  }, [media.server, d.id]);
  const attach = async () => {
    const token = ++generation.current;
    for (const [file, size] of [
      [media.disk, 512],
      [media.cd, 2048],
    ] as const)
      if (file instanceof File && (!file.size || file.size % size))
        return setStatus('Choose a nonempty image with whole ' + size + '-byte sectors.');
    setBusy(true);
    setStatus('Connecting');
    try {
      const release = await amt.mount(d, media, text => {
        if (token === generation.current) setStatus(text);
      });
      if (token !== generation.current) release();
      else stop.current = release;
    } catch (e) {
      setStatus((e as Error).message);
      setBusy(false);
    }
  };
  const starts = ['On next boot', 'Graceful', 'Immediate'];
  return (
    <details className="amt-images">
      <summary>Disk images (IDE-R){busy ? ' · ' + status : ''}</summary>
      <p className="muted">Keep this view open while the device uses an image.</p>
      {!busy && (
        <div className="amt-row">
          <Field label="Source">
            <Select
              options={['This computer', 'Server files']}
              value={media.server ? 'Server files' : 'This computer'}
              onChange={v => {
                setMedia({ server: v === 'Server files', start: media.start });
                setStatus('');
              }}
            />
          </Field>
          {(['cd', 'disk'] as const).map(key => {
            const ext = key === 'cd' ? '.iso' : '.img';
            const label = key === 'cd' ? 'CD/DVD (.iso)' : 'Floppy (.img)';
            if (!media.server)
              return (
                <ImageFile
                  key={key}
                  label={label}
                  accept={ext}
                  value={media[key]}
                  choose={file => setMedia({ ...media, [key]: file })}
                />
              );
            return (
              <Field key={key} label={label}>
                <Select
                  value={String(media[key] || 'None')}
                  options={['None', ...(files ?? []).filter(f => f.toLowerCase().endsWith(ext))]}
                  onChange={v => setMedia({ ...media, [key]: v === 'None' ? undefined : v })}
                />
              </Field>
            );
          })}
          <Field label="Start">
            <Select
              options={starts}
              value={starts[media.start]}
              onChange={v => setMedia({ ...media, start: starts.indexOf(v) })}
            />
          </Field>
        </div>
      )}
      {media.server && !busy && files?.length === 0 && <p>No images found in your server files.</p>}
      <div className="amt-row">
        {busy ? (
          <Button
            onClick={() => {
              generation.current++;
              stop.current?.();
              stop.current = undefined;
              setBusy(false);
              setStatus('');
              setMedia({ start: media.start, server: media.server });
            }}
          >
            Detach
          </Button>
        ) : (
          <Button disabled={!media.disk && !media.cd} onClick={attach}>
            Attach
          </Button>
        )}
        <span role="status">{status}</span>
      </div>
    </details>
  );
}
