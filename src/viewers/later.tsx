import { lazy, Suspense } from 'react';
import type { Device } from '../data/types.ts';

/* The terminal brings a large library with it, so it loads apart from the rest of the device page. */
const load = () => import('./terminal.tsx').then(m => ({ default: m.Terminal })),
  Later = lazy(load);
/** Fetches it before it is needed. */
export const fetchTerminal = () => {
  void load().catch(() => undefined);
};
export const Terminal = ({ d, guest }: { d: Device; guest?: boolean }) => (
  <Suspense
    fallback={
      <div className="viewer">
        <div className="stage idle light">
          <span className="spinner" />
        </div>
      </div>
    }
  >
    <Later d={d} guest={guest} />
  </Suspense>
);
