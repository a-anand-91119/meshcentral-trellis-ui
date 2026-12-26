import { LIVE } from '../../mode.ts';
import { live } from './live.ts';
import { sample } from './sample.ts';
import type { AmtApi } from './api.ts';
import type { Device } from '../../data/types.ts';

export const amt: AmtApi = LIVE ? live : sample;
export const canAmt = (d: Device) => {
  const a = amt.access(d);
  return !!(a.remote && a.path && (a.info.state === 2 || a.path === 'CIRA'));
};
