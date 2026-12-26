import { useEffect, useState } from 'react';
import type { FetchedPage } from '../../live/door.ts';
import { serverTitle } from '../brand/brand.ts';

/** Reads the server's page once. Null until it is there. */
export function useServerPage(read: () => Promise<FetchedPage> | null) {
  const [p, set] = useState<FetchedPage | null>(null);
  useEffect(() => {
    void read()?.then(x => {
      if (x.vars.title) serverTitle(x.vars.title);
      set(x);
    });
  }, []);
  return p;
}
