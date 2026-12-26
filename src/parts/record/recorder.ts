/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
/* Writes the .mcrec files MeshCentral's player opens. Every entry is type (2 bytes), flags (2), size (4), time in ms (8), then the data.
   Type 1 is the header, 2 is data, 3 the end. Flag 1 means binary, flag 2 means sent by the person who is watching. */
const text = (s: string) => new TextEncoder().encode(s);
function head(type: number, flags: number, size: number) {
  const v = new DataView(new ArrayBuffer(16)),
    now = Date.now();
  v.setUint16(0, type);
  v.setUint16(2, flags);
  v.setUint32(4, size);
  v.setUint32(8, Math.floor(now / 2 ** 32));
  v.setUint32(12, now >>> 0);
  return new Uint8Array(v.buffer);
}
export class Recorder {
  readonly since = Date.now();
  size = 0;
  private parts: BlobPart[] = [];
  private waiting: BlobPart[] = [];
  /** `protocol` is 1 for a terminal, 2 for a desktop. */
  constructor(protocol: 1 | 2, device?: string) {
    this.put(
      1,
      0,
      text(
        JSON.stringify({
          magic: 'MeshCentralRelaySession',
          ver: 1,
          time: new Date().toLocaleString(),
          protocol,
          ...(device ? { devicename: device } : {}),
        }),
      ),
    );
  }
  private put(type: number, flags: number, data: Uint8Array) {
    this.waiting.push(head(type, flags, data.length), data.slice());
    this.size += 16 + data.length;
    if (this.waiting.length > 400) {
      this.parts.push(new Blob(this.waiting));
      this.waiting = [];
    } // the browser may keep these on disk
  }
  data(d: Uint8Array) {
    this.put(2, 1, d);
  }
  /** A control message the player follows, such as the terminal's size. */
  note(m: object) {
    this.put(2, 2, text(JSON.stringify(m)));
  }
  /** One screen command. Those over 65000 bytes get the long header. */
  screen(cmd: number, d: Uint8Array) {
    if (d.length <= 65000) return this.data(d);
    const all = new Uint8Array(d.length + 8);
    all.set([0, 27, 0, 8, d.length >>> 24, (d.length >> 16) & 255, (d.length >> 8) & 255, d.length & 255]);
    all.set(d, 8);
    all[8] = cmd >> 8;
    all[9] = cmd & 255;
    all[10] = all[11] = 0;
    this.data(all);
  }
  /** The picture as it is now, so that the recording does not start black. */
  async picture(canvas: HTMLCanvasElement) {
    const w = canvas.width,
      h = canvas.height;
    this.data(new Uint8Array([0, 7, 0, 8, w >> 8, w & 255, h >> 8, h & 255]));
    const png = await new Promise<Blob | null>(r => canvas.toBlob(r));
    if (!png) return;
    const image = new Uint8Array(await png.arrayBuffer()),
      tile = new Uint8Array(image.length + 8);
    tile.set([0, 3, (tile.length >> 8) & 255, tile.length & 255, 0, 0, 0, 0]);
    tile.set(image, 8);
    this.screen(3, tile);
  }
  finish(): Blob {
    this.put(3, 0, text('MeshCentralMCREC'));
    return new Blob([...this.parts, ...this.waiting], { type: 'application/octet-stream' });
  }
}
const two = (n: number) => String(n).padStart(2, '0');
/** File names as MeshCentral writes them: "DesktopSession-Front desk-2026-12-24-10-42.mcrec". */
export const fileName = (what: string, device: string, ext: string) => {
  const t = new Date();
  return `${what}-${device.replace(/[\\/:*?"<>|]/g, '_')}-${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}-${two(t.getHours())}-${two(t.getMinutes())}.${ext}`;
};
