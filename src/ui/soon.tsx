import type { Device, SessionKind } from '../data/types.ts';
import { disconnect, toast, useStore } from '../store.ts';
import { Button } from './kit.tsx';

/** Reports how a request ended. */
export const report = (p: Promise<unknown>, ok?: string) =>
  p.then(
    () => {
      if (ok) toast(ok, 'ok');
    },
    (e: Error) => toast(e.message, 'bad'),
  );

/** Shown from the moment someone presses Connect until the device answers. */
export function Connecting({ d, kind, light }: { d: Device; kind: SessionKind; light?: boolean }) {
  const note = useStore(s => s.sessions[d.id]?.[kind]?.note);
  return (
    <div className="viewer">
      <div className={`stage idle ${light ? 'light' : 'dark'}`}>
        <div className="offcard">
          <span className="spinner" />
          <h2>{note ? 'Waiting for the device' : 'Connecting'}</h2>
          <p>{note ?? `Reaching ${d.name}`}</p>
          <Button onClick={() => disconnect(d.id, kind)}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}
