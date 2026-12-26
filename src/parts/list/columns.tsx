import type { ReactNode } from 'react';
import { CircleHelp, Lock, TriangleAlert } from 'lucide-react';
import type { Msg } from '../../live/api.ts';
import { ago, dateTime, since } from '../../format.ts';
import { TagList } from '../device/actions.tsx';
import { agentName } from '../groups/api.ts';
import type { Problems } from '../health/problems.ts';
import type { Row } from './api.ts';
import { list } from './index.ts';
import { Links, linkText } from './routes.tsx';
import { POWER } from './words.ts';

/** What a cell needs besides its row. Changes seldom, so rows are only drawn again when their own device changes. */
export interface About {
  longUsers: boolean;
  problems: Problems;
}
export interface Column {
  id: string;
  label: string;
  /** Heading, when the full name is long. */ short?: string;
  width: number;
  /** Number of the matching sort. */ sort?: number;
  text(r: Row, a: About): string;
  cell?(r: Row, a: About): ReactNode;
  num?: boolean;
  hint?: string;
}

const date = (t: unknown) => (typeof t === 'number' && t > 0 ? dateTime(t) : '');
const idle = (s: unknown) => {
  const v = Number(s);
  return s == null || v < 0 || !isFinite(v)
    ? ''
    : v < 60
      ? `${Math.floor(v)} s`
      : v < 3600
        ? `${Math.floor(v / 60)} min`
        : v < 172800
          ? `${Math.floor(v / 3600)} h ${Math.floor(v / 60) % 60} min`
          : `${Math.floor(v / 86400)} d`;
};
/** The first name without its domain, or how many there are. */
export function userText(n: Msg, long: boolean): string {
  const u: string[] = n.users ?? [];
  if (u.length > 1) return `${u.length} users`;
  if (!u[0]) return '';
  const at = u[0].indexOf('\\');
  return (long && n.upnusers?.[0]) || (at > 0 ? u[0].slice(at + 1) : u[0]);
}
export const address = (n: Msg): string => String((n.mtype === 1 || n.mtype === 3 ? n.host : n.ip) ?? '');
const reach: [string, string][] = [
  ['agent', 'The agent is connected'],
  ['cira', 'Intel AMT keeps its own connection to the server'],
  ['amt', 'The server can reach Intel AMT'],
  ['relay', 'Reached through another device'],
  ['mqtt', 'The MQTT connection is open'],
];
export function reached(n: Msg): [text: string, hint: string][] {
  const c = n.conn ?? 0,
    out: [string, string][] = [];
  if (c & 1)
    out.push(
      n.mtype === 4
        ? n.porttype === 'PDU'
          ? ['Switch', 'The switch port is ready']
          : ['IP-KVM', 'The IP-KVM port is ready']
        : ['Agent', reach[0][1]],
    );
  if (c & 2) out.push(['CIRA', reach[1][1]]);
  else if (c & 4) out.push(['AMT', reach[2][1]]);
  if (c & 8) out.push(['Relay', reach[3][1]]);
  if (c & 16) out.push(['MQTT', reach[4][1]]);
  if (n.mtype === 3)
    out.push(
      list.mesh(n.meshid)?.relayid
        ? ['Relay', 'On another network, reached through an agent there']
        : ['Local', "On the server's own network"],
    );
  return out;
}
const security = (key: string): Pick<Column, 'text' | 'cell'> => {
  const v = ({ n }: Row) => n.wsc?.[key];
  return {
    text: r => (v(r) == null ? '' : v(r) === 'OK' ? 'OK' : 'Problem'),
    cell: r =>
      v(r) != null && (
        <span className={v(r) === 'OK' ? 'list-ok' : 'list-bad'}>{v(r) === 'OK' ? 'OK' : 'Problem'}</span>
      ),
  };
};
const amtState = (n: Msg) => {
  const a = n.intelamt;
  return !a
    ? ''
    : a.state === 0
      ? 'Not active'
      : a.state === 1
        ? 'Being activated'
        : a.state === 2
          ? a.flags & 2
            ? 'Client control'
            : a.flags & 4
              ? 'Admin control'
              : 'Active'
          : '';
};
const seen = (r: Row) =>
  r.n.conn > 0 ? 'Online' : r.d.seenAt === undefined && !isFinite(since(r.d)) ? 'Unknown' : ago(since(r.d));
const osText = (n: Msg) => String(n.mtype === 3 ? agentName(n.agent?.id, 3) : (n.osdesc ?? ''));

export const COLUMNS: Column[] = [
  {
    id: 'user',
    label: 'Signed in',
    width: 124,
    text: (r, a) => userText(r.n, a.longUsers),
    cell: ({ n }, a) => {
      const t = userText(n, a.longUsers);
      return t ? (
        <span className="list-user" title={(n.users ?? []).join(', ')}>
          {n.lusers?.length > 0 && <Lock size={12} aria-label="Locked" />}
          <span className="clip">{t}</span>
        </span>
      ) : null;
    },
  },
  {
    id: 'attention',
    label: 'Needs attention',
    short: 'Attention',
    width: 176,
    text: (r, a) =>
      a.problems
        .of(r.d.id)
        .map(f => f.text)
        .join(', '),
    cell: ({ d }, a) => {
      const bad = a.problems.of(d.id);
      return bad.length ? (
        <span className={`issue ${bad[0].bad ? 'bad' : 'warn'}`} title={bad.map(f => f.text).join(', ')}>
          {d.help ? <CircleHelp size={14} aria-hidden /> : <TriangleAlert size={14} aria-hidden />}
          <span className="clip">
            {bad[0].text}
            {bad.length > 1 && ` +${bad.length - 1}`}
          </span>
        </span>
      ) : null;
    },
  },
  {
    id: 'group',
    label: 'Device group',
    short: 'Group',
    width: 140,
    sort: 0,
    text: r => list.mesh(r.n.meshid)?.name ?? '',
  },
  { id: 'os', label: 'Operating system', short: 'System', width: 180, text: r => osText(r.n) },
  {
    id: 'agtype',
    label: 'Agent type',
    width: 150,
    text: ({ n }) => (n.mtype !== 3 && n.agent?.id ? agentName(n.agent.id, 2) : ''),
  },
  { id: 'agver', label: 'Agent version', width: 170, text: ({ n }) => String(n.agent?.core ?? '') },
  {
    id: 'conn',
    label: 'Connected by',
    short: 'Connection',
    width: 112,
    text: r =>
      reached(r.n)
        .map(x => x[0])
        .join(' + '),
    cell: r =>
      reached(r.n).map(([t, h], i) => (
        <span key={t} title={h}>
          {i > 0 && ' + '}
          {t}
        </span>
      )),
  },
  { id: 'power', label: 'Power', width: 116, sort: 1, text: ({ n }) => (n.pwr ? (POWER[n.pwr] ?? '') : '') },
  { id: 'ip', label: 'IP address', width: 126, num: true, text: r => address(r.n), hint: 'As the server sees it' },
  {
    id: 'lan',
    label: 'Local address',
    width: 118,
    num: true,
    text: ({ n }) => String(n.defaultRouteIp || n.defaultRouteIp6 || ''),
  },
  {
    id: 'tags',
    label: 'Tags',
    width: 150,
    sort: 3,
    text: r => (r.n.tags ?? []).join(', '),
    cell: r =>
      r.n.tags?.length ? (
        <span className="list-tags" title={r.n.tags.join(', ')}>
          <TagList tags={r.n.tags} />
        </span>
      ) : null,
  },
  { id: 'windowsav', label: 'Windows antivirus', short: 'Antivirus', width: 92, ...security('antiVirus') },
  { id: 'windowsupdate', label: 'Windows updates', short: 'Updates', width: 92, ...security('autoUpdate') },
  { id: 'windowsfirewall', label: 'Windows firewall', short: 'Firewall', width: 92, ...security('firewall') },
  {
    id: 'battery',
    label: 'Battery',
    width: 86,
    num: true,
    text: ({ n }) => {
      const b = n.sessions?.battery;
      return typeof b?.level === 'number' && b.level >= 0 && b.level <= 100
        ? `${b.level}%${b.state === 'ac' ? ', charging' : ''}`
        : '';
    },
  },
  {
    id: 'lastseen',
    label: 'Last seen',
    width: 104,
    sort: 5,
    num: true,
    text: r => seen(r),
    cell: r => (
      <span title={r.n.conn > 0 ? 'Connected now' : date(r.d.seenAt) || 'The server has no record of it'}>
        {seen(r)}
      </span>
    ),
  },
  { id: 'lastbootuptime', label: 'Last started', width: 150, sort: 6, num: true, text: r => date(r.n.lastbootuptime) },
  { id: 'idletime', label: 'Idle time', width: 92, num: true, text: r => idle(r.n.idletime) },
  {
    id: 'links',
    label: 'Links',
    width: 150,
    text: r => linkText(r),
    cell: r => <Links r={r} />,
    hint: 'Web pages of the device, and MeshCentral Router',
  },
  {
    id: 'amthost',
    label: 'Intel AMT address',
    short: 'AMT address',
    width: 126,
    num: true,
    text: ({ n }) => String(n.intelamt?.host ?? ''),
  },
  { id: 'amtstate', label: 'Intel AMT state', short: 'Intel AMT', width: 116, text: r => amtState(r.n) },
];
export const columnOf = new Map(COLUMNS.map(c => [c.id, c]));
/** The name as the list shows it, after the "show system names" setting. */
export const nameOf = (r: Row, real: boolean) => (real && r.n.rname) || r.n.name || r.d.name || 'No name';
