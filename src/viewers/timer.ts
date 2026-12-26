import { useEffect, useState } from 'react';

/** Seconds since a moment, counting while it is set. */
export function useTimer(since: number | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  return since ? (now - since) / 1000 : 0;
}
