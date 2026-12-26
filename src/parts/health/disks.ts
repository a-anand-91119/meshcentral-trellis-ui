import type { Msg } from '../../live/api.ts';
import { volumeSize as size } from '../../live/map.ts';
import type { Disk } from './api.ts';

const busy: Record<string, string> = {
  2: 'still being encrypted',
  3: 'being decrypted',
  4: 'encryption is paused',
  5: 'being decrypted, paused',
};
/** The agent leaves out every number that is 0, and sends no number either when Windows did not answer. So "not encrypted" and "could not check" look the same, and the text says no more than that.
    Both numbers come in one answer: when only the second is missing it was 0. Such a drive is encrypted while its protection is off, so anybody can read it. */
function lock(v: Msg): Disk['lock'] {
  const s = v.volumeStatus,
    p = v.protectionStatus;
  if (s == null) return p === 2 ? undefined : { ok: false, text: 'reports no encryption' };
  if (s === 0 || s === 'FullyDecrypted') return { ok: false, text: 'not encrypted' };
  if (s === 1 || s === 'FullyEncrypted')
    return p == null || p === 0 || p === 'Off'
      ? { ok: false, text: 'encrypted, but the protection is switched off' }
      : { ok: true, text: 'encrypted' };
  return busy[s] ? { ok: s === 2, text: busy[s] } : undefined;
}
/** The drives of a device from its hardware record. Only what is shown is taken over: the record can also hold recovery keys. `admin` is false when the agent runs without the rights to ask about encryption. */
export function disksOf(hw: Msg, admin = true): Disk[] {
  const win = Object.entries((hw.windows?.volumes ?? {}) as Record<string, Msg | null>).flatMap(([k, v]): Disk[] => {
    // 3 is a drive of this computer. Sticks, discs and network drives say nothing about it.
    if (!v || !(Number(v.size) > 0) || v.cdrom || v.removable || (v.dType != null && v.dType !== 3)) return [];
    const all = Number(v.size),
      free = Math.min(all, Number(v.sizeremaining) || 0);
    return [
      {
        name: `${k}:`,
        ...(v.name ? { label: String(v.name) } : {}),
        size: all,
        free,
        used: 1 - free / all,
        ...(admin ? { lock: lock(v) } : {}),
      },
    ];
  });
  const mac = !!hw.darwin,
    seen = new Set<string>(),
    unix = (
      Array.isArray(hw.linux?.volumes) ? hw.linux.volumes : Array.isArray(hw.darwin?.volumes) ? hw.darwin.volumes : []
    ) as Msg[];
  return [
    ...win,
    ...unix.flatMap((v): Disk[] => {
      const name = String(v?.mount_point ?? ''),
        all = size(v?.size),
        free = size(v?.available),
        used = size(v?.used);
      if (
        !name ||
        seen.has(name) ||
        !(all > 1e9) ||
        !(free >= 0) ||
        /^\/(var\/lib\/docker|boot|snap)\//.test(name) ||
        (mac && /^\/System\/Volumes\/(?!Data$)/.test(name))
      )
        return [];
      seen.add(name);
      // Counted like "df". The volumes of a Mac share their space, so there only what is free says how full it is.
      return [
        { name, size: all, free, used: !mac && used >= 0 && used + free > 0 ? used / (used + free) : 1 - free / all },
      ];
    }),
  ];
}
