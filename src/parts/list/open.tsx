/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. Who may open what follows the stock page's menu. */
import { allows } from '../../live/core.ts';
import type { SessionKind } from '../../data/types.ts';
import { LIVE } from '../../mode.ts';
import { connect, get, go, openDevice, openDialog, setStars, toast } from '../../store.ts';
import { Dialog, type Item } from '../../ui/kit.tsx';
import { PortsDialog } from '../direct/settings.tsx';
import type { Row } from './api.ts';
import { list } from './index.ts';
import { canRdp, openRouter, openTab, openTool } from './routes.tsx';

/** These devices as they are now. An action asks right before it runs, because the list may have changed since it was offered. */
export function still(ids: Iterable<string>): Row[] {
  const want = new Set(ids);
  return get().devices.flatMap((d): Row[] => {
    if (!want.has(d.id)) return [];
    const n = list.record(d);
    return n._id && !n.away ? [{ d, n }] : [];
  });
}

export interface May {
  desktop: boolean;
  terminal: boolean;
  files: boolean;
  events: boolean;
  amt: boolean;
  details: boolean;
  console: boolean;
  rdp: boolean;
  webRdp: boolean;
  webVnc: boolean;
  webSsh: boolean;
  ports: boolean;
}
export function may(r: Row): May {
  const { n, d } = r,
    all = list.rights(d.id),
    f = list.flags(),
    remote = allows(all, 'remote'),
    caps = n.agent?.caps,
    amtOn = n.intelamt?.state === 2,
    up = (n.conn & 1) !== 0;
  const has = (bit: number) => n.mtype === 1 || caps == null || (caps & bit) !== 0,
    direct = (up || n.mtype === 3) && !!n.agent && remote,
    amt = !!n.intelamt && (amtOn || (n.conn & 2) !== 0) && remote;
  return {
    desktop:
      up && n.mtype !== 4 && (has(1) || amtOn) && (remote || allows(all, 'viewOnly')) && !allows(all, 'noDesktop'),
    terminal: up && n.mtype !== 4 && (has(2) || amtOn) && remote && !allows(all, 'noTerminal'),
    files: n.mtype === 2 && has(4) && remote && !allows(all, 'noFiles'),
    events: amt,
    amt,
    details: n.mtype < 3,
    console: allows(all, 'console') && remote && n.mtype === 2 && has(8),
    rdp: canRdp(r),
    webRdp: direct && f.webRdp,
    webVnc: direct && f.webVnc,
    webSsh: direct && f.webSsh,
    ports: direct && n.mtype < 4 && allows(all, 'manageDevices'),
  };
}
/** Says why when the server does not let this account open devices yet. */
export function allowed(): boolean {
  const why = list.blocked();
  if (!why) return true;
  openDialog(
    <Dialog title="Devices cannot be opened yet" ok="Account settings" onOk={() => go('account')}>
      <p>{why}</p>
    </Dialog>,
  );
  return false;
}
const caps: Partial<Record<SessionKind, number>> = { desktop: 1, terminal: 2, files: 4 };
/** Pages of a device that need a permission, with the words for them. */
const guarded: Record<string, [keyof May, string]> = {
  desktop: ['desktop', 'desktop'],
  terminal: ['terminal', 'terminal'],
  files: ['files', 'files'],
  amt: ['amt', 'Intel AMT page'],
  details: ['details', 'details'],
  console: ['console', 'console'],
};
/** Opens a page of a device. Desktop, terminal and files connect at once when `start` is set and the agent can do it. */
export function openRow({ d }: Row, view = 'overview', o: { tab?: boolean; start?: boolean } = {}) {
  if (!allowed()) return;
  const [r] = still([d.id]),
    need = guarded[view];
  if (!r) return toast(`${d.name} is not in the list any more`, 'bad');
  if (need && !may(r)[need[0]])
    return toast(
      `The ${need[1]} of ${r.d.name} cannot be opened. The device may be offline, or your account may not do this.`,
      'bad',
    );
  if (o.tab) return openTab(r.d.id, views[view]);
  openDevice(r.d.id, view);
  const kind = view as SessionKind,
    bit = caps[kind];
  if (
    o.start &&
    bit &&
    r.n.conn & 1 &&
    r.n.mtype === 2 &&
    (r.n.agent?.caps ?? 0) & bit &&
    !get().sessions[r.d.id]?.[kind]
  )
    connect(r.d.id, kind, 'Agent');
}
/** Numbers of the stock page's panels. */
export const views: Record<string, number> = {
  overview: 10,
  desktop: 11,
  terminal: 12,
  files: 13,
  amt: 14,
  console: 15,
  events: 16,
  details: 17,
  software: 18,
  registry: 9,
};

/** Stars or unstars all of them, up to the stock page's 200. Stars are taken away first, which makes room for the new ones. */
export function starAll(ids: string[]) {
  const now = still(ids).map(r => r.d.id),
    old = new Set(get().starred),
    on = new Set(old);
  let full = false;
  for (const id of now) if (old.has(id)) on.delete(id);
  for (const id of now)
    if (!old.has(id)) {
      if (on.size < 200) on.add(id);
      else full = true;
    }
  setStars([...on]);
  if (full) toast('200 devices can have a star. The others were left out.', 'bad');
}

/* Menu entries are run without the event that chose them, and with Shift they open a new tab. */
let shift = false;
addEventListener(
  'keydown',
  e => {
    shift = e.shiftKey;
  },
  true,
);
addEventListener(
  'click',
  e => {
    if (e.detail) shift = e.shiftKey;
  },
  true,
);

/** `picked` are the selected devices, for the entries that work on the selection. */
export function rowItems(
  r: Row,
  picked: string[],
  watch: (ids: string[]) => void,
  more: { sessions(): void; help(): void; messages(): void },
): Item[] {
  const m = may(r),
    s = r.n.sessions ?? {},
    many = picked.length ? picked : [r.d.id],
    starred = get().starred.includes(r.d.id),
    out: Item[] = [];
  const add = (on: boolean, label: string, run: () => void) => {
      if (on) out.push({ label, run });
    },
    page = (on: boolean, label: string, view: string) =>
      add(on, label, () => openRow(r, view, { start: true, tab: shift }));
  /** The device may have changed while the menu was open. */
  const direct = (key: keyof May, label: string, run: (now: Row) => void) =>
    add(m[key], label, () => {
      if (!allowed()) return;
      const [now] = still([r.d.id]);
      if (now && may(now)[key]) run(now);
      else toast(`${label} is not available for ${r.d.name} any more`, 'bad');
    });
  page(true, 'Overview', 'overview');
  page(m.desktop, 'Desktop', 'desktop');
  page(m.terminal, 'Terminal', 'terminal');
  page(m.files, 'Files', 'files');
  page(m.events, 'Events', 'events');
  page(m.details, 'Details', 'details');
  page(m.console, 'Console', 'console');
  page(m.amt, 'Intel AMT', 'amt');
  add(true, 'Open in a new tab', () => openRow(r, 'overview', { tab: true }));
  if (LIVE && (m.webRdp || m.webVnc || m.webSsh || m.rdp)) {
    out.push('line', { title: 'Without the agent' });
    direct('webRdp', 'RDP', x => openTool(x, 'mstsc'));
    direct('webVnc', 'VNC', x => openTool(x, 'novnc'));
    direct('webSsh', 'SSH and SFTP', x => openTool(x, 'ssh'));
    direct('rdp', 'RDP with MeshCentral Router', x => openRouter(x, { label: 'RDP', app: 3 }));
    direct('ports', 'Change ports', x => openDialog(<PortsDialog d={x.d} />));
  }
  if (inUse(s) || s.help || s.msg) {
    out.push('line');
    add(inUse(s), 'Who is connected', more.sessions);
    add(!!s.help, 'Help request', more.help);
    add(!!s.msg, 'Messages from the device', more.messages);
  }
  out.push('line', {
    label: picked.length ? `Change stars, ${many.length} selected` : starred ? 'Remove star' : 'Star',
    run: () => starAll(many),
  });
  add(m.desktop || picked.length > 0, picked.length ? `Watch ${many.length} selected desktops` : 'Watch desktop', () =>
    watch(many),
  );
  return out;
}
const inUse = (s: Record<string, unknown>) =>
  ['kvm', 'multidesk', 'terminal', 'files', 'registry', 'tcp', 'udp'].some(k => s[k] != null);
