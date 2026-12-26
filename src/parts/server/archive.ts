/* Reads the table of contents of a ZIP file, which stands at its end. Nothing is unpacked and nothing leaves the browser. */
export interface Archive {
  names: string[];
  /** True when the files in it are protected with a password. */
  locked: boolean;
  /** Whether this password opens it. Undefined when the browser cannot tell. */
  opens(password: string): Promise<boolean | undefined>;
}

const FILE = 0x04034b50,
  ENTRY = 0x02014b50,
  END = 0x06054b50,
  END_BIG = 0x06064b50;
const read = async (f: Blob, from: number, length: number) =>
  new DataView(await f.slice(from, from + length).arrayBuffer());

export async function readArchive(file: Blob): Promise<Archive> {
  const head = await read(file, 0, 4);
  if (head.byteLength < 4 || head.getUint32(0, true) !== FILE) throw new Error('This is not a backup file');
  const start = Math.max(0, file.size - 66000),
    tail = await read(file, start, file.size - start),
    broken = new Error('This backup file is not complete');
  const find = (mark: number, from: number) => {
    let i = from;
    while (i >= 0 && tail.getUint32(i, true) !== mark) i--;
    return i;
  };
  const end = find(END, tail.byteLength - 22);
  if (end < 0) throw broken;
  let size = tail.getUint32(end + 12, true),
    from = tail.getUint32(end + 16, true);
  if (size === 0xffffffff || from === 0xffffffff) {
    // more than 4 GB
    const big = find(END_BIG, end - 56);
    if (big < 0) throw broken;
    size = Number(tail.getBigUint64(big + 40, true));
    from = Number(tail.getBigUint64(big + 48, true));
  }
  if (from + size > file.size) throw broken;

  const list = await read(file, from, size),
    text = new TextDecoder(),
    names: string[] = [];
  let locked = false,
    first: { at: number; strength: number } | undefined;
  for (let p = 0; p + 46 <= size;) {
    if (list.getUint32(p, true) !== ENTRY) throw broken;
    const name = list.getUint16(p + 28, true),
      extra = list.getUint16(p + 30, true),
      note = list.getUint16(p + 32, true),
      more = p + 46 + name;
    names.push(text.decode(new Uint8Array(list.buffer, p + 46, name)));
    if (list.getUint16(p + 8, true) & 1) {
      locked = true;
      // A folder is marked as locked too, but holds nothing to try the password on.
      if (list.getUint32(p + 20, true) > 0)
        for (let e = more; !first && e + 4 <= more + extra; e += 4 + list.getUint16(e + 2, true))
          if (list.getUint16(e, true) === 0x9901)
            first = { at: list.getUint32(p + 42, true), strength: list.getUint8(e + 8) };
    }
    p = more + extra + note;
  }

  return {
    names,
    locked,
    async opens(password) {
      if (!locked) return true;
      if (!password) return false;
      if (!first || !globalThis.crypto?.subtle) return undefined;
      // Each file starts with a salt and two bytes that only the right password leads to (WinZip AES).
      const saltSize = 4 + first.strength * 4,
        keySize = 8 + first.strength * 8,
        local = await read(file, first.at, 30),
        at = first.at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const lead = new Uint8Array((await read(file, at, saltSize + 2)).buffer),
        key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
      const made = new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: 'PBKDF2', hash: 'SHA-1', iterations: 1000, salt: lead.slice(0, saltSize) },
          key,
          (keySize * 2 + 2) * 8,
        ),
      );
      return made[keySize * 2] === lead[saltSize] && made[keySize * 2 + 1] === lead[saltSize + 1];
    },
  };
}

/** Files every server has in its data folder. Without one of them the file is something else. */
export const isServerBackup = (a: Archive) =>
  a.names.some(n =>
    /^[^/]+\/(config\.json|root-cert-public\.crt|webserver-cert-public\.crt|meshcentral\.db|meshcentral\.sqlite)$/i.test(
      n,
    ),
  );

/** What is in a backup and what a server has but is not in it, in plain words. */
export function contents(a: Archive): { has: string[]; misses: string[] } {
  const inside = (...folders: string[]) =>
    a.names.some(n => !n.endsWith('/') && folders.some(f => n.startsWith(`meshcentral-${f}/`)));
  const parts: [string, boolean][] = [
    ['data and settings', isServerBackup(a)],
    ['a copy of the database', a.names.some(n => !n.includes('/') || /\/meshcentral\.db$/.test(n))],
    ["people's files", inside('files')],
    ['recordings', inside('recordings')],
    ['your own web pages and email texts', inside('views', 'public', 'emails')],
  ];
  return { has: parts.filter(p => p[1]).map(p => p[0]), misses: parts.filter(p => !p[1]).map(p => p[0]) };
}
