import { LIVE } from '../../mode.ts';
import { useRaw } from '../../live/core.ts';
import { useStore } from '../../store.ts';
import type { DeviceApi } from './api.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';

export const device: DeviceApi = LIVE ? live : sample;
/** Everything the page shows about one device, drawn again whenever the server says something changed. */
export function useInfo(id: string) {
  useStore(s => s.devices);
  return useRaw(() => device.info(id));
}
