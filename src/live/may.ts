/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { deviceRights, feature, FULL, nodeOf } from './core.ts';
import { getPref } from './prefs.ts';
import { guests } from './relay.ts';

/** What this person can do on one device: their rights, the server's settings and what the agent can do.
    Buttons, shortcuts and menus ask here, and so do the connections themselves before they send anything. */
export interface May {
  desktop: boolean;
  terminal: boolean;
  files: boolean;
  registry: boolean;
  /** Mouse and plain typing. */ input: boolean;
  /** Only letters, digits and the like: a right the device itself does not check. */ limited: boolean;
  /** Everything past plain typing: key combinations, whole texts, changes to processes and services. */ full: boolean;
  /** Clipboard from here to the device, and back. */ clipOut: boolean;
  clipIn: boolean;
  shots: boolean;
  lock: boolean;
  wallpaper: boolean;
  tools: boolean;
  sessions: boolean;
  mac: boolean;
  android: boolean;
  ios: boolean;
}
const nothing: May = {
  desktop: false,
  terminal: false,
  files: false,
  registry: false,
  input: false,
  limited: false,
  full: false,
  clipOut: false,
  clipIn: false,
  shots: true,
  lock: false,
  wallpaper: false,
  tools: false,
  sessions: false,
  mac: false,
  android: false,
  ios: false,
};
export const windowsAgents = [1, 2, 3, 4, 21, 22, 34, 42, 43],
  macAgents = [11, 16, 29];

export function may(device: string): May {
  // A guest has no control channel, so what needs one is not there. The server says whether they may only look.
  const guest = guests.get(device);
  if (guest)
    return { ...nothing, desktop: true, terminal: true, files: true, input: !guest.viewOnly, full: !guest.viewOnly };
  const n = nodeOf(device),
    id = Number(n.agent?.id) || 0,
    caps = n.agent?.caps as number | undefined,
    r = deviceRights(device),
    all = r === FULL,
    has = (bit: number) => (r & bit) !== 0,
    able = (bit: number) => caps == null || (caps & bit) !== 0;
  if (!n.agent || n.mtype === 3) return nothing;
  const android = id === 14,
    ios = id === 46,
    old = id === 11 || id === 16,
    remote = all || has(8),
    windows = windowsAgents.includes(id);
  const input = !feature(0x2000, 2) && !ios && (all || (remote && !(android ? has(0x11100) : has(0x100)))),
    limited = !all && has(0x1000),
    full = input && !limited;
  return {
    desktop: (remote || has(0x100)) && (all || !has(0x10000)) && able(1),
    terminal: remote && (all || !has(0x200)) && able(2),
    files: remote && (all || !has(0x400)) && able(4),
    registry: remote && windows && (all || !has(0x400000)),
    input,
    limited,
    full,
    clipOut: full && !old && !feature(0x1000, 2),
    clipIn: full && !old && !feature(0x0800, 2),
    shots: !feature(0x0400, 2),
    lock: full && id < 5 && (all || has(0x4000)),
    wallpaper: full && !old && !android,
    tools: full && !android,
    sessions: id > 0 && id <= 4,
    mac: macAgents.includes(id),
    android,
    ios,
  };
}

/** The same for one desktop session at this moment: how it was opened, what its agent can do with keys, and whether input is switched on here. */
export interface Now {
  /** Mouse and plain typing. */ input: boolean;
  limited: boolean;
  /** Whole texts. */ text: boolean;
  /** Key combinations. */ combos: boolean;
  /** Lock, wallpaper, blocking the input at the device. */ full: boolean;
}
export function mayNow(m: May, viewOnly: boolean, keyCaps: number, on = getPref('DeskControl', '1') === '1'): Now {
  const input = m.input && !viewOnly && on,
    text = input && !m.limited;
  // An older Mac agent types the letter instead of applying Cmd, so its combinations stay away until it says it can.
  return {
    input,
    limited: m.limited,
    text,
    combos: text && (!m.mac || (keyCaps & 2) !== 0),
    full: m.full && !viewOnly,
  };
}
