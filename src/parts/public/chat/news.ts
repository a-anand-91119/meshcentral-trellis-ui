import { chime } from '../../../ui/notices.ts';
import { brandName, getBrand } from '../../brand/brand.ts';
import type { Line, News } from './line.ts';

/* Sound and desktop notifications for conversations nobody is looking at right now. */
let quiet = (() => {
    try {
      return localStorage.getItem('_next-chat-quiet') === '1';
    } catch {
      return false;
    }
  })(),
  shown: Notification | null = null;
export const isQuiet = () => quiet;
export function setQuiet(on: boolean) {
  quiet = on;
  try {
    localStorage.setItem('_next-chat-quiet', on ? '1' : '');
  } catch {
    /* private window */
  }
  if (!on) chime();
}
export const canAsk = () => 'Notification' in window && Notification.permission === 'default';
export const askPermission = () => Notification.requestPermission();
export const quietDown = () => {
  shown?.close();
  shown = null;
};
/** `seen`: the conversation is on the screen. */
export function tell(line: Line, what: News, text: string, seen: boolean, open?: () => void) {
  const away = document.visibilityState !== 'visible' || !document.hasFocus();
  if (seen && !away && what !== 'call') return;
  if (!quiet) chime();
  if (!away || what === 'joined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    quietDown();
    const icon = getBrand().icon,
      n = (shown = new Notification([line.name, brandName()].filter(Boolean).join(' - '), {
        body: what === 'file' ? `File: ${text}` : what === 'call' ? 'Is calling' : text,
        ...(icon ? { icon } : {}),
      }));
    n.onclick = () => {
      window.focus();
      open?.();
      n.close();
    };
  } catch {
    /* phones only allow these from a service worker */
  }
}
