import type { ReactNode } from 'react';
import { Power } from 'lucide-react';
import type { Device, SessionKind } from '../data/types.ts';
import { endedWhy } from '../live/links.ts';
import { nodeOf } from '../live/core.ts';
import { LIVE } from '../mode.ts';
import { canEditPorts } from '../parts/direct/service.ts';
import { may } from '../parts/device/bits.tsx';
import { openDialog } from '../store.ts';
import { Button } from '../ui/kit.tsx';
import { hold, type Other, otherNames } from './other.tsx';

/** Devices that were added by address. They have no agent, so only the direct connections work. */
export const isLocal = (d: Device) => LIVE && nodeOf(d.id).mtype === 3;
/** What went wrong last time, on the card that offers to connect again. */
export function Ended({ id, kind }: { id: string; kind: SessionKind }) {
  const why = LIVE ? endedWhy(id, kind) : undefined;
  return why ? (
    <p className="desk-why" role="status">
      {why}
    </p>
  ) : null;
}
/** The connections that do not use the agent. The first one is the main button where there is no agent to connect to. */
export function OtherWays({ d, kind, list, main }: { d: Device; kind: SessionKind; list: Other[]; main?: boolean }) {
  const ports = async () => {
    const { PortsDialog } = await import('../parts/direct/index.tsx');
    openDialog(<PortsDialog d={d} />);
  };
  if (!list.length) return null;
  return (
    <div className="row alt">
      {list.map((m, i) => (
        <Button key={m} kind={main && !i ? 'primary' : main ? 'plain' : 'quiet'} onClick={() => hold(d.id, kind, m)}>
          {main && !i ? 'Connect with' : 'Use'} {otherNames[m]}
        </Button>
      ))}
      {canEditPorts(d) && list.some(m => ['RDP', 'VNC', 'SSH'].includes(m)) && (
        <button type="button" className="textlink" onClick={() => void ports()}>
          Change ports
        </button>
      )}
    </div>
  );
}
export function Offline({
  d,
  what,
  onWake,
  children,
}: {
  d: Device;
  what: string;
  onWake: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="viewer">
      <div className="stage off">
        <div className="offcard">
          <Power size={24} aria-hidden />
          <h2>{d.name} is offline</h2>
          <p>
            {!LIVE || may(d.id, 'wake')
              ? `Wake it over the network, then ${what}.`
              : `You can ${what} once it is back.`}
          </p>
          {(!LIVE || may(d.id, 'wake')) && (
            <Button kind="primary" icon={Power} onClick={onWake}>
              Wake device
            </Button>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
