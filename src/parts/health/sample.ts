import type { Msg } from '../../live/api.ts';
import type { Device } from '../../data/types.ts';
import { get, updateDevice } from '../../store.ts';
import { list } from '../list/index.ts';
import type { Program } from '../device/api.ts';
import type { HealthApi } from './api.ts';
import { LIVE } from '../../mode.ts';

/* The invented devices, with a few more troubles so that every kind shows up. */
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms)),
  hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7),
  of = (id: string) => get().devices.find(d => d.id === id);
if (!LIVE) {
  updateDevice('n11', { seen: 41 * 1440 });
  const pack = of('n7');
  if (pack) updateDevice('n7', { disks: pack.disks.map(x => ({ ...x, encrypted: false })) });
}
const older = new Set(['n16', 'n24']),
  reasons: Record<string, string[]> = { n3: ['Windows Update', 'File Rename'] };
function record(d: Device): Msg {
  const n = list.record(d),
    win = d.os === 'windows',
    server = /Server/.test(d.osName),
    off = d.antivirus === 'off';
  return {
    ...n,
    agent: { ...n.agent, core: older.has(d.id) ? 'Mar 14 2026, 3021177650' : 'Nov 30 2026, 1184093245', root: true },
    ...(win
      ? {
          pr: d.rebootPending ? (reasons[d.id] ?? ['Windows Update']) : [],
          ...(server
            ? {
                wsc: { antiVirus: 'UNKNOWN', firewall: 'UNKNOWN', autoUpdate: 'UNKNOWN' },
                defender: { RealTimeProtection: true },
              }
            : {
                av: [
                  {
                    product: d.group === 'g1' ? 'Microsoft Defender Antivirus' : 'Sample Endpoint Protection',
                    enabled: !off,
                    updated: !off && d.antivirus === 'ok',
                  },
                ],
              }),
        }
      : {}),
  };
}
const p = (name: string, version: string, publisher: string, store = false): Program => ({
  name,
  version,
  publisher,
  store,
});
/** Not every device is on the same version, which is what one searches for. */
function programs(d: Device, store: boolean): Program[] {
  const h = hash(d.id),
    one = <T>(...v: T[]) => v[h % v.length];
  if (store)
    return d.os === 'windows'
      ? [
          p('Microsoft.WindowsCalculator', '11.2510.4.0', 'Microsoft', true),
          p('Microsoft.WindowsTerminal', one('1.23.12681.0', '1.22.10731.0'), 'Microsoft', true),
        ]
      : [];
  if (d.os === 'linux')
    return [
      p('curl', one('8.5.0-2ubuntu10.6', '8.14.1-2'), 'Ubuntu Developers'),
      p('nginx', '1.24.0-2ubuntu7.5', 'Ubuntu Developers'),
      p('openssl', one('3.0.13-0ubuntu3.6', '3.5.1-1'), 'Ubuntu Developers'),
      p('python3', '3.12.3-0ubuntu2', 'Ubuntu Developers'),
    ];
  if (d.os === 'mac')
    return [
      p('Safari', '26.2', 'Apple'),
      p('Google Chrome', '143.0.7499.170', 'Google'),
      p('VPN Client', '9.4.1', 'Sample Networks'),
    ];
  return [
    p('7-Zip', one('26.01', '24.09', '26.01'), '7-Zip'),
    p('Google Chrome', one('143.0.7499.170', '143.0.7499.170', '141.0.7390.123'), 'Google'),
    p('Microsoft Edge', '148.0.3967', 'Microsoft'),
    p('Microsoft 365 Apps', '16.0.19822', 'Microsoft'),
    ...(d.group === 'g4' || d.id === 'n5' ? [] : [p('VPN Client', one('9.4.1', '9.4.1', '8.9.0'), 'Sample Networks')]),
    ...(d.group === 'g2' ? [p('Shelf Labels', one('6.2.0', '6.1.4'), 'Sample Labels')] : []),
  ];
}
export const sample: HealthApi = {
  record,
  mayDisks: id => !!of(id),
  async disks(id) {
    const d = of(id)!;
    await wait(300 + (hash(id) % 900));
    if (d.os === 'android') throw new Error('The server has no hardware details of this device');
    return {
      at: d.online ? Date.now() : Date.now() - d.seen * 60000,
      disks: d.disks.map(x => ({
        name: x.name,
        ...(x.label ? { label: x.label } : {}),
        size: x.size * 1e9,
        free: x.size * 1e9 * (1 - x.used),
        used: x.used,
        ...(d.os === 'windows'
          ? { lock: x.encrypted ? { ok: true, text: 'encrypted' } : { ok: false, text: 'not encrypted' } }
          : {}),
      })),
    };
  },
  async programs(id, store) {
    const d = of(id)!;
    await wait(400 + (hash(id) % 1700));
    if (d.os === 'android') throw new Error('Not supported');
    if (d.id === 'n14') throw new Error('No answer from the device');
    return programs(d, store);
  },
};
