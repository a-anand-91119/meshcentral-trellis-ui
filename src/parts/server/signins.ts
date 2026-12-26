import type { Msg } from '../../live/api.ts';

/* Reads what the server console prints about sign-ins. It answers in sentences made for people, so anything that does not fit is left out and not guessed. */

export interface Address {
  address: string;
  windows: number;
}
/** Everybody who has the interface open. `id` is the full id, "user/domain/name". */
export interface SignedIn {
  id: string;
  windows: number;
  from: Address[];
}
export function readSessions(text: string): SignedIn[] {
  const all: SignedIn[] = [];
  for (const line of text.split(/\r?\n/)) {
    const who = /^(user\/.+), \d+ sessions?\.$/.exec(line);
    if (who) {
      all.push({ id: who[1], windows: 0, from: [] });
      continue;
    }
    const one = /^ {4}(\S+) --> (.*)$/.exec(line),
      at = all.at(-1);
    // A window that is closing stays in the list for a moment, marked "CLOSED-1".
    if (!one || !at || /, CLOSED-\w+$/.test(one[2])) continue;
    const old = at.from.find(f => f.address === one[1]);
    at.windows++;
    if (old) old.windows++;
    else at.from.push({ address: one[1], windows: 1 });
  }
  return all.filter(p => p.windows);
}
/** Whether "closeusersessions" found the person. The number it gives counts people and not windows, so it is 0 or 1. Undefined when it did not say. */
export const wasClosed = (text: string) => {
  const m = /Disconnected (\d+) sessions?\./.exec(text);
  return m ? m[1] !== '0' : undefined;
};

/** Somebody the server counts wrong tries for. `who` is an address, a range such as 192.0.2.*, or a name, as the configuration has it. The list for second steps does not name those it refuses. */
export interface Refused {
  who?: string;
  tries?: number;
  /** Refused for this many more minutes. */ left?: number;
}
export interface Guard {
  on: boolean;
  most: number;
  minutes: number;
  /** Minutes somebody stays refused. Without it the oldest try has to become old enough. */ pause?: number;
  list: Refused[];
}
/** For "badlogins" and "bad2fa". Undefined when the answer reads like neither. */
export function readGuard(text: string): Guard | undefined {
  if (/filter is disabled/i.test(text)) return { on: false, most: 0, minutes: 0, list: [] };
  const rule = /^Max is (\d+) bad .+? in (\d+) minute\(s\)(?:, (\d+) minute\(s\) cooloff)?\./.exec(text);
  if (!rule) return undefined;
  const list: Refused[] = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    const held = /^(?:(.+) - )?Cooloff for (-?\d+) minute\(s\)$/.exec(line),
      counted = /^(.+) - (\d+) (?:attempt\(s\) until Cooloff ban|records?)$/.exec(line);
    if (held) list.push({ who: held[1], left: Math.max(0, Number(held[2])) });
    else if (counted) list.push({ who: counted[1], tries: Number(counted[2]) });
  }
  return {
    on: true,
    most: Number(rule[1]),
    minutes: Number(rule[2]),
    pause: rule[3] ? Number(rule[3]) : undefined,
    list,
  };
}
/** Whether an entry of that list is about this address. */
export const covers = (r: Refused, address: string) =>
  r.who === address || (!!r.who?.endsWith('.*') && address.startsWith(r.who.slice(0, -1)));
export const isHeld = (r: Refused, g: Guard) => r.left !== undefined || (r.tries ?? 0) >= g.most;

/** Failed sign-ins from one address, newest first. */
export interface Failed {
  address: string;
  tries: number;
  names: string[];
  last: number;
  /** How many of them only had the second step wrong. */ second: number;
  locked: number;
}
/** From the server's report about sign-ins, which has the good ones as well. It is grouped by person, "user/domain/name". */
export function readFailed(data: Msg | undefined): Failed[] {
  const found = new Map<string, Failed>();
  for (const [id, group] of Object.entries((data?.groups ?? {}) as Record<string, Msg>))
    for (const e of (group.entries ?? []) as Msg[]) {
      if (e.msg !== 108 && e.msg !== 109 && e.msg !== 110) continue;
      const address = String(e.ip ?? ''),
        time = +new Date(e.time),
        name = id.split('/').slice(2).join('/'),
        f = found.get(address) ?? { address, tries: 0, names: [], last: 0, second: 0, locked: 0 };
      f.tries++;
      f.last = Math.max(f.last, time || 0);
      if (name && !f.names.includes(name)) f.names.push(name);
      if (e.msg === 108) f.second++;
      if (e.msg === 109) f.locked++;
      found.set(address, f);
    }
  return [...found.values()].sort((a, b) => b.last - a.last);
}

/** One entry of "dupagents": a device that connected while a connection with the same identity was still open. It has the name of the device, not its id. */
export interface Twin {
  name: string;
  group: string;
  from: string[];
  times: number;
}
export function readTwins(text: string): Twin[] {
  return text
    .split(/\r?\n/)
    .flatMap(line => {
      try {
        const o = JSON.parse(line) as Msg;
        return o && typeof o.name === 'string'
          ? [
              {
                name: o.name,
                group: String(o.group ?? ''),
                from: Array.isArray(o.ip) ? o.ip.map(String) : [],
                times: Number(o.count) || 1,
              },
            ]
          : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.times - a.times);
}
/** After a break in the network a device can be back before the server noticed that it was gone. That counts once or twice. Two computers with one identity push each other out all the time. */
export const isCopy = (t: Twin) => t.times >= 5;
