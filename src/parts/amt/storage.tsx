/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { toast } from '../../store.ts';
import { Button, Dialog, Field, confirmFirst } from '../../ui/kit.tsx';
import type { Msg } from '../../live/api.ts';
import type { Session } from './api.ts';
import { ImageFile } from './file.tsx';

export function StorageFile({ data, session, refresh }: { data: Msg; session: Session; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const path = [data.vendor, data.app, data.name].filter(Boolean);
  const download = async () => {
    setBusy(true);
    try {
      const raw = await session.storage('GET', path);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))]));
      link.download = data.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="amt-row">
      <Button icon={Download} disabled={busy} onClick={download}>
        Download
      </Button>
      <Button
        icon={Trash2}
        kind="quiet"
        onClick={() =>
          confirmFirst('Delete file?', 'Delete', 'Remove ' + data.name + ' from firmware storage?', async () => {
            await session.storage('DELETE', path);
            refresh();
          })
        }
      >
        Delete
      </Button>
    </div>
  );
}
export function UploadFile({ session, refresh }: { session: Session; refresh: () => void }) {
  const [file, setFile] = useState<File>(),
    [vendor, setVendor] = useState(''),
    [app, setApp] = useState(''),
    [name, setName] = useState(''),
    [type, setType] = useState(''),
    [link, setLink] = useState('');
  return (
    <Dialog
      title="Upload to firmware storage"
      ok="Upload"
      onOk={async () => {
        if (!file) throw Error('Choose a file.');
        const root = !vendor && !app && /^(logon|index)\.htm$/i.test(name);
        if (!(root ? [name] : [vendor, app, name]).every(s => /^[A-Za-z0-9_.-]{1,11}$/.test(s)))
          throw Error('Use letters, numbers, periods, underscores or hyphens for each name.');
        if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(type)) throw Error('Enter a valid media type.');
        const info =
          '<metadata><headers>' +
          (file.name.endsWith('.gz') ? '<h>Content-Encoding: gzip</h>' : '') +
          '<h>Content-Type: ' +
          type +
          '</h></headers>' +
          (link
            ? '<link>' + link.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</link>'
            : '') +
          '</metadata>';
        const data = new Uint8Array(await file.arrayBuffer());
        let body = info;
        for (let i = 0; i < data.length; i += 8192) body += String.fromCharCode(...data.subarray(i, i + 8192));
        await session.storage('PUT', root ? [name.toLowerCase()] : [vendor, app, name], body);
        refresh();
      }}
    >
      <p>Choose a small file. Uploading to an existing path replaces the file.</p>
      <ImageFile
        label="File"
        accept="*/*"
        value={file}
        choose={f => {
          setFile(f);
          setName(f?.name.replace(/\.gz$/, '').slice(0, 11) || '');
          setType(f?.type || 'application/octet-stream');
        }}
      />
      <Field label="Vendor" hint="Leave vendor and application empty for index.htm or logon.htm.">
        <input maxLength={11} value={vendor} onChange={e => setVendor(e.target.value)} />
      </Field>
      <Field label="Application">
        <input maxLength={11} value={app} onChange={e => setApp(e.target.value)} />
      </Field>
      <Field label="File name">
        <input required maxLength={11} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="Media type">
        <input required value={type} onChange={e => setType(e.target.value)} />
      </Field>
      <Field label="Link text (optional)">
        <input value={link} onChange={e => setLink(e.target.value)} />
      </Field>
    </Dialog>
  );
}
