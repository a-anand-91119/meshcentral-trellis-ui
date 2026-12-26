import { useEffect, useRef } from 'react';
import { setDates } from '../../format.ts';
import { feature, raw, useRaw } from '../../live/core.ts';
import { getPref, setPref, usePref } from '../../live/prefs.ts';
import { LIVE } from '../../mode.ts';
import { fixTheme, ownTheme, setTheme, useStore, type Theme } from '../../store.ts';
import { Idle } from '../door/idle.tsx';
import { chosen } from './dates.ts';
import { account } from './index.ts';

const themes: Record<string, Theme> = { 0: 'auto', 1: 'dark', 2: 'light' },
  number = { auto: '0', dark: '1', light: '2' };
setDates(chosen());
/** Changes when the person picks another date format. Used as a key, so everything on screen is written again. */
export function useDates(): string {
  const all = [usePref('loctag'), usePref('_clock'), usePref('_firstDay')].join(' ');
  setDates(chosen());
  return all;
}
/** The server can fix the theme for everyone. */
export const fixedTheme = (): Theme | undefined =>
  feature(0x100000, 2) ? 'dark' : feature(0x200000, 2) ? 'light' : undefined;

/** What has to go on in the background while someone is signed in. */
export function Duties() {
  const theme = useStore(s => s.theme),
    night = usePref('nightMode'),
    fixed = useRaw(fixedTheme),
    known = useRaw(() => raw.server.features2 !== undefined),
    first = useRef(true),
    push = useRaw(() => feature(8, 2) && !!raw.server.vapidpublickey);
  useEffect(() => {
    if (known) fixTheme(fixed);
    if (fixed) return;
    const t = themes[night] ?? (known ? ownTheme() : undefined);
    if (t && t !== theme) setTheme(t);
  }, [night, fixed, known]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (fixed) {
      if (theme !== fixed) fixTheme(fixed);
    } else if ((getPref('nightMode') || '0') !== number[theme]) setPref('nightMode', number[theme]);
  }, [theme]);
  useEffect(() => {
    if (
      LIVE &&
      push &&
      'Notification' in window &&
      Notification.permission === 'granted' &&
      'serviceWorker' in navigator &&
      getPref('_push') !== 'off'
    )
      account.subscribe().catch(() => undefined);
  }, [push]);
  return LIVE ? <Idle /> : null;
}
