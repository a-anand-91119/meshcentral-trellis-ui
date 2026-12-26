import { getPrefJson, setPref } from '../live/prefs.ts';
import { finePicture } from '../live/relay.ts';
import { LIVE } from '../mode.ts';

/** MeshCentral's own record of desktop settings, with its names and units. Entries this page does not show are kept as they are. */
export interface DeskPrefs {
  quality: number;
  scaling: number;
  framerate: number;
  agentencoding: number;
  showmouse: boolean;
  swapmouse: boolean;
  rmw: boolean;
  remotekeymap: boolean;
  autoclipboard: boolean;
  autolock: boolean;
  /* Intel AMT */ encoding: number;
  showfocus: boolean;
  localkeymap: boolean;
  kvmrmw: boolean;
}
/** Only Safari can show TIFF. Tried once with a picture of one dot. */
export let readsTiff = false;
if (typeof createImageBitmap === 'function') {
  const n = [
      [256, 1],
      [257, 1],
      [258, 8],
      [259, 1],
      [262, 1],
      [273, 122],
      [277, 1],
      [278, 1],
      [279, 1],
    ],
    b = new Uint8Array(123),
    v = new DataView(b.buffer);
  b.set([73, 73, 42, 0, 8, 0, 0, 0, n.length, 0]);
  n.forEach(([tag, value], i) => {
    v.setUint16(10 + i * 12, tag, true);
    v.setUint16(12 + i * 12, 4, true);
    v.setUint32(14 + i * 12, 1, true);
    v.setUint32(18 + i * 12, value, true);
  });
  void createImageBitmap(new Blob([b], { type: 'image/tiff' })).then(
    p => {
      readsTiff = p.width === 1;
      p.close();
    },
    () => undefined,
  );
}
const standard: DeskPrefs = {
  quality: 40,
  scaling: 1024,
  framerate: 50,
  agentencoding: 4,
  showmouse: true,
  swapmouse: false,
  rmw: false,
  remotekeymap: false,
  autoclipboard: false,
  autolock: false,
  encoding: 2,
  showfocus: false,
  localkeymap: false,
  kvmrmw: false,
};
/** With a device, no more than the server allows there. */
export function deskPrefs(device?: string): DeskPrefs {
  const kept = { ...standard, ...getPrefJson<Partial<DeskPrefs>>('desktopsettings', {}) };
  for (const k of ['quality', 'scaling', 'framerate', 'agentencoding', 'encoding'] as const)
    kept[k] = Number(kept[k]) || standard[k]; // MeshCentral's page stores some of them as text
  if (kept.agentencoding === 3 && !readsTiff) kept.agentencoding = 1; // chosen in a browser that can show it
  if (device && LIVE && kept.quality > 60 && !finePicture(device)) kept.quality = 60;
  return kept;
}
export const keepDeskPrefs = (p: Partial<DeskPrefs>) => {
  const all = { ...getPrefJson<Record<string, unknown>>('desktopsettings', { ...standard }), ...p };
  setPref('desktopsettings', JSON.stringify(all));
};

export const scalings: [string, number][] = [
  ['100%', 1024],
  ['87.5%', 896],
  ['75%', 768],
  ['62.5%', 640],
  ['50%', 512],
  ['37.5%', 384],
  ['25%', 256],
  ['12.5%', 128],
];
export const rates: [string, number][] = [
  ['Very fast', 20],
  ['Fast', 50],
  ['Medium', 100],
  ['Slow', 400],
  ['Very slow', 1000],
];
export const encodings: [string, number][] = [
  ['WebP', 4],
  ['JPEG', 1],
  ['PNG', 2],
  ['TIFF', 3],
];
export const amtEncodings: [string, number][] = [
  ['RLE16, recommended', 2],
  ['RLE8, fastest', 1],
  ['RAW8, slow', 3],
  ['RAW16, very slow', 4],
];
/** Servers can hold quality at 60% to save bandwidth. */
export const qualities = (free: boolean) =>
  free ? [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5, 1] : [60, 50, 40, 30, 20, 10, 5, 1];
/** The closest offered value, for settings made elsewhere. */
export const near = (list: number[], v: number) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
