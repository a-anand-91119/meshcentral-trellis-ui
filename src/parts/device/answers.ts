/* Reads what the agent's console commands print. Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0.
   The texts are written in agents/meshcore.js of the server, so they fit the server's version, not that of the agent. No requests here. */
import type { AgentEntry, Boot, Card, Printer, Spotted, Update } from './api.ts';

const lines = (t: string) => t.replace(/\r/g, '').split('\n');

/** "  [3] 2026-12 Cumulative Update (KB5070001, KB5070002) [Critical]". Titles can hold brackets of their own. */
export function toUpdates(text: string): Update[] {
  return lines(text).flatMap(l => {
    const m = /^\s*\[\d+\] (.+)$/.exec(l);
    if (!m) return [];
    let title = m[1].trim(),
      severity: string | undefined;
    const s = / \[(Critical|Important|Moderate|Low)\]$/.exec(title);
    if (s) {
      severity = s[1];
      title = title.slice(0, s.index);
    }
    const k = / \(((?:KB)?\d{4,8}(?:, (?:KB)?\d{4,8})*)\)$/.exec(title);
    if (k) title = title.slice(0, k.index);
    const kb = [
      ...new Set(
        [...(k?.[1].split(', ') ?? []), ...(title.match(/\bKB\d{4,8}\b/g) ?? [])].map(x => x.replace(/^KB/, '')),
      ),
    ];
    return [{ title: title.replace(/ \(KB\d{4,8}\)/g, '').trim(), kb, severity }];
  });
}

const states = 'Other|Unknown|Idle|Printing|Warmup|Stopped|Offline';
const system = new RegExp(
  `^(.*) - ([^()]*?)(?: \\((.*)\\))? \\[(${states})\\](?: \\[(?!\\d+ jobs? queued\\])([^\\]]*)\\])?(?: \\[(\\d+) jobs? queued\\])?$`,
);
export function toPrinter(line: string): Printer | undefined {
  const s = system.exec(line);
  if (s)
    return {
      name: s[1],
      port: s[2],
      address: s[3] && s[3] !== s[2] ? s[3] : undefined,
      status: s[4],
      errors: s[5]?.split(', ') ?? [],
      jobs: Number(s[6] ?? 0),
    };
  const p = /^(.*) \[User\/AD-GPO\](?: - (.*))? \(source: (.*)\)$/.exec(line);
  return p
    ? { name: p[1], port: p[2] ?? '', status: '', errors: [], jobs: 0, person: p[3] === 'HKLM' ? 'Everyone' : p[3] }
    : undefined;
}

type Tree = { [k: string]: Tree | string };
/** The agent's way to print an object: "name: {", then one line per value, then "}". Texts are in quotes that are not escaped. */
export function toTree(text: string): Tree {
  const root: Tree = {},
    open = [root];
  for (const l of lines(text).slice(1)) {
    if (/^\s*}\s*$/.test(l)) {
      if (open.length > 1) open.pop();
      continue;
    }
    const m = /^\s*(.+?): (.*)$/.exec(l);
    if (!m) continue;
    if (m[2] === '{') {
      const next: Tree = {};
      open.at(-1)![m[1]] = next;
      open.push(next);
    } else open.at(-1)![m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return root;
}
/** Undefined when no part of it is a network address: then it is the output of something else. */
export function toCards(text: string): Card[] | undefined {
  const tree = Object.entries(toTree(text));
  if (
    !tree.some(
      ([, c]) =>
        typeof c === 'object' && Object.values(c).some(a => typeof a === 'object' && 'address' in a && 'family' in a),
    )
  )
    return;
  return tree.flatMap(([name, c]) => {
    const all = Object.values(c).filter((x): x is Tree => typeof x === 'object'),
      a = all[0];
    if (!a) return [];
    const of = (k: string) => (typeof a[k] === 'string' ? a[k] : undefined),
      speed = Number(of('speed'));
    if (/^00:00:00:00/.test(of('mac') ?? '') || of('type') === 'loopback') return [];
    return [
      {
        name,
        about: of('desc'),
        mac: of('mac'),
        up: of('status') ? of('status') === 'up' : undefined,
        wireless: of('type') === 'wireless',
        speed: speed > 0 && speed < 9e18 ? speed : undefined,
        addresses: all.flatMap(x => (typeof x.address === 'string' ? [x.address.split('%')[0]] : [])),
        gateway: all.map(x => x.gateway).find((g): g is string => typeof g === 'string' && g !== '0.0.0.0'),
      },
    ];
  });
}
export const toDns = (text: string) =>
  text
    .replace(/^DNS Servers: /, '')
    .split(', ')
    .map(x => x.trim())
    .filter(Boolean);
/** "wifiScanner: [aa:bb:cc:dd:ee:ff]: Office (82)". Linux gives the signal as part of 70 or in dBm, Windows as percent. */
export function toSpotted(line: string): Spotted | undefined {
  const m = /^wifiScanner: \[(.*?)\]: (.*) \((.*)\)$/.exec(line);
  return m
    ? {
        name: m[2] === 'undefined' ? '' : m[2],
        id: m[1].trim(),
        signal: m[3] === 'undefined' ? undefined : Number(m[3]) || undefined,
      }
    : undefined;
}

const boots: Record<string, Boot> = { NORMAL: 'normal', SAFE_MODE: 'safe', SAFE_MODE_NETWORK: 'network' };
export function toBoot(text: string): { now: Boot; next: Boot } | undefined {
  const m = /^Current: (\w+), NextBoot: (\w+)/.exec(text);
  return m && boots[m[1]] && boots[m[2]] ? { now: boots[m[1]], next: boots[m[2]] } : undefined;
}

/** When a line break is missing in the log file, the agent takes the rest of the entry and the next one for part of the file name. */
const where = (file: string, line: unknown) => {
  const m = /^(.+?):(\d+) \(/.exec(file);
  return m ? `${m[1]}:${m[2]}` : `${file}${line ? `:${line}` : ''}`;
};
/** Undefined when this is something else. Whatever runs in a shell on the device is printed into the same console, for everybody. */
export function toLog(text: string): AgentEntry[] | undefined {
  let all: unknown;
  try {
    all = JSON.parse(text);
  } catch {
    return;
  }
  if (!Array.isArray(all) || !all.every(e => e && typeof e === 'object' && 't' in e && 'm' in e)) return;
  return all
    .map(e => ({
      at: Number(e.t) > 0 ? Number(e.t) * 1000 : undefined,
      text: String(e.m ?? '').trim(),
      place: [e.fn, e.f && where(String(e.f), e.l)].filter(Boolean).join(', ') || undefined,
    }))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/** One session of the answer to "users". */
export function toSession(text: string): Record<string, unknown> | undefined {
  if (text[0] !== '{') return;
  try {
    const s = JSON.parse(text);
    return 'SessionId' in s && 'State' in s ? s : undefined;
  } catch {
    return;
  }
}
/** The table of the Windows program "quser". The words change with the language, the columns do not: 22 for the name, 19 for the kind of session, then the number. */
export const toNames = (text: string) =>
  new Map(
    lines(text).flatMap(l => {
      const n = /^\s*(\d+)\s/.exec(l.slice(38)),
        name = l.slice(1, 23).trim();
      return n && name && /^[ >]/.test(l) ? [[Number(n[1]), name] as const] : [];
    }),
  );
