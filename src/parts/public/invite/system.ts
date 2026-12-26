import type { System } from './links.ts';

export interface Here {
  system?: System;
  /** Best agent for it, where that can be told. */ agent?: number;
  name: string;
}
interface Hints {
  getHighEntropyValues(k: string[]): Promise<{ architecture?: string; bitness?: string; wow64?: boolean }>;
}

/** The visitor's own system. Browsers hide the processor unless asked, and some never tell. */
export async function here(): Promise<Here> {
  const ua = navigator.userAgent,
    touch = navigator.maxTouchPoints > 1;
  if (/iPhone|iPod/.test(ua)) return { system: 'ios', name: 'iPhone' };
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) return { system: 'ios', name: 'iPad' };
  if (/Android/.test(ua)) return { system: 'android', name: 'Android' };
  if (/Windows/.test(ua)) {
    const more = await (navigator as { userAgentData?: Hints }).userAgentData
      ?.getHighEntropyValues(['architecture', 'bitness', 'wow64'])
      .catch(() => undefined);
    if (more?.architecture === 'arm') return { system: 'windows', agent: 43, name: 'Windows on ARM' };
    return /Win64|x64|WOW64/.test(ua) || more?.bitness === '64' || more?.wow64
      ? { system: 'windows', agent: 4, name: 'Windows' }
      : { system: 'windows', agent: 3, name: 'Windows, 32-bit' };
  }
  if (/Macintosh/.test(ua)) return { system: 'mac', agent: 10005, name: 'Mac' };
  if (/FreeBSD/.test(ua)) return { system: 'linux', agent: 30, name: 'FreeBSD' };
  if (/OpenBSD/.test(ua)) return { system: 'linux', agent: 37, name: 'OpenBSD' };
  if (/Linux|X11/.test(ua) && !/CrOS/.test(ua)) return { system: 'linux', name: 'Linux' };
  return { name: 'this device' };
}
