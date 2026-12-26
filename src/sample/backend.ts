import { weekday } from '../format.ts';
import type { Backend, FileSource, PowerCell, PowerDay, PowerPart, Proc, Service } from '../backend.ts';
import type { Device } from '../data/types.ts';
import { sampleFiles } from './files.ts';
import { closeTab, get, log, set, updateDevice } from '../store.ts';

/* Answers from memory, for "npm run dev". Everything here is invented. */
const device = (id: string) => get().devices.find(d => d.id === id)!;
const each = (ids: string[], text: string, kind: 'manual' | 'command' | 'change' = 'manual') =>
  ids.forEach(id => log(kind, text, id));
const later = <T>(v: T, ms = 0) => new Promise<T>(r => setTimeout(() => r(v), ms));

let procs: Proc[] = (
  [
    [4, 'System', 'SYSTEM', 1.2],
    [912, 'svchost.exe', 'SYSTEM', 0.4],
    [2140, 'explorer.exe', 'grace', 1.8],
    [3388, 'MeshAgent.exe', 'SYSTEM', 0.9],
    [4120, 'msedge.exe', 'grace', 6.3],
    [5016, 'spoolsv.exe', 'SYSTEM', 11.7],
    [6204, 'notepad.exe', 'grace', 0.1],
    [7712, 'SearchHost.exe', 'grace', 0.6],
    [8080, 'Teams.exe', 'grace', 4.4],
  ] as const
).map(([pid, name, user, cpu]) => ({ pid, name, user, cpu }));
const svcs: Service[] = (
  [
    ['Mesh Agent', true],
    ['Print Spooler', true],
    ['Remote Desktop Services', false],
    ['Windows Defender Antivirus', true],
    ['Windows Update', false],
    ['Workstation', true],
  ] as const
).map(([name, on]) => ({ id: name, name, on, state: on ? 'Running' : 'Stopped' }));
export function turnService(id: string, action: 'Start' | 'Stop' | 'Restart') {
  const x = svcs.find(s => s.id === id);
  if (x) {
    x.on = action !== 'Stop';
    x.state = x.on ? 'Running' : 'Stopped';
  }
}
const files = new Map<string, FileSource>(),
  notes: Record<string, string> = { n1: 'Spare ribbons are in cupboard B, second shelf.' };

function week(d: Device) {
  const always = (d.uptime ?? 0) > 1000,
    seed = Number(d.id.slice(1)),
    start = 7 + (seed % 2),
    end = 17 + (seed % 4);
  /** `day` counts from six days ago, today is 6. */
  const cell = (day: number, h: number, weekend: boolean): PowerCell => {
    if (day === 6 && h > 10) return '';
    if (day === 6 && h > 8 && !d.online) return 'off';
    if (always) return 'on';
    if (weekend && day < 6 && !d.tags.includes('pos')) return 'off';
    return h >= start && h < end ? 'on' : h >= end && h < end + 2 ? 'sleep' : 'off';
  };
  return Array.from({ length: 7 }, (_, i): PowerDay => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - 6 + i);
    const parts: PowerPart[] = [],
      off = always ? 0 : ((seed * 7 + i * 13) % 40) / 60; // nobody comes in at the full hour
    for (let h = 0; h < 24; h++) {
      const state = cell(i, h, day.getDay() % 6 === 0),
        last = parts.at(-1);
      if (!state) continue;
      if (last?.state === state) last.size = (h + 1) / 24 - last.at;
      else {
        const at = h ? (h + off) / 24 : 0;
        if (last) last.size = at - last.at;
        parts.push({ state, at, size: (h + 1) / 24 - at, from: 0, to: 0 });
      }
    }
    for (const p of parts) {
      p.from = +day + p.at * 864e5;
      p.to = p.from + p.size * 864e5;
    }
    return { name: weekday(day), parts };
  });
}

/** More than the contract: the sample parts build on the rest. */
export const sample = {
  files(id) {
    if (!files.has(id)) files.set(id, sampleFiles(device(id)));
    return files.get(id)!;
  },
  open() {},
  close() {},
  clipboard: async () => 'SMPL-4117\\\\labels\\badge-layout-v3',
  setClipboard: async () => undefined,
  helped: (id: string) => updateDevice(id, { help: undefined }),

  async power(ids: string[], action: string) {
    if (action === 'Wake')
      setTimeout(() => ids.forEach(id => updateDevice(id, { online: true, seen: 0, uptime: 0 })), 1500);
    if (action.endsWith('ower off')) ids.forEach(id => updateDevice(id, { online: false, seen: 0 }));
    each(ids, `Power action: ${action}`);
  },
  async tag(ids: string[], action: string, tags: string[]) {
    ids.map(device).forEach(d =>
      updateDevice(d.id, {
        tags:
          action === 'Set tags'
            ? tags
            : action === 'Remove tags'
              ? d.tags.filter(x => !tags.includes(x))
              : [...new Set([...d.tags, ...tags])],
      }),
    );
  },
  async move(ids: string[], group: string) {
    ids.forEach(id => updateDevice(id, { group }));
    each(ids, `Moved to ${get().groups.find(g => g.id === group)!.name}`, 'change');
  },
  async remove(ids: string[], _uninstall?: boolean) {
    ids.forEach(closeTab);
    set(s => ({ devices: s.devices.filter(d => !ids.includes(d.id)) }));
  },

  notes: async (id: string) => notes[id] ?? '',
  async saveNotes(id: string, text: string) {
    notes[id] = text;
    log('manual', 'Edited notes', id);
  },
  async addEvent(id, text) {
    log('manual', text, id);
  },
  week: async (d: Device) => week(d),
  details: async () => [],
  processes: async (_id: string) => later(procs),
  async endProcess(_id, p) {
    procs = procs.filter(x => x.pid !== p.pid);
  },
  services: async (_id: string) => later(svcs.map(s => ({ ...s }))),
  console(id: string | undefined, on: (text: string) => void) {
    const d = id ? device(id) : undefined;
    const answers: Record<string, string> = d
      ? {
          help: 'agentstats, amtconfig, coredump, info, netinfo, osinfo, ps, setclip, toast, users, versions',
          info: `Current core: MeshCore\nAgent time: 24/12/2026 10:42\nAgent ID: ${d.serial}\nServer URL: wss://mesh.example.com/agent.ashx\nCapabilities: Desktop, Terminal, Files, Console`,
          osinfo: `${d.osName}\n${d.cpu}, ${d.ram} GB`,
          netinfo: `eth0  ${d.ip}  ${d.mac}`,
          users: d.users.join('\n') || 'No active users',
          ps: '3388 MeshAgent\n5016 spoolsv\n2140 explorer',
          versions: 'openssl 3.0.18\nzlib 1.3.1',
          agentstats: 'Heap 11.2 MB, 4 timers, 1 control channel',
        }
      : {
          help: 'agentstats, args, dbstats, info, relays, removeinactivedevices, serverupdate, showconfig, usersessions, webstats',
          info: 'MeshCentral 1.3.3, sample instance\nDatabase: NeDB\nPlatform: linux',
          usersessions: 'priya: 1 session\nmarcus: 2 sessions\nlena: 1 session',
          relays: '2 active relay sessions',
          dbstats: '25 devices, 6 users, 18,402 events',
        };
    return {
      greeting: d
        ? `Connected to the agent on ${d.name}. Type help for commands.`
        : 'Server console. Type help for commands.',
      send: (c: string) =>
        on(answers[c.toLowerCase()] ?? `Unknown command "${c}", type "help" for a list of commands.`),
      stop() {},
    };
  },
} satisfies Backend & Record<string, unknown>;
