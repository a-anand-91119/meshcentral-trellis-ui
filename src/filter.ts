/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import type { Device } from './data/types.ts';
import type { Msg } from './live/api.ts';

/** What the search needs to know besides the records themselves. */
export interface SearchContext {
  mesh(id: string): Msg | undefined;
  starred(id: string): boolean;
  /** Server settings: a name search looks at both names, and at the group's name. */
  bothNames?: boolean;
  groupNames?: boolean;
  /** The list shows the names the systems report. */
  realNames?: boolean;
  /** The server already filtered by name, so both names count. */
  byServer?: boolean;
}
type Test = (n: Msg) => boolean;
const low = (v: unknown) => String(v ?? '').toLowerCase();
const prefixes: [string, string][] = [
  ['user:', 'user'],
  ['u:', 'user'],
  ['ip:', 'ip'],
  ['group:', 'group'],
  ['g:', 'group'],
  ['tag:', 'tag'],
  ['t:', 'tag'],
  ['atag:', 'atag'],
  ['a:', 'atag'],
  ['os:', 'os'],
  ['amt:', 'amt'],
  ['desc:', 'desc'],
  ['connectivity:', 'conn'],
  ['c:', 'conn'],
];

/** The device search of the stock page, with one addition: "ip:" also finds the local address, because that is the one the list shows. Otherwise word for word: "," and " or " for any, " and " for all, "!" for not. Quotes have no meaning. */
export function matcher(query: string, c: SearchContext): Test {
  const q = query.toLowerCase().trim();
  if (!q) return () => true;
  const any = q
    .split(',')
    .flatMap(p => p.split(' or '))
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => p.split(' and ').map(t => term(t, c)));
  return n => any.some(all => all.every(t => t(n)));
}
function term(text: string, c: SearchContext): Test {
  if (text.startsWith('!')) {
    const t = word(text.slice(1), c);
    return n => !t(n);
  }
  return word(text, c);
}
function word(x: string, c: SearchContext): Test {
  if (!x) return () => true;
  if (x === '*') return n => c.starred(n._id);
  const wsc = ['wsc:ok', 'wsc:noav', 'wsc:noupdate', 'wsc:nofirewall', 'wsc:any'].indexOf(x);
  if (wsc >= 0)
    return ({ wsc: w }) => {
      if (!w) return false;
      const av = w.antiVirus === 'OK',
        up = w.autoUpdate === 'OK',
        fw = w.firewall === 'OK';
      return wsc === 0 ? av && up && fw : wsc === 1 ? !av : wsc === 2 ? !up : wsc === 3 ? !fw : !(av && up && fw);
    };
  const found = prefixes.find(([p]) => x.startsWith(p)),
    v = found ? x.slice(found[0].length) : x,
    has = (s: unknown) => low(s).includes(v);
  switch (found?.[1]) {
    case 'user':
      return n => (n.users ?? []).some((u: string, i: number) => has(u) || (n.upnusers?.[i] && has(n.upnusers[i])));
    case 'ip':
      return n => [n.ip, n.defaultRouteIp, n.defaultRouteIp6].some(a => a != null && has(a));
    case 'group':
      return n => {
        const m = c.mesh(n.meshid);
        return !!m && has(m.name);
      };
    case 'tag':
      return n => (n.tags == null ? v === '' : n.tags.some(has));
    case 'atag':
      return n => n.agent != null && (n.agent.tag == null ? v === '' : has(n.agent.tag));
    case 'os':
      return n => n.osdesc != null && has(n.osdesc);
    case 'amt':
      return n => n.intelamt != null && (v === '' || n.intelamt.state == v); // "amt: 2" counts as 2, like the stock page
    case 'desc':
      return n => !!n.desc && has(n.desc);
    case 'conn':
      return n => links(n, c.mesh(n.meshid)).includes(v);
  }
  const other = (n: Msg) => has(n.rname || n.name);
  return n =>
    (c.bothNames ? has(n.name) || other(n) : c.realNames ? other(n) || (!!c.byServer && has(n.name)) : has(n.name)) ||
    (!!c.groupNames && has(c.mesh(n.meshid)?.name));
}
/** The words that "connectivity:" knows, for one device. */
export function links(n: Msg, mesh: Msg | undefined): string[] {
  const conn = n.conn ?? 0,
    r: string[] = [];
  if (conn & 1) {
    if (n.mtype === 4) {
      if (n.porttype === 'PDU') r.push('switch');
      r.push('ipkvm');
    } else r.push('agent');
  }
  if (conn & 2) r.push('cira');
  if (conn & 4) r.push('amt');
  if (conn & 8) r.push('relay');
  if (conn & 16) r.push('mqtt');
  if (n.mtype === 3 && mesh) {
    if (mesh.relayid) r.push('relay');
    else if (mesh.relayid === undefined) r.push('local');
  }
  return r;
}
/** Names go to a server that hands out the list in pages. Anything with a prefix, "or", "and" or "not" stays here. Empty when there is nothing to send. */
export function forServer(query: string): string {
  const q = query.toLowerCase().trim();
  return /[:,!]/.test(q) || /\s(or|and)\s/.test(q) ? '' : q.slice(0, 128);
}

export const issues = (d: Device): string[] =>
  [
    d.help && 'Help requested',
    d.antivirus === 'off' && 'Antivirus is off',
    d.antivirus === 'out of date' && 'Antivirus is out of date',
    d.firewall === 'off' && 'Firewall is off',
    d.rebootPending ? 'Restart pending' : d.updates === 'pending' && 'Updates pending',
    d.disks.some(x => x.used > 0.9) && 'Disk almost full',
    (d.cpuLoad ?? 0) > 85 && 'High processor load',
    d.battery !== undefined && d.battery < 10 && 'Battery is low',
  ].filter((x): x is string => !!x);
