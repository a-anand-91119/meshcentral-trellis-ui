import { useMemo } from 'react';
import { getPref, getPrefJson, setPref, usePref } from '../../live/prefs.ts';

/* The list's settings, under the names and in the formats of the stock page. Names with "_" stay in this browser. */
export type View = 'list' | 'cards' | 'screens' | 'map';
/* 3 is "desktops, same size", 5 is "desktops". */
const views: Record<string, View> = { 1: 'cards', 2: 'list', 3: 'screens', 4: 'map', 5: 'screens' };
export const useView = (): View => views[usePref('deviceView', '2')] ?? 'list';
export const setView = (v: View) =>
  setPref('deviceView', { cards: '1', list: '2', screens: getPref('_wallShape', '3'), map: '4' }[v]);
/** Tiles of one size (3), or as wide as each screen needs (5). */
export const useSameSize = () => usePref('deviceView', '3') !== '5';
export const setSameSize = (on: boolean) => {
  setPref('_wallShape', on ? '3' : '5');
  setPref('deviceView', on ? '3' : '5');
};

export const SORTS = ['Group', 'Power', 'Device', 'Tags', 'Group and tags', 'Last seen', 'Last started'] as const;
export const useSort = () => {
  const v = Number(usePref('sort', '0'));
  return v >= 0 && v < SORTS.length ? v : 0;
};
export const setSort = (v: number) => setPref('sort', String(v));

/** The stock page's numbers. 9 is ours. */
export const FILTERS: [number, string][] = [
  [0, 'All'],
  [1, 'Online'],
  [5, 'Offline'],
  [9, 'Needs attention'],
  [2, 'In session'],
  [3, 'Starred'],
  [6, 'Help requested'],
  [4, 'Intel AMT'],
  [7, 'Tagged'],
  [8, 'Untagged'],
];
export const useFilter = () => Number(usePref('_devFilter', '0'));
export const setFilter = (v: number) => setPref('_devFilter', v ? String(v) : null);
export const useSearch = () => usePref('_search', '');
export const setSearch = (q: string) => setPref('_search', q || null);

export const useRealNames = () => usePref('showRealNames', '0') === '1';
export const setRealNames = (on: boolean) => setPref('showRealNames', on ? '1' : '0');

const DEFAULT = ['desc', 'user', 'lan', 'attention', 'tags', 'lastseen'];
const colsOf = (text: string): string[] => {
  try {
    const c = JSON.parse(text)?.devsCols;
    if (Array.isArray(c))
      return [...new Set(c.filter((x): x is string => typeof x === 'string').map(x => (x === 'wan' ? 'ip' : x)))];
  } catch {
    /* not set yet */
  }
  return DEFAULT;
};
/** Nobody chose columns, so those that do not fit may be left out. */
export const usualCols = (cols: string[]) => cols.join() === DEFAULT.join();
export function useCols(): string[] {
  const text = usePref('_deviceViewSettings');
  return useMemo(() => colsOf(text), [text]);
}
export const setCols = (devsCols: string[] | null) =>
  setPref(
    '_deviceViewSettings',
    devsCols && JSON.stringify({ ...getPrefJson<object>('_deviceViewSettings', {}), devsCols }),
  );

export type Folded = Record<string, true>;
export function useFolded(): Folded {
  const text = usePref('_collapse');
  return useMemo(() => {
    try {
      return (JSON.parse(text || '{}') ?? {}) as Folded;
    } catch {
      return {};
    }
  }, [text]);
}
export const setFolded = (f: Folded) => setPref('_collapse', JSON.stringify(f));
export const foldKnown = () => getPref('_collapse') !== '';

export interface Picture {
  quality: number;
  scaling: number;
  framerate: number;
  agentencoding: number;
}
export const PICTURE: Picture = { quality: 20, scaling: 128, framerate: 1000, agentencoding: 4 };
/** The stock page's own entry in this browser. It writes the numbers as text. */
const STORE = 'multidesktopsettings',
  stored = (): Record<string, unknown> => {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) ?? '{}');
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  };
export const getPicture = (): Picture => {
  const s = stored(),
    one = (k: keyof Picture) => {
      const v = Number(s[k]);
      return v > 0 ? v : PICTURE[k];
    };
  return {
    quality: one('quality'),
    scaling: one('scaling'),
    framerate: one('framerate'),
    agentencoding: one('agentencoding'),
  };
};
export const setPicture = (p: Picture) => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...stored(), ...p }));
  } catch {
    /* private window */
  }
};
export const useSize = () => Math.min(2, Math.max(0, Number(usePref('viewsize', '1')) || 0));
export const setSize = (n: number) => setPref('viewsize', String(n));
