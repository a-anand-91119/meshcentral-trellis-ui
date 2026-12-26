import type { Entry } from '../backend.ts';
import type { Os } from './types.ts';
const f = (name: string, size: number, day: string, text?: string): Entry => ({ name, size, day, text });
const dir = (name: string, kids: Entry[], day = '2026-12-20'): Entry => ({ name, dir: kids, day });

export function remoteFiles(os: Os): Entry[] {
  const log =
    '2026-12-24 08:02:11 service started\n2026-12-24 08:02:12 ribbon low\n2026-12-24 08:14:40 queue paused by operator\n';
  if (os === 'windows')
    return [
      {
        ...dir('C:', [
          dir('Program Files', [
            dir('Mesh Agent', [
              f('MeshAgent.exe', 3812000, '2026-11-30'),
              f('MeshAgent.log', 18200, '2026-12-24', log),
            ]),
            dir('Shelf Labels', [
              f('labels.exe', 22100000, '2026-06-02'),
              f('settings.ini', 640, '2026-12-01', '[printer]\nname=Badge printer\nspeed=4\n'),
            ]),
          ]),
          dir('Users', [
            dir('grace', [
              dir('Desktop', [
                f('shift-notes.txt', 212, '2026-12-23', 'Printer asks for a new ribbon every morning.\n'),
                f('visitor-list.xlsx', 48100, '2026-12-24'),
              ]),
              dir('Documents', [
                f('badge-layout-v3.lbl', 91200, '2026-12-11'),
                f('Floor plan.pdf', 2310000, '2026-09-14'),
              ]),
              dir('Downloads', [f('driver-setup.exe', 61200000, '2026-12-24')]),
            ]),
            dir('Public', []),
          ]),
          dir('Windows', [
            dir('System32', [f('cmd.exe', 323584, '2026-11-11')]),
            f('win.ini', 92, '2026-04-01', '; for 16-bit app support\n'),
          ]),
          dir('Temp', [f('print-queue.log', 9420, '2026-12-24', log)]),
        ]),
        drive: true,
      },
      { ...dir('D:', [dir('Backups', [f('december.zip', 910000000, '2026-12-23')])]), drive: true },
    ];
  if (os === 'android')
    return [
      dir('sdcard', [
        dir('Download', [f('count-aisle-7.csv', 4210, '2026-12-24', 'sku,count\nLR500,14\n')]),
        dir('DCIM', [f('IMG_0441.jpg', 3120000, '2026-12-22')]),
      ]),
    ];
  return [
    dir('etc', [
      dir('nginx', [
        f('nginx.conf', 1480, '2026-12-18', 'worker_processes auto;\n\nevents { worker_connections 1024; }\n'),
      ]),
      f('hostname', 11, '2026-02-03', 'srv-web-01\n'),
      f('hosts', 220, '2026-02-03', '127.0.0.1 localhost\n'),
    ]),
    dir('home', [
      dir('ops', [
        dir('scripts', [f('deploy.sh', 822, '2026-12-19', '#!/bin/sh\nset -e\ngit pull\nsystemctl reload nginx\n')]),
        f('notes.txt', 140, '2026-12-10', 'Rotate certificates in January.\n'),
      ]),
    ]),
    dir('var', [
      dir('log', [f('syslog', 4120000, '2026-12-24'), f('nginx-access.log', 88200000, '2026-12-24')]),
      dir('www', [f('index.html', 5210, '2026-12-19', '<!doctype html>\n<title>Hello</title>\n')]),
    ]),
    dir('tmp', []),
  ];
}
export const serverFiles = (): Entry[] => [
  dir('My files', [
    dir('Installers', [f('label-studio-6.2.msi', 48200000, '2026-12-02'), f('vpn-client.pkg', 31400000, '2026-10-21')]),
    { ...dir('Public', [f('support-guide.pdf', 1840000, '2026-11-05')]), shared: true },
    f('store-devices.csv', 9120, '2026-12-12', 'name,site\nOSL-POS-1,Oslo\n'),
  ]),
  dir('Head office', [dir('Drivers', [f('badge-printer-4.1.zip', 61200000, '2026-12-24')])]),
  dir('Warehouse', [f('labels-2026.zip', 4200000, '2026-12-24')]),
];
