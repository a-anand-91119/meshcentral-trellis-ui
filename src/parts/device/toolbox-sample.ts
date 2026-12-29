import { log } from '../../store.ts';
import type { Outcome, Seat, Toolbox, WindowsSettings } from './api.ts';
import type { Device } from '../../data/types.ts';
import { hasScreen } from '../../viewers/seats.ts';

/* Invented answers for the Tools tab. */
const later = <T>(v: T, ms = 700) => new Promise<T>(r => setTimeout(() => r(v), ms));
const settings = new Map<string, WindowsSettings>(),
  gone = new Set<string>();
export const settingsOf = (id: string) => {
  if (!settings.has(id))
    settings.set(id, {
      rdp: 3389,
      uac: 'secure',
      drawing: 'default',
      boot: { now: 'normal', next: 'normal' },
      gaps: [],
    });
  return settings.get(id)!;
};
export const toolboxSample = (device: (id: string) => Device | undefined): Toolbox => {
  // The first is at the device, the second uses Remote Desktop, the others went away. Without the first the device waits for a sign-in.
  const seats = (id: string): Seat[] =>
    (device(id)?.users ?? []).flatMap((user, n) => {
      const out = gone.has(`${id} ${user}`);
      if (!n) return { id: 1, user: out ? '' : user, state: out ? 'Connected' : 'Active', station: 'Console' };
      if (out) return [];
      return { id: n + 1, user, state: n > 1 ? 'Disconnected' : 'Active', station: n > 1 ? '' : 'RDP-Tcp#1' };
    });
  return {
    updates: (id, which) =>
      later(
        {
          pending:
            device(id)?.updates === 'ok'
              ? []
              : [
                  {
                    title: '2026-12 Cumulative Update for Windows 11 Version 26H2 for x64-based Systems',
                    kb: ['5071417'],
                    severity: 'Critical',
                  },
                  {
                    title: '2026-12 .NET Framework 3.5 and 4.8.1 Security Update for Windows 11',
                    kb: ['5070982'],
                    severity: 'Important',
                  },
                  { title: 'Intel Corporation - Display - 32.0.101.8250', kb: [] },
                ],
          installed: [
            {
              title: '2026-11 Cumulative Update for Windows 11 Version 26H2 for x64-based Systems',
              kb: ['5069230'],
              severity: 'Critical',
            },
            { title: 'Windows Malicious Software Removal Tool x64 - v5.141', kb: ['890830'] },
            { title: 'Security Intelligence Update for Microsoft Defender Antivirus', kb: ['2267602'] },
          ],
          history: [
            {
              title: 'Security Intelligence Update for Microsoft Defender Antivirus - Version 1.451.118.0',
              kb: ['2267602'],
            },
            { title: '2026-11 Cumulative Update for Windows 11 Version 26H2 for x64-based Systems', kb: ['5069230'] },
          ],
        }[which],
        1400,
      ),
    printers: () =>
      later([
        { name: 'Front desk labels', port: 'USB001', status: 'Idle', errors: [], jobs: 0 },
        {
          name: 'Office laser printer',
          port: 'IP_10.20.4.80',
          address: '10.20.4.80',
          status: 'Stopped',
          errors: ['Paper jam'],
          jobs: 3,
        },
        { name: 'Microsoft Print to PDF', port: 'PORTPROMPT:', status: 'Idle', errors: [], jobs: 0 },
      ]),
    network: id => {
      const d = device(id),
        win = d?.os === 'windows';
      return later({
        cards: [
          {
            name: win ? 'Ethernet' : 'eth0',
            about: win ? 'Intel(R) Ethernet Connection I219-LM' : undefined,
            mac: d?.mac.toUpperCase(),
            up: true,
            wireless: false,
            speed: 1e9,
            addresses: [d?.ip ?? ''],
            gateway: d?.ip.replace(/\d+$/, '1'),
          },
          {
            name: win ? 'Wi-Fi' : 'wlan0',
            about: win ? 'Intel(R) Wi-Fi 6E AX211' : undefined,
            mac: '00:1B:21:7A:10:04',
            up: false,
            wireless: true,
            addresses: [],
          },
        ],
        dns: ['10.20.0.10', '10.20.0.11'],
      });
    },
    wifi: () =>
      later(
        [
          { name: 'Office', id: '3c:84:6a:12:00:01', signal: 92 },
          { name: 'Office guests', id: '3c:84:6a:12:00:02', signal: 88 },
          { name: '', id: '9c:3d:cf:40:11:7e', signal: 31 },
        ],
        1800,
      ),
    controllers: id =>
      later(
        ['g1', 'g4'].includes(device(id)?.group ?? '')
          ? [
              [
                ['Domain', 'LONDON'],
                ['Address', '10.20.0.10'],
              ],
            ]
          : [],
        1500,
      ),
    wakeFrom: () => later(2),
    windows: id => later({ ...settingsOf(id) }),
    async setWindows(id, change) {
      await later(0);
      settings.set(id, { ...settingsOf(id), ...change });
      log('change', 'Changed a Windows setting', id);
    },
    agentLog: () =>
      later([
        { at: Date.now() - 26 * 3600000, text: 'Could not read the battery: device not ready', place: 'meshcore' },
        { at: Date.now() - 90 * 3600000, text: 'Connection to the server timed out', place: 'agentCore' },
      ]),
    screens: id => later(seats(id).filter(hasScreen)),
    seats: id => later(seats(id).filter(s => s.user)),
    async signOut(id, s) {
      await later(0, 1200);
      gone.add(`${id} ${s.user}`);
      log('manual', `Signed out ${s.user}`, id);
    },
    async openFile(ids, path): Promise<Outcome> {
      ids.forEach(id => log('manual', `Asked to open ${path}`, id));
      return later({ how: 'passed', ok: ids, bad: [] });
    },
  };
};
