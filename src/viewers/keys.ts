/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { getPref, getPrefJson, setPref } from '../live/prefs.ts';

/** Windows key codes by the browser's name for the key's place on the keyboard. */
const codes: Record<string, number> = {
  Pause: 19,
  CapsLock: 20,
  Space: 32,
  Quote: 222,
  Minus: 189,
  NumpadMultiply: 106,
  NumpadAdd: 107,
  PrintScreen: 44,
  Comma: 188,
  NumpadSubtract: 109,
  NumpadDecimal: 110,
  Period: 190,
  Slash: 191,
  NumpadDivide: 111,
  Semicolon: 186,
  Equal: 187,
  BracketLeft: 219,
  Backslash: 220,
  BracketRight: 221,
  ContextMenu: 93,
  Backquote: 192,
  NumLock: 144,
  ScrollLock: 145,
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  NumpadEnter: 13,
  Escape: 27,
  Delete: 46,
  Home: 36,
  PageUp: 33,
  PageDown: 34,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  End: 35,
  Insert: 45,
  IntlBackslash: 226,
};
export const extended = new Set([
  'ArrowLeft',
  'ArrowUp',
  'ArrowRight',
  'ArrowDown',
  'Home',
  'End',
  'Insert',
  'Delete',
  'PageUp',
  'PageDown',
  'NumpadDivide',
  'NumpadEnter',
  'NumLock',
  'Pause',
]);
export const codeOf = (c: string): number | undefined =>
  /^Key[A-Z]$/.test(c)
    ? c.charCodeAt(3)
    : /^Digit\d$/.test(c)
      ? c.charCodeAt(5)
      : /^Numpad\d$/.test(c)
        ? c.charCodeAt(6) + 48
        : /^F\d+$/.test(c)
          ? 111 + Number(c.slice(1))
          : codes[c];

/* Typing with key codes, for systems that take no Unicode input. Maps a character to the key that makes it on a US keyboard. */
const plain: Record<number, number> = {
  39: 222,
  44: 188,
  45: 189,
  46: 190,
  47: 191,
  59: 186,
  61: 187,
  91: 219,
  92: 220,
  93: 221,
  96: 192,
};
const shifted: Record<number, number> = {
  33: 49,
  34: 222,
  35: 51,
  36: 52,
  37: 53,
  38: 55,
  40: 57,
  41: 48,
  42: 56,
  43: 187,
  58: 186,
  60: 188,
  62: 190,
  63: 191,
  64: 50,
  94: 54,
  95: 189,
  123: 219,
  124: 220,
  125: 221,
  126: 192,
};
/** The key and whether Shift is needed. Undefined for characters that are on no US key. */
export function keyFor(ch: string): { code: number; shift: boolean } | undefined {
  const c = ch.charCodeAt(0);
  if (c === 10 || c === 13) return { code: 13, shift: false };
  if (c === 9 || c === 32 || (c >= 48 && c <= 57)) return { code: c, shift: false };
  if (c >= 97 && c <= 122) return { code: c - 32, shift: false };
  if (c >= 65 && c <= 90) return { code: c, shift: true };
  return plain[c] ? { code: plain[c], shift: false } : shifted[c] ? { code: shifted[c], shift: true } : undefined;
}

/* Shortcuts, stored the way MeshCentral stores them: one number each, the low half the key, the high half what is held with it. */
export const SHIFT = 0x10000,
  ALT = 0x20000,
  CTRL = 0x80000,
  WIN = 0x100000,
  CAD = 0x0a002e;
const names: Record<number, string> = {
  8: 'Backspace',
  9: 'Tab',
  13: 'Enter',
  27: 'Esc',
  32: 'Space',
  44: 'Print Screen',
  45: 'Insert',
  46: 'Del',
  36: 'Home',
  35: 'End',
  33: 'Page up',
  34: 'Page down',
  37: 'Left',
  38: 'Up',
  39: 'Right',
  40: 'Down',
};
export const allKeys: [number, string][] = [
  [0, 'No other key'],
  ...Object.entries(names).map(([k, v]): [number, string] => [Number(k), v]),
  ...Array.from({ length: 12 }, (_, i): [number, string] => [112 + i, `F${i + 1}`]),
  ...Array.from({ length: 10 }, (_, i): [number, string] => [48 + i, String(i)]),
  ...Array.from({ length: 26 }, (_, i): [number, string] => [65 + i, String.fromCharCode(65 + i)]),
];
const nameOf = new Map(allKeys);
export const shortcutName = (k: number, mac: boolean) =>
  [
    k & CTRL && 'Ctrl',
    k & SHIFT && 'Shift',
    k & ALT && (mac ? 'Option' : 'Alt'),
    k & WIN && (mac ? 'Cmd' : 'Win'),
    k & 0xffff && (nameOf.get(k & 0xffff) ?? `Key ${k & 0xffff}`),
  ]
    .filter(Boolean)
    .join(' + ');
export const defaults = {
  pc: [
    0x0a002e, 0x100000, 0x100028, 0x100026, 0x10004c, 0x10004d, 0x11004d, 0x100052, 0x020073, 0x080057, 0x020009,
    0x100025, 0x100027,
  ],
  mac: [
    0x100009, 0x110009, 0x100020, 0x12001b, 0x180051, 0x080026, 0x080028, 0x080025, 0x080027, 0x110033, 0x110034,
    0x110035, 0x100051, 0x100057, 0x100048, 0x10004d,
  ],
};
const store = (mac: boolean) => (mac ? 'deskKeyShortcutsMac' : 'deskKeyShortcuts');
export function shortcuts(mac: boolean): number[] {
  const kept = getPref(store(mac), '\0'); // an empty list is a list too
  return kept === '\0'
    ? defaults[mac ? 'mac' : 'pc']
    : kept
        .split(',')
        .map(Number)
        .filter(k => k > 0);
}
/** Null puts the standard list back. */
export const keepShortcuts = (mac: boolean, list: number[] | null) => setPref(store(mac), list ? list.join(',') : null);

export interface Phrase {
  n: string;
  v: string;
}
export const phrases = () =>
  getPrefJson<Phrase[]>('deskStrings', []).filter(p => typeof p?.n === 'string' && typeof p?.v === 'string');
export const keepPhrases = (list: Phrase[]) => setPref('deskStrings', JSON.stringify(list));

export const androidKeys: [string, number][] = [
  ['Back', 27],
  ['Home', 36],
  ['Recent apps', 93],
  ['All apps', 200],
  ['Notifications', 201],
  ['Quick settings', 202],
  ['Lock screen', 203],
  ['Power menu', 204],
];
