import { sampleServerFiles } from '../../sample/files.ts';
import type { Entry } from '../../backend.ts';
import type { LibraryApi, ServerSource } from './api.ts';
/** One tree for every page, so what is saved on one of them is there on the others. */
let shared: ServerSource | undefined;
const script = (name: string, day: string, text: string): Entry => ({ name, day, text, size: new Blob([text]).size });
const scripts: [string, Entry][] = [
  [
    'My files',
    {
      name: 'Scripts',
      day: '2026-12-21',
      dir: [
        script(
          'Free up space.ps1',
          '2026-12-21',
          '# Empties the temporary folders and says how much room is left\n$old = (Get-Date).AddDays(-14)\nGet-ChildItem $env:TEMP -Recurse -Force -ErrorAction SilentlyContinue | Where-Object LastWriteTime -lt $old | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue\nGet-PSDrive C | Select-Object Used, Free\n',
        ),
        script(
          'Reload web server.sh',
          '2026-12-18',
          '#!/bin/sh\n# Checks the settings of nginx and loads them\nset -e\nnginx -t\nsystemctl reload nginx\nsystemctl is-active nginx\n',
        ),
        script('Agent details.agentconsole', '2026-11-30', 'info\n'),
      ],
    },
  ],
  [
    'Head office',
    {
      name: 'Scripts',
      day: '2026-12-22',
      dir: [
        script(
          'Map the team drive.bat',
          '2026-12-22',
          '@echo off\nREM Connects drive T: to the shared folder of the office\nnet use T: /delete /y >nul 2>&1\nnet use T: \\\\files.example.com\\team /persistent:yes\n',
        ),
        script(
          'Clear printer queue.ps1',
          '2026-12-09',
          '<#\n.SYNOPSIS\nRemoves stuck print jobs and starts the print service again\n#>\nStop-Service Spooler\nRemove-Item "$env:SystemRoot\\System32\\spool\\PRINTERS\\*" -Force\nStart-Service Spooler\nGet-Service Spooler\n',
        ),
      ],
    },
  ],
];
function make(): ServerSource {
  const source: ServerSource = sampleServerFiles(),
    upload = source.upload.bind(source),
    list = source.list.bind(source),
    quotas = new Map<string, number>();
  let root: Entry[] | undefined;
  const ready = list([]).then(rows => {
    root = rows;
    for (const [place, folder] of scripts) rows.find(e => e.name === place)?.dir?.push(folder);
  });
  const size = (entries: Entry[]): number => entries.reduce((n, e) => n + (e.dir ? size(e.dir) : (e.size ?? 0)), 0);
  source.list = async p => {
    await ready;
    const rows = await list(p);
    if (p.length) quotas.set(p[0], size(await list([p[0]])));
    return rows;
  };
  source.peek = p => p.reduce<Entry[] | undefined>((l, name) => l?.find(e => e.name === name)?.dir, root);
  source.upload = async (p, f, progress) => {
    await upload(p, f, progress);
    if (/\.(txt|log|json|csv|md|sh|ps1|bat|agentconsole|ini|conf)$/i.test(f.name))
      await source.write(p, f.name, await f.text());
  };
  source.quota = p => (p.length ? { used: quotas.get(p[0]) ?? 0, max: 104857600 } : undefined);
  source.publicLink = (p, name) =>
    p[1] === 'Public'
      ? 'https://files.example.invalid/' + [...p.slice(2), name].map(encodeURIComponent).join('/')
      : undefined;
  return source;
}
export const sample: LibraryApi = {
  files: () => (shared ??= make()),
  download: async r => {
    const start = Date.now(),
      protocol = r.protocol ?? 1,
      parts: Uint8Array<ArrayBuffer>[] = [];
    const block = (type: number, flags: number, time: number, data: Uint8Array<ArrayBuffer>) => {
      const b = new Uint8Array(16 + data.length),
        v = new DataView(b.buffer);
      v.setUint16(0, type);
      v.setUint16(2, flags);
      v.setUint32(4, data.length);
      v.setUint32(8, Math.floor(time / 4294967296));
      v.setUint32(12, time % 4294967296);
      b.set(data, 16);
      parts.push(b);
    };
    const text = (v: string) => new TextEncoder().encode(v);
    block(
      1,
      0,
      start,
      text(
        JSON.stringify({
          magic: 'MeshCentralRelaySession',
          ver: 1,
          protocol,
          time: new Date(start).toISOString(),
          username: 'Operator',
          devicename: r.name ?? 'Lab device',
        }),
      ),
    );
    if (protocol === 2) {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 600;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#17191b';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#eeeeee';
      ctx.font = '24px sans-serif';
      ctx.fillText('Example desktop recording', 40, 70);
      ctx.font = '16px monospace';
      ctx.fillText('This file contains demonstration data.', 40, 120);
      const png = await new Promise<Blob>((done, fail) =>
        c.toBlob(b => (b ? done(b) : fail(new Error('Could not create example recording'))), 'image/png'),
      );
      const image = new Uint8Array(await png.arrayBuffer());
      const size = new Uint8Array([0, 7, 0, 8, 3, 192, 2, 88]);
      block(2, 1, start, size);
      const tile = new Uint8Array(8 + image.length);
      new DataView(tile.buffer).setUint16(0, 3);
      new DataView(tile.buffer).setUint16(2, tile.length);
      tile.set(image, 8);
      block(2, 1, start + 100, tile);
    } else
      block(
        2,
        protocol === 5 ? 2 : 1,
        start + 100,
        text(
          protocol === 5
            ? JSON.stringify({ action: 'ls', path: '/home' })
            : 'Example terminal recording\r\n$ uptime\r\nup 4 days, load average 0.02\r\n',
        ),
      );
    block(3, 0, start + (r.lengthTime ?? 5) * 1000, text('MeshCentralMCREC'));
    const url = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' })),
      a = document.createElement('a');
    a.href = url;
    a.download = 'example-recording.mcrec';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  events: async () => [],
  recordings: async () => [],
  report: async options =>
    options.type === 2
      ? {
          columns: [
            { id: 'user', title: 'User' },
            { id: 'sessions', title: 'Sessions', sumBy: true },
            { id: 'sent', title: 'Bytes out', sumBy: true },
            { id: 'received', title: 'Bytes in', sumBy: true },
          ],
          groups: {
            '0': {
              entries: [
                { user: 'Operator', sessions: 14, sent: 42000000, received: 310000000 },
                { user: 'Administrator', sessions: 9, sent: 18000000, received: 1200000000 },
              ],
            },
          },
        }
      : options.type === 3
        ? {
            columns: [
              { id: 'user', title: 'User' },
              { id: 'time', title: 'Time', format: 'datetime' },
              { id: 'ip', title: 'IP address' },
              { id: 'msg', title: 'Message', format: 'msg' },
            ],
            groups: {
              '0': {
                entries: [
                  { user: 'Operator', time: Date.now() - 3600000, ip: '192.0.2.20', msg: 107 },
                  { user: 'Administrator', time: Date.now() - 7200000, ip: '192.0.2.21', msg: 110 },
                ],
              },
            },
          }
        : options.type === 4
          ? {
              columns: [
                { id: 'type', title: 'Record type' },
                { id: 'count', title: 'Count', sumBy: true },
              ],
              groups: {
                '0': {
                  entries: [
                    { type: 'Devices', count: 25 },
                    { type: 'Events', count: 18402 },
                  ],
                },
              },
            }
          : {
              columns: [
                { id: 'user', title: 'User' },
                { id: 'device', title: 'Device' },
                { id: 'length', title: 'Length', format: 'seconds', sumBy: true },
              ],
              groups: {
                'Example sessions': {
                  entries: [
                    { user: 'Operator', device: 'LAB-DESKTOP', length: 760 },
                    { user: 'Administrator', device: 'LAB-SERVER', length: 1240 },
                  ],
                },
              },
            },
  subscribe: () => () => {},
};
