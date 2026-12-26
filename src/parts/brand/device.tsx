import { nodeOf } from '../../live/core.ts';
import { LIVE } from '../../mode.ts';
import type { Device } from '../../data/types.ts';
import { OsIcon } from '../../ui/kit.tsx';
import { useBrand } from './brand.ts';

/** The system a device runs, or your own picture for its type where the server or branding.json has one. */
export function DeviceIcon({ d, size = 16 }: { d: Pick<Device, 'id' | 'os'>; size?: number }) {
  const own = useBrand().devices,
    src = own && own[LIVE ? (nodeOf(d.id).icon ?? 1) : 1];
  return src ? (
    <img src={src} alt="" width={size} height={size} style={{ objectFit: 'contain', flex: 'none' }} />
  ) : (
    <OsIcon os={d.os} size={size} />
  );
}
