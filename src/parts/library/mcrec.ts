/* Adapted from MeshCentral (https://github.com/Ylianst/MeshCentral), Apache License 2.0. */
import { base, type Msg } from '../../live/api.ts';
export interface Block {
  type: number;
  flags: number;
  time: number;
  data: Uint8Array<ArrayBuffer>;
}
export interface Movie {
  metadata: Msg;
  blocks: Block[];
  duration: number;
  start: number;
  name: string;
}
const utf8 = new TextDecoder();
export async function readRecording(file: Blob, name: string): Promise<Movie> {
  if (file.size < 32) throw new Error('This recording is empty or truncated');
  const buffer = await file.arrayBuffer(),
    view = new DataView(buffer),
    bytes = new Uint8Array(buffer);
  const header = (p: number) => ({
    type: view.getUint16(p),
    flags: view.getUint16(p + 2),
    size: view.getUint32(p + 4),
    time: view.getUint32(p + 8) * 4294967296 + view.getUint32(p + 12),
  });
  const last = header(buffer.byteLength - 32),
    magic = utf8.decode(bytes.subarray(bytes.length - 16)).replace(/\0/g, '');
  if (last.type !== 3 || last.size !== 16 || !['MeshCentralMCREC', 'MeshCentralMCNDX'].includes(magic))
    throw new Error('The recording has a missing or invalid end block');
  const first = header(0);
  if (first.type !== 1 || first.size > bytes.length - 16) throw new Error('Invalid recording header');
  let metadata: Msg;
  try {
    metadata = JSON.parse(utf8.decode(bytes.subarray(16, 16 + first.size)));
  } catch {
    throw new Error('Invalid recording metadata');
  }
  if (metadata.magic !== 'MeshCentralRelaySession' || metadata.ver !== 1)
    throw new Error('This recording format is not supported');
  let end = last.time,
    dataEnd = bytes.length - 32;
  if (magic === 'MeshCentralMCNDX') {
    if (!Number.isSafeInteger(last.time) || last.time < 16 || last.time > dataEnd - 16)
      throw new Error('Invalid recording index');
    const extra = header(last.time);
    try {
      metadata = {
        ...metadata,
        ...JSON.parse(utf8.decode(bytes.subarray(last.time + 16, last.time + 16 + extra.size))),
      };
    } catch {
      throw new Error('Invalid recording index metadata');
    }
    end = extra.time;
    dataEnd = last.time;
  }
  const blocks: Block[] = [];
  let p = 16 + first.size;
  while (p < dataEnd) {
    if (p + 16 > dataEnd) throw new Error('Truncated recording block');
    const h = header(p);
    if (h.size > dataEnd - p - 16) throw new Error('Truncated recording data');
    blocks.push({ type: h.type, flags: h.flags, time: h.time, data: bytes.subarray(p + 16, p + 16 + h.size) });
    p += 16 + h.size;
  }
  return { metadata, blocks, start: first.time, duration: Math.max(0, end - first.time) / 1000, name };
}
const scripts = new Map<string, Promise<void>>();
export async function loadDecoder(amt = false) {
  for (const file of [
    'common-0.0.1.js',
    ...(amt
      ? ['zlib.js', 'zlib-inflate.js', 'zlib-adler32.js', 'zlib-crc32.js', 'amt-desktop-0.0.2.js']
      : ['agent-desktop-0.0.2.js']),
  ]) {
    if (!scripts.has(file))
      scripts.set(
        file,
        new Promise((done, fail) => {
          const script = document.createElement('script');
          script.src = base + 'scripts/' + file;
          script.onload = () => done();
          script.onerror = () => {
            scripts.delete(file);
            fail(new Error('Could not load the recording decoder'));
          };
          document.head.append(script);
        }),
      );
    await scripts.get(file);
  }
}
