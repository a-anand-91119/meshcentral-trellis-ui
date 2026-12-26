import { toast } from '../../store.ts';
import type { Row, RouterLink, WebTool } from './api.ts';
import { list } from './index.ts';
import { key } from './words.ts';

/* Ways to a device that leave this page: a new tab of it, the server's own RDP, VNC and SSH pages, web pages on the device and MeshCentral Router. */
const windows = () => /win/i.test(navigator.platform),
  mac = () => /mac/i.test(navigator.platform);
let relay = { port: 0 };
/** The web relay's port is only known once the server's page was read. */
export const learnRelay = (port: number) => {
  relay = { port };
};

/** Browsers only allow a new tab during the click, so it opens empty and gets its address when the server has answered. */
export function openLater(address: Promise<string>) {
  const w = window.open('', '_blank');
  if (w) w.opener = null;
  address
    .then(url => {
      if (!/^https?:/.test(url)) throw new Error('The server gave an address that cannot be opened.');
      if (w) w.location.replace(url);
      else toast('The browser blocked the new tab. Allow pop-ups for this page and try again.', 'bad');
    })
    .catch((e: Error) => {
      w?.close();
      toast(e.message, 'bad');
    });
}
export const openTool = (r: Row, tool: WebTool) => openLater(list.webTool(r.d, tool));
export function openRouter(r: Row, l: RouterLink) {
  list.router(r.d, l).then(
    url => {
      const a = document.createElement('a');
      a.href = url;
      a.click();
      toast('Opening MeshCentral Router. Install it first if nothing happens.');
    },
    (e: Error) => toast(e.message, 'bad'),
  );
}
/** One device on its own, without the sidebar, the way the stock page opens it. */
export const tabUrl = (id: string, view = 10) =>
  `${location.pathname}?node=${encodeURIComponent(id)}&viewmode=${view}&hide=16${key() ? `&key=${encodeURIComponent(key())}` : ''}`;
export const openTab = (id: string, view?: number) => {
  window.open(tabUrl(id, view), '_blank', 'noopener');
};

const usable = ({ d, n }: Row) =>
  ((n.conn & 1) !== 0 || n.mtype === 3) && !!n.agent && ((list.rights(d.id) >>> 0) & 8) !== 0;
export const canRdp = (r: Row) => {
  const id = r.n.agent?.id,
    x = list.routerLinks();
  return usable(r) && id > 0 && id < 5 && windows() && x?.rdp !== false;
};
function matches({ n }: Row, filter: unknown): boolean {
  return (
    filter == null ||
    (Array.isArray(filter) &&
      (filter.includes(n.meshid) ||
        filter.includes(n._id) ||
        (n.tags ?? []).some((t: string) => filter.includes(`tag:${t}`))))
  );
}
const apps: Record<string, number> = { http: 1, https: 2, rdp: 3, ssh: 4, scp: 5, mcrdesktop: 6, mcrfiles: 7 };
type Way = { label: string; go(): void };
function ways(r: Row): Way[] {
  const { n, d } = r,
    id = n.agent?.id,
    x = list.routerLinks(),
    out: Way[] = [];
  if (!usable(r) || id === 14 || id === 46) return out;
  if (relay.port)
    for (const https of [false, true]) {
      const p = https ? n.httpsport : n.httpport;
      out.push({
        label: `HTTP${https ? 'S' : ''}${p && p !== (https ? 443 : 80) ? ` ${p}` : ''}`,
        go: () => openLater(list.webPage(d, https)),
      });
    }
  if (canRdp(r)) out.push({ label: 'RDP', go: () => openRouter(r, { label: 'RDP', app: 3 }) });
  if (id > 4 && (windows() || mac()) && x?.ssh !== false)
    out.push({ label: 'SSH', go: () => openRouter(r, { label: 'SSH', app: 4 }) });
  if (id > 4 && windows() && x?.scp !== false)
    out.push({ label: 'SCP', go: () => openRouter(r, { label: 'SCP', app: 5 }) });
  if ((windows() || mac()) && Array.isArray(x?.extralinks))
    for (const l of x.extralinks as Record<string, unknown>[]) {
      if (!matches(r, l.filter) || (n.mtype === 3 && (l.protocol === 'mcrdesktop' || l.protocol === 'mcrfiles')))
        continue;
      const p = l.protocol as string | number;
      out.push({
        label: String(l.name ?? p),
        go: () =>
          openRouter(r, {
            label: String(l.name),
            app: apps[p] ?? p,
            port: Number(l.port),
            host: l.ip ? String(l.ip) : undefined,
            local: Number(l.localport) || undefined,
          }),
      });
    }
  return out;
}
export const linkText = (r: Row) =>
  ways(r)
    .map(w => w.label)
    .join(' ');
export const Links = ({ r }: { r: Row }) => (
  <span className="list-links">
    {ways(r).map((w, i) => (
      <button
        key={i}
        type="button"
        className="textlink"
        tabIndex={-1}
        onClick={e => {
          e.stopPropagation();
          w.go();
        }}
      >
        {w.label}
      </button>
    ))}
  </span>
);
