import { lazy, Suspense, useEffect, useRef } from 'react';
import type { Device, SessionKind } from '../data/types.ts';
import { noteEnd } from '../live/links.ts';
import { canAmt } from '../parts/amt/service.ts';
import { canRdp, canSsh, canVnc } from '../parts/direct/service.ts';
import { log, set, setSession, toast } from '../store.ts';

/* Connections that do not use the agent. They bring their own toolbar and are loaded the first time someone picks one. */
const direct = () => import('../parts/direct/index.tsx'),
  amt = () => import('../parts/amt/viewers.tsx');
const views = {
  RDP: lazy(() => direct().then(m => ({ default: m.RdpView }))),
  VNC: lazy(() => direct().then(m => ({ default: m.VncView }))),
  SSH: lazy(() => direct().then(m => ({ default: m.SshView }))),
  'Intel AMT': lazy(() => amt().then(m => ({ default: m.AmtDesktop }))),
  'Intel AMT serial': lazy(() => amt().then(m => ({ default: m.AmtTerminal }))),
};
export type Other = keyof typeof views;
export const isOther = (method?: string): method is Other => !!method && method in views;
/** What this device offers besides the agent, for a desktop or a terminal. */
export function others(d: Device, kind: 'desktop' | 'terminal'): Other[] {
  const all: (Other | false)[] =
    kind === 'desktop'
      ? [canRdp(d) && 'RDP', canVnc(d) && 'VNC', canAmt(d) && 'Intel AMT']
      : [canSsh(d) && 'SSH', canAmt(d) && 'Intel AMT serial'];
  return all.filter(x => x !== false);
}
export const otherNames: Record<Other, string> = {
  RDP: 'RDP',
  VNC: 'VNC',
  SSH: 'SSH',
  'Intel AMT': 'Intel AMT',
  'Intel AMT serial': 'Intel AMT serial',
};

/** Notes the session in the store, so its tab shows it is open and keeps it alive while another tab is on screen. */
export function hold(id: string, kind: SessionKind, method: string) {
  noteEnd(id, kind);
  set(s => ({
    sessions: { ...s.sessions, [id]: { ...s.sessions[id], [kind]: { method, since: Date.now(), state: 'open' } } },
  }));
  log('relay', `Started ${kind} session`, id);
}
export function letGo(id: string, kind: SessionKind, why?: string) {
  noteEnd(id, kind, why);
  if (why) toast(why, 'bad');
  setSession(id, kind, null);
  log('relay', `Ended ${kind} session`, id);
}
export function OtherView({ d, kind, method }: { d: Device; kind: SessionKind; method: Other }) {
  const View = views[method],
    frame = useRef<HTMLDivElement>(null);
  /* noVNC shrinks to nothing behind another tab, and ignores a frame that comes back at exactly its first size. One pixel less for a moment makes it look again. */
  useEffect(() => {
    let was = true;
    const el = frame.current!,
      ro = new ResizeObserver(() => {
        const now = !!el.clientWidth;
        if (now && !was) {
          el.style.paddingBottom = '1px';
          setTimeout(() => {
            el.style.paddingBottom = '';
          }, 150);
        }
        was = now;
      });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="other-view" ref={frame}>
      <Suspense
        fallback={
          <div className="viewer">
            <div className="stage idle light">
              <span className="spinner" />
            </div>
          </div>
        }
      >
        <View d={d} onEnd={(why?: string) => letGo(d.id, kind, why)} />
      </Suspense>
    </div>
  );
}
