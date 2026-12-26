import { useSyncExternalStore } from 'react';

const watch = (f: () => void) => {
  document.addEventListener('visibilitychange', f);
  return () => document.removeEventListener('visibilitychange', f);
};
/** False while nobody can see it: another device tab is open, or another tab of the browser. Nothing keeps asking the agent then. */
export function useShown(hidden: boolean) {
  return useSyncExternalStore(watch, () => document.visibilityState !== 'hidden') && !hidden;
}
