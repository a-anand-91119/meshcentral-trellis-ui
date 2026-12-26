import { useEffect } from 'react';
import { useBrandName } from './brand.ts';

/** Browser tab: what is open, then your name. */
export function usePageTitle(page: string, name?: string) {
  const brand = useBrandName();
  useEffect(() => {
    const what = name ?? page[0].toUpperCase() + page.slice(1);
    document.title = `${what} · ${brand}`;
  }, [page, name, brand]);
}
