import type { Device } from '../data/types.ts';
import { may, type May } from '../live/may.ts';
import { LIVE } from '../mode.ts';

export type Allowed = May;
/** What this person may do in the viewers. The rules are in live/may.ts, the sample device only follows its system. */
export function allowed(d: Device, guest = false): Allowed {
  if (LIVE) return may(d.id);
  const windows = d.os === 'windows',
    android = d.os === 'android',
    own = !guest;
  return {
    desktop: true,
    terminal: true,
    files: true,
    registry: windows && own,
    input: true,
    limited: false,
    full: true,
    clipOut: true,
    clipIn: true,
    shots: true,
    lock: own,
    wallpaper: own && !android,
    tools: own && !android,
    sessions: windows && own,
    mac: d.os === 'mac',
    android,
    ios: false,
  };
}
